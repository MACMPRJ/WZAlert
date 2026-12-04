# Avisa Aí — Documentação técnica

> Trânsito, polícia e alertas da sua cidade, com avisos do Waze e da comunidade.
> Projeto piloto. Última revisão: 04/12/2026.

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Mapa de serviços e links](#2-mapa-de-serviços-e-links)
3. [Arquitetura](#3-arquitetura)
4. [Fluxos principais](#4-fluxos-principais)
5. [Estrutura do repositório](#5-estrutura-do-repositório)
6. [Página (front-end)](#6-página-front-end)
7. [Servidor — Edge Function `api`](#7-servidor--edge-function-api)
8. [Banco de dados](#8-banco-de-dados)
9. [Login, e-mails e contas](#9-login-e-mails-e-contas)
10. [Coleta do Waze (Apify)](#10-coleta-do-waze-apify)
11. [Segurança e privacidade](#11-segurança-e-privacidade)
12. [Limites, custos e cotas](#12-limites-custos-e-cotas)
13. [Operação: como fazer cada coisa](#13-operação-como-fazer-cada-coisa)
14. [Problemas comuns](#14-problemas-comuns)
15. [Histórico de decisões](#15-histórico-de-decisões)
16. [Situação atual e pendências](#16-situação-atual-e-pendências)
17. [Fontes de dados e publicação em lojas](#17-fontes-de-dados-e-publicação-em-lojas)

---

## 1. Visão geral

O **Avisa Aí** é uma página web (funciona no celular como app) que mostra, para a cidade escolhida pelo usuário:

- **Reports do Waze** — trânsito, polícia, acidentes, buracos, alagamentos, interdições e outros perigos, coletados do Waze sob demanda pelo serviço Apify.
- **Reports dos usuários** — avisos enviados pelas próprias pessoas do app (botão **+ Reportar**).

Regras de funcionamento combinadas:

| Regra | Como funciona |
|---|---|
| Acesso | Só com conta: cadastro com nome completo, e-mail e senha, com **confirmação por e-mail**. |
| Cidade | Escolhida no primeiro acesso (20 cidades mais próximas pelo GPS, em ordem alfabética). Fica salva na conta; troca tocando no nome da cidade no topo. |
| Atualização | Ao abrir o app e no botão **🔄 Atualizar**. Não há atualização automática por tempo. |
| Durante a atualização | Os blocos ficam acinzentados e travados até a coleta terminar. |
| Tipos de aviso | Cada usuário escolhe o que vê em **⚙️ Tipos de aviso** (salvo na conta). |
| Validade dos reports | Trânsito, Polícia, Acidentes: 3 h · Buraco, Alagamento, Via interditada: 48 h · Outros: 24 h. Nada fica guardado mais de 48 h. |

**Instalar no celular (sem loja):** menu da conta (letra no canto) → **📲 Instalar app**. No Android/Chrome abre a instalação direto; no iPhone mostra o passo a passo (Safari → Compartilhar → *Adicionar à Tela de Início*). O botão some quando o app já está instalado. O ícone do Avisa Aí aparece como um app e abre em tela cheia.

---

## 2. Mapa de serviços e links

| O quê | Serviço | Link | Conta dona |
|---|---|---|---|
| Site (o app) | GitHub Pages | https://macmprj.github.io/avisa-ai/ | GitHub **MACMPRJ** |
| Código-fonte | GitHub | https://github.com/MACMPRJ/avisa-ai | GitHub **MACMPRJ** |
| Publicação automática do site | GitHub Actions | https://github.com/MACMPRJ/avisa-ai/actions | GitHub **MACMPRJ** |
| Login, banco e servidor | Supabase, projeto **avisa-ai** (região São Paulo, plano grátis) | https://supabase.com/dashboard/project/neuusuiagltbtfabmwyb | Organização Supabase **MACMPRJ** |
| ↳ Usuários cadastrados | Supabase Auth | https://supabase.com/dashboard/project/neuusuiagltbtfabmwyb/auth/users | |
| ↳ Tabelas | Table Editor | https://supabase.com/dashboard/project/neuusuiagltbtfabmwyb/editor | |
| ↳ SQL | SQL Editor | https://supabase.com/dashboard/project/neuusuiagltbtfabmwyb/sql/new | |
| ↳ Servidor | Edge Function `api` | https://supabase.com/dashboard/project/neuusuiagltbtfabmwyb/functions/api/details | |
| ↳ Logs do servidor | Edge Function logs | https://supabase.com/dashboard/project/neuusuiagltbtfabmwyb/functions/api/logs | |
| ↳ Segredos (token do Apify) | Edge Function Secrets | https://supabase.com/dashboard/project/neuusuiagltbtfabmwyb/functions/secrets | |
| ↳ E-mails (modelos) | Auth → Emails → Templates | https://supabase.com/dashboard/project/neuusuiagltbtfabmwyb/auth/templates | |
| ↳ Envio de e-mail (SMTP) | Auth → Emails → SMTP Settings | https://supabase.com/dashboard/project/neuusuiagltbtfabmwyb/auth/smtp | |
| ↳ Endereços permitidos | Auth → URL Configuration | https://supabase.com/dashboard/project/neuusuiagltbtfabmwyb/auth/url-configuration | |
| ↳ Chaves de API | Settings → API Keys | https://supabase.com/dashboard/project/neuusuiagltbtfabmwyb/settings/api-keys | |
| Coleta do Waze | Apify, ator **sian.agency/waze-traffic-scraper** (plano Starter) | https://console.apify.com · https://apify.com/sian.agency/waze-traffic-scraper | Conta Apify do dono |
| ↳ Gasto do mês | Apify Billing | https://console.apify.com/billing | |
| ↳ Token de API | Apify Integrations | https://console.apify.com/settings/integrations | |
| E-mail remetente do app | Gmail **avisaai.app@gmail.com** (SMTP com senha de app) | https://mail.google.com | Conta Google do app |
| Endereços (rua/bairro) | Photon / OpenStreetMap | https://photon.komoot.io | Serviço público, sem conta |
| Lista de cidades | Base IBGE com coordenadas (kelvins/municipios-brasileiros) | https://github.com/kelvins/municipios-brasileiros | Pública |
| Biblioteca de login na página | supabase-js v2 (CDN jsDelivr) | https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2 | Pública |

**Identificadores úteis**

| Item | Valor |
|---|---|
| Supabase — ref do projeto | `neuusuiagltbtfabmwyb` |
| Supabase — URL | `https://neuusuiagltbtfabmwyb.supabase.co` |
| Supabase — chave publishable (pública) | `sb_publishable_WN8XLXVnoyJk_tV67R6hjA_rUqp4MOL` |
| Endpoint do servidor | `https://neuusuiagltbtfabmwyb.supabase.co/functions/v1/api` |
| Apify — ator | `sian.agency~waze-traffic-scraper` |

> Segredos **não** ficam no repositório: o token do Apify fica só em *Edge Function Secrets*; a senha de app do Gmail fica só em *SMTP Settings*; a chave `service_role` do Supabase nunca sai do Supabase.

---

## 3. Arquitetura

```mermaid
flowchart LR
  subgraph Celular["📱 Celular / navegador"]
    P["Página Avisa Aí<br/>site/index.html"]
  end

  subgraph GH["GitHub"]
    R["Repositório<br/>MACMPRJ/avisa-ai"]
    A["Actions<br/>Publicar página"]
    GP["GitHub Pages<br/>macmprj.github.io/avisa-ai"]
  end

  subgraph SB["Supabase · projeto avisa-ai (São Paulo)"]
    AUTH["Auth<br/>cadastro, login,<br/>confirmação de e-mail"]
    FN["Edge Function api<br/>(servidor)"]
    DB[("Postgres<br/>reports · waze_cidades<br/>uso_diario · geo_cache")]
    CRON["pg_cron<br/>limpeza a cada hora"]
  end

  GM["Gmail avisaai.app<br/>(SMTP)"]
  AP["Apify<br/>ator Waze"]
  WZ["Waze"]
  PH["Photon /<br/>OpenStreetMap"]
  MUN["Lista de cidades<br/>site/cidades.txt"]

  R -- push em site/ --> A --> GP
  GP -- entrega a página --> P
  P -- carrega --> MUN
  P -- login/cadastro --> AUTH
  AUTH -- e-mails --> GM
  P -- "POST + token" --> FN
  FN -- confere token --> AUTH
  FN <--> DB
  CRON --> DB
  FN -- "inicia/consulta coleta" --> AP --> WZ
  FN -- "rua e bairro" --> PH
  P -- "sugestões de endereço" --> PH
```

**Em uma frase:** a página (estática, no GitHub Pages) faz login no Supabase; com o token de login ela chama a Edge Function `api`, que é a única peça que lê/grava o banco e fala com o Apify.

---

## 4. Fluxos principais

### 4.1 Cadastro e confirmação de e-mail

```mermaid
sequenceDiagram
  actor U as Usuário
  participant P as Página
  participant A as Supabase Auth
  participant G as Gmail do app (SMTP)
  U->>P: Criar conta (nome completo, e-mail, senha)
  P->>A: signUp(email, senha, full_name)
  A->>G: envia "Confirme seu cadastro no Avisa Aí"
  G-->>U: e-mail com botão "Confirmar meu e-mail"
  U->>A: clica no link
  A-->>P: volta para o site já logado (token no endereço)
  P->>U: "E-mail confirmado!" → escolha da cidade
```

Recuperação de senha segue o mesmo caminho: **Esqueci minha senha** → e-mail "Avisa Aí: crie uma senha nova" → o link abre a tela **Crie uma senha nova**.

### 4.2 Abrir o app / tocar em Atualizar

```mermaid
sequenceDiagram
  participant P as Página
  participant F as Edge Function api
  participant D as Banco
  participant AP as Apify
  P->>F: acao=reports (cidade)
  F->>D: reports ativos da cidade
  F-->>P: lista
  P->>F: acao=waze, coletar=true (cidade, lat, lon)
  F->>D: reservar_coleta(cidade) + usar_cota("coletas", 40)
  F->>AP: inicia run (área ao redor da cidade)
  F-->>P: status "coletando" (mostra a última coleta, acinzentada)
  loop a cada 4 s
    P->>F: acao=waze (sem coletar)
    F->>AP: status do run
    F-->>P: "coletando" ou resultado
  end
  F->>AP: baixa os avisos
  F->>F: categoriza + busca rua/bairro (Photon, com cache)
  F->>D: grava em waze_cidades
  F-->>P: status "ok" + avisos → blocos liberados
```

Uma coleta leva em torno de **10–20 s**. Se duas pessoas pedirem a mesma cidade ao mesmo tempo, a segunda aproveita a coleta da primeira (só uma por cidade por vez).

### 4.3 Enviar um report

1. **+ Reportar** → tipo, endereço (com sugestões do Photon) e observação.
2. Página chama `acao=report`. A função confere login, aplica o limite de 30 reports/dia por pessoa, completa coordenadas/bairro se faltar, calcula `expira_em` e grava em `reports` com o primeiro nome do autor.
3. A lista é recarregada e o item aparece com "por Fulano".

---

## 5. Estrutura do repositório

```
avisa-ai/
├── README.md                    resumo e links rápidos
├── docs/
│   └── ARQUITETURA.md           este documento
├── site/                        tudo que vai para o ar (GitHub Pages)
│   ├── index.html               a página inteira (HTML + CSS + JS)
│   ├── cidades.txt              5.571 municípios: Nome|UF|lat|lon
│   ├── manifest.webmanifest     nome/ícone quando "adicionado à tela inicial"
│   ├── sw.js                    service worker mínimo (deixa o site instalável; sem cache)
│   └── img/                     logo.svg e ícones PNG (32, 180, 192, 512)
├── supabase/
│   ├── schema.sql               tabelas, funções, regras e limpeza do banco
│   └── functions/api/index.ts   código da Edge Function "api"
└── .github/workflows/
    └── atualizar.yml            publica a pasta site/ no GitHub Pages a cada push
```

> Os arquivos de `supabase/` são a **cópia oficial** do que está rodando no Supabase. Ao mudar algo lá, atualize aqui também (e vice-versa).

---

## 6. Página (front-end)

Arquivo único: `site/index.html`. Sem build, sem framework. Partes principais do script:

| Bloco | O que faz |
|---|---|
| Configuração | `SUPABASE_URL`, `SUPABASE_ANON` (chave publishable), `API` (endpoint da função), `QTD_PROXIMAS = 20`, tempos de espera da coleta. |
| Escolha da cidade | Lê `cidades.txt`, pega o GPS, calcula as 20 mais próximas, mostra por cima de tudo com fundo embaçado. Busca filtra só entre as próximas (sem GPS, busca em todas). |
| `definirCidade` / `escolherCidade` | Aplica a cidade, salva em `user_metadata.cidade` e dispara a atualização. |
| `api(acao, dados)` | POST para a Edge Function com `Authorization: Bearer <token>`. Se a sessão expirou, volta para o login. |
| `carregarUsuarios` / `carregarWaze` | Buscam os dados; `carregarWaze(true)` pede coleta nova e fica conferindo a cada 4 s (até 5 min). |
| Tipos de aviso | `TIPOS`, `ocultos`, diálogo **⚙️ Tipos de aviso**; salvo em `user_metadata.tipos_ocultos`. |
| `render` / `renderLista` | Monta os blocos; categorias começam fechadas; aplica filtro de texto e de tipos; acinzenta e trava durante atualização. |
| Report | Formulário com sugestões de endereço (Photon, limitado à área da cidade). |
| Login | Telas Entrar / Criar conta / Confirme seu e-mail / Recuperar senha / Nova senha; mensagens traduzidas para PT-BR. |

**Preferências guardadas na conta** (`auth.users.raw_user_meta_data`):

| Chave | Exemplo | Uso |
|---|---|---|
| `full_name` | `"Marcos Silva"` | Nome do usuário (cadastro). |
| `cidade` | `{"nome":"Itu","uf":"SP","lat":-23.25,"lon":-47.29}` | Cidade em que o app abre. |
| `tipos_ocultos` | `{"waze":["Polícia"],"usuarios":[]}` | Tipos que o usuário escondeu. |

---

## 7. Servidor — Edge Function `api`

Código: `supabase/functions/api/index.ts` (Deno/TypeScript). Configuração: **Verify JWT desligado** (a função confere o login sozinha).

**Entrada:** `POST /functions/v1/api` com JSON e cabeçalho `Authorization: Bearer <token do usuário>`.

| `acao` | Corpo | Resposta |
|---|---|---|
| `reports` | `{ cidade }` | `{ gerado_em, itens: [...] }` — reports ativos. |
| `report` | `{ tipo, endereco, obs, cidade, bairro?, lat?, lon? }` | `{ ok: true }` ou `{ ok: false, erro }`. |
| `waze` | `{ cidade, coletar?, lat?, lon? }` | `{ status: "ok" \| "coletando" \| "falhou", itens, coletado_em, erro?, nova? }` |

Sem login válido (ou e-mail não confirmado) a resposta é `{ erro_auth: true }`.

**Ajustes no topo do arquivo:** `LIMITE_COLETAS_DIA` (40), `LIMITE_REPORTS_DIA` (30), `MEIA_ALTURA`/`MEIA_LARGURA` (área coletada ≈ 15 × 16 km), `NIVEL_MIN_TRANSITO` (3 de 5), `VALIDADE_HORAS`.

**Categorias dos avisos do Waze** (`categoriaWaze`):

| Waze | Categoria no app | Detalhe |
|---|---|---|
| `POLICE` | Polícia | escondida / visível |
| `JAM` (alerta) e engarrafamentos nível ≥ 3 | Trânsito | nível, velocidade, extensão |
| `ACCIDENT` | Acidentes | grave / leve |
| `ROAD_CLOSED`, `HAZARD_ON_ROAD_LANE_CLOSED` | Via interditada | evento / obras / faixa |
| `HAZARD_ON_ROAD_POT_HOLE` | Buraco na via | |
| `HAZARD_WEATHER_FLOOD` | Alagamento | |
| demais `HAZARD`, `CONSTRUCTION` | Outros | veículo parado, objeto, semáforo, obras… |

---

## 8. Banco de dados

Definição completa em `supabase/schema.sql` (com comentários que também aparecem no Supabase).

```mermaid
erDiagram
  AUTH_USERS ||--o{ REPORTS : envia
  AUTH_USERS {
    uuid id
    text email
    jsonb raw_user_meta_data "full_name, cidade, tipos_ocultos"
  }
  REPORTS {
    bigint id
    timestamptz criado_em
    timestamptz expira_em
    uuid usuario_id
    text autor
    text cidade
    text tipo
    text endereco
    text observacao
    text bairro
    float lat
    float lon
  }
  WAZE_CIDADES {
    text cidade PK
    timestamptz coletado_em
    jsonb itens
    text ultimo_run_id
    text coleta_run_id
    timestamptz coleta_iniciada_em
  }
  USO_DIARIO {
    date dia PK
    text chave PK
    int total
  }
  GEO_CACHE {
    text chave PK
    jsonb dados
    timestamptz criado_em
  }
```

| Objeto | Para que serve |
|---|---|
| `reports` | Reports dos usuários. |
| `waze_cidades` | Última coleta do Waze por cidade + coleta em andamento (trava). |
| `uso_diario` | Contadores diários: `coletas` e `reports:<usuário>`. |
| `geo_cache` | Endereços já consultados no Photon. |
| `usar_cota(chave, limite)` | Soma 1 no contador do dia se couber no limite (atômico). |
| `reservar_coleta(cidade)` | Garante uma coleta por cidade por vez. |
| `limpar_antigos()` | Apaga reports > 48 h, contadores > 2 dias, cache > 30 dias. |
| Job `avisa-ai-limpeza` (pg_cron) | Roda `limpar_antigos()` todo hora, no minuto 7. |

Todas as tabelas: **RLS ligado e sem regras públicas** → só a Edge Function (chave de serviço) acessa.

---

## 9. Login, e-mails e contas

| Configuração | Valor |
|---|---|
| Método de login | E-mail + senha (mínimo 8 caracteres), confirmação obrigatória |
| Site URL | `https://macmprj.github.io/avisa-ai/` |
| Redirect URLs permitidas | `https://macmprj.github.io/avisa-ai/**` |
| Remetente | **Avisa Aí** `<avisaai.app@gmail.com>` via `smtp.gmail.com:465` (senha de app do Google) |
| Modelos em PT-BR | "Confirme seu cadastro no Avisa Aí" e "Avisa Aí: crie uma senha nova" (com logo) |
| Limite de e-mails | 30/hora no Supabase; ~500/dia no Gmail |

Login com Google/Facebook: ainda não ativado (decisão: só e-mail por enquanto).

---

## 10. Coleta do Waze (Apify)

- Ator: `sian.agency~waze-traffic-scraper`, operação `alertsAndJams`.
- Área: retângulo de ±0,07° de latitude e ±0,08° de longitude em volta do centro da cidade.
- Tipos pedidos: `POLICE, JAM, ACCIDENT, HAZARD, ROAD_CLOSED, CONSTRUCTION`; até 100 alertas e 40 engarrafamentos por coleta.
- Plano: **Starter** (US$ 19/mês, que voltam como crédito de uso). Cada coleta custou ~US$ 0,04 nos testes.
- O token do Apify fica em **Supabase → Edge Functions → Secrets → `APIFY_TOKEN`**.

---

## 11. Segurança e privacidade

| Risco | Proteção |
|---|---|
| Alguém usar o servidor sem conta | Todo pedido exige token de login válido e e-mail confirmado. |
| Gastar o crédito do Apify | Teto de 40 coletas/dia (todas as cidades) + uma coleta por cidade por vez. Recomendado também: limite de gasto no Apify (*Settings → Usage limit*). |
| Spam de reports | 30 reports por usuário por dia; tamanho máximo dos textos; tipos fixos. |
| Leitura direta do banco pela internet | RLS sem regras públicas; a chave publishable não lê nada. |
| Segredos expostos | Nenhum segredo no repositório (token Apify, senha SMTP e `service_role` ficam no Supabase). |
| Dados pessoais (LGPD) | Guardamos nome, e-mail, cidade e preferências. Reports somem em ≤ 48 h. Conta apagada → reports apagados (`on delete cascade`). Pendências: página de política de privacidade e opção "apagar minha conta" no app. |

---

## 12. Limites, custos e cotas

| Item | Plano | Custo | Limite relevante |
|---|---|---|---|
| GitHub Pages / Actions | Grátis (repositório público) | US$ 0 | — |
| Supabase | Free | US$ 0 | 50 mil usuários ativos/mês, 500 MB de banco, 500 mil chamadas de Edge Function/mês; projeto pausa após 7 dias sem uso |
| Apify | Starter | Assinatura mensal (o valor vira crédito do mês) | ~US$ 0,04 por coleta. O crédito **não acumula**: o que sobra vence no fim do mês e a assinatura é cobrada de novo |
| Gmail do app | Grátis | US$ 0 | ~500 e-mails/dia |
| Photon (OpenStreetMap) | Público | US$ 0 | Uso moderado (por isso o cache) |

> **Apify:** o limite de gasto padrão é igual ao crédito do plano. Mantido assim, quando o crédito acaba as coletas param até o mês virar, sem cobrança extra. Só há cobrança a mais se o limite for aumentado (console.apify.com → Billing → Limits). Para parar de pagar: cancelar a assinatura (volta ao plano grátis, US$ 5 de crédito/mês ≈ 125 coletas).

> Atenção ao plano grátis do Supabase: se ninguém usar o app por 7 dias, o projeto é pausado e precisa ser reativado no painel.

---

## 13. Operação: como fazer cada coisa

| Quero… | Onde / como |
|---|---|
| Mudar a página | Editar `site/index.html` no GitHub → *Commit*. A Action publica em ~1 min. Se a Action falhar com "No artifacts named github-pages", use **Re-run all jobs**. |
| Mudar o servidor | Supabase → Edge Functions → `api` → *Code* → editar → *Deploy*. Copiar o mesmo código para `supabase/functions/api/index.ts`. |
| Mudar o banco | Supabase → SQL Editor. Registrar a mudança em `supabase/schema.sql`. |
| Ver usuários / apagar uma conta | Supabase → Authentication → Users. |
| Ver ou apagar um report | Supabase → Table Editor → `reports`. |
| Ver erros do servidor | Supabase → Edge Functions → `api` → Logs. |
| Trocar o token do Apify | Apify → Settings → Integrations (gerar) → Supabase → Edge Functions → Secrets → `APIFY_TOKEN`. |
| Mudar limites (coletas/reports por dia) | Constantes no topo de `supabase/functions/api/index.ts` → *Deploy*. |
| Ver quanto já gastei no Apify | https://console.apify.com/billing |
| Ver quantas coletas foram feitas hoje | SQL: `select * from uso_diario order by dia desc;` |
| Mudar textos dos e-mails | Supabase → Authentication → Emails → Templates. |
| Trocar o e-mail remetente | Supabase → Authentication → Emails → SMTP Settings (precisa de senha de app do Gmail). |
| Mudar o endereço do site | Renomear o repositório no GitHub e atualizar **Site URL** e **Redirect URLs** no Supabase. |

---

## 14. Problemas comuns

| Sintoma | Causa provável | Solução |
|---|---|---|
| E-mail de confirmação não chega | Caixa de spam; ou limite de 30/hora; ou senha de app do Gmail inválida | Ver spam; conferir SMTP Settings; ver logs em Authentication → Logs. |
| "Sua sessão expirou. Entre de novo." | Token vencido ou conta apagada | Entrar de novo. |
| "Limite de atualizações de hoje atingido" | 40 coletas no dia | Esperar o dia seguinte ou aumentar `LIMITE_COLETAS_DIA`. |
| Waze "indisponível no momento" | `APIFY_TOKEN` ausente | Cadastrar em Edge Functions → Secrets. |
| "O Apify não aceitou a coleta (402/403)" | Crédito/plano do Apify | Ver billing do Apify. |
| Página não mudou depois do commit | Action falhou ou cache do navegador | Re-run na Action; recarregar com Ctrl+F5. |
| Tudo parou de responder | Projeto Supabase pausado por inatividade | Supabase → projeto → *Restore*. |

---

## 15. Histórico de decisões

| Data | Decisão |
|---|---|
| 03/12/2026 | Piloto "WZAlert" com Apps Script + Google Sheets; Waze via Apify (plano grátis, coleta manual). |
| 04/12/2026 | Apify Starter: coleta disparada pelo próprio app. |
| 04/12/2026 | Nome **Avisa Aí**, logo, endereço `/avisa-ai`. Login por e-mail no Supabase com confirmação; e-mails pelo Gmail do app. |
| 04/12/2026 | Cidade pelo GPS (20 mais próximas), salva na conta; coleta ao abrir e no Atualizar; tipos de aviso por usuário. |
| 04/12/2026 | Servidor e dados migrados do Google (conta pessoal) para o Supabase; Waze passa a trazer todos os tipos. |
| 04/12/2026 | Fonte de dados avaliada: mantido o Waze via Apify enquanto o app for um piloto privado (ver seção 17). |

---

## 16. Situação atual e pendências

### Funcionando (04/12/2026)

| Parte | Estado |
|---|---|
| Site https://macmprj.github.io/avisa-ai/ | No ar, usando o servidor do Supabase |
| Login, cadastro e e-mails (Supabase + Gmail do app) | Funcionando |
| Edge Function `api` (reports e coleta do Waze) | Publicada, com `APIFY_TOKEN` configurado |
| Banco (tabelas, limpeza automática a cada hora) | Funcionando |
| Documentação e código do servidor no GitHub | Atualizados |

Nada do app depende mais da conta pessoal do Google.

### Ideias anotadas (ainda não feitas)

| Ideia | Detalhe |
|---|---|
| Evitar reports duplicados | Ao reportar, verificar se já existe um report ativo do **mesmo tipo num raio de ~100 m**. Se existir, avisar "Já reportaram isso aqui" (com opção de confirmar o report existente em vez de criar outro). |
| Compartilhar o app com amigos | Botão (ex.: no menu da conta) que abre o compartilhamento do celular (WhatsApp etc.) com uma mensagem e o link do app. |

### Pendente: apagar o sistema antigo da conta pessoal do Google

O piloto antigo (WZAlert) ainda existe na conta pessoal, **desligado do app** (não é mais usado por nada). Falta apagar:

| O quê | Onde | Como |
|---|---|---|
| Projeto do Apps Script (servidor antigo) | https://script.google.com (logado na conta pessoal) | ⋮ ao lado do projeto → **Remover** |
| Planilha dos reports antigos | https://drive.google.com | Botão direito → **Mover para a lixeira** |
| Formulário antigo (já fechado) | https://drive.google.com | Botão direito → **Mover para a lixeira** |
| Segredo antigo `USUARIOS_CSV_URL` (opcional) | GitHub → avisa-ai → Settings → Secrets and variables → Actions | Excluir |

Depois de apagar, registrar a data no histórico (seção 15).

---

## 17. Fontes de dados e publicação em lojas

**Hoje:** os reports do Waze vêm de um coletor **não oficial** (Apify). Serve para um piloto privado, mas pode ser recusado ou gerar problema com o Waze/Google se o app for publicado nas lojas.

| Alternativa | O que traz | Observação |
|---|---|---|
| Waze for Cities (oficial, grátis) | Todos os alertas | Só para órgãos públicos e operadoras de vias; app particular não entra |
| TomTom Traffic API / HERE Traffic API | Trânsito, acidentes, obras, vias fechadas | Têm faixa gratuita e permitem uso comercial. **Não têm polícia**; buraco e alagamento quase nunca |
| Reports dos usuários (já existe) | Qualquer tipo, inclusive polícia | Depende de ter bastante gente usando na mesma cidade |

**Caminho previsto se o app for para as lojas:** trocar o Apify por TomTom (ou HERE) para trânsito/acidentes/interdições e deixar polícia, buraco e alagamento por conta dos usuários. Isso também zera o custo do Apify.

| Loja | Custo | Como |
|---|---|---|
| Google Play | Conta de desenvolvedor, cerca de US$ 25 uma única vez | Empacotar o site como app Android (ex.: PWABuilder); atualizar o site atualiza o app |
| App Store | Conta da Apple, cerca de US$ 99/ano | A Apple costuma recusar apps que são só um site empacotado |
