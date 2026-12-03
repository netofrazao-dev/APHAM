import crypto from 'node:crypto'
import { sb } from './supabase.js'

// ============================================================================
//  Doações online da APHAM (tabela doacoes_online, supabase/apadrinhamento.sql)
//  - mensal: "Apadrinhe um aluno-atleta", assinatura no cartão (Mercado Pago)
//  - avulsa: doação única por Pix ou cartão (API de Orders)
//  Cada doação tem um `token` secreto: o link de gestão que vai por e-mail
//  (/doe/minha-doacao?id=...&t=...) é a única forma de o doador ver ou mudar
//  a própria doação, sem precisar de senha.
// ============================================================================

export const SITE = () => (process.env.SITE_URL || 'https://www.handebolmarajo.org').replace(/\/$/, '')
export const arred = (v) => Math.round((Number(v) || 0) * 100) / 100
export const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const hojeBelem = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
export const dataBR = (iso) => {
  const [a, m, d] = String(iso || '').slice(0, 10).split('-')
  return a && m && d ? `${d}/${m}/${a}` : ''
}
export const LIMITES = { mensal: { min: 10, max: 5000 }, avulsa: { min: 5, max: 50000 } }

export const novoId = (tipo) => `${tipo === 'mensal' ? 'pad' : 'doa'}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`
export const novoToken = () => crypto.randomBytes(18).toString('hex')
export function tokenConfere(row, token) {
  const a = Buffer.from(String(row?.data?.token || ''))
  const b = Buffer.from(String(token || ''))
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b)
}
export const ehDoacao = (ref) => /^(doa|pad)-/.test(String(ref || ''))
export const linkGestao = (d) => `${SITE()}/doe/minha-doacao?id=${encodeURIComponent(d.id)}&t=${d.token}`

// ----- banco -----
export async function lerDoacao(id) {
  const [row] = await sb(`doacoes_online?select=id,data&id=eq.${encodeURIComponent(id)}`)
  return row || null
}
export async function acharPorMp(mpId) {
  const [row] = await sb(`doacoes_online?select=id,data&data->>mpId=eq.${encodeURIComponent(mpId)}`)
  return row || null
}
export async function criarDoacao(data) {
  await sb('doacoes_online', { method: 'POST', prefer: 'return=minimal', body: { id: data.id, data } })
  return { id: data.id, data }
}
export async function salvarDoacao(row, patch) {
  const data = { ...row.data, ...patch, atualizadoEm: new Date().toISOString() }
  await sb(`doacoes_online?id=eq.${encodeURIComponent(row.id)}`, { method: 'PATCH', prefer: 'return=minimal', body: { data } })
  return { ...row, data }
}
export async function listarDoacoes() {
  return (await sb('doacoes_online?select=id,data&order=created_at.desc')) || []
}

// O que o próprio doador vê (pelo link com o token).
export function publicoDoacao(row) {
  const d = row.data
  return {
    id: row.id,
    tipo: d.tipo,
    nome: d.nome,
    valor: d.valor,
    status: d.status,
    proximaCobranca: d.proximaCobranca || null,
    criadoEm: d.criadoEm,
    pagamento: d.pagamento ? { status: d.pagamento.status, metodo: d.pagamento.metodo } : null,
    pagamentos: (d.pagamentos || []).slice(0, 12).map(({ id, status, valor, data }) => ({ id, status, valor, data })),
  }
}

// ----- eventos do Mercado Pago -----

// Assinatura mudou (criada, cancelada, pausada, próxima data…).
export function patchAssinatura(row, a) {
  const atrasada = row.data.status === 'atrasada' && a.status === 'ativa'
  return {
    status: atrasada ? 'atrasada' : a.status,
    ...(a.valor ? { valor: a.valor } : {}),
    proximaCobranca: a.proximaCobranca || row.data.proximaCobranca || null,
    ...(a.status === 'cancelada' && !row.data.canceladoEm ? { canceladoEm: new Date().toISOString() } : {}),
  }
}

// Uma cobrança mensal foi processada. Devolve o patch e o que mudou.
export function patchCobranca(row, c) {
  const lista = [...(row.data.pagamentos || [])]
  const i = lista.findIndex((p) => p.id === c.id)
  const antes = i >= 0 ? lista[i] : null
  const item = { id: c.id, status: c.status, valor: c.valor, data: c.data, detalhe: c.detalhe }
  if (i >= 0) lista[i] = item
  else lista.unshift(item)
  lista.sort((x, y) => String(y.data).localeCompare(String(x.data)))
  const pagamentos = lista.slice(0, 36)
  const totalPago = arred(pagamentos.filter((p) => p.status === 'aprovado').reduce((s, p) => s + p.valor, 0))
  const cancelada = row.data.status === 'cancelada'
  let status = row.data.status
  if (!cancelada && c.status === 'recusado') status = 'atrasada'
  if (!cancelada && c.status === 'aprovado') status = 'ativa'
  const mudou = !antes || antes.status !== c.status
  return {
    patch: {
      pagamentos,
      totalPago,
      status,
      ultimoPagamento: item,
      ...(c.status === 'aprovado' ? { lembretes: { ...(row.data.lembretes || {}), atraso: [] } } : {}),
    },
    aprovadoAgora: mudou && c.status === 'aprovado',
    recusadoAgora: mudou && c.status === 'recusado',
  }
}

