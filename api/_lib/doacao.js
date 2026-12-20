import crypto from 'node:crypto'
import { sb } from './supabase.js'
import { lerOrder, normalizarOrder } from './mercadopago.js'
import { reciboDoPagamento } from './recibo.js'

// ============================================================================
//  Doações online da APHAM (tabela doacoes_online, supabase/apadrinhamento.sql)
//
//  CAMPANHA "APADRINHE O KIT DO ALUNO ATLETA" (tipo "mensal"):
//   - cada padrinho garante um kit (meta: um kit por vaga do Projeto, 150 em 2027);
//   - R$ 30,00 por mês (valor fixo), 11 parcelas de janeiro a novembro
//     (R$ 330,00); quem entra depois paga só os meses que faltam;
//   - formas: "pix" (Pix mensal) ou "boleto" (boleto mensal) — o site controla os
//     vencimentos, lembra o padrinho e gera o Pix/boleto pelo link —, ou
//     "cartao_parcelado" (o total de uma vez, em até 10x no cartão de crédito).
//     Pix Automático: a API do Mercado Pago ainda não oferece.
//   - "cartao" (assinatura mensal do Mercado Pago) continua suportado no servidor.
//  PARCEIROS DO PROJETO (tipo "mensal", perfil "parceiro"): empresas que ajudam
//   na merenda e nos materiais esportivos. Mesmas parcelas e formas de pagamento,
//   com o valor mensal definido pela empresa (CNPJ obrigatório).
//  DOAÇÃO ÚNICA (tipo "avulsa"): qualquer valor, Pix ou cartão.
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

export const KIT = 'tênis, meias, mochila e cadernos'
export const LIMITES = { avulsa: { min: 10, max: 50000 }, parceiro: { min: 50, max: 50000 } }
export const METODOS_MENSAL = ['pix', 'boleto', 'cartao_parcelado', 'cartao']
export const MAX_PARCELAS_CARTAO = 10
// Proteção contra teste de cartão roubado e robôs, por IP (guardado só como hash),
// olhando a última hora. Doações pagas não contam: muita gente doa pela mesma
// internet (Wi-Fi de um evento, provedor que põe vários clientes no mesmo IP).
export const LIMITE_TENTATIVAS_HORA = 30 // tentativas que ainda não viraram pagamento
export const LIMITE_RECUSAS_HORA = 5 // cartões recusados (só trava nova tentativa com cartão)

// ----- calendário da campanha -----
// Ano: o das Configurações (campanhaAno) ou, em dezembro, o ano seguinte.
// Vencimento: todo dia `diaVencimento` (padrão 10), de janeiro a novembro.
// Início das adesões: campanhaInicio (AAAA-MM-DD) ou 4 de janeiro do ano da
// campanha, à meia-noite de Belém. Antes disso o site mostra a contagem regressiva.
export function campanha(settings = {}) {
  const [a, m] = hojeBelem().split('-').map(Number)
  const ano = Number(settings.campanhaAno) || (m === 12 ? a + 1 : a)
  const inicio = /^\d{4}-\d{2}-\d{2}$/.test(String(settings.campanhaInicio || '')) ? settings.campanhaInicio : `${ano}-01-04`
  return {
    ano,
    dia: Math.min(Math.max(Number(settings.diaVencimento) || 10, 1), 28),
    valor: Number(settings.valorPadrinho) || 30,
    inicio,
    aberta: Date.now() >= Date.parse(`${inicio}T00:00:00-03:00`),
  }
}
// Vencimentos que faltam (do mês atual até novembro). O do mês atual entra mesmo
// que o dia já tenha passado: é a primeira parcela, paga na adesão.
export function vencimentosRestantes(c, hoje = hojeBelem()) {
  const lista = []
  for (let mes = 1; mes <= 11; mes++) {
    const venc = `${c.ano}-${String(mes).padStart(2, '0')}-${String(c.dia).padStart(2, '0')}`
    if (venc.slice(0, 7) >= hoje.slice(0, 7)) lista.push(venc)
  }
  return lista
}

