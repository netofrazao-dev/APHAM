import crypto from 'node:crypto'
import { sb } from './supabase.js'

// ============================================================================
//  Doações online da APHAM (tabela doacoes_online, supabase/apadrinhamento.sql)
//
//  tipo "mensal" ("Apadrinhe um aluno-atleta"), com dois métodos:
//   - metodo "cartao": assinatura do Mercado Pago (preapproval); o próprio
//     Mercado Pago cobra todo mês e avisa por webhook.
//   - metodo "pix": Pix todo mês. A API do Mercado Pago não tem Pix Automático,
//     então o site controla o vencimento: lembra o padrinho e gera o QR Code
//     (API de Orders) quando ele abre o link; o pagamento chega por webhook.
//  tipo "avulsa": doação única por Pix ou cartão (API de Orders).
//
//  Cada doação tem um `token` secreto. O link de gestão que vai por e-mail
//  (/doe/minha-doacao?id=...&t=...) é a única forma de o doador ver ou mudar a
//  própria doação, sem senha. Os dados pessoais ficam só no banco (admin).
// ============================================================================

export const SITE = () => (process.env.SITE_URL || 'https://www.handebolmarajo.org').replace(/\/$/, '')
export const arred = (v) => Math.round((Number(v) || 0) * 100) / 100
export const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const hojeBelem = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
export const dataBR = (iso) => {
  const [a, m, d] = String(iso || '').slice(0, 10).split('-')
  return a && m && d ? `${d}/${m}/${a}` : ''
}
// Diferença em dias entre duas datas AAAA-MM-DD (positivo = `ate` no futuro).
export const diasEntre = (de, ate) => Math.round((Date.parse(String(ate).slice(0, 10)) - Date.parse(String(de).slice(0, 10))) / 86400e3)
// Soma meses a uma data AAAA-MM-DD, no dia `dia` (até 28, para existir em todo mês).
export function somarMeses(iso, n, dia) {
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(a, m - 1 + n, Math.min(dia || d, 28))).toISOString().slice(0, 10)
}

// Mínimo da doação mensal: R$ 30 (o "R$ 1 por dia"). Acima disso, o que a pessoa quiser.
export const LIMITES = { mensal: { min: 30, max: 5000 }, avulsa: { min: 10, max: 50000 } }
export const METODOS_MENSAL = ['cartao', 'pix']
// Proteção contra teste de cartão roubado e robôs, por IP (guardado só como hash).
export const LIMITE_TENTATIVAS_HORA = 8
export const LIMITE_RECUSAS_HORA = 3

// ----- ids, tokens e repetição de envio -----
// `chave` vem do navegador (uma por tentativa de doação). O mesmo envio repetido
// (clique duplo, internet caindo) cai no mesmo id e na mesma chave de
// idempotência do Mercado Pago, e não cobra duas vezes.
export const chaveValida = (c) => /^[A-Za-z0-9-]{16,64}$/.test(String(c || ''))
export function novoId(tipo, chave) {
  const prefixo = tipo === 'mensal' ? 'pad' : 'doa'
  if (chaveValida(chave)) return `${prefixo}-${crypto.createHash('sha256').update(String(chave)).digest('hex').slice(0, 20)}`
  return `${prefixo}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`
}
export const idempotencia = (chave, sufixo) => (chaveValida(chave) ? `${chave}-${sufixo}` : crypto.randomUUID())
export const novoToken = () => crypto.randomBytes(18).toString('hex')
export function tokenConfere(row, token) {
  const a = Buffer.from(String(row?.data?.token || ''))
  const b = Buffer.from(String(token || ''))
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b)
}
export const ehDoacao = (ref) => /^(doa|pad)-/.test(String(ref || ''))
export const linkGestao = (d) => `${SITE()}/doe/minha-doacao?id=${encodeURIComponent(d.id)}&t=${d.token}`

