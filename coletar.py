"""
Lê os alertas do Waze coletados pelo Apify (actor sian.agency/waze-traffic-scraper),
converte as coordenadas em endereço aproximado (rua + número)
e gera site/alertas.json para a página.

Uso: python coletar.py
Configuração: config.json
"""
import csv
import io
import json
import os
import re
import sys
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path

import requests

BASE = Path(__file__).parent
CONFIG = json.loads((BASE / "config.json").read_text(encoding="utf-8"))
CACHE_FILE = BASE / "cache" / "enderecos.json"
SAIDA = BASE / "site" / "alertas.json"

NOMINATIM_URL = "https://nominatim.openstreetmap.org/reverse"
# O Nominatim exige um User-Agent que identifique o app
HEADERS_NOMINATIM = {"User-Agent": "waze-alertas-pessoal/1.0 (projeto pessoal)"}

BRT = timezone(timedelta(hours=-3))

# Categoria (nome que aparece na página) por subtipo e por tipo do Waze.
# O subtipo tem prioridade; se não estiver aqui, usa o tipo.
CATEGORIA_SUBTIPO = {
    "HAZARD_ON_ROAD_POT_HOLE": "Buraco na via",
    "HAZARD_ON_ROAD_CONSTRUCTION": "Obras",
    "HAZARD_ON_ROAD_TRAFFIC_LIGHT_FAULT": "Semáforo com defeito",
    "HAZARD_WEATHER_FLOOD": "Alagamento",
    "HAZARD_ON_ROAD_OBJECT": "Objeto na pista",
    "HAZARD_ON_ROAD_CAR_STOPPED": "Veículo parado",
    "HAZARD_ON_SHOULDER_CAR_STOPPED": "Veículo parado",
    "HAZARD_ON_ROAD_ROAD_KILL": "Animal na pista",
    "HAZARD_ON_SHOULDER_ANIMALS": "Animal na pista",
    "HAZARD_ON_ROAD_LANE_CLOSED": "Faixa interditada",
    "HAZARD_ON_ROAD_OIL": "Óleo na pista",
    "HAZARD_ON_ROAD_ICE": "Pista escorregadia",
    "HAZARD_WEATHER_FOG": "Neblina",
    "HAZARD_WEATHER_HEAVY_RAIN": "Chuva forte",
    "ACCIDENT_MAJOR": "Acidentes",
    "ACCIDENT_MINOR": "Acidentes",
}
CATEGORIA_TIPO = {
    "ACCIDENT": "Acidentes",
    "JAM": "Trânsito",
    "ROAD_CLOSED": "Via interditada",
    "POLICE": "Polícia",
    "HAZARD": "Outros perigos",
    "CHIT_CHAT": None,  # comentários soltos: ignorar
}
# Ordem das seções na página (o que não estiver aqui vai para o fim)
ORDEM = ["Trânsito", "Acidentes", "Buraco na via", "Alagamento", "Via interditada",
         "Semáforo com defeito", "Obras", "Veículo parado", "Objeto na pista",
         "Faixa interditada", "Animal na pista", "Polícia", "Outros perigos"]