// ----- ids, tokens e repetição de envio -----
// `chave` vem do navegador (uma por tentativa). O mesmo envio repetido (clique
// duplo, internet caindo) cai no mesmo id e na mesma chave de idempotência do
// Mercado Pago, e não cobra duas vezes.
export const chaveValida = (c) => /^[A-Za-z0-9-]{16,64}$/.test(String(c || ''))
const PREFIXOS = { mensal: 'pad', parceiro: 'par', avulsa: 'doa' }
export function novoId(tipo, chave) {
  const prefixo = PREFIXOS[tipo] || 'doa'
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
export const ehDoacao = (ref) => /^(doa|pad|par)-/.test(String(ref || ''))
export const ehParceiro = (d) => d?.perfil === 'parceiro'
export const linkGestao = (d) => `${SITE()}/doe/minha-doacao?id=${encodeURIComponent(d.id)}&t=${d.token}`

export function hashIp(req) {
  const ip = String(req.headers?.['x-forwarded-for'] || req.headers?.['x-real-ip'] || '').split(',')[0].trim()
  if (!ip) return ''
  return crypto.createHash('sha256').update(`apham-doacao:${process.env.SUPABASE_SERVICE_ROLE_KEY || ''}:${ip}`).digest('hex').slice(0, 24)
}
// Status de doação já paga (única aprovada; padrinho ou parceiro com parcela paga).
const PAGAS = ['aprovada', 'ativa', 'atrasada', 'concluida']
export async function tentativasRecentes(ipHash) {
  if (!ipHash) return { semPagamento: 0, recusas: 0 }
  const desde = new Date(Date.now() - 3600e3).toISOString()
  const rows = (await sb(`doacoes_online?select=status:data->>status&data->>ipHash=eq.${ipHash}&created_at=gte.${encodeURIComponent(desde)}`)) || []
  return {
    semPagamento: rows.filter((r) => !PAGAS.includes(r.status)).length,
    recusas: rows.filter((r) => r.status === 'recusada').length,
  }
}

// CPF válido (dígitos verificadores). O boleto registrado exige CPF.
export function cpfValido(v) {
  const c = String(v || '').replace(/\D/g, '')
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false
  const dv = (n) => {
    let s = 0
    for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i)
    const r = (s * 10) % 11
    return r === 10 ? 0 : r
  }
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10])
}

// CNPJ válido (dígitos verificadores).
export function cnpjValido(v) {
  const c = String(v || '').replace(/\D/g, '')
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false
  const dv = (n) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const r = pesos.reduce((s, p, i) => s + Number(c[i]) * p, 0) % 11
    return r < 2 ? 0 : 11 - r
  }
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13])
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
// Padrinho que conta na campanha (contadores do site).
export const PADRINHO_ATIVO = ['ativa', 'atrasada', 'concluida']

// O que o próprio doador vê (pelo link com o token). Sem e-mail, telefone, CPF ou token.
export function publicoDoacao(row) {
  const d = row.data
  const aberta = d.cobrancaAberta
  return {
    id: row.id,
    tipo: d.tipo,
    perfil: d.perfil || (d.tipo === 'mensal' ? 'padrinho' : null),
    empresa: d.empresa || null,
    metodo: d.metodo || (d.tipo === 'mensal' ? 'cartao' : null),
    nome: d.nome,
    valor: d.valor,
    status: d.status,
    proximaCobranca: d.proximaCobranca || null,
    parcelasPagas: Number(d.parcelasPagas) || 0,
    parcelasTotal: Number(d.parcelasTotal) || null,
    campanha: d.campanha || null,
    totalPago: d.totalPago || 0,
    criadoEm: d.criadoEm,
    podePagar: podePagarParcela(d),
    boletoAberto: aberta?.metodo === 'boleto' && aberta.boleto ? aberta.boleto : null,
    pagamento: d.pagamento ? { status: d.pagamento.status, metodo: d.pagamento.metodo } : null,
    recibo: d.tipo === 'avulsa' ? d.status === 'aprovada' : (d.pagamentos || []).some((p) => p.status === 'aprovado'),
    pagamentos: (d.pagamentos || []).slice(0, 12).map(({ id, status, valor, data, parcela }) => ({ id, status, valor, data, parcela })),
  }
}

