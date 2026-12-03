import { supabaseOk, lerPedido } from './_lib/supabase.js'
import {
  mpOk,
  lerOrder,
  normalizarOrder,
  assinaturaValida,
  lerAssinatura,
  normalizarAssinatura,
  lerCobrancaAssinatura,
  normalizarCobranca,
} from './_lib/mercadopago.js'
import { aplicarPagamento } from './_lib/pedido.js'
import { ehDoacao, lerDoacao, acharPorMp, atualizar, patchAssinatura, patchCobranca, mudancaCobranca, aplicarOrder, enviarEmail, avisarApham, emails, brl, hojeBelem } from './_lib/doacao.js'

// ============================================================================
//  Aviso automático do Mercado Pago (webhook). Configure no painel do Mercado
//  Pago: Suas integrações > aplicação > Webhooks > URL
//  https://www.handebolmarajo.org/api/mp-webhook, eventos "Order" (loja,
//  doação única e Pix mensal) e "Planos e assinaturas" (doação mensal no cartão).
//
//  O status nunca vem do aviso: o servidor sempre consulta a API. Responder 500
//  faz o Mercado Pago tentar de novo mais tarde (usado quando o aviso chega
//  antes de a doação existir no banco, ou quando algo falha no meio).
// ============================================================================

const TIPOS = ['order', 'subscription_preapproval', 'subscription_authorized_payment', 'preapproval', 'authorized_payment']
class TentarDeNovo extends Error {}

// Doação mensal (cartão) pela assinatura: pelo id no Mercado Pago ou pela referência.
async function doacaoDaAssinatura(mpId, referencia) {
  return (await acharPorMp(mpId)) || (ehDoacao(referencia) ? await lerDoacao(referencia) : null)
}

async function avisoOrder(id) {
  const mp = normalizarOrder(await lerOrder(id))
  if (ehDoacao(mp.referencia)) {
    const row = await lerDoacao(mp.referencia)
    if (!row) throw new TentarDeNovo(`doação ${mp.referencia} ainda não existe`)
    await aplicarOrder(row, mp)
    return
  }
  const row = mp.referencia && (await lerPedido(mp.referencia))
  if (row) await aplicarPagamento(row, mp)
}

async function avisoAssinatura(id) {
  const a = normalizarAssinatura(await lerAssinatura(id))
  const row = await doacaoDaAssinatura(a.mpId, a.referencia)
  if (!row) {
    if (ehDoacao(a.referencia)) throw new TentarDeNovo(`assinatura ${a.mpId} sem doação ainda`)
    return
  }
  const { row: atual, antes } = await atualizar(row, patchAssinatura(row, a))
  // Cancelada fora do site (no app do Mercado Pago, por exemplo): avisa a APHAM.
  if (atual.data.status === 'cancelada' && antes?.status !== 'cancelada') {
    await avisarApham(`Padrinho cancelou: ${atual.data.nome}`, `A doação mensal de ${atual.data.nome} (${brl(atual.data.valor)}) foi cancelada no Mercado Pago.\nWhatsApp: ${atual.data.telefone}`)
  }
}

async function avisoCobranca(id) {
  const c = normalizarCobranca(await lerCobrancaAssinatura(id))
  if (!c.assinatura) return
  let row = await acharPorMp(c.assinatura)
  let completar = {}
  if (!row) {
    // A doação ainda não tinha o id da assinatura gravado: acha pela referência
    // e já completa com os dados da assinatura.
    const a = normalizarAssinatura(await lerAssinatura(c.assinatura))
    row = await doacaoDaAssinatura(a.mpId, a.referencia)
    if (!row) {
      if (ehDoacao(a.referencia)) throw new TentarDeNovo(`cobrança ${c.id} sem doação ainda`)
      return
    }
    completar = patchAssinatura(row, a)
    delete completar.status
  }
  const { row: atual, antes } = await atualizar(row, { ...completar, ...patchCobranca(row, c) })
  const { aprovadoAgora, recusadoAgora } = mudancaCobranca(antes, atual.data, c.id)
  const d = atual.data
  if (recusadoAgora) {
    const enviado = await enviarEmail({ para: d.email, ...emails.recusado(d) })
    await atualizar(atual, { lembretes: { ...(d.lembretes || {}), atraso: [...(d.lembretes?.atraso || []), hojeBelem()], ultimoEmailOk: enviado } })
    await avisarApham(`Cobrança recusada: ${d.nome} — ${brl(c.valor)}`, `O cartão de ${d.nome} recusou a doação mensal de ${brl(c.valor)}.\nWhatsApp: ${d.telefone}\nVeja em Admin → Apadrinhamento.`)
  }
  if (aprovadoAgora && (d.pagamentos || []).filter((p) => p.status === 'aprovado').length === 1) {
    await avisarApham(`1ª doação do padrinho ${d.nome} aprovada — ${brl(c.valor)}`, `A primeira cobrança de ${d.nome} foi aprovada.`)
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  const q = req.query || {}
  const corpo = req.body && typeof req.body === 'object' ? req.body : {}
  const tipo = String(q.type || q.topic || corpo.type || corpo.topic || '')
  const dataId = q['data.id'] || corpo.data?.id || q.id
  if (!TIPOS.includes(tipo) || !dataId) return res.status(200).json({ ok: true, ignorado: true })
  if (!assinaturaValida(req, String(dataId))) return res.status(401).json({ ok: false })
  if (!supabaseOk() || !mpOk()) return res.status(200).json({ ok: false, motivo: 'não configurado' })
  try {
    if (tipo === 'order') await avisoOrder(dataId)
    else if (tipo === 'subscription_preapproval' || tipo === 'preapproval') await avisoAssinatura(dataId)
    else await avisoCobranca(dataId)
    return res.status(200).json({ ok: true })
  } catch (e) {
    // Recurso que não existe (ex.: botão "Simular" do painel do Mercado Pago): só confirma o recebimento.
    if (e.status === 404) return res.status(200).json({ ok: true, ignorado: 'não encontrado' })
    console.error('mp-webhook', tipo, dataId, e instanceof TentarDeNovo ? e.message : e)
    return res.status(500).json({ ok: false })
  }
}