export function hashIp(req) {
  const ip = String(req.headers?.['x-forwarded-for'] || req.headers?.['x-real-ip'] || '').split(',')[0].trim()
  if (!ip) return ''
  return crypto.createHash('sha256').update(`apham-doacao:${process.env.SUPABASE_SERVICE_ROLE_KEY || ''}:${ip}`).digest('hex').slice(0, 24)
}
export async function tentativasRecentes(ipHash) {
  if (!ipHash) return { total: 0, recusas: 0 }
  const desde = new Date(Date.now() - 3600e3).toISOString()
  const rows = (await sb(`doacoes_online?select=status:data->>status&data->>ipHash=eq.${ipHash}&created_at=gte.${encodeURIComponent(desde)}`)) || []
  return { total: rows.length, recusas: rows.filter((r) => r.status === 'recusada').length }
}

// ----- banco -----
export async function lerDoacao(id) {
  if (!id) return null
  const [row] = (await sb(`doacoes_online?select=id,data&id=eq.${encodeURIComponent(id)}`)) || []
  return row || null
}
export async function acharPorMp(mpId) {
  if (!mpId) return null
  const [row] = (await sb(`doacoes_online?select=id,data&data->>mpId=eq.${encodeURIComponent(mpId)}`)) || []
  return row || null
}
// Cria a doação. Se o id já existe (envio repetido), devolve a que já está lá.
export async function criarDoacao(data) {
  try {
    await sb('doacoes_online', { method: 'POST', prefer: 'return=minimal', body: { id: data.id, data } })
    return { id: data.id, data, existente: false }
  } catch (e) {
    if (!/Supabase 409/.test(String(e.message))) throw e
    const row = await lerDoacao(data.id)
    if (!row) throw e
    return { ...row, existente: true }
  }
}
// Grava só os campos do patch, com a linha travada (função doacao_merge). Devolve
// a linha atualizada e como ela estava antes. Sem a função no banco (SQL antigo),
// grava o objeto inteiro como antes.
export async function atualizar(row, patch) {
  try {
    const r = await sb('rpc/doacao_merge', { method: 'POST', body: { p_id: row.id, p_patch: patch } })
    if (!r?.depois) return { row, antes: row.data }
    return { row: { id: row.id, data: r.depois }, antes: r.antes }
  } catch (e) {
    if (!/Supabase 404|PGRST202|doacao_merge/.test(String(e.message))) throw e
    const data = { ...row.data, ...patch, atualizadoEm: new Date().toISOString() }
    await sb(`doacoes_online?id=eq.${encodeURIComponent(row.id)}`, { method: 'PATCH', prefer: 'return=minimal', body: { data } })
    return { row: { ...row, data }, antes: row.data }
  }
}
export const salvarDoacao = async (row, patch) => (await atualizar(row, patch)).row
export async function listarDoacoes() {
  return (await sb('doacoes_online?select=id,data&order=created_at.desc')) || []
}

// O que o próprio doador vê (pelo link com o token). Sem e-mail, telefone ou token.
export function publicoDoacao(row) {
  const d = row.data
  return {
    id: row.id,
    tipo: d.tipo,
    metodo: d.metodo || (d.tipo === 'mensal' ? 'cartao' : null),
    nome: d.nome,
    valor: d.valor,
    status: d.status,
    proximaCobranca: d.proximaCobranca || null,
    criadoEm: d.criadoEm,
    podePagarPix: podePagarPix(d),
    pagamento: d.pagamento ? { status: d.pagamento.status, metodo: d.pagamento.metodo } : null,
    pagamentos: (d.pagamentos || []).slice(0, 12).map(({ id, status, valor, data }) => ({ id, status, valor, data })),
  }
}

// Pix mensal: o padrinho pode pagar a partir de 5 dias antes do vencimento (ou
// em atraso, ou o primeiro mês ainda não pago).
export function podePagarPix(d) {
  if (d.tipo !== 'mensal' || d.metodo !== 'pix' || d.status === 'cancelada') return false
  if (!d.proximaCobranca) return true
  return diasEntre(hojeBelem(), d.proximaCobranca) <= 5
}

// ----- eventos do Mercado Pago: doação mensal no cartão -----

