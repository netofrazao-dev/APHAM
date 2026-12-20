import crypto from 'node:crypto'
import { supabaseOk, lerPedido } from './_lib/supabase.js'
import { mpOk, criarOrder, lerOrder, normalizarOrder } from './_lib/mercadopago.js'
import { aplicarPagamento, resumoPublico } from './_lib/pedido.js'

const reais = (v) => Number(v).toFixed(2)
const FINAIS = ['aprovado', 'recusado', 'cancelado', 'estornado']

// Chave de idempotência fixa: o mesmo envio repetido (clique duplo, internet que
// caiu e o cliente tentou de novo com o mesmo cartão) não cobra duas vezes.
// Cartão: pedido + token do cartão (cada token só vale para uma cobrança).
// Pix: pedido + janela de 2 minutos (dois cliques seguidos geram o mesmo Pix).
function chavePagamento(pedidoId, pix, token) {
  if (pix) return `loja-${pedidoId}-pix-${Math.floor(Date.now() / 120e3)}`
  if (!token) return undefined
  return `loja-${pedidoId}-${crypto.createHash('sha256').update(String(token)).digest('hex').slice(0, 16)}`
}

// A tentativa anterior (que ainda não terminou), conferida direto no Mercado Pago.
async function tentativaAnterior(row) {
  const pg = row.data.pagamentoOnline
  if (!pg?.id || FINAIS.includes(pg.status)) return null
  try {
    const mp = normalizarOrder(await lerOrder(pg.id))
    return { mp, row: await aplicarPagamento(row, mp) }
  } catch (e) {
    console.error('pagar: conferir tentativa anterior', pg.id, e.status || e)
    return null
  }
}

// Paga um pedido já criado em /api/pedido, com os dados do formulário do
// Mercado Pago (Payment Brick), pela API de Orders. O valor cobrado é sempre o
// total salvo no banco.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, erro: 'Método não permitido' })
  if (!supabaseOk() || !mpOk()) return res.status(503).json({ ok: false, erro: 'Pagamento online ainda não configurado.' })
  const { pedidoId, numero, formData = {}, tipo } = req.body || {}
  try {
    const row = pedidoId && (await lerPedido(pedidoId))
    if (!row || row.numero !== numero) return res.status(404).json({ ok: false, erro: 'Pedido não encontrado.' })
    const p = row.data
    if (p.pagamentoOnline?.status === 'aprovado') return res.status(200).json({ ok: true, ...resumoPublico(row) })
    if (row.status === 'cancelado') return res.status(400).json({ ok: false, erro: 'Este pedido foi cancelado.' })

    const pix = formData.payment_method_id === 'pix'
    // Pedido com o desconto do Pix: o valor só vale pagando com Pix.
    if (p.forma === 'pix' && !pix) {
      return res.status(400).json({ ok: false, erro: 'Este pedido tem o desconto do Pix. Pague com Pix ou volte e escolha cartão.' })
    }
    // Antes de cobrar de novo: a tentativa anterior pode ter sido aprovada sem o
    // aviso ter chegado. E um Pix ainda em aberto é reaproveitado (o mesmo QR
    // Code), para o cliente não acabar pagando dois.
    const ant = await tentativaAnterior(row)
    if (ant) {
      if (ant.row.data.pagamentoOnline?.status === 'aprovado') return res.status(200).json({ ok: true, ...resumoPublico(ant.row) })
      const expira = Date.parse(ant.mp.pix?.expira || '') || 0
      if (pix && ant.mp.status === 'aguardando' && ant.mp.pix && (!expira || expira - Date.now() > 3 * 60e3)) {
        return res.status(200).json({ ok: true, ...resumoPublico(ant.row), statusDetalhe: ant.mp.detalhe, pix: ant.mp.pix })
      }
    }
    const [nome, ...sobrenome] = p.cliente.nome.split(' ')
    const identificacao = formData.payer?.identification
    const corpo = {
      type: 'online',
      processing_mode: 'automatic',
      total_amount: reais(p.total),
      external_reference: row.id,
      description: `Pedido ${p.numero} — Loja APHAM`,
      payer: {
        email: formData.payer?.email || p.cliente.email,
        first_name: nome,
        ...(sobrenome.length ? { last_name: sobrenome.join(' ') } : {}),
        ...(identificacao?.number ? { identification: { type: identificacao.type, number: String(identificacao.number) } } : {}),
      },
      items: [
        ...p.itens.map((i) => ({ title: i.nome, unit_price: reais(i.preco), quantity: i.qtd, external_code: String(i.id) })),
        ...(p.frete > 0
          ? [{ title: p.freteServico ? `Frete — ${p.freteServico}` : 'Entrega', unit_price: reais(p.frete), quantity: 1, external_code: 'frete' }]
          : []),
      ],
      transactions: {
        payments: [
          {
            amount: reais(p.total),
            ...(pix ? { expiration_time: 'PT30M' } : {}),
            payment_method: pix
              ? { id: 'pix', type: 'bank_transfer' }
              : {
                  id: formData.payment_method_id,
                  type: tipo === 'debit_card' ? 'debit_card' : 'credit_card',
                  token: formData.token,
                  installments: Number(formData.installments) || 1,
                  statement_descriptor: 'APHAM',
                },
          },
        ],
      },
    }
    const order = await criarOrder(corpo, chavePagamento(row.id, pix, formData.token))
    const mp = normalizarOrder(order)
    const atual = await aplicarPagamento(ant?.row || row, mp, { nova: true })
    return res.status(200).json({ ok: true, ...resumoPublico(atual), statusDetalhe: mp.detalhe, pix: pix ? mp.pix : null })
  } catch (e) {
    console.error('pagar', e.status, JSON.stringify(e.detalhe || String(e)))
    const msg =
      e.status && e.status < 500
        ? 'O Mercado Pago não aceitou os dados do pagamento. Confira e tente de novo.'
        : 'Não foi possível processar o pagamento agora. Tente de novo.'
    return res.status(e.status && e.status < 500 ? 400 : 502).json({ ok: false, erro: msg })
  }
}