// Pix/boleto mensal: o padrinho pode pagar a partir de 7 dias antes do
// vencimento, em atraso, ou a 1ª parcela (na adesão).
export function podePagarParcela(d) {
  if (d.tipo !== 'mensal' || !['pix', 'boleto'].includes(d.metodo)) return false
  if (['cancelada', 'concluida', 'recusada'].includes(d.status) || !d.proximaCobranca) return false
  if (!(Number(d.parcelasPagas) > 0)) return true
  return diasEntre(hojeBelem(), d.proximaCobranca) <= 7
}

// ----- eventos do Mercado Pago: assinatura mensal no cartão ("cartao") -----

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
export function mudancaCobranca(antes, depois, id) {
  const a = (antes?.pagamentos || []).find((p) => p.id === id)?.status
  const d = (depois?.pagamentos || []).find((p) => p.id === id)?.status
  const ativa = depois?.status !== 'cancelada'
  return { aprovadoAgora: d === 'aprovado' && a !== 'aprovado', recusadoAgora: ativa && d === 'recusado' && a !== 'recusado' }
}

// ----- eventos do Mercado Pago: orders (doação única e parcelas da campanha) -----

export async function aplicarOrder(row, mp) {
  return row.data.tipo === 'mensal' ? aplicarOrderParcela(row, mp) : aplicarOrderAvulsa(row, mp)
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
    await enviarComRecibo(atual, null, emails.agradecimento(atual.data))
    await avisarApham(`Doação recebida: ${brl(atual.data.valor)} — ${atual.data.nome}`, `${atual.data.nome} doou ${brl(atual.data.valor)} (${mp.metodo}).\nE-mail: ${atual.data.email}`)
  }
  return atual
}

// Parcela da campanha paga (Pix, boleto ou o total no cartão parcelado).
async function aplicarOrderParcela(row, mp) {
  const d = row.data
  if (mp.status !== 'aprovado') {
    const mesma = d.cobrancaAberta?.orderId === mp.id
    // Cartão parcelado recusado: a adesão não vale.
    if (d.metodo === 'cartao_parcelado' && ['recusado', 'cancelado'].includes(mp.status) && !(d.parcelasPagas > 0)) {
      return (await atualizar(row, { status: 'recusada', cobrancaAberta: null, pagamento: { id: mp.id, status: mp.status } })).row
    }
    // Pix/boleto expirado ou cancelado: esquece a cobrança (o padrinho gera outra).
    if (mesma && ['cancelado', 'recusado'].includes(mp.status)) return (await atualizar(row, { cobrancaAberta: null })).row
    return row
  }
  if ((d.pagamentos || []).some((p) => p.id === mp.id && p.status === 'aprovado')) return row

  const total = Number(d.parcelasTotal) || 1
  const pagasAntes = Number(d.parcelasPagas) || 0
  const parcial = d.metodo !== 'cartao_parcelado'
  const pagas = parcial ? Math.min(pagasAntes + 1, total) : total
  const proxima = parcial ? (d.vencimentos || [])[pagas] || null : null
  const valorPago = mp.pago || mp.valor || (parcial ? d.valor : d.valor * total)
  const item = { id: mp.id, status: 'aprovado', valor: valorPago, data: new Date().toISOString(), parcela: parcial ? pagas : `1 a ${total}`, metodo: mp.metodo }
  const pagamentos = juntarPagamento(d.pagamentos, item)
  const concluida = pagas >= total
  // Cancelada pela rotina diária (a 1ª parcela não apareceu a tempo) e o pagamento
  // chegou depois (boleto que demorou a compensar): a adesão volta a valer.
  const reativar = d.status === 'cancelada' && d.canceladoPor === 'sistema'
  const { row: atual, antes } = await atualizar(row, {
    pagamentos,
    totalPago: totalAprovado(pagamentos),
    parcelasPagas: pagas,
    status: d.status === 'cancelada' && !reativar ? 'cancelada' : concluida ? 'concluida' : 'ativa',
    proximaCobranca: concluida ? null : proxima,
    cobrancaAberta: null,
    ultimoPagamento: item,
    lembretes: { ...(d.lembretes || {}), atraso: [] },
    ...(concluida ? { concluidaEm: new Date().toISOString() } : {}),
    ...(reativar ? { canceladoEm: null, canceladoPor: null, motivoCancelamento: null, reativadaEm: new Date().toISOString() } : {}),
  })
  const jaTinha = (antes?.pagamentos || []).some((p) => p.id === mp.id && p.status === 'aprovado')
  if (!jaTinha) {
    const primeiro = !(antes?.pagamentos || []).some((p) => p.status === 'aprovado')
    const dd = atual.data
    const email = primeiro ? emails.boasVindas(dd) : concluida ? emails.concluida(dd) : emails.recebidoParcela(dd)
    await enviarComRecibo(atual, mp.id, email)
    if (primeiro) await avisarApham(ehParceiro(dd) ? `Novo parceiro: ${dd.empresa} — ${brl(dd.valor)}/mês` : `Novo padrinho: ${dd.nome}`, resumoPadrinho(dd))
  }
  return atual
}