// Assinatura mudou (criada, cancelada, pausada, próxima data…).
export function patchAssinatura(row, a) {
  const atrasada = row.data.status === 'atrasada' && a.status === 'ativa'
  return {
    status: row.data.status === 'cancelada' ? 'cancelada' : atrasada ? 'atrasada' : a.status,
    ...(a.mpId ? { mpId: a.mpId } : {}),
    ...(a.valor ? { valor: a.valor } : {}),
    proximaCobranca: a.proximaCobranca || row.data.proximaCobranca || null,
    sincronizadoEm: new Date().toISOString(),
    ...(a.status === 'cancelada' && !row.data.canceladoEm ? { canceladoEm: new Date().toISOString(), canceladoPor: row.data.canceladoPor || 'mercadopago' } : {}),
  }
}

// Insere/atualiza um pagamento na lista (sem duplicar), mais recente primeiro.
function juntarPagamento(lista, item) {
  const l = [...(lista || [])]
  const i = l.findIndex((p) => p.id === item.id)
  if (i >= 0) l[i] = { ...l[i], ...item }
  else l.unshift(item)
  return l.sort((x, y) => String(y.data).localeCompare(String(x.data))).slice(0, 36)
}
const totalAprovado = (lista) => arred(lista.filter((p) => p.status === 'aprovado').reduce((s, p) => s + Number(p.valor || 0), 0))

// Uma cobrança mensal do cartão foi processada.
export function patchCobranca(row, c) {
  const pagamentos = juntarPagamento(row.data.pagamentos, { id: c.id, status: c.status, valor: c.valor, data: c.data, detalhe: c.detalhe })
  const cancelada = row.data.status === 'cancelada'
  let status = row.data.status
  if (!cancelada && c.status === 'recusado') status = 'atrasada'
  if (!cancelada && c.status === 'aprovado') status = 'ativa'
  return {
    pagamentos,
    totalPago: totalAprovado(pagamentos),
    status,
    ultimoPagamento: pagamentos.find((p) => p.id === c.id),
    ...(c.status === 'aprovado' ? { lembretes: { ...(row.data.lembretes || {}), atraso: [] } } : {}),
  }
}
// O que mudou entre antes/depois de gravar (para não mandar o mesmo e-mail duas vezes).
export function mudancaCobranca(antes, depois, id) {
  const a = (antes?.pagamentos || []).find((p) => p.id === id)?.status
  const d = (depois?.pagamentos || []).find((p) => p.id === id)?.status
  const ativa = depois?.status !== 'cancelada'
  return { aprovadoAgora: d === 'aprovado' && a !== 'aprovado', recusadoAgora: ativa && d === 'recusado' && a !== 'recusado' }
}

// ----- eventos do Mercado Pago: Pix (doação única e Pix mensal) -----

// Order de uma doação → banco. Manda o e-mail certo uma única vez.
export async function aplicarOrder(row, mp) {
  return row.data.tipo === 'mensal' ? aplicarOrderPixMensal(row, mp) : aplicarOrderAvulsa(row, mp)
}

const STATUS_AVULSA = { aprovado: 'aprovada', recusado: 'recusada', cancelado: 'cancelada', estornado: 'estornada' }
async function aplicarOrderAvulsa(row, mp) {
  const status = STATUS_AVULSA[mp.status] || mp.status
  const { row: atual, antes } = await atualizar(row, {
    status,
    pagamento: { id: mp.id, status: mp.status, metodo: mp.metodo, valor: mp.pago || mp.valor, atualizadoEm: new Date().toISOString() },
    ...(status === 'aprovada' ? { pagoEm: row.data.pagoEm || new Date().toISOString() } : {}),
  })
  if (status === 'aprovada' && antes?.status !== 'aprovada') {
    await enviarEmail({ para: atual.data.email, ...emails.agradecimento(atual.data) })
    await avisarApham(`Doação recebida: ${brl(atual.data.valor)} — ${atual.data.nome}`, `${atual.data.nome} doou ${brl(atual.data.valor)} (${mp.metodo}).\nE-mail: ${atual.data.email}`)
  }
  return atual
}

