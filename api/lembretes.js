import { supabaseOk, sb } from './_lib/supabase.js'
import { mpOk, lerAssinatura, normalizarAssinatura } from './_lib/mercadopago.js'
import { listarDoacoes, atualizar, patchAssinatura, enviarEmail, emails, hojeBelem, diasEntre } from './_lib/doacao.js'

// ============================================================================
//  Rotina diária da doação mensal (vercel.json → crons, 9h de Belém).
//
//  Cartão (assinatura do Mercado Pago, que cobra sozinho):
//   - confere a assinatura quando está perto da cobrança, em atraso ou há mais
//     de 7 dias sem conferir (status e data da próxima cobrança);
//   - lembrete 3 dias antes da cobrança;
//   - cartão recusado: até 3 avisos para trocar o cartão, a cada 3 dias
//     (o primeiro sai na hora, pelo webhook).
//  Pix ou boleto mensal (campanha; o site controla os vencimentos de jan a nov):
//   - lembrete 3 dias antes e no dia do vencimento, com o link do Pix/boleto;
//   - vencido: marca "em atraso" e manda até 3 avisos, a cada 3 dias;
//   - adesão que nunca pagou a 1ª parcela: cancelada depois de 7 dias (o aluno
//     volta para a lista). Vale também para cartão parcelado nunca aprovado.
//
//  Desliga os e-mails em Admin → Apadrinhamento. Com a variável CRON_SECRET na
//  Vercel, só a própria Vercel consegue chamar.
// ============================================================================

const DIAS_ANTES = 3
const MAX_AVISOS = 3
const INTERVALO_AVISOS = 3
const DIAS_CONFERIR = 7
const CONCORRENCIA = 6

async function emLotes(itens, fn) {
  const fila = [...itens]
  const trabalhadores = Array.from({ length: Math.min(CONCORRENCIA, fila.length) }, async () => {
    while (fila.length) await fn(fila.shift())
  })
  await Promise.all(trabalhadores)
}

// Precisa mandar mais um aviso de atraso hoje?
function avisoDeAtrasoHoje(lembretes, hoje) {
  const enviados = lembretes.atraso || []
  const ultimo = enviados[enviados.length - 1]
  return enviados.length < MAX_AVISOS && (!ultimo || diasEntre(ultimo, hoje) >= INTERVALO_AVISOS)
}

async function rotinaCartao(row, ctx) {
  let d = row.data
  const proxima = String(d.proximaCobranca || '').slice(0, 10)
  const perto = proxima && diasEntre(ctx.hoje, proxima) <= DIAS_ANTES + 1
  const velho = !d.sincronizadoEm || diasEntre(d.sincronizadoEm, ctx.hoje) >= DIAS_CONFERIR
  if (mpOk() && d.mpId && (perto || velho || d.status !== 'ativa')) {
    ;({ row } = await atualizar(row, patchAssinatura(row, normalizarAssinatura(await lerAssinatura(d.mpId)))))
    d = row.data
    ctx.resumo.conferidos++
  }
  if (!ctx.emailsLigados || !['ativa', 'atrasada'].includes(d.status)) return
  const lembretes = { ...(d.lembretes || {}) }
  let mudou = false
  const prox = String(d.proximaCobranca || '').slice(0, 10)
  if (d.status === 'ativa' && prox) {
    const faltam = diasEntre(ctx.hoje, prox)
    if (faltam >= 0 && faltam <= DIAS_ANTES && lembretes.proxima !== prox) {
      await enviarEmail({ para: d.email, ...emails.lembrete(d) })
      lembretes.proxima = prox
      mudou = true
      ctx.resumo.lembretes++
    }
  }
  if (d.status === 'atrasada' && avisoDeAtrasoHoje(lembretes, ctx.hoje)) {
    await enviarEmail({ para: d.email, ...emails.recusado(d) })
    lembretes.atraso = [...(lembretes.atraso || []), ctx.hoje]
    mudou = true
    ctx.resumo.avisosAtraso++
  }
  if (mudou) await atualizar(row, { lembretes })
}

// Adesão que nunca pagou a 1ª parcela: libera o aluno depois de 7 dias.
async function abandonada(row, ctx) {
  const d = row.data
  const pagou = (d.pagamentos || []).some((p) => p.status === 'aprovado')
  if (d.status !== 'pendente' || pagou) return false
  if (diasEntre(String(d.criadoEm).slice(0, 10), ctx.hoje) >= 7) {
    await atualizar(row, { status: 'cancelada', canceladoEm: new Date().toISOString(), canceladoPor: 'sistema', motivoCancelamento: 'A primeira parcela não foi paga.', cobrancaAberta: null })
    ctx.resumo.abandonados++
  }
  return true
}

async function rotinaManual(row, ctx) {
  const d = row.data
  const venc = String(d.proximaCobranca || '').slice(0, 10)
  if (await abandonada(row, ctx)) return
  if (!venc || !['ativa', 'atrasada'].includes(d.status)) return
  const faltam = diasEntre(ctx.hoje, venc)
  const patch = {}
  const lembretes = { ...(d.lembretes || {}) }
  if (faltam < 0 && d.status === 'ativa') patch.status = 'atrasada'
  if (ctx.emailsLigados) {
    if (faltam > 0 && faltam <= DIAS_ANTES && lembretes.proxima !== venc) {
      await enviarEmail({ para: d.email, ...emails.lembrete(d) })
      lembretes.proxima = venc
      ctx.resumo.lembretes++
    } else if (faltam === 0 && lembretes.hoje !== venc) {
      await enviarEmail({ para: d.email, ...emails.venceHoje(d) })
      lembretes.hoje = venc
      ctx.resumo.lembretes++
    } else if (faltam < 0 && avisoDeAtrasoHoje(lembretes, ctx.hoje)) {
      await enviarEmail({ para: d.email, ...emails.recusado({ ...d, ...patch }) })
      lembretes.atraso = [...(lembretes.atraso || []), ctx.hoje]
      ctx.resumo.avisosAtraso++
    }
  }
  if (JSON.stringify(lembretes) !== JSON.stringify(d.lembretes || {})) patch.lembretes = lembretes
  if (Object.keys(patch).length) await atualizar(row, patch)
}

export default async function handler(req, res) {
  const segredo = process.env.CRON_SECRET
  if (segredo && req.headers?.authorization !== `Bearer ${segredo}`) return res.status(401).json({ ok: false })
  if (!supabaseOk()) return res.status(200).json({ ok: false, motivo: 'sem supabase' })

  const [cfg] = (await sb('settings?select=data&id=eq.1')) || []
  const ctx = {
    hoje: hojeBelem(),
    emailsLigados: cfg?.data?.lembretesDoacao !== false,
    resumo: { conferidos: 0, lembretes: 0, avisosAtraso: 0, abandonados: 0, erros: 0 },
  }
  const rows = (await listarDoacoes()).filter((r) => r.data.tipo === 'mensal' && ['ativa', 'atrasada', 'pendente'].includes(r.data.status))
  await emLotes(rows, async (row) => {
    try {
      const m = row.data.metodo
      if (m === 'pix' || m === 'boleto') await rotinaManual(row, ctx)
      else if (m === 'cartao_parcelado') await abandonada(row, ctx)
      else await rotinaCartao(row, ctx)
    } catch (e) {
      ctx.resumo.erros++
      console.error('lembretes', row.id, e.status || String(e))
    }
  })
  return res.status(200).json({ ok: true, hoje: ctx.hoje, total: rows.length, ...ctx.resumo })
}
