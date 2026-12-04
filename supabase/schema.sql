-- =====================================================================
-- Avisa Aí — banco de dados (Supabase / Postgres)
-- Projeto Supabase: avisa-ai (ref neuusuiagltbtfabmwyb, região São Paulo)
--
-- Como aplicar: Supabase → SQL Editor → colar este arquivo inteiro → Run.
-- O script pode ser rodado de novo sem estragar nada (usa "if not exists"
-- e "create or replace").
--
-- Segurança: todas as tabelas têm RLS ligado e NENHUMA regra de acesso
-- público. Ou seja, a página (com a chave publishable) não lê nem grava
-- nada direto. Só a Edge Function "api", que usa a chave de serviço,
-- acessa estas tabelas — e ela confere o login de cada pedido.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Reports dos usuários
-- ---------------------------------------------------------------------
create table if not exists public.reports (
  id          bigint generated always as identity primary key,
  criado_em   timestamptz not null default now(),
  expira_em   timestamptz not null,
  usuario_id  uuid not null references auth.users (id) on delete cascade,
  autor       text,
  cidade      text not null,
  tipo        text not null,
  endereco    text not null,
  observacao  text,
  bairro      text,
  lat         double precision,
  lon         double precision,
  constraint reports_tipo_ok check (tipo in ('Trânsito','Polícia','Acidentes','Buraco na via',
                                             'Alagamento','Via interditada','Outros')),
  constraint reports_endereco_tam check (char_length(endereco) between 1 and 150),
  constraint reports_obs_tam check (observacao is null or char_length(observacao) <= 300)
);
create index if not exists reports_cidade_expira on public.reports (cidade, expira_em);
alter table public.reports enable row level security;

comment on table  public.reports is 'Reports enviados pelos usuários do app (botão + Reportar). Somem sozinhos pela coluna expira_em; a limpeza horária apaga do banco depois de 48 h.';
comment on column public.reports.expira_em  is 'Até quando o report aparece no app. Trânsito/Polícia/Acidentes: 3 h; Buraco/Alagamento/Via interditada: 48 h; Outros: 24 h.';
comment on column public.reports.usuario_id is 'Quem enviou (auth.users). Se a conta for apagada, os reports dela também são.';
comment on column public.reports.autor      is 'Primeiro nome de quem enviou, mostrado como "por Fulano".';
comment on column public.reports.cidade     is 'Cidade no formato "Nome - UF", ex.: "Itu - SP".';
comment on column public.reports.tipo       is 'Categoria do aviso (mesmas categorias usadas para os avisos do Waze).';
comment on column public.reports.lat        is 'Latitude da sugestão de endereço escolhida (ou geocodificada pelo servidor).';

-- ---------------------------------------------------------------------
-- 2) Avisos do Waze por cidade (última coleta + coleta em andamento)
-- ---------------------------------------------------------------------
create table if not exists public.waze_cidades (
  cidade             text primary key,
  coletado_em        timestamptz,
  itens              jsonb not null default '[]'::jsonb,
  ultimo_run_id      text,
  coleta_run_id      text,
  coleta_iniciada_em timestamptz,
  atualizado_em      timestamptz not null default now()
);
alter table public.waze_cidades enable row level security;

comment on table  public.waze_cidades is 'Uma linha por cidade: os avisos da última coleta do Waze (Apify) e, se houver, a coleta que está rodando agora.';
comment on column public.waze_cidades.itens         is 'Avisos já tratados (categoria, endereço, bairro, detalhe, lat/lon...) prontos para a página.';
comment on column public.waze_cidades.coleta_run_id is 'ID do run do Apify em andamento ("reservando" enquanto o pedido está sendo feito). Nulo quando não há coleta rodando.';

-- ---------------------------------------------------------------------
-- 3) Contadores de uso por dia (limites contra abuso e gasto)
-- ---------------------------------------------------------------------
create table if not exists public.uso_diario (
  dia    date not null,
  chave  text not null,
  total  integer not null default 0,
  primary key (dia, chave)
);
alter table public.uso_diario enable row level security;

comment on table  public.uso_diario is 'Contadores diários (fuso de São Paulo). chave = "coletas" (todas as cidades) ou "reports:<id do usuário>".';

-- ---------------------------------------------------------------------
-- 4) Cache de endereços (OpenStreetMap / Photon)
-- ---------------------------------------------------------------------
create table if not exists public.geo_cache (
  chave     text primary key,
  dados     jsonb not null,
  criado_em timestamptz not null default now()
);
alter table public.geo_cache enable row level security;

comment on table public.geo_cache is 'Endereços já consultados no Photon (OpenStreetMap), para não repetir consultas. "r:lat,lon" = coordenada → rua; "g:endereço|cidade" = endereço → coordenada. Limpo após 30 dias.';

-- ---------------------------------------------------------------------
-- 5) Funções usadas pela Edge Function
-- ---------------------------------------------------------------------

-- Soma 1 no contador do dia se ainda estiver abaixo do limite.
-- Devolve true quando pode (e já contou), false quando o limite foi atingido.
create or replace function public.usar_cota(p_chave text, p_limite integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dia date := (now() at time zone 'America/Sao_Paulo')::date;
  v_total integer;
begin
  insert into uso_diario (dia, chave, total) values (v_dia, p_chave, 0)
    on conflict (dia, chave) do nothing;
  update uso_diario set total = total + 1
    where dia = v_dia and chave = p_chave and total < p_limite
    returning total into v_total;
  return v_total is not null;
end $$;
comment on function public.usar_cota is 'Limite diário atômico: soma 1 em uso_diario se ainda couber no limite.';

-- Reserva a cidade para uma coleta nova, sem deixar duas coletas da mesma
-- cidade rodarem ao mesmo tempo. Coleta parada há mais de 8 min é liberada.
create or replace function public.reservar_coleta(p_cidade text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ok text;
begin
  insert into waze_cidades (cidade) values (p_cidade) on conflict (cidade) do nothing;
  update waze_cidades
     set coleta_run_id = 'reservando', coleta_iniciada_em = now(), atualizado_em = now()
   where cidade = p_cidade
     and (coleta_run_id is null or coleta_iniciada_em < now() - interval '8 minutes')
  returning cidade into v_ok;
  return v_ok is not null;
end $$;
comment on function public.reservar_coleta is 'Trava por cidade: só uma coleta do Waze por vez para a mesma cidade.';

-- Essas funções só podem ser chamadas pela chave de serviço (Edge Function).
revoke all on function public.usar_cota(text, integer) from public, anon, authenticated;
revoke all on function public.reservar_coleta(text) from public, anon, authenticated;
grant execute on function public.usar_cota(text, integer) to service_role;
grant execute on function public.reservar_coleta(text) to service_role;

-- ---------------------------------------------------------------------
-- 6) Limpeza automática (a cada hora, minuto 7)
-- ---------------------------------------------------------------------
create extension if not exists pg_cron;

create or replace function public.limpar_antigos()
returns void
language sql
security definer
set search_path = public
as $$
  delete from reports    where criado_em < now() - interval '48 hours';
  delete from uso_diario where dia < (now() at time zone 'America/Sao_Paulo')::date - 2;
  delete from geo_cache  where criado_em < now() - interval '30 days';
$$;
comment on function public.limpar_antigos is 'Apaga reports com mais de 48 h, contadores com mais de 2 dias e endereços em cache com mais de 30 dias.';
revoke all on function public.limpar_antigos() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'avisa-ai-limpeza';
select cron.schedule('avisa-ai-limpeza', '7 * * * *', 'select public.limpar_antigos()');