// Pix do mês pago: registra, marca como ativa e passa o vencimento para o mês seguinte.
async function aplicarOrderPixMensal(row, mp) {
  const d = row.data
  if (mp.status !== 'aprovado') {
    // QR expirado ou recusado: só esquece o QR atual (o padrinho gera outro).
    if (d.cobrancaPix?.orderId === mp.id && ['cancelado', 'recusado'].includes(mp.status)) return (await atualizar(row, { cobrancaPix: null })).row
    return row
  }
  if ((d.pagamentos || []).some((p) => p.id === mp.id && p.status === 'aprovado')) return row
  const hoje = hojeBelem()
  const venc = d.proximaCobranca || hoje
  let proxima = somarMeses(venc, 1, d.diaCobranca)
  // Atraso de mais de um mês: o próximo vencimento fica no mês que vem (não acumula).
  if (diasEntre(hoje, proxima) < 0) {
    proxima = somarMeses(hoje, 0, d.diaCobranca)
    if (diasEntre(hoje, proxima) <= 0) proxima = somarMeses(hoje, 1, d.diaCobranca)
  }
  const pagamentos = juntarPagamento(d.pagamentos, { id: mp.id, status: 'aprovado', valor: mp.pago || mp.valor || d.valor, data: new Date().toISOString(), referente: venc })
  const { row: atual, antes } = await atualizar(row, {
    pagamentos,
    totalPago: totalAprovado(pagamentos),
    status: d.status === 'cancelada' ? 'cancelada' : 'ativa',
    proximaCobranca: proxima,
    cobrancaPix: null,
    ultimoPagamento: pagamentos.find((p) => p.id === mp.id),
    lembretes: { ...(d.lembretes || {}), atraso: [] },
  })
  const jaTinha = (antes?.pagamentos || []).some((p) => p.id === mp.id && p.status === 'aprovado')
  if (!jaTinha) {
    const primeiro = !(antes?.pagamentos || []).some((p) => p.status === 'aprovado')
    await enviarEmail({ para: atual.data.email, ...(primeiro ? emails.boasVindas(atual.data) : emails.recebidoMensal(atual.data)) })
    if (primeiro) await avisarApham(`Novo padrinho (Pix): ${atual.data.nome} — ${brl(atual.data.valor)}/mês`, resumoPadrinho(atual.data))
  }
  return atual
}

export const resumoPadrinho = (d) =>
  `${d.nome} apadrinhou um aluno-atleta com ${brl(d.valor)} por mês (${d.metodo === 'pix' ? 'Pix todo mês' : 'cartão de crédito'}).\nE-mail: ${d.email}\nWhatsApp: ${d.telefone}\nVeja em Admin → Apadrinhamento.`

// ----- e-mails (Resend) -----
// Para mandar e-mail aos doadores, o domínio do remetente (NOTIFY_FROM) precisa
// estar verificado no Resend. Sem isso, o envio falha (fica no log) e o admin usa
// os botões de WhatsApp do painel.
export async function enviarEmail({ para, assunto, texto }) {
  const key = process.env.RESEND_API_KEY
  if (!key || !para) return false
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.NOTIFY_FROM || 'APHAM <onboarding@resend.dev>', to: para, subject: assunto, text: texto }),
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) console.error('email', r.status, (await r.text()).slice(0, 200))
    return r.ok
  } catch (e) {
    console.error('email', String(e))
    return false
  }
}
export const avisarApham = (assunto, texto) => enviarEmail({ para: process.env.NOTIFY_EMAIL, assunto, texto })

const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || 'Olá'
const assinaturaEmail = '\n\nCom carinho,\nAPHAM — Associação de Praticantes de Handebol do Marajó\nBreves — Marajó — PA · www.handebolmarajo.org'
const ehPix = (d) => d.metodo === 'pix'

