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
