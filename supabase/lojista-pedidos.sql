-- ============================================================================
--  LOJISTA VÊ SÓ OS PRÓPRIOS ITENS DO PEDIDO
--  Rode no Supabase (projeto > SQL Editor > New query > cole tudo > Run)
--  DEPOIS que a versão nova do site estiver no ar. Pode rodar de novo.
--
--  Antes: o lojista lia a linha inteira do pedido. Num pedido com produtos de
--  duas lojas, ele via também os itens, o total, o cupom e o pagamento da outra
--  loja (a tela escondia, mas os dados chegavam ao navegador).
--  Agora: o lojista não lê mais a tabela de pedidos. A área do lojista pede à
--  função abaixo, que devolve só os itens da loja dele e o que ele precisa para
--  separar e entregar (número, data, situação, nome, telefone e endereço).
-- ============================================================================

-- 1) Tira a leitura direta da tabela de pedidos pelo lojista.
drop policy if exists "lojista ve seus pedidos" on pedidos;

-- 2) Pedidos com produtos das lojas de quem está logado, só com os itens dessas
--    lojas. Roda com permissão do dono do banco, mas filtra pelo login.
drop function if exists pedidos_da_minha_loja();
drop type if exists pedido_do_lojista;
create type pedido_do_lojista as (id text, created_at timestamptz, data jsonb);

create function pedidos_da_minha_loja()
returns setof pedido_do_lojista
language sql
stable
security definer
set search_path = public
as $$
  with minhas as (
    select l.id::text as loja from lojas l where l.dono = auth.uid()
  )
  select
    p.id,
    p.created_at,
    jsonb_strip_nulls(jsonb_build_object(
      'id', p.id,
      'numero', coalesce(p.data->>'numero', p.numero),
      'data', p.data->'data',
      'status', coalesce(p.data->>'status', p.status),
      'pagamento', p.data->'pagamento',
      'pagamentoOnline', case when p.data ? 'pagamentoOnline'
        then jsonb_build_object('status', p.data->'pagamentoOnline'->'status') end,
      'entrega', p.data->'entrega',
      'freteServico', p.data->'freteServico',
      'endereco', p.data->'endereco',
      'cliente', jsonb_build_object(
        'nome', p.data->'cliente'->'nome',
        'telefone', p.data->'cliente'->'telefone'
      ),
      'itens', (
        select coalesce(jsonb_agg(i order by n), '[]'::jsonb)
        from jsonb_array_elements(coalesce(p.data->'itens', '[]'::jsonb)) with ordinality as x(i, n)
        where i->>'lojaId' in (select loja from minhas)
      )
    )) as data
  from pedidos p
  where exists (select 1 from minhas m where m.loja::uuid = any (p.lojas))
$$;

revoke all on function pedidos_da_minha_loja() from public, anon;
grant execute on function pedidos_da_minha_loja() to authenticated;
