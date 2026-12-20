import { supabaseOk, sb } from './_lib/supabase.js'
import { mpOk, lerAssinatura, normalizarAssinatura } from './_lib/mercadopago.js'
import { listarDoacoes, atualizar, patchAssinatura, enviarEmail, cotaEmailEsgotada, avisarApham, orderEmAberto, conferirOrder, cobrancaPodeCompensar, ehParceiro, brl, emails, hojeBelem, diasEntre } from './_lib/doacao.js'

// ============================================================================
//  Rotina diária da doação mensal (vercel.json → crons, 9h de Belém).
//
//  Antes de tudo, confere direto no Mercado Pago as cobranças em aberto (boleto,
//  Pix, cartão em análise e doação única esperando o pagamento). Se alguma foi
//  paga e o aviso automático (webhook) não chegou, registra agora, manda o e-mail
//  com o recibo e avisa a APHAM (sinal de que o webhook precisa ser conferido).
//  Assim ninguém que pagou recebe aviso de atraso nem tem a adesão cancelada.
//
//  Cartão (assinatura do Mercado Pago, que cobra sozinho):
//   - confere a assinatura quando está perto da cobrança, em atraso ou há mais
//     de 7 dias sem conferir (status e data da próxima cobrança);
//   - lembrete 3 dias antes da cobrança;
//   - cartão recusado: até 3 avisos para trocar o cartão, a cada 3 dias
//     (o primeiro sai na hora, pelo webhook).
//  Pix ou boleto mensal (campanha; o site controla os vencimentos de jan a nov):
//   - lembrete entre 3 dias e 1 dia antes e no dia do vencimento, com o link do Pix/boleto;
//   - vencido: marca "em atraso" e manda até 3 avisos, a cada 3 dias;
//   - adesão que nunca pagou a 1ª parcela: cancelada depois de 7 dias (se o
//     boleto ainda pode compensar, espera). Se o pagamento chegar depois, a
//     adesão volta a valer sozinha. Vale também para cartão parcelado.
//
//  E-mails: todo padrinho vence no mesmo dia, então muitos lembretes saem juntos.
//  O envio é espaçado (o Resend aceita ~2 por segundo) e um lembrete só conta
//  como enviado quando o Resend aceita. O que não sair hoje (tempo da execução
//  acabando, cota do Resend esgotada, Resend recusando) sai na rotina de amanhã.
//  Quem está com o vencimento mais perto (ou atrasado) é atendido primeiro.
//
//  Desliga os e-mails em Admin → Apadrinhamento. Com a variável CRON_SECRET na
//  Vercel, só a própria Vercel consegue chamar.
// ============================================================================

const DIAS_ANTES = 3
const MAX_AVISOS = 3
const INTERVALO_AVISOS = 3
const DIAS_CONFERIR = 7
const CONCORRENCIA = 6
// A função tem até 60 s (vercel.json). Depois de 45 s não começa mais e-mail
// novo, para dar tempo de gravar o resto.
const TEMPO_PARA_EMAILS = 45e3
// Falhas seguidas no envio (ex.: remetente não verificado no Resend): para de tentar hoje.
const MAX_FALHAS_SEGUIDAS = 5

async function emLotes(itens, fn) {
  const fila = [...itens]
  const trabalhadores = Array.from({ length: Math.min(CONCORRENCIA, fila.length) }, async () => {
    while (fila.length) await fn(fila.shift())
  })
  await Promise.all(trabalhadores)
}

// Envia um e-mail da rotina. Devolve true só se o Resend aceitou; senão o
// lembrete fica sem marcar e é tentado de novo amanhã.
async function enviar(ctx, para, email) {
  if (ctx.semEmailHoje || Date.now() - ctx.inicio > TEMPO_PARA_EMAILS) {
    ctx.resumo.adiados++
    return false
  }
  const ok = await enviarEmail({ para, ...email })
  if (ok) {
    ctx.falhasSeguidas = 0
    return true
  }
  ctx.resumo.falhasEmail++
  ctx.falhasSeguidas++
  if (cotaEmailEsgotada() || ctx.falhasSeguidas >= MAX_FALHAS_SEGUIDAS) ctx.semEmailHoje = true
  return false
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
    if (faltam >= 0 && faltam <= DIAS_ANTES && lembretes.proxima !== prox && (await enviar(ctx, d.email, emails.lembrete(d)))) {
      lembretes.proxima = prox
      mudou = true
      ctx.resumo.lembretes++
    }
  }
  if (d.status === 'atrasada' && avisoDeAtrasoHoje(lembretes, ctx.hoje) && (await enviar(ctx, d.email, emails.recusado(d)))) {
    lembretes.atraso = [...(lembretes.atraso || []), ctx.hoje]
    mudou = true
    ctx.resumo.avisosAtraso++
  }
  if (mudou) await atualizar(row, { lembretes })
}

