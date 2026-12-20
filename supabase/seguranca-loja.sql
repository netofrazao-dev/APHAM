-- ============================================================================
--  SEGURANÇA DA LOJA E DO CONTATO (dez/2026)
--  Rode UMA VEZ no Supabase: projeto > SQL Editor > New query > cole tudo > Run.
--  Pode rodar de novo sem problema. Precisa do supabase/lojas-parceiras.sql já
--  rodado (usa a função is_admin()).
--
--  O que este script faz:
--  1. Visitantes deixam de gravar pedidos e mensagens direto no banco. Quem grava
--     agora é o servidor do site (/api/pedido e /api/mensagem), que refaz os
--     preços, limita as tentativas e manda o e-mail para a APHAM. Antes, com a
--     chave pública do site, dava para gravar um pedido falso já "pago".
--  2. Garante que só admins de verdade mexem no site pelo banco (troca qualquer
--     regra antiga "logado = admin" que tenha voltado, por exemplo por rodar o
--     schema.sql antigo de novo).
--  3. Cria índices para as consultas novas (pedidos e mensagens recentes).
--  4. (dez/2026, 2ª parte) Os cupons deixam de ser públicos: o site confere o código no
--     servidor (/api/pedido). Antes, qualquer visitante baixava a lista inteira,
--     inclusive os códigos feitos só para parceiros. Rode DEPOIS de publicar a
--     versão do site que confere o cupom no servidor.
--  No fim, mostra as regras que ainda dão poder a qualquer login: o resultado
--  tem que vir VAZIO ("No rows returned").
-- ============================================================================

-- 1) Sem gravação direta de visitantes ---------------------------------------
drop policy if exists "criar pedido"   on pedidos;
drop policy if exists "criar mensagem" on mensagens;

-- 2) Só admin (is_admin) mexe nas tabelas do site ------------------------------
drop policy if exists "admin produtos"   on produtos;
drop policy if exists "admin categorias" on categorias;
drop policy if exists "admin cupons"     on cupons;
drop policy if exists "admin novidades"  on novidades;
drop policy if exists "admin stories"    on stories;
drop policy if exists "admin lives"      on lives;
drop policy if exists "admin pedidos"    on pedidos;
drop policy if exists "admin mensagens"  on mensagens;
drop policy if exists "admin settings"   on settings;
create policy "admin produtos"   on produtos   for all using (is_admin()) with check (is_admin());
create policy "admin categorias" on categorias for all using (is_admin()) with check (is_admin());
create policy "admin cupons"     on cupons     for all using (is_admin()) with check (is_admin());
create policy "admin novidades"  on novidades  for all using (is_admin()) with check (is_admin());
create policy "admin stories"    on stories    for all using (is_admin()) with check (is_admin());
create policy "admin lives"      on lives      for all using (is_admin()) with check (is_admin());
create policy "admin pedidos"    on pedidos    for all using (is_admin()) with check (is_admin());
create policy "admin mensagens"  on mensagens  for all using (is_admin()) with check (is_admin());
create policy "admin settings"   on settings   for all using (is_admin()) with check (is_admin());

-- 3) Índices -----------------------------------------------------------------
create index if not exists pedidos_criado   on pedidos   (created_at);
create index if not exists mensagens_criado on mensagens (created_at);

-- 4) Cupons sem leitura pública ---------------------------------------------
drop policy if exists "ler cupons" on cupons;

-- Conferência: tem que voltar VAZIO.
select tablename, policyname, cmd, qual, with_check
  from pg_policies
 where schemaname = 'public'
   and (qual ilike '%authenticated%' or with_check ilike '%authenticated%');
