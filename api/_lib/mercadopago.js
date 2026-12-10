import crypto from 'node:crypto'

// API de Orders do Mercado Pago (Checkout Transparente). O Access Token fica só
// no Vercel (MP_ACCESS_TOKEN); o navegador usa apenas a Public Key.
const API = 'https://api.mercadopago.com'
export const mpOk = () => Boolean(process.env.MP_ACCESS_TOKEN)

async function mp(caminho, { method = 'GET', body, idempotencia } = {}) {
  const r = await fetch(`${API}${caminho}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      ...(idempotencia ? { 'X-Idempotency-Key': idempotencia } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
  const data = await r.json().catch(() => ({}))
  // Pagamento recusado volta como 402, com a order (status "failed") em `data`.
  if (r.status === 402 && data?.data?.id) return data.data
  if (!r.ok) {
    const e = new Error(data.message || data.errors?.[0]?.message || `Mercado Pago ${r.status}`)
    e.status = r.status
    e.detalhe = data
    throw e
  }
  return data
}

// `chave` (opcional): a mesma chave em um envio repetido não cobra duas vezes.
export const criarOrder = (body, chave) => mp('/v1/orders', { method: 'POST', body, idempotencia: chave || crypto.randomUUID() })
export const lerOrder = (id) => mp(`/v1/orders/${encodeURIComponent(id)}`)

// Assinaturas (doação mensal da campanha de apadrinhamento): API de preapproval,
// sem plano, com o cartão tokenizado no site (Card Payment Brick).
export const criarAssinatura = (body, chave) => mp('/preapproval', { method: 'POST', body, idempotencia: chave || crypto.randomUUID() })
export const lerAssinatura = (id) => mp(`/preapproval/${encodeURIComponent(id)}`)
export const alterarAssinatura = (id, body) => mp(`/preapproval/${encodeURIComponent(id)}`, { method: 'PUT', body })
// Cada cobrança mensal de uma assinatura (aviso "subscription_authorized_payment").
export const lerCobrancaAssinatura = (id) => mp(`/authorized_payments/${encodeURIComponent(id)}`)

// Assinatura → formato do site. status: ativa | pendente | pausada | cancelada.
export function normalizarAssinatura(a) {
  const st = { authorized: 'ativa', pending: 'pendente', paused: 'pausada', cancelled: 'cancelada' }[a.status] || a.status
  const s = a.summarized || {}
  return {
    mpId: a.id,
    referencia: a.external_reference,
    status: st,
    valor: Number(a.auto_recurring?.transaction_amount) || null,
    proximaCobranca: a.next_payment_date || null,
    cobrancas: Number(s.charged_quantity) || 0,
    totalCobrado: Number(s.charged_amount) || 0,
    ultimaCobranca: s.last_charged_date || null,
    // red = cobranças recusadas pendentes (o Mercado Pago tenta de novo por alguns dias).
    semaforo: s.semaphore || null,
    metodo: a.payment_method_id || null,
  }
}

// Cobrança mensal → formato do site. status: aprovado | recusado | pendente.
export function normalizarCobranca(c) {
  const pg = c.payment || {}
  // scheduled = agendada · processed = processada · recycling = recusada, o Mercado
  // Pago vai tentar de novo · cancelled sem pagamento = cancelada com a assinatura.
  let st = 'pendente'
  if (pg.status === 'approved') st = 'aprovado'
  else if (c.status === 'cancelled' && !pg.status) st = 'cancelado'
  else if (['rejected', 'cancelled'].includes(pg.status) || c.status === 'recycling') st = 'recusado'
  return {
    id: String(c.id),
    assinatura: c.preapproval_id,
    status: st,
    detalhe: pg.status_detail || c.rejection_code || '',
    valor: Number(c.transaction_amount) || 0,
    data: c.debit_date || c.date_created || new Date().toISOString(),
    novaTentativa: c.next_retry_date || null,
    tentativa: Number(c.retry_attempt) || 0,
  }
}

// Status da order → status do pagamento usado no site.
function statusDaOrder(o, pg) {
  const detalhe = o.status_detail || pg?.status_detail || ''
  switch (o.status) {
    case 'processed':
      return 'aprovado'
    case 'action_required':
      return detalhe === 'pending_challenge' ? 'em_analise' : 'aguardando' // Pix esperando o pagamento
    case 'failed':
      return 'recusado'
    case 'canceled':
    case 'cancelled':
    case 'expired':
      return 'cancelado'
    case 'refunded':
    case 'charged_back':
      return 'estornado'
    default:
      return 'em_analise' // created / processing / in_review
  }
}

// Resumo da order no formato que o resto do servidor usa.
export function normalizarOrder(o) {
  const pg = o.transactions?.payments?.[0] || {}
  const m = pg.payment_method || {}
  return {
    id: o.id,
    referencia: o.external_reference,
    status: statusDaOrder(o, pg),
    detalhe: pg.status_detail || o.status_detail || '',
    valor: Number(o.total_paid_amount || pg.paid_amount || 0) || Number(o.total_amount || 0),
    pago: Number(o.total_paid_amount || pg.paid_amount || 0),
    metodo: m.id,
    tipo: m.type,
    parcelas: m.installments,
    pix: m.qr_code ? { codigo: m.qr_code, imagem: m.qr_code_base64, link: m.ticket_url, expira: pg.date_of_expiration } : null,
    boleto:
      m.type === 'ticket' && (m.ticket_url || m.digitable_line)
        ? { url: m.ticket_url || null, linha: m.digitable_line || m.barcode_content || null, expira: pg.date_of_expiration || null }
        : null,
  }
}

// Confere a assinatura do aviso (webhook) do Mercado Pago, quando a chave secreta
// estiver configurada (MP_WEBHOOK_SECRET). Mesmo sem ela, o status nunca vem do
// aviso: o servidor sempre consulta a order direto na API.
export function assinaturaValida(req, dataId) {
  const segredo = process.env.MP_WEBHOOK_SECRET
  if (!segredo) return true
  const partes = Object.fromEntries(
    String(req.headers['x-signature'] || '')
      .split(',')
      .map((p) => p.trim().split('='))
      .filter((p) => p.length === 2)
  )
  if (!partes.ts || !partes.v1) return false
  const requestId = req.headers['x-request-id']
  const confere = (id) => {
    const manifesto = [id && `id:${id}`, requestId && `request-id:${requestId}`, `ts:${partes.ts}`].filter(Boolean).join(';') + ';'
    const esperado = Buffer.from(crypto.createHmac('sha256', segredo).update(manifesto).digest('hex'))
    const recebido = Buffer.from(String(partes.v1))
    return esperado.length === recebido.length && crypto.timingSafeEqual(esperado, recebido)
  }
  // Ids com letras (ex.: "ORD01...") podem vir assinados em minúsculas.
  return confere(String(dataId)) || confere(String(dataId).toLowerCase())
}
