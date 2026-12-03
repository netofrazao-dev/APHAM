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
import { ehDoacao, lerDoacao, acharPorMp, salvarDoacao, patchAssinatura, patchCobranca, enviarEmail, avisarApham, emails, brl, aplicarOrderDoacao } from './_lib/doacao.js'

// Aviso automático do Mercado Pago (webhook). Configure no painel do Mercado Pago:
// Suas integrações > aplicação > Webhooks > URL https://www.handebolmarajo.org/api/mp-webhook,
// eventos "Order" (loja e doações avulsas) e "Planos e assinaturas" (doação mensal).
// O status nunca vem do aviso: o servidor sempre consulta direto na API.
const TIPOS = ['order', 'subscription_preapproval', 'subscription_authorized_payment', 'preapproval', 'authorized_payment']

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  const q = req.query || {}
  const corpo = req.body || {}
  const tipo = q.type || q.topic || corpo.type || corpo.topic
  const dataId = q['data.id'] || corpo.data?.id || q.id
  if (!TIPOS.includes(tipo) || !dataId) return res.status(200).json({ ok: true, ignorado: true })
  if (!assinaturaValida(req, String(dataId))) return res.status(401).json({ ok: false })
  if (!supabaseOk() || !mpOk()) return res.status(200).json({ ok: false, motivo: 'não configurado' })
  try {
    if (tipo === 'order') {
      const mp = normalizarOrder(await lerOrder(dataId))
      if (ehDoacao(mp.referencia)) {
        const row = await lerDoacao(mp.referencia)
        if (row) await aplicarOrderDoacao(row, mp)
      } else {
        const row = mp.referencia && (await lerPedido(mp.referencia))
        if (row) await aplicarPagamento(row, mp)
      }
      return res.status(200).json({ ok: true })
    }

    // Doação mensal: a assinatura mudou (ativada, cancelada, pausada…).
    if (tipo === 'subscription_preapproval' || tipo === 'preapproval') {
      const a = normalizarAssinatura(await lerAssinatura(dataId))
      const row = (await acharPorMp(a.mpId)) || (ehDoacao(a.referencia) && (await lerDoacao(a.referencia)))
      if (row) await salvarDoacao(row, { mpId: a.mpId, ...patchAssinatura(row, a) })
      return res.status(200).json({ ok: true })
    }

    // Doação mensal: uma cobrança do mês foi aprovada ou recusada.
    const c = normalizarCobranca(await lerCobrancaAssinatura(dataId))
    const row = c.assinatura && (await acharPorMp(c.assinatura))
    if (row) {
      const { patch, aprovadoAgora, recusadoAgora } = patchCobranca(row, c)
      const atual = await salvarDoacao(row, patch)
      const d = atual.data
      if (recusadoAgora) {
        const enviado = await enviarEmail({ para: d.email, ...emails.recusado(d) })
        await salvarDoacao(atual, { lembretes: { ...(d.lembretes || {}), atraso: [...(d.lembretes?.atraso || []), new Date().toISOString().slice(0, 10)], ultimoEmailOk: enviado } })
        await avisarApham(`Cobrança recusada: ${d.nome} — ${brl(c.valor)}`, `O cartão de ${d.nome} recusou a doação mensal de ${brl(c.valor)}.\nWhatsApp: ${d.telefone}\nVeja em Admin → Apadrinhamento.`)
      }
      if (aprovadoAgora && (d.pagamentos || []).filter((p) => p.status === 'aprovado').length === 1) {
        await avisarApham(`1ª doação do padrinho ${d.nome} aprovada — ${brl(c.valor)}`, `A primeira cobrança de ${d.nome} foi aprovada.`)
      }
    }
    return res.status(200).json({ ok: true })
  } catch (e) {
    // Recurso que não existe (ex.: botão "Simular" do painel do Mercado Pago): só confirma o recebimento.
    if (e.status === 404) return res.status(200).json({ ok: true, ignorado: 'não encontrado' })
    console.error('mp-webhook', tipo, e)
    // 500 faz o Mercado Pago tentar de novo mais tarde.
    return res.status(500).json({ ok: false })
  }
}