// ----- e-mails (Resend) -----
// Para mandar e-mail aos doadores, o domínio do remetente (NOTIFY_FROM) precisa
// estar verificado no Resend. Sem isso, o envio falha e o admin usa o WhatsApp.
export async function enviarEmail({ para, assunto, texto }) {
  const key = process.env.RESEND_API_KEY
  if (!key || !para) return false
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.NOTIFY_FROM || 'APHAM <onboarding@resend.dev>', to: para, subject: assunto, text: texto }),
    })
    if (!r.ok) console.error('email', r.status, (await r.text()).slice(0, 200))
    return r.ok
  } catch (e) {
    console.error('email', e)
    return false
  }
}
export const avisarApham = (assunto, texto) => enviarEmail({ para: process.env.NOTIFY_EMAIL, assunto, texto })

const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || 'Olá'
const assinaturaEmail = '\n\nCom carinho,\nAPHAM — Associação de Praticantes de Handebol do Marajó\nBreves — Marajó — PA · www.handebolmarajo.org'

export const emails = {
  boasVindas: (d) => ({
    assunto: 'Obrigado por apadrinhar um aluno-atleta! 💙',
    texto:
      `${primeiroNome(d.nome)}, muito obrigado!\n\n` +
      `Você agora é padrinho(a) de um aluno-atleta da APHAM, com ${brl(d.valor)} por mês no cartão. ` +
      'Sua doação compra tênis, meias, uniformes e mochilas para os atletas que mais precisam aqui no Marajó.\n\n' +
      'Para ver suas doações, trocar o cartão, mudar o valor ou cancelar quando quiser, use este link (guarde este e-mail):\n' +
      `${linkGestao(d)}` +
      assinaturaEmail,
  }),
  lembrete: (d) => ({
    assunto: `Sua doação de ${brl(d.valor)} será cobrada em ${dataBR(d.proximaCobranca)}`,
    texto:
      `${primeiroNome(d.nome)}, passando para lembrar: no dia ${dataBR(d.proximaCobranca)} a sua doação mensal de ${brl(d.valor)} ` +
      'para a APHAM será cobrada no cartão. Obrigado por continuar com a gente! 💙\n\n' +
      `Se precisar trocar o cartão ou mudar o valor: ${linkGestao(d)}` +
      assinaturaEmail,
  }),
  recusado: (d) => ({
    assunto: 'Não conseguimos cobrar a sua doação para a APHAM',
    texto:
      `${primeiroNome(d.nome)}, o cartão não aprovou a cobrança da sua doação mensal de ${brl(d.valor)}. ` +
      'Pode ter sido limite, cartão vencido ou bloqueado. O Mercado Pago vai tentar de novo nos próximos dias.\n\n' +
      `Se quiser, troque o cartão por aqui (leva 1 minuto): ${linkGestao(d)}\n\n` +
      'Obrigado por apoiar os nossos atletas! 💙' +
      assinaturaEmail,
  }),
  agradecimento: (d) => ({
    assunto: 'Recebemos a sua doação. Obrigado! 💙',
    texto:
      `${primeiroNome(d.nome)}, recebemos a sua doação de ${brl(d.valor)}. Muito obrigado!\n\n` +
      'Ela vira tênis, meias, uniformes e mochilas para os atletas que mais precisam aqui no Marajó.\n\n' +
      `Quer ajudar todo mês? Apadrinhe um aluno-atleta: ${SITE()}/doe` +
      assinaturaEmail,
  }),
  cancelada: (d) => ({
    assunto: 'Sua doação mensal foi cancelada',
    texto:
      `${primeiroNome(d.nome)}, a sua doação mensal para a APHAM foi cancelada e não haverá novas cobranças. ` +
      'Obrigado por tudo o que você fez pelos nossos atletas. Se quiser voltar, é só acessar ' +
      `${SITE()}/doe 💙` +
      assinaturaEmail,
  }),
}

// Order de uma doação avulsa → status no banco (+ agradecimento na aprovação).
export async function aplicarOrderDoacao(row, mp) {
  const antes = row.data.status
  const status = mp.status === 'aprovado' ? 'aprovada' : mp.status === 'recusado' ? 'recusada' : mp.status === 'cancelado' ? 'cancelada' : mp.status === 'estornado' ? 'estornada' : mp.status
  const atual = await salvarDoacao(row, {
    status,
    pagamento: { id: mp.id, status: mp.status, metodo: mp.metodo, valor: mp.pago || mp.valor, atualizadoEm: new Date().toISOString() },
    ...(status === 'aprovada' && antes !== 'aprovada' ? { pagoEm: new Date().toISOString() } : {}),
  })
  if (status === 'aprovada' && antes !== 'aprovada') {
    await enviarEmail({ para: row.data.email, ...emails.agradecimento(atual.data) })
    await avisarApham(`Doação recebida: ${brl(atual.data.valor)} — ${atual.data.nome}`, `${atual.data.nome} doou ${brl(atual.data.valor)} (${mp.metodo}).\nE-mail: ${atual.data.email}`)
  }
  return atual
}
