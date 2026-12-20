-- ============================================================================
--  BANCO DE DADOS DA APHAM (Supabase / PostgreSQL)
--  Cole e rode tudo isto no Supabase: projeto > SQL Editor > New query > Run.
--  Cada tabela guarda o objeto completo em `data` (jsonb), espelhando o que
--  o site já usa hoje no navegador — assim a migração dos dados é direta.
-- ============================================================================

-- Produtos ------------------------------------------------------------------
create table if not exists produtos (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Categorias ----------------------------------------------------------------
create table if not exists categorias (
  id text primary key,
  data jsonb not null
);

-- Cupons --------------------------------------------------------------------
create table if not exists cupons (
  id text primary key,
  data jsonb not null
);

-- Novidades (posts) ---------------------------------------------------------
create table if not exists novidades (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);

-- Stories -------------------------------------------------------------------
create table if not exists stories (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);

-- Lives APHAM (jogos transmitidos no YouTube) -------------------------------
create table if not exists lives (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);

-- Pedidos -------------------------------------------------------------------
create table if not exists pedidos (
  id text primary key,
  numero text,
  status text not null default 'recebido',
  data jsonb not null,
  created_at timestamptz not null default now()
);

-- Mensagens de contato ------------------------------------------------------
create table if not exists mensagens (
  id text primary key,
  lida boolean not null default false,
  data jsonb not null,
  created_at timestamptz not null default now()
);

-- Configurações (linha única) ----------------------------------------------
create table if not exists settings (
  id int primary key default 1,
  data jsonb not null,
  constraint settings_single_row check (id = 1)
);

-- ============================================================================
--  SEGURANÇA (Row Level Security)
--  - Qualquer visitante pode LER produtos, categorias, novidades, stories,
--    lives e configurações (vitrine pública). Os cupons não: o site confere o
--    código no servidor (/api/pedido), para os códigos dos parceiros não vazarem.
--  - Pedidos e mensagens dos visitantes são gravados pelo servidor do site
--    (/api/pedido e /api/mensagem, com a chave service_role), nunca direto.
--  - Só quem está na lista de ADMINS mexe no resto. Atenção: "estar logado"
--    não basta, porque qualquer pessoa pode criar conta de lojista.
--  Pode rodar de novo sem problema.
-- ============================================================================
alter table produtos   enable row level security;
alter table categorias enable row level security;
alter table cupons     enable row level security;
alter table novidades  enable row level security;
alter table stories    enable row level security;
alter table lives      enable row level security;
alter table pedidos    enable row level security;
alter table mensagens  enable row level security;
alter table settings   enable row level security;

-- Lista de admins (quem pode mexer no site pelo painel).
create table if not exists admins (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table admins enable row level security;
drop policy if exists "ver o proprio admin" on admins;
create policy "ver o proprio admin" on admins for select using (user_id = auth.uid());

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid())
$$;
grant execute on function is_admin() to anon, authenticated;

-- Leitura pública
drop policy if exists "ler produtos"   on produtos;   create policy "ler produtos"   on produtos   for select using (true);
drop policy if exists "ler categorias" on categorias; create policy "ler categorias" on categorias for select using (true);
drop policy if exists "ler novidades"  on novidades;  create policy "ler novidades"  on novidades  for select using (true);
drop policy if exists "ler stories"    on stories;    create policy "ler stories"    on stories    for select using (true);
drop policy if exists "ler settings"   on settings;   create policy "ler settings"   on settings   for select using (true);
drop policy if exists "ler cupons"     on cupons;     -- cupons: só o admin lê
drop policy if exists "ler lives"      on lives;      create policy "ler lives"      on lives      for select using (true);

-- Visitante NÃO grava direto (o servidor grava pedidos e mensagens).
drop policy if exists "criar pedido"   on pedidos;
drop policy if exists "criar mensagem" on mensagens;

-- Admin (da lista acima) faz tudo
drop policy if exists "admin produtos"   on produtos;   create policy "admin produtos"   on produtos   for all using (is_admin()) with check (is_admin());
drop policy if exists "admin categorias" on categorias; create policy "admin categorias" on categorias for all using (is_admin()) with check (is_admin());
drop policy if exists "admin cupons"     on cupons;     create policy "admin cupons"     on cupons     for all using (is_admin()) with check (is_admin());
drop policy if exists "admin novidades"  on novidades;  create policy "admin novidades"  on novidades  for all using (is_admin()) with check (is_admin());
drop policy if exists "admin stories"    on stories;    create policy "admin stories"    on stories    for all using (is_admin()) with check (is_admin());
drop policy if exists "admin lives"      on lives;      create policy "admin lives"      on lives      for all using (is_admin()) with check (is_admin());
drop policy if exists "admin pedidos"    on pedidos;    create policy "admin pedidos"    on pedidos    for all using (is_admin()) with check (is_admin());
drop policy if exists "admin mensagens"  on mensagens;  create policy "admin mensagens"  on mensagens  for all using (is_admin()) with check (is_admin());
drop policy if exists "admin settings"   on settings;   create policy "admin settings"   on settings   for all using (is_admin()) with check (is_admin());

-- Pronto. Depois disto, crie o usuário admin em Authentication > Users e
-- coloque-o na lista de admins (troque o e-mail):
--   insert into admins (user_id) select id from auth.users where email = 'email@exemplo.com';
-- Em seguida rode supabase/lojas-parceiras.sql, supabase/doacoes.sql,
-- supabase/apadrinhamento.sql e supabase/seguranca-loja.sql.