def carregar_cache():
    if CACHE_FILE.exists():
        try:
            return json.loads(CACHE_FILE.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            pass
    return {}


def salvar_cache(cache):
    CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
    CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")


class Geocodificador:
    """Converte lat/lon em 'Rua, número' usando o Nominatim (OpenStreetMap).
    Respeita o limite de 1 requisição por segundo e guarda tudo em cache."""

    def __init__(self, cache, limite):
        self.cache = cache
        self.restantes = limite
        self.ultimo = 0.0

    def endereco(self, lat, lon):
        if lat is None or lon is None:
            return None
        chave = f"{lat:.4f},{lon:.4f}"  # ~10 m de precisão
        if chave in self.cache:
            return self.cache[chave]
        if self.restantes <= 0:
            return None
        espera = 1.1 - (time.time() - self.ultimo)
        if espera > 0:
            time.sleep(espera)
        self.restantes -= 1
        self.ultimo = time.time()
        try:
            r = requests.get(NOMINATIM_URL, headers=HEADERS_NOMINATIM, timeout=15, params={
                "lat": lat, "lon": lon, "format": "jsonv2",
                "zoom": 18, "addressdetails": 1, "accept-language": "pt-BR"})
            r.raise_for_status()
            a = r.json().get("address", {})
        except Exception as e:
            print(f"  geocodificação falhou ({chave}): {e}")
            return None
        info = {
            "rua": a.get("road") or a.get("pedestrian") or a.get("highway"),
            "numero": a.get("house_number"),
            "bairro": a.get("suburb") or a.get("neighbourhood") or a.get("quarter"),
        }
        self.cache[chave] = info
        return info


def montar_endereco(rua_waze, geo):
    rua = (geo or {}).get("rua") or rua_waze or "Local sem nome"
    numero = (geo or {}).get("numero")
    bairro = (geo or {}).get("bairro")
    texto = f"{rua}, {numero}" if numero else rua
    return texto, bairro


APIFY_ACTOR = "sian.agency~waze-traffic-scraper"
APIFY_API = f"https://api.apify.com/v2/acts/{APIFY_ACTOR}/runs/last"


def _ms(iso):
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000
    except Exception:
        return None


def buscar_waze():
    """Lê o resultado da última execução bem-sucedida do actor no Apify
    e devolve no mesmo formato do mapa ao vivo do Waze ({alerts, jams})."""
    token = os.environ.get("APIFY_TOKEN")
    if not token:
        raise RuntimeError("Falta o segredo APIFY_TOKEN no GitHub")
    h = {"Authorization": f"Bearer {token}"}
    run = requests.get(APIFY_API, headers=h, params={"status": "SUCCEEDED"}, timeout=30)
    run.raise_for_status()
    run = run.json()["data"]
    itens = requests.get(f"{APIFY_API}/dataset/items", headers=h, timeout=60,
                         params={"status": "SUCCEEDED", "clean": "true", "format": "json"})
    itens.raise_for_status()

    alerts, jams = [], []
    for it in itens.json():
        lat, lon = it.get("latitude"), it.get("longitude")
        if it.get("recordType") == "jam":
            linha = it.get("lineCoordinates") or it.get("line") or []
            pts = []
            for p in linha:
                if isinstance(p, dict):
                    x = next((p[k] for k in ("x", "lng", "lon", "longitude") if p.get(k) is not None), None)
                    y = next((p[k] for k in ("y", "lat", "latitude") if p.get(k) is not None), None)
                    pts.append({"x": x, "y": y})
                elif isinstance(p, (list, tuple)) and len(p) >= 2:
                    pts.append({"x": p[1], "y": p[0]} if abs(p[0]) < 30 else {"x": p[0], "y": p[1]})
            pts = [q for q in pts if q["x"] is not None and q["y"] is not None]
            if not pts and lat is not None and lon is not None:
                pts = [{"x": lon, "y": lat}]
            jams.append({
                "street": it.get("street"), "city": it.get("city"),
                "level": it.get("jamLevel", it.get("level")),
                "speedKMH": it.get("speedKmh", it.get("speedKMH")),
                "length": it.get("lengthMeters", it.get("length")),
                "line": pts,
            })
        else:
            alerts.append({
                "type": it.get("alertType") or it.get("type"),
                "subtype": it.get("alertSubtype") or it.get("subtype") or "",
                "street": it.get("street"), "city": it.get("city"),
                "location": {"x": lon, "y": lat},
                "pubMillis": it.get("pubMillis") or _ms(it.get("publishDatetimeUtc") or ""),
                "nThumbsUp": it.get("nThumbsUp", 0),
                "reliability": it.get("alertReliability", it.get("reliability")),
            })
    return {"alerts": alerts, "jams": jams, "coletado_em": run.get("finishedAt")}


def categoria_do_alerta(a):
    sub = a.get("subtype") or ""
    if sub in CATEGORIA_SUBTIPO:
        return CATEGORIA_SUBTIPO[sub]
    return CATEGORIA_TIPO.get(a.get("type"), "Outros perigos")


def processar(dados, geo):
    itens = []
    agora_ms = time.time() * 1000

    tipos = set(CONFIG.get("tipos_waze", ["POLICE", "JAM"]))
    for a in dados.get("alerts", []):
        if tipos and a.get("type") not in tipos:
            continue
        cat = categoria_do_alerta(a)
        if cat is None:
            continue
        loc = a.get("location") or {}
        lat, lon = loc.get("y"), loc.get("x")
        if lat is None or lon is None:
            continue
        end, bairro = montar_endereco(a.get("street"), geo.endereco(lat, lon))
        itens.append({
            "categoria": cat,
            "endereco": end,
            "bairro": bairro,
            "cidade": a.get("city"),
            "lat": lat, "lon": lon,
            "confirmacoes": a.get("nThumbsUp", 0),
            "confiabilidade": a.get("reliability"),
            "minutos_atras": int((agora_ms - (a.get("pubMillis") or agora_ms)) / 60000),
            "detalhe": None,
        })

    nivel_min = CONFIG.get("nivel_minimo_transito", 3)
    for j in dados.get("jams", []):
        if (j.get("level") or 0) < nivel_min:
            continue
        linha = j.get("line") or []
        if not linha:
            continue
        p = linha[0]
        end, bairro = montar_endereco(j.get("street"), geo.endereco(p["y"], p["x"]))
        km = (j.get("length") or 0) / 1000
        vel = j.get("speedKMH")
        detalhe = f"Lentidão nível {j.get('level')}/5"
        if vel is not None:
            detalhe += f" · {vel:.0f} km/h"
        if km:
            detalhe += f" · {km:.1f} km"
        itens.append({
            "categoria": "Trânsito",
            "endereco": end,
            "bairro": bairro,
            "cidade": j.get("city"),
            "lat": p["y"], "lon": p["x"],
            "nivel": j.get("level"),
            "detalhe": detalhe,
            "minutos_atras": None,
        })
    return itens


# ---------- Reports dos usuários (Google Forms -> planilha) ----------
# A planilha é lida pelo link CSV guardado no segredo USUARIOS_CSV_URL.
# Colunas esperadas (ordem do formulário): Carimbo de data/hora, Tipo, Endereço, Observação
TIPOS_USUARIO = {
    "trânsito": "Trânsito", "transito": "Trânsito",
    "polícia": "Polícia", "policia": "Polícia",
    "acidente": "Acidentes", "acidentes": "Acidentes",
    "buraco na via": "Buraco na via", "buraco": "Buraco na via",
    "alagamento": "Alagamento",
    "via interditada": "Via interditada",
}


def _data_planilha(txt):
    txt = (txt or "").strip()
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?", txt)
    if m:
        d, mo, a, h, mi, se = m.groups()
        return datetime(int(a), int(mo), int(d), int(h), int(mi), int(se or 0), tzinfo=BRT)
    try:
        dt = datetime.fromisoformat(txt.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=BRT)
    except Exception:
        return None


def ler_reports_usuarios():
    url = os.environ.get("USUARIOS_CSV_URL")
    if not url:
        return []
    try:
        r = requests.get(url, timeout=30)
        r.raise_for_status()
        r.encoding = "utf-8"
        linhas = list(csv.reader(io.StringIO(r.text)))
    except Exception as e:
        print("Aviso: não consegui ler a planilha de reports:", e)
        return []
    agora = datetime.now(BRT)
    prazos = CONFIG.get("validade_reports_horas", {})
    if not isinstance(prazos, dict):
        prazos = {"padrao": prazos}
    cidade = CONFIG.get("cidade_padrao", "")
    itens = []
    for row in linhas[1:]:
        if len(row) < 3 or not row[2].strip():
            continue
        quando = _data_planilha(row[0])
        tipo = TIPOS_USUARIO.get(row[1].strip().lower(), row[1].strip() or "Outros")
        horas = prazos.get(tipo, prazos.get("padrao", 24))
        if quando is None or agora - quando > timedelta(hours=horas):
            continue
        endereco = row[2].strip()
        busca = endereco if not cidade or cidade.lower() in endereco.lower() else f"{endereco}, {cidade}"
        itens.append({
            "categoria": tipo,
            "endereco": endereco,
            "bairro": None,
            "cidade": cidade or None,
            "lat": None, "lon": None,
            "busca": busca,
            "detalhe": (row[3].strip() if len(row) > 3 and row[3].strip() else None),
            "minutos_atras": int((agora - quando).total_seconds() // 60),
        })
    return itens


def agrupar(itens):
    grupos = {}
    for it in itens:
        grupos.setdefault(it["categoria"], []).append(it)
    for lista in grupos.values():
        lista.sort(key=lambda x: (-(x.get("nivel") or 0), x.get("minutos_atras") or 0))
    ordenadas = sorted(grupos, key=lambda c: ORDEM.index(c) if c in ORDEM else len(ORDEM))
    return {"total": len(itens), "categorias": [{"nome": c, "itens": grupos[c]} for c in ordenadas]}


def main():
    cache = carregar_cache()
    geo = Geocodificador(cache, CONFIG.get("max_geocodificacoes_por_execucao", 80))

    dados = buscar_waze()
    itens = processar(dados, geo)
    salvar_cache(cache)
    usuarios = ler_reports_usuarios()

    coletado = dados.get("coletado_em")
    saida = {
        "regiao": CONFIG.get("nome_regiao", ""),
        "atualizado_em": (datetime.fromisoformat(coletado.replace("Z", "+00:00"))
                          .astimezone(BRT).isoformat(timespec="seconds")
                          if coletado else datetime.now(BRT).isoformat(timespec="seconds")),
        "gerado_em": datetime.now(BRT).isoformat(timespec="seconds"),
        "waze": agrupar(itens),
        "usuarios": agrupar(usuarios),
    }
    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    SAIDA.write_text(json.dumps(saida, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"OK: {len(itens)} avisos do Waze, {len(usuarios)} reports de usuários "
          f"({geo.restantes} geocodificações sobrando)")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("ERRO:", e)
        sys.exit(1)
