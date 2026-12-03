import { supabaseOk, sb } from './_lib/supabase.js'
import { mpOk, lerAssinatura, normalizarAssinatura } from './_lib/mercadopago.js'
import { listarDoacoes, salvarDoacao, patchAssinatura, enviarEmail, emails, hojeBelem } from './_lib/doacao.js'

// ============================================================================
//  Lembretes da doação mensal. A Vercel chama todo dia (vercel.json → crons).
//  Para cada padrinho ativo:
//   1. confere a assinatura no Mercado Pago (status e data da próxima cobrança);
//   2. faltando até 3 dias para a cobrança, manda um lembrete (uma vez por mês);
//   3. com o cartão recusado, manda até 3 avisos para trocar o cartão, com pelo
//      menos 3 dias entre eles (o primeiro sai na hora, pelo webhook).
//  Desligue em Admin → Apadrinhamento (lembretes por e-mail).
//  Se a variável CRON_SECRET existir na Vercel, só a própria Vercel consegue chamar.
// ============================================================================

const DIAS_ANTES = 3
const MAX_AVISOS_ATRASO = 3
const dias = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 86400e3)

export default async function handler(req, res) {
  const segredo = process.env.CRON_SECRET
  if (segredo && req.headers?.authorization !== `Bearer ${segredo}`) return res.status(401).json({ ok: false })
  if (!supabaseOk()) return res.status(200).json({ ok: false, motivo: 'sem supabase' })

  const [cfg] = (await sb('settings?select=data&id=eq.1')) || []
  const ligado = cfg?.data?.lembretesDoacao !== false
  const hoje = hojeBelem()
  const resumo = { conferidos: 0, lembretes: 0, avisosAtraso: 0, erros: 0 }

  const rows = (await listarDoacoes()).filter((r) => r.data.tipo === 'mensal' && ['ativa', 'atrasada', 'pendente'].includes(r.data.status))
  for (let row of rows) {
    try {
      if (mpOk() && row.data.mpId) {
        row = await salvarDoacao(row, patchAssinatura(row, normalizarAssinatura(await lerAssinatura(row.data.mpId))))
        resumo.conferidos++
      }
      const d = row.data
      if (!ligado || d.status === 'cancelada' || d.status === 'pausada') continue
      const lembretes = { ...(d.lembretes || {}) }
      let mudou = false

      // Lembrete antes da cobrança (ex.: "dia 10 será cobrado R$ 30").
      const proxima = String(d.proximaCobranca || '').slice(0, 10)
      if (d.status === 'ativa' && proxima) {
        const faltam = dias(hoje, proxima)
        if (faltam >= 0 && faltam <= DIAS_ANTES && lembretes.proxima !== proxima) {
          await enviarEmail({ para: d.email, ...emails.lembrete(d) })
          lembretes.proxima = proxima
          mudou = true
          resumo.lembretes++
        }
      }

      // Cartão recusado: novos avisos espaçados.
      if (d.status === 'atrasada') {
        const enviados = lembretes.atraso || []
        const ultimo = enviados[enviados.length - 1]
        if (enviados.length < MAX_AVISOS_ATRASO && (!ultimo || dias(ultimo, hoje) >= 3)) {
          await enviarEmail({ para: d.email, ...emails.recusado(d) })
          lembretes.atraso = [...enviados, hoje]
          mudou = true
          resumo.avisosAtraso++
        }
      }
      if (mudou) await salvarDoacao(row, { lembretes })
    } catch (e) {
      resumo.erros++
      console.error('lembretes', row.id, e.status || e)
    }
  }
  return res.status(200).json({ ok: true, hoje, ...resumo })
}