// ----- conferência direta no Mercado Pago (quando o aviso automático não chega) -----
// Por quantos dias, depois de gerada, uma cobrança ainda pode virar pagamento:
// boleto vence em 3 dias e compensa em até 3 dias úteis depois de pago; Pix vence
// em 30 minutos; cartão em análise pode levar alguns dias; doação única (Pix ou
// cartão em análise). Depois disso ela não muda mais e não precisa ser conferida.
const DIAS_PARA_COMPENSAR = { boleto: 10, pix: 1, cartao_parcelado: 10, avulsa: 3 }
const diasDesde = (iso, hoje) => diasEntre(String(iso || '').slice(0, 10), hoje)

// A cobrança em aberto da doação mensal ainda pode ser paga ou estar compensando?
export function cobrancaPodeCompensar(d, hoje = hojeBelem()) {
  const c = d.cobrancaAberta
  return Boolean(c?.orderId && c.criadoEm && diasDesde(c.criadoEm, hoje) <= (DIAS_PARA_COMPENSAR[c.metodo] ?? 1))
}

// Id da order que vale conferir no Mercado Pago, ou null.
export function orderEmAberto(d, hoje = hojeBelem()) {
  if (d?.tipo === 'mensal' && ['ativa', 'atrasada', 'pendente'].includes(d.status) && cobrancaPodeCompensar(d, hoje)) return d.cobrancaAberta.orderId
  if (d?.tipo === 'avulsa' && ['aguardando', 'em_analise'].includes(d.status) && d.pagamento?.id && diasDesde(d.criadoEm, hoje) <= DIAS_PARA_COMPENSAR.avulsa) return d.pagamento.id
  return null
}

const jaRegistrado = (d, id) => (d.tipo === 'avulsa' ? d.status === 'aprovada' : (d.pagamentos || []).some((p) => p.id === id && p.status === 'aprovado'))

// Consulta a order em aberto e aplica o resultado (pago, recusado, expirado), igual
// ao aviso automático faria: registra a parcela, manda o e-mail com o recibo etc.
// recuperado = pagamento que só foi registrado por esta conferência.
export async function conferirOrder(row, hoje = hojeBelem()) {
  const orderId = orderEmAberto(row.data, hoje)
  if (!orderId) return { row, conferida: false, recuperado: false }
  const mp = normalizarOrder(await lerOrder(orderId))
  if (['aguardando', 'em_analise'].includes(mp.status)) return { row, conferida: true, recuperado: false }
  const recuperado = mp.status === 'aprovado' && !jaRegistrado(row.data, mp.id)
  let atual = await aplicarOrder(row, mp)
  // Já tinha sido aplicada (o aviso chegou), mas a cobrança ficou marcada como aberta.
  if (atual.data.cobrancaAberta?.orderId === mp.id) atual = (await atualizar(atual, { cobrancaAberta: null })).row
  return { row: atual, conferida: true, recuperado }
}

export const NOME_METODO = { pix: 'Pix mensal', boleto: 'boleto mensal', cartao_parcelado: 'cartão de crédito parcelado', cartao: 'cartão de crédito (mensal)' }
export const resumoPadrinho = (d) =>
  ehParceiro(d)
    ? `${d.empresa} (CNPJ ${d.cnpj}) é Parceira do Projeto — ${brl(d.valor)} por mês, ${NOME_METODO[d.metodo] || d.metodo}${d.parcelasTotal ? ` (${d.parcelasTotal} parcelas)` : ''}.\n` +
      `Responsável: ${d.nome}\nE-mail: ${d.email}\nWhatsApp: ${d.telefone}\nVeja em Admin → Apadrinhamento → Parceiros.`
    :
  `${d.nome} apadrinhou um Kit do Aluno Atleta — ${brl(d.valor)} por mês, ${NOME_METODO[d.metodo] || d.metodo}` +
  `${d.parcelasTotal ? ` (${d.parcelasTotal} parcelas)` : ''}.\nE-mail: ${d.email}\nWhatsApp: ${d.telefone}\nVeja em Admin → Apadrinhamento.`

