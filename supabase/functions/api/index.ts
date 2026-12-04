// =====================================================================
// Avisa Aí — Edge Function "api" (servidor do app)
//
// Onde fica: Supabase → projeto avisa-ai → Edge Functions → api
// Endereço:  https://neuusuiagltbtfabmwyb.supabase.co/functions/v1/api
// Quem chama: a página (site/index.html), via supabase.functions.invoke("api")
//
// O que faz (um POST com JSON { acao, ... }):
//   acao "reports" → devolve os reports ativos de uma cidade
//   acao "report"  → grava um report novo do usuário logado
//   acao "waze"    → pede uma coleta nova do Waze ao Apify (coletar: true)
//                    ou só confere/devolve a última coleta da cidade
//
// Segurança: todo pedido precisa do token de login do usuário
// (Authorization: Bearer ...). A função confere o token no Supabase Auth e
// só aceita quem já confirmou o e-mail. O banco só é acessado daqui, com a
// chave de serviço (as tabelas têm RLS sem regras públicas).
//
// Segredos (Supabase → Edge Functions → Secrets):
//   APIFY_TOKEN  — token da conta Apify (cadastrado pelo dono do projeto)
//   SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já vêm prontos do Supabase.
//
// Configuração da função: "Verify JWT" DESLIGADO, porque a própria função
// confere o login (funciona com as chaves novas do Supabase).
// =====================================================================

import { createClient } from "npm:@supabase/supabase-js@2";

// ---------------------------------------------------------------- Ajustes
const LIMITE_COLETAS_DIA = 40;   // coletas do Waze por dia, todas as cidades somadas
const LIMITE_REPORTS_DIA = 30;   // reports por usuário por dia
const MEIA_ALTURA = 0.07;        // tamanho da área coletada em volta do centro da cidade (graus)
const MEIA_LARGURA = 0.08;
const NIVEL_MIN_TRANSITO = 3;    // lentidão mínima (1 a 5) para aparecer como Trânsito
const COLETA_MAX_MS = 8 * 60_000; // depois disso uma coleta parada é abandonada

const TIPOS = ["Trânsito", "Polícia", "Acidentes", "Buraco na via", "Alagamento", "Via interditada", "Outros"];
const VALIDADE_HORAS: Record<string, number> = {
  "Trânsito": 3, "Polícia": 3, "Acidentes": 3,
  "Buraco na via": 48, "Alagamento": 48, "Via interditada": 48, "Outros": 24,
};

const APIFY_ATOR = "https://api.apify.com/v2/acts/sian.agency~waze-traffic-scraper";
const APIFY_API = "https://api.apify.com/v2";
const PHOTON = "https://photon.komoot.io";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Usuario = { id: string; email: string; nome: string };
type Item = Record<string, unknown>;

const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const texto = (v: unknown, max: number) =>
  String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

// ---------------------------------------------------------------- Entrada
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Use POST." }, 405);
  try {
    const usuario = await conferirLogin(req);
    if (!usuario) return json({ erro_auth: true, erro: "Faça login de novo." });
    const p = await req.json().catch(() => ({}));
    if (p.acao === "reports") return json({ gerado_em: new Date().toISOString(), itens: await lerReports(texto(p.cidade, 80)) });
    if (p.acao === "report") return json(await gravarReport(p, usuario));
    if (p.acao === "waze") return json(await obterWaze(p));
    return json({ erro: "Ação desconhecida." }, 400);
  } catch (e) {
    console.error(e);
    return json({ erro: String((e as Error)?.message ?? e), itens: [] }, 500);
  }
});

// Confere o token do usuário no Supabase Auth. Só passa quem confirmou o e-mail.
async function conferirLogin(req: Request): Promise<Usuario | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token || token.length > 4000) return null;
  const { data, error } = await db.auth.getUser(token);
  const u = data?.user;
  if (error || !u || !(u.email_confirmed_at || u.confirmed_at)) return null;
  const m = u.user_metadata ?? {};
  return { id: u.id, email: u.email ?? "", nome: String(m.full_name ?? m.name ?? u.email ?? "").slice(0, 80) };
}

