import { STATUS_PAGOS } from './lojas'

// ============================================================================
//  Estoque dos pedidos fechados fora do pagamento online (Pix pelo WhatsApp).
//  No pagamento online quem baixa o estoque é o servidor, na aprovação. Nos
//  outros, baixa quando o admin confirma o pedido no painel (o navegador do
//  cliente não pode mexer nos produtos do banco). Ao cancelar, o admin escolhe
//  se os itens voltam ao estoque.
// ============================================================================

// Os itens do pedido estão fora do estoque (baixados e não devolvidos)?
export const itensForaDoEstoque = (o) => !!o?.estoqueBaixado && !o?.estoqueDevolvido

// Aplica a mudança do painel no pedido e diz o que fazer com o estoque:
// sinal -1 = baixar, +1 = devolver, 0 = nada. Função pura: roda de novo em cima
// da versão mais nova do banco (dois admins confirmando ao mesmo tempo baixam
// uma vez só, porque a marca estoqueBaixado vai na mesma gravação do pedido).
export function mudancaNoPedido(atual, patch, { devolverEstoque = false } = {}) {
  const novo = { ...atual, ...patch }
  const fora = itensForaDoEstoque(atual)
  const confirmou = !STATUS_PAGOS.includes(atual.status) && STATUS_PAGOS.includes(novo.status)
  // Online: o servidor já baixou na aprovação; só baixa de novo se o admin
  // tinha devolvido os itens ao cancelar.
  if (confirmou && !fora && (atual.pagamento !== 'online' || atual.estoqueDevolvido)) {
    const { estoqueDevolvido: _d, ...resto } = novo
    return { pedido: { ...resto, estoqueBaixado: true }, sinal: -1 }
  }
  if (fora && devolverEstoque && novo.status === 'cancelado' && atual.status !== 'cancelado') {
    return { pedido: { ...novo, estoqueDevolvido: true }, sinal: 1 }
  }
  return { pedido: novo, sinal: 0 }
}

// Quantidade de cada produto no pedido ({ idDoProduto: qtd }).
export function qtdPorProduto(itens) {
  const qtd = {}
  for (const i of itens || []) if (i?.id) qtd[i.id] = (qtd[i.id] || 0) + (Number(i.qtd) || 0)
  return qtd
}

// O produto com o estoque mexido, ou null (sem controle de estoque / fora do pedido).
export function produtoComEstoque(p, qtd, sinal) {
  const q = qtd[p?.id]
  if (!q || p.estoque == null || p.estoque === '') return null
  return { ...p, estoque: Math.max(0, (Number(p.estoque) || 0) + sinal * q) }
}