// ----- e-mails (Resend) -----
// Para mandar e-mail aos doadores, o domínio do remetente (NOTIFY_FROM) precisa
// estar verificado no Resend. Sem isso, o envio falha (fica no log) e o admin usa
// os botões de WhatsApp do painel.
// Último erro do Resend (o painel mostra o motivo no botão "e-mails de exemplo").
let ultimoErro = null
export const ultimoErroEmail = () => ultimoErro
// Aceita o valor com aspas ou espaços em volta (erro comum ao colar na Vercel).
export const remetenteConfigurado = () => String(process.env.NOTIFY_FROM || '').trim().replace(/^(["'])(.*)\1$/, '$2').trim()
export const remetenteEmail = () => remetenteConfigurado() || 'APHAM <onboarding@resend.dev>'

// Cota do Resend esgotada (do dia ou do mês, no último erro): não adianta insistir agora.
export const cotaEmailEsgotada = () => Boolean(ultimoErro) && /quota/i.test(`${ultimoErro.nome || ''} ${ultimoErro.msg || ''}`)

// O Resend aceita cerca de 2 envios por segundo. Os e-mails de uma mesma execução
// saem em fila, um a cada INTERVALO_EMAIL; se mesmo assim vier o limite por
// segundo (outra parte do site enviando ao mesmo tempo), espera e tenta de novo.
const INTERVALO_EMAIL = 550
const TENTATIVAS_EMAIL = 3
let proximaVaga = 0
async function aguardarVaga() {
  const agora = Date.now()
  if (proximaVaga - agora > 60e3) proximaVaga = agora // relógio do servidor acertado para trás
  const vaga = Math.max(agora, proximaVaga)
  proximaVaga = vaga + INTERVALO_EMAIL
  if (vaga > agora) await new Promise((res) => setTimeout(res, vaga - agora))
}

// Devolve true só se o Resend aceitou o e-mail.
export async function enviarEmail({ para, assunto, texto, anexos }) {
  const key = process.env.RESEND_API_KEY
  if (!key || !para) return false
  for (let tentativa = 1; ; tentativa++) {
    await aguardarVaga()
    let r
    try {
      r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: remetenteEmail(),
          to: para,
          subject: assunto,
          text: texto,
          ...(anexos?.length ? { attachments: anexos.map((a) => ({ filename: a.arquivo, content: a.base64 })) } : {}),
        }),
        signal: AbortSignal.timeout(anexos?.length ? 15000 : 8000),
      })
    } catch (e) {
      // Sem resposta (internet, tempo esgotado): não repete, porque o e-mail pode ter saído.
      ultimoErro = { status: 0, msg: String(e.message || e).slice(0, 200) }
      console.error('email', String(e))
      return false
    }
    if (r.ok) return true
    const corpo = (await r.text()).slice(0, 300)
    let msg = corpo
    let nome = ''
    try {
      const j = JSON.parse(corpo)
      msg = j.message || corpo
      nome = j.name || ''
    } catch {}
    ultimoErro = { status: r.status, msg: String(msg).slice(0, 200), nome: String(nome).slice(0, 60) }
    console.error('email', r.status, corpo)
    const limitePorSegundo = r.status === 429 && !cotaEmailEsgotada()
    if (!limitePorSegundo || tentativa >= TENTATIVAS_EMAIL) return false
    const segundos = Math.min(Math.max(Number(r.headers.get('retry-after')) || 1, 1), 5)
    await new Promise((res) => setTimeout(res, segundos * 1000))
  }
}
export const avisarApham = (assunto, texto) => enviarEmail({ para: process.env.NOTIFY_EMAIL, assunto, texto })