// Adesão que nunca pagou a 1ª parcela: cancelada depois de 7 dias, mas não
// enquanto o boleto (ou o cartão em análise) ainda pode compensar.
async function abandonada(row, ctx) {
  const d = row.data
  const pagou = (d.pagamentos || []).some((p) => p.status === 'aprovado')
  if (d.status !== 'pendente' || pagou) return false
  if (diasEntre(String(d.criadoEm).slice(0, 10), ctx.hoje) >= 7 && !cobrancaPodeCompensar(d, ctx.hoje)) {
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
    if (faltam > 0 && faltam <= DIAS_ANTES) {
      if (lembretes.proxima !== venc && (await enviar(ctx, d.email, emails.lembrete(d)))) {
        lembretes.proxima = venc
        ctx.resumo.lembretes++
      }
    } else if (faltam === 0) {
      if (lembretes.hoje !== venc && (await enviar(ctx, d.email, emails.venceHoje(d)))) {
        lembretes.hoje = venc
        ctx.resumo.lembretes++
      }
    } else if (faltam < 0 && avisoDeAtrasoHoje(lembretes, ctx.hoje) && (await enviar(ctx, d.email, emails.recusado({ ...d, ...patch })))) {
      lembretes.atraso = [...(lembretes.atraso || []), ctx.hoje]
      ctx.resumo.avisosAtraso++
    }
  }
  if (JSON.stringify(lembretes) !== JSON.stringify(d.lembretes || {})) patch.lembretes = lembretes
  if (Object.keys(patch).length) await atualizar(row, patch)
}

// Confere no Mercado Pago as cobranças em aberto e devolve a lista atualizada.
async function conferirPagamentos(rows, ctx) {
  if (!mpOk()) return rows
  const atualizadas = new Map()
  const recuperados = []
  await emLotes(
    rows.filter((r) => orderEmAberto(r.data, ctx.hoje)),
    async (row) => {
      try {
        const r = await conferirOrder(row, ctx.hoje)
        ctx.resumo.cobrancasConferidas++
        if (r.row !== row) atualizadas.set(row.id, r.row)
        if (r.recuperado) recuperados.push(r.row.data)
      } catch (e) {
        ctx.resumo.erros++
        console.error('lembretes conferir', row.id, e.status || String(e))
      }
    }
  )
  ctx.resumo.pagamentosRecuperados = recuperados.length
  if (recuperados.length) {
    const lista = recuperados
      .map((d) => `- ${ehParceiro(d) ? d.empresa : d.nome}: ${brl(d.tipo === 'avulsa' ? d.pagamento?.valor || d.valor : d.ultimoPagamento?.valor || d.valor)} (${d.tipo === 'avulsa' ? 'doação única' : `${ehParceiro(d) ? 'parceiro' : 'padrinho'}, parcela ${d.ultimoPagamento?.parcela ?? ''}`})`)
      .join('\n')
    await avisarApham(
      `${recuperados.length} pagamento(s) registrado(s) pela conferência diária`,
      `O aviso automático do Mercado Pago (webhook) não chegou para estes pagamentos. A rotina diária conferiu direto no Mercado Pago, registrou no painel e mandou a confirmação ao doador:\n\n${lista}\n\n` +
        'Se isso se repetir, confira no Mercado Pago (Suas integrações → a aplicação → Webhooks) se a URL https://www.handebolmarajo.org/api/mp-webhook está com o evento "Order" ligado.'
    )
  }
  return rows.map((r) => atualizadas.get(r.id) || r)
}

// Vencimento mais perto (ou já vencido) primeiro; sem vencimento, por último.
const ordemVencimento = (a, b) => String(a.data.proximaCobranca || '9999').localeCompare(String(b.data.proximaCobranca || '9999'))

export default async function handler(req, res) {
  const segredo = process.env.CRON_SECRET
  if (segredo && req.headers?.authorization !== `Bearer ${segredo}`) return res.status(401).json({ ok: false })
  if (!supabaseOk()) return res.status(200).json({ ok: false, motivo: 'sem supabase' })

  const [cfg] = (await sb('settings?select=data&id=eq.1')) || []
  const ctx = {
    inicio: Date.now(),
    hoje: hojeBelem(),
    emailsLigados: cfg?.data?.lembretesDoacao !== false,
    semEmailHoje: false,
    falhasSeguidas: 0,
    // lembretes e avisosAtraso: só os e-mails que o Resend aceitou. adiados: ficaram para amanhã.
    // cobrancasConferidas / pagamentosRecuperados: conferência no Mercado Pago.
    resumo: { cobrancasConferidas: 0, pagamentosRecuperados: 0, conferidos: 0, lembretes: 0, avisosAtraso: 0, falhasEmail: 0, adiados: 0, abandonados: 0, erros: 0 },
  }
  const todas = await conferirPagamentos(await listarDoacoes(), ctx)
  const rows = todas.filter((r) => r.data.tipo === 'mensal' && ['ativa', 'atrasada', 'pendente'].includes(r.data.status)).sort(ordemVencimento)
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
  if (ctx.semEmailHoje) console.error('lembretes: envio de e-mails parado hoje', cotaEmailEsgotada() ? '(cota do Resend esgotada)' : '(falhas seguidas no Resend)')
  return res.status(200).json({ ok: true, hoje: ctx.hoje, total: rows.length, ...ctx.resumo, ...(ctx.semEmailHoje ? { emailsParados: cotaEmailEsgotada() ? 'cota do Resend esgotada' : 'falhas seguidas no Resend' } : {}) })
}
