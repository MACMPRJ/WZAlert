# Avisa Aí

Trânsito, polícia e alertas da sua cidade, com avisos do Waze e da comunidade.

**App:** https://macmprj.github.io/avisa-ai/

📘 **Documentação completa:** [docs/ARQUITETURA.md](docs/ARQUITETURA.md) — mapa de serviços e links, arquitetura, fluxos, banco de dados, segurança, custos e como operar cada parte.

## Em resumo

| Parte | Onde | Pasta |
|---|---|---|
| Página (o app) | GitHub Pages | `site/` |
| Login, banco e servidor | Supabase, projeto `avisa-ai` | `supabase/` |
| Coleta do Waze | Apify (ator `sian.agency~waze-traffic-scraper`) | — |
| E-mails de cadastro | Gmail `avisaai.app@gmail.com` | — |

```
Celular ──► GitHub Pages (site/index.html)
              │ login ─────────► Supabase Auth ──► e-mails (Gmail do app)
              │ POST + token ──► Edge Function "api" ──► Postgres (reports, waze_cidades…)
              │                                     └─► Apify (Waze) · Photon (endereços)
```

## Publicação

- **Página:** qualquer commit na pasta `site/` publica sozinho (GitHub Actions → *Publicar página*).
- **Servidor:** Supabase → Edge Functions → `api` → editar e *Deploy* (mantenha `supabase/functions/api/index.ts` igual).
- **Banco:** Supabase → SQL Editor (mantenha `supabase/schema.sql` igual).

Nenhuma senha ou chave secreta fica neste repositório.