// E-mail ao doador com o recibo em PDF do pagamento anexado. Se o PDF falhar,
// o e-mail sai mesmo assim (o recibo continua disponível pelo link de gestão).
export async function enviarComRecibo(row, pagamentoId, email) {
  let recibo = null
  try {
    recibo = await reciboDoPagamento(row, pagamentoId)
  } catch (e) {
    console.error('recibo', row.id, String(e))
  }
  const texto = recibo ? email.texto.replace(assinaturaEmail, `\n\n📎 O recibo desta doação (PDF, nº ${recibo.numero}) vai em anexo.${assinaturaEmail}`) : email.texto
  return enviarEmail({ para: row.data.email, assunto: email.assunto, texto, anexos: recibo ? [recibo] : [] })
}

const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || 'Olá'
const assinaturaEmail = '\n\n"Nós Acreditamos... Com Fé, Esperança & Amor!"\nAPHAM — Associação de Praticantes de Handebol do Marajó\nBreves — Marajó — PA · www.handebolmarajo.org'
const comoPagar = (d) => (d.metodo === 'boleto' ? 'gerar o boleto' : 'pagar com Pix')
// "do seu apadrinhamento" (padrinho) ou "da sua parceria" (empresa parceira).
const doSeu = (d) => (ehParceiro(d) ? 'da sua parceria' : 'do seu apadrinhamento')
const Seu = (d) => (ehParceiro(d) ? 'Sua parceria' : 'Seu apadrinhamento')
const PARA_ONDE_PARCEIRO = 'a merenda dos alunos atletas e os materiais esportivos das aulas (bolas, cones e equipamentos de treino)'