export const emails = {
  boasVindas: (d) => ({
    assunto: 'Obrigado por apadrinhar um aluno-atleta! 💙',
    texto:
      `${primeiroNome(d.nome)}, muito obrigado!\n\n` +
      `Você agora é padrinho(a) de um aluno-atleta da APHAM, com ${brl(d.valor)} por mês` +
      (ehPix(d) ? `, por Pix. Todo mês, perto do dia ${dataBR(d.proximaCobranca).slice(0, 2)}, mandamos um lembrete com o link para pagar.\n\n` : ' no cartão.\n\n') +
      'Sua doação compra tênis, meias, uniformes e mochilas para os atletas que mais precisam aqui no Marajó.\n\n' +
      `Para ver suas doações, ${ehPix(d) ? 'pagar o Pix do mês' : 'trocar o cartão'}, mudar o valor ou cancelar quando quiser, use este link (guarde este e-mail):\n` +
      `${linkGestao(d)}` +
      assinaturaEmail,
  }),
  lembrete: (d) =>
    ehPix(d)
      ? {
          assunto: `Sua doação de ${brl(d.valor)} vence em ${dataBR(d.proximaCobranca)}`,
          texto:
            `${primeiroNome(d.nome)}, passando para lembrar: no dia ${dataBR(d.proximaCobranca)} vence a sua doação mensal de ${brl(d.valor)} para a APHAM.\n\n` +
            `Pague com Pix por este link (o QR Code aparece na hora): ${linkGestao(d)}\n\nObrigado por continuar com a gente! 💙` +
            assinaturaEmail,
        }
      : {
          assunto: `Sua doação de ${brl(d.valor)} será cobrada em ${dataBR(d.proximaCobranca)}`,
          texto:
            `${primeiroNome(d.nome)}, passando para lembrar: no dia ${dataBR(d.proximaCobranca)} a sua doação mensal de ${brl(d.valor)} ` +
            'para a APHAM será cobrada no cartão. Obrigado por continuar com a gente! 💙\n\n' +
            `Se precisar trocar o cartão ou mudar o valor: ${linkGestao(d)}` +
            assinaturaEmail,
        },
  venceHoje: (d) => ({
    assunto: `Hoje vence a sua doação de ${brl(d.valor)} 💙`,
    texto:
      `${primeiroNome(d.nome)}, hoje é o dia da sua doação mensal para a APHAM (${brl(d.valor)}).\n\n` +
      `Pague com Pix por este link: ${linkGestao(d)}\n\nObrigado por apadrinhar um aluno-atleta!` +
      assinaturaEmail,
  }),
  recusado: (d) =>
    ehPix(d)
      ? {
          assunto: 'Sua doação para a APHAM está em aberto',
          texto:
            `${primeiroNome(d.nome)}, a sua doação mensal de ${brl(d.valor)} (vencimento ${dataBR(d.proximaCobranca)}) ainda não foi paga.\n\n` +
            `Se puder, pague com Pix por este link: ${linkGestao(d)}\nSe preferir mudar o valor ou pausar, também é por lá.\n\nObrigado por apoiar os nossos atletas! 💙` +
            assinaturaEmail,
        }
      : {
          assunto: 'Não conseguimos cobrar a sua doação para a APHAM',
          texto:
            `${primeiroNome(d.nome)}, o cartão não aprovou a cobrança da sua doação mensal de ${brl(d.valor)}. ` +
            'Pode ter sido limite, cartão vencido ou bloqueado. O Mercado Pago vai tentar de novo nos próximos dias.\n\n' +
            `Se quiser, troque o cartão por aqui (leva 1 minuto): ${linkGestao(d)}\n\n` +
            'Obrigado por apoiar os nossos atletas! 💙' +
            assinaturaEmail,
        },
  recebidoMensal: (d) => ({
    assunto: `Recebemos a sua doação de ${brl(d.valor)}. Obrigado! 💙`,
    texto:
      `${primeiroNome(d.nome)}, recebemos a sua doação deste mês. Muito obrigado por continuar apadrinhando um aluno-atleta!\n\n` +
      `O próximo vencimento é ${dataBR(d.proximaCobranca)}. Sua doação: ${linkGestao(d)}` +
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