// ---------------------------------------------------------------- Reports
async function lerReports(cidade: string): Promise<Item[]> {
  if (!cidade) return [];
  const { data, error } = await db.from("reports")
    .select("id, criado_em, autor, tipo, endereco, observacao, bairro, lat, lon")
    .eq("cidade", cidade).gt("expira_em", new Date().toISOString())
    .order("criado_em", { ascending: false }).limit(300);
  if (error) throw error;
  const agora = Date.now();
  return (data ?? []).map((r) => ({
    categoria: r.tipo, endereco: r.endereco, bairro: r.bairro, detalhe: r.observacao,
    lat: r.lat, lon: r.lon, busca: `${r.endereco}, ${cidade}`, autor: r.autor,
    minutos_atras: Math.floor((agora - new Date(r.criado_em).getTime()) / 60000),
  }));
}

async function gravarReport(p: Record<string, unknown>, u: Usuario) {
  const tipo = TIPOS.includes(String(p.tipo)) ? String(p.tipo) : (p.tipo === "Acidente" ? "Acidentes" : "Outros");
  const endereco = texto(p.endereco, 150);
  const cidade = texto(p.cidade, 80);
  if (!endereco || !cidade) return { ok: false, erro: "Informe o endereço." };

  const { data: pode, error: e1 } = await db.rpc("usar_cota", { p_chave: `reports:${u.id}`, p_limite: LIMITE_REPORTS_DIA });
  if (e1) throw e1;
  if (!pode) return { ok: false, erro: "Limite de reports de hoje atingido." };

  let lat = Number(p.lat), lon = Number(p.lon);
  let bairro = texto(p.bairro, 80) || null;
  const coordOk = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon);
  if (!coordOk || !bairro) {
    const g = await geocodificar(endereco, cidade);
    if (g) {
      if (!coordOk) { lat = g.lat; lon = g.lon; }
      bairro = bairro || g.bairro;
    }
  }
  const valido = coordOk || (Number.isFinite(lat) && Number.isFinite(lon));
  const { error } = await db.from("reports").insert({
    expira_em: new Date(Date.now() + (VALIDADE_HORAS[tipo] ?? 24) * 3600_000).toISOString(),
    usuario_id: u.id, autor: u.nome.split(" ")[0] || null, cidade, tipo, endereco,
    observacao: texto(p.obs, 300) || null, bairro,
    lat: valido ? lat : null, lon: valido ? lon : null,
  });
  if (error) throw error;
  return { ok: true };
}

