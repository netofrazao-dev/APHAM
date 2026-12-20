-- ============================================================================
--  MIGRAÇÃO — tabela "lives" (Lives APHAM)
--  ANTIGO: não precisa mais ser rodado, porque o supabase/lojas-parceiras.sql
--  já cria esta tabela com as permissões certas. Se rodar mesmo assim, não faz
--  mal (pode rodar de novo), mas precisa da função is_admin(), que vem do
--  supabase/schema.sql ou do supabase/lojas-parceiras.sql.
-- ============================================================================

create table if not exists lives (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);

alter table lives enable row level security;

-- Leitura pública (qualquer visitante vê os jogos no site).
drop policy if exists "ler lives" on lives;
create policy "ler lives" on lives for select using (true);

-- Só admin (lista de admins, não qualquer login) adiciona/edita/remove.
drop policy if exists "admin lives" on lives;
create policy "admin lives" on lives for all using (is_admin()) with check (is_admin());