export const emails = {
  boasVindas: (d) => ({
    assunto: ehParceiro(d) ? `Bem-vindos, Parceiros do Projeto! 🤝` : 'Obrigado por apadrinhar um Kit do Aluno Atleta! 💛',
    texto:
      `${primeiroNome(d.nome)}, muito obrigado!\n\n` +
      (ehParceiro(d) ? `A ${d.empresa} agora é Parceira do Projeto da APHAM. ` : `Você agora é padrinho(a) de um Kit do Aluno Atleta da APHAM. `) +
      (d.metodo === 'cartao_parcelado'
        ? `O valor foi pago no cartão de crédito.\n\n`
        : d.metodo === 'cartao'
          ? `Sua doação de ${brl(d.valor)} por mês é cobrada no cartão.\n\n`
          : `A contribuição é de ${brl(d.valor)} por mês (${d.parcelasTotal} parcelas). Perto de cada vencimento mandamos um lembrete com o link para ${comoPagar(d)}.\n\n`) +
      (ehParceiro(d) ? `A doação ajuda a manter ${PARA_ONDE_PARCEIRO}.\n\n` : `Todo o valor vai para o Kit do Aluno Atleta: ${KIT}. A meta é garantir um kit para cada um dos alunos atletas do Projeto Escola de Esportes.\n\n`) +
      `Para acompanhar ${ehParceiro(d) ? 'a parceria' : 'o seu apadrinhamento'} e pagar as próximas parcelas, use este link (guarde este e-mail):\n` +
      `${linkGestao(d)}` +
      assinaturaEmail,
  }),
  lembrete: (d) =>
    ['pix', 'boleto'].includes(d.metodo)
      ? {
          assunto: `Sua contribuição de ${brl(d.valor)} vence em ${dataBR(d.proximaCobranca)}`,
          texto:
            `${primeiroNome(d.nome)}, passando para lembrar: no dia ${dataBR(d.proximaCobranca)} vence a parcela ${Number(d.parcelasPagas) + 1} de ${d.parcelasTotal} ${doSeu(d)} (${brl(d.valor)}).\n\n` +
            `Para ${comoPagar(d)}, use este link: ${linkGestao(d)}\n\nObrigado por continuar com a gente! 💛` +
            assinaturaEmail,
        }
      : {
          assunto: `Sua doação de ${brl(d.valor)} será cobrada em ${dataBR(d.proximaCobranca)}`,
          texto:
            `${primeiroNome(d.nome)}, passando para lembrar: no dia ${dataBR(d.proximaCobranca)} a sua doação mensal de ${brl(d.valor)} para a APHAM será cobrada no cartão. Obrigado! 💛\n\n` +
            `Se precisar trocar o cartão: ${linkGestao(d)}` +
            assinaturaEmail,
        },
  venceHoje: (d) => ({
    assunto: `Hoje vence a sua contribuição de ${brl(d.valor)} 💛`,
    texto:
      `${primeiroNome(d.nome)}, hoje vence a parcela ${Number(d.parcelasPagas) + 1} de ${d.parcelasTotal} ${doSeu(d)} (${brl(d.valor)}).\n\n` +
      `Para ${comoPagar(d)}: ${linkGestao(d)}\n\n${ehParceiro(d) ? 'Obrigado por ser Parceiro do Projeto!' : 'Obrigado por apadrinhar um Kit do Aluno Atleta!'}` +
      assinaturaEmail,
  }),
  recusado: (d) =>
    ['pix', 'boleto'].includes(d.metodo)
      ? {
          assunto: 'Sua contribuição para a APHAM está em aberto',
          texto:
            `${primeiroNome(d.nome)}, a parcela ${Number(d.parcelasPagas) + 1} de ${d.parcelasTotal} ${doSeu(d)} (${brl(d.valor)}, vencimento ${dataBR(d.proximaCobranca)}) ainda não foi paga.\n\n` +
            `Se puder, use este link para ${comoPagar(d)}: ${linkGestao(d)}\n\nObrigado por apoiar os nossos alunos atletas! 💛` +
            assinaturaEmail,
        }
      : {
          assunto: 'Não conseguimos cobrar a sua doação para a APHAM',
          texto:
            `${primeiroNome(d.nome)}, o cartão não aprovou a cobrança da sua doação mensal de ${brl(d.valor)}. O Mercado Pago vai tentar de novo nos próximos dias.\n\n` +
            `Se quiser, troque o cartão por aqui: ${linkGestao(d)}` +
            assinaturaEmail,
        },
  recebidoParcela: (d) => ({
    assunto: `Recebemos a parcela ${d.parcelasPagas} de ${d.parcelasTotal}. Obrigado! 💛`,
    texto:
      `${primeiroNome(d.nome)}, recebemos a parcela ${d.parcelasPagas} de ${d.parcelasTotal} ${doSeu(d)}. Muito obrigado!\n\n` +
      `A próxima vence em ${dataBR(d.proximaCobranca)}. ${Seu(d)}: ${linkGestao(d)}` +
      assinaturaEmail,
  }),
  concluida: (d) => ({
    assunto: ehParceiro(d) ? 'Parceria completa! Obrigado 🤝' : 'Você completou o apadrinhamento! 💛',
    texto:
      (ehParceiro(d)
        ? `${primeiroNome(d.nome)}, recebemos a última parcela: a ${d.empresa} completou a parceria de ${d.campanha || 'este ano'} com a APHAM. `
        : `${primeiroNome(d.nome)}, recebemos a última parcela: você completou o apadrinhamento do Kit do Aluno Atleta na campanha ${d.campanha || ''}. `) +
      `Muito obrigado por fazer parte dessa história!\n\n${Seu(d)}: ${linkGestao(d)}` +
      assinaturaEmail,
  }),
  agradecimento: (d) => ({
    assunto: 'Recebemos a sua doação. Obrigado! 💛',
    texto:
      `${primeiroNome(d.nome)}, recebemos a sua doação de ${brl(d.valor)}. Muito obrigado!\n\n` +
      'Ela ajuda a manter os treinos, os projetos e as ações sociais da APHAM no Marajó.\n\n' +
      `Quer ir além? Apadrinhe o Kit do Aluno Atleta: ${SITE()}/apadrinhe` +
      assinaturaEmail,
  }),
  cancelada: (d) => ({
    assunto: ehParceiro(d) ? 'Sua parceria foi cancelada' : 'Seu apadrinhamento foi cancelado',
    texto:
      (ehParceiro(d)
        ? `${primeiroNome(d.nome)}, a parceria da ${d.empresa} foi cancelada e não haverá novas cobranças. Obrigado por tudo o que vocês fizeram pelos nossos alunos atletas. Se quiserem voltar, é só acessar ${SITE()}/parceiros 🤝`
        : `${primeiroNome(d.nome)}, o seu apadrinhamento foi cancelado e não haverá novas cobranças. Obrigado por tudo o que você fez pelos nossos alunos atletas. Se quiser voltar, é só acessar ${SITE()}/apadrinhe 💛`) +
      assinaturaEmail,
  }),
}