// ---------------------------------------------------------------- Waze
async function obterWaze(p: Record<string, unknown>) {
  const cidade = texto(p.cidade, 80);
  const agoraIso = new Date().toISOString();
  const token = Deno.env.get("APIFY_TOKEN");
  if (!cidade) return { status: "falhou", erro: "Cidade não informada.", itens: [] };
  if (!token) return { status: "falhou", aviso: "sem_token", itens: [], coletado_em: null, gerado_em: agoraIso };
  const apify = { Authorization: `Bearer ${token}` };

  const { data: linha } = await db.from("waze_cidades").select("*").eq("cidade", cidade).maybeSingle();
  const resposta = (status: string, extra: Record<string, unknown> = {}) => ({
    status, cidade, itens: linha?.itens ?? [], coletado_em: linha?.coletado_em ?? null, gerado_em: agoraIso, ...extra,
  });

  // 1) Já tem coleta rodando para esta cidade? Confere como está.
  if (linha?.coleta_run_id) {
    const idade = Date.now() - new Date(linha.coleta_iniciada_em).getTime();
    if (linha.coleta_run_id === "reservando") {
      if (idade < 60_000) return resposta("coletando", { iniciado_em: linha.coleta_iniciada_em });
    } else {
      const r = await fetch(`${APIFY_API}/actor-runs/${linha.coleta_run_id}`, { headers: apify });
      const run = r.ok ? (await r.json()).data : null;
      const st = run?.status ?? "ABORTED";
      if ((st === "READY" || st === "RUNNING") && idade < COLETA_MAX_MS) {
        return resposta("coletando", { iniciado_em: linha.coleta_iniciada_em });
      }
      if (st === "SUCCEEDED") return await concluirColeta(cidade, run, apify, agoraIso);
    }
    // coleta falhou ou travou: libera a cidade
    await db.from("waze_cidades").update({ coleta_run_id: null, coleta_iniciada_em: null }).eq("cidade", cidade);
    if (!p.coletar) return resposta("falhou", { erro: "A coleta não terminou. Toque em Atualizar para tentar de novo." });
  }

  // 2) Sem pedido de coleta: devolve a última que existe.
  if (!p.coletar) return resposta("ok");

  // 3) Coleta nova (uma por cidade por vez, com teto diário).
  const lat = Number(p.lat), lon = Number(p.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return resposta("falhou", { erro: "Cidade sem coordenadas." });
  const { data: reservou } = await db.rpc("reservar_coleta", { p_cidade: cidade });
  if (!reservou) return resposta("coletando");
  const liberar = () => db.from("waze_cidades").update({ coleta_run_id: null, coleta_iniciada_em: null }).eq("cidade", cidade);

  const { data: pode } = await db.rpc("usar_cota", { p_chave: "coletas", p_limite: LIMITE_COLETAS_DIA });
  if (!pode) { await liberar(); return resposta("falhou", { erro: "Limite de atualizações de hoje atingido. Volta amanhã." }); }

  const entrada = {
    operation: "alertsAndJams",
    bottomLeft: `${(lat - MEIA_ALTURA).toFixed(4)},${(lon - MEIA_LARGURA).toFixed(4)}`,
    topRight: `${(lat + MEIA_ALTURA).toFixed(4)},${(lon + MEIA_LARGURA).toFixed(4)}`,
    maxAlerts: 100, maxJams: 40,
    alertTypes: "POLICE,JAM,ACCIDENT,HAZARD,ROAD_CLOSED,CONSTRUCTION",
  };
  const rs = await fetch(`${APIFY_ATOR}/runs`, {
    method: "POST", headers: { ...apify, "Content-Type": "application/json" }, body: JSON.stringify(entrada),
  });
  if (!rs.ok) { await liberar(); return resposta("falhou", { erro: `O Apify não aceitou a coleta (${rs.status}).` }); }
  const run = (await rs.json()).data;
  await db.from("waze_cidades").update({ coleta_run_id: run.id, coleta_iniciada_em: new Date().toISOString() }).eq("cidade", cidade);
  return resposta("coletando", { iniciado_em: agoraIso });
}

// Lê o resultado do Apify, trata os avisos e guarda como "última coleta" da cidade.
async function concluirColeta(cidade: string, run: Record<string, unknown>, apify: Record<string, string>, agoraIso: string) {
  const ri = await fetch(`${APIFY_API}/datasets/${run.defaultDatasetId}/items?clean=true&format=json`, { headers: apify });
  if (!ri.ok) {
    await db.from("waze_cidades").update({ coleta_run_id: null, coleta_iniciada_em: null }).eq("cidade", cidade);
    return { status: "falhou", erro: "Não consegui ler o resultado da coleta.", itens: [] };
  }
  const linhas = await ri.json() as Item[];
  const itens = await processarLinhas(linhas);
  const quando = String(run.finishedAt ?? agoraIso);
  await db.from("waze_cidades").update({
    itens, coletado_em: quando, ultimo_run_id: run.id, coleta_run_id: null, coleta_iniciada_em: null,
    atualizado_em: agoraIso,
  }).eq("cidade", cidade);
  return { status: "ok", cidade, itens, coletado_em: quando, gerado_em: agoraIso, nova: true };
}

// Tipos do Waze -> mesmas categorias dos reports dos usuários
const DETALHE_SUBTIPO: Record<string, string> = {
  HAZARD_ON_ROAD_CONSTRUCTION: "Obras", HAZARD_ON_ROAD_TRAFFIC_LIGHT_FAULT: "Semáforo com defeito",
  HAZARD_ON_ROAD_OBJECT: "Objeto na pista", HAZARD_ON_ROAD_CAR_STOPPED: "Veículo parado",
  HAZARD_ON_SHOULDER_CAR_STOPPED: "Veículo parado no acostamento", HAZARD_ON_ROAD_ROAD_KILL: "Animal na pista",
  HAZARD_ON_SHOULDER_ANIMALS: "Animal no acostamento", HAZARD_ON_ROAD_OIL: "Óleo na pista",
  HAZARD_ON_ROAD_ICE: "Pista escorregadia", HAZARD_WEATHER_FOG: "Neblina", HAZARD_WEATHER_HEAVY_RAIN: "Chuva forte",
  HAZARD_ON_ROAD_LANE_CLOSED: "Faixa interditada", ROAD_CLOSED_EVENT: "Evento", ROAD_CLOSED_CONSTRUCTION: "Obras",
  ROAD_CLOSED_HAZARD: "Perigo na via", ACCIDENT_MAJOR: "Acidente grave", ACCIDENT_MINOR: "Acidente leve",
  POLICE_HIDING: "Polícia escondida", POLICE_VISIBLE: "Polícia visível",
};
export function categoriaWaze(tipo: string, sub: string): { cat: string; detalhe: string | null } | null {
  const detalhe = DETALHE_SUBTIPO[sub] ?? null;
  if (tipo === "POLICE") return { cat: "Polícia", detalhe };
  if (tipo === "JAM") return { cat: "Trânsito", detalhe };
  if (tipo === "ACCIDENT") return { cat: "Acidentes", detalhe };
  if (tipo === "ROAD_CLOSED") return { cat: "Via interditada", detalhe };
  if (sub === "HAZARD_ON_ROAD_POT_HOLE") return { cat: "Buraco na via", detalhe: null };
  if (/FLOOD/.test(sub)) return { cat: "Alagamento", detalhe: null };
  if (sub === "HAZARD_ON_ROAD_LANE_CLOSED") return { cat: "Via interditada", detalhe };
  if (tipo === "HAZARD") return { cat: "Outros", detalhe: detalhe ?? "Perigo na via" };
  if (tipo === "CONSTRUCTION") return { cat: "Outros", detalhe: "Obras" };
  return null; // comentários soltos e afins
}

async function processarLinhas(linhas: Item[]): Promise<Item[]> {
  const agora = Date.now();
  const brutos: { base: Item; lat: number; lon: number; rua: string }[] = [];
  for (const it of linhas) {
    if (!it || it.status === "notice" || it._notice) continue;
    if (it.recordType === "jam") {
      const nivel = Number(it.jamLevel ?? it.level ?? 0);
      if (nivel < NIVEL_MIN_TRANSITO) continue;
      const ponto = primeiroPonto(it);
      if (!ponto) continue;
      const partes = [`Lentidão nível ${nivel}/5`];
      const vel = it.speedKmh ?? it.speedKMH;
      if (vel != null) partes.push(`${Math.round(Number(vel))} km/h`);
      const comp = Number(it.lengthMeters ?? it.length ?? 0);
      if (comp) partes.push(`${(comp / 1000).toFixed(1)} km`);
      brutos.push({ base: { categoria: "Trânsito", nivel, detalhe: partes.join(" · "), minutos_atras: null },
                    lat: ponto.lat, lon: ponto.lon, rua: String(it.street ?? "") });
    } else {
      const tipo = String(it.alertType ?? it.type ?? "");
      const sub = String(it.alertSubtype ?? it.subtype ?? it.subType ?? "");
      const c = categoriaWaze(tipo, sub);
      const lat = Number(it.latitude), lon = Number(it.longitude);
      if (!c || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const pub = it.publishDatetimeUtc ? new Date(String(it.publishDatetimeUtc)).getTime() : Number(it.pubMillis ?? agora);
      brutos.push({ base: { categoria: c.cat, detalhe: c.detalhe, confirmacoes: Number(it.nThumbsUp ?? 0),
                            minutos_atras: Math.max(0, Math.floor((agora - pub) / 60000)) },
                    lat, lon, rua: String(it.street ?? "") });
    }
  }
  // endereço (rua, número e bairro) de cada aviso, 4 consultas por vez
  const saida: Item[] = new Array(brutos.length);
  let i = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < brutos.length) {
      const k = i++;
      const b = brutos[k];
      const e = await enderecoReverso(b.lat, b.lon, b.rua);
      saida[k] = { ...b.base, endereco: e.texto, bairro: e.bairro, lat: b.lat, lon: b.lon };
    }
  }));
  return saida;
}

