-- ============================================================================
--  DOAÇÕES ONLINE: "Apadrinhe um aluno-atleta" (mensal, cartão) e doação avulsa
--  (Pix ou cartão), pelo Mercado Pago.
--  Rode UMA VEZ no Supabase: projeto > SQL Editor > New query > cole tudo > Run.
--  Pode rodar de novo sem problema (o script não duplica nada).
--  Precisa do supabase/lojas-parceiras.sql já rodado (usa a função is_admin()).
--
--  Quem grava é o servidor (Vercel, com a chave service_role). O site público não
--  lê esta tabela: o contador de padrinhos vem de /api/doacao. Só o admin vê os
--  dados (nome, e-mail e telefone dos doadores).
-- ============================================================================

create table if not exists doacoes_online (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table doacoes_online enable row level security;

drop policy if exists "admin doacoes_online" on doacoes_online;
create policy "admin doacoes_online" on doacoes_online for all using (is_admin()) with check (is_admin());

-- Busca rápida pela assinatura do Mercado Pago (avisos automáticos).
create index if not exists doacoes_online_mp on doacoes_online ((data->>'mpId'));
create index if not exists doacoes_online_criado on doacoes_online (created_at);

-- Grava só os campos alterados (jsonb ||) com a linha travada, para o aviso do
-- Mercado Pago e o lembrete diário não apagarem a mudança um do outro. Devolve
-- como estava antes e como ficou (o servidor usa para não mandar e-mail duas vezes).
-- Só o servidor (service_role) pode chamar.
create or replace function doacao_merge(p_id text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  antes jsonb;
  depois jsonb;
begin
  select data into antes from doacoes_online where id = p_id for update;
  if not found then
    return null;
  end if;
  update doacoes_online
     set data = antes || p_patch || jsonb_build_object('atualizadoEm', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
   where id = p_id
  returning data into depois;
  return jsonb_build_object('antes', antes, 'depois', depois);
end
$$;
revoke all on function doacao_merge(text, jsonb) from public, anon, authenticated;
grant execute on function doacao_merge(text, jsonb) to service_role;

-- ============================================================================
--  ALUNOS ATLETAS da campanha (lista pública em /doe, para o padrinho escolher).
--  O admin cadastra em Admin → Alunos atletas. Tudo nesta tabela é PÚBLICO:
--  use só o primeiro nome (ou apelido), idade e categoria. Foto só com
--  autorização assinada pelos pais/responsáveis (ECA/LGPD).
--  Quem já foi apadrinhado vem de /api/doacao (sem dados do padrinho).
-- ============================================================================
create table if not exists alunos_atletas (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table alunos_atletas enable row level security;
drop policy if exists "ler alunos_atletas" on alunos_atletas;
create policy "ler alunos_atletas" on alunos_atletas for select using (true);
drop policy if exists "admin alunos_atletas" on alunos_atletas;
create policy "admin alunos_atletas" on alunos_atletas for all using (is_admin()) with check (is_admin());