function primeiroPonto(it: Item): { lat: number; lon: number } | null {
  const linha = (it.lineCoordinates ?? it.line ?? []) as unknown[];
  for (const q of linha) {
    if (q && typeof q === "object" && !Array.isArray(q)) {
      const o = q as Record<string, number>;
      const x = o.x ?? o.lng ?? o.lon ?? o.longitude, y = o.y ?? o.lat ?? o.latitude;
      if (x != null && y != null) return { lat: y, lon: x };
    } else if (Array.isArray(q) && q.length >= 2) {
      return Math.abs(q[0]) < 30 ? { lat: q[0], lon: q[1] } : { lat: q[1], lon: q[0] };
    }
  }
  if (it.latitude != null && it.longitude != null) return { lat: Number(it.latitude), lon: Number(it.longitude) };
  return null;
}

// ---------------------------------------------------------------- Endereços (OpenStreetMap / Photon)
async function cacheLer(chave: string) {
  const { data } = await db.from("geo_cache").select("dados").eq("chave", chave).maybeSingle();
  return data?.dados ?? null;
}
async function cacheGravar(chave: string, dados: unknown) {
  await db.from("geo_cache").upsert({ chave, dados, criado_em: new Date().toISOString() });
}

// Coordenada -> "Rua, número" e bairro
async function enderecoReverso(lat: number, lon: number, ruaWaze: string) {
  const chave = `r:${lat.toFixed(4)},${lon.toFixed(4)}`;
  let info = await cacheLer(chave) as { rua?: string; numero?: string; bairro?: string } | null;
  if (!info) {
    info = {};
    try {
      const r = await fetch(`${PHOTON}/reverse?lat=${lat}&lon=${lon}&limit=1`, { headers: { "User-Agent": "avisa-ai/1.0" } });
      const f = r.ok ? (await r.json()).features?.[0]?.properties : null;
      if (f) info = { rua: f.street ?? (f.type === "street" ? f.name : undefined), numero: f.housenumber, bairro: f.district ?? f.locality };
      await cacheGravar(chave, info);
    } catch (_) { /* sem endereço: usa o nome da rua do próprio Waze */ }
  }
  const rua = info.rua || ruaWaze || "Local sem nome";
  return { texto: info.numero ? `${rua}, ${info.numero}` : rua, bairro: info.bairro ?? null };
}

// "Rua X, 123" + cidade -> coordenada e bairro (para reports sem sugestão escolhida)
async function geocodificar(endereco: string, cidade: string) {
  const chave = `g:${(endereco + "|" + cidade).toLowerCase().slice(0, 200)}`;
  const salvo = await cacheLer(chave);
  if (salvo) return salvo as { lat: number; lon: number; bairro: string | null };
  try {
    const r = await fetch(`${PHOTON}/api/?q=${encodeURIComponent(`${endereco}, ${cidade}, Brasil`)}&limit=1`,
                          { headers: { "User-Agent": "avisa-ai/1.0" } });
    const f = r.ok ? (await r.json()).features?.[0] : null;
    if (!f) return null;
    const g = { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0],
                bairro: f.properties.district ?? f.properties.locality ?? null };
    await cacheGravar(chave, g);
    return g;
  } catch (_) {
    return null;
  }
}
