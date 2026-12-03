import { supabaseOk, sb, usuarioAdmin } from './_lib/supabase.js'
import {
  mpOk,
  criarOrder,
  lerOrder,
  normalizarOrder,
  criarAssinatura,
  lerAssinatura,
  alterarAssinatura,
  normalizarAssinatura,
} from './_lib/mercadopago.js'
import {
  SITE,
  LIMITES,
  METODOS_MENSAL,
  LIMITE_TENTATIVAS_HORA,
  LIMITE_RECUSAS_HORA,
  arred,
  brl,
  hojeBelem,
  novoId,
  idempotencia,
  novoToken,
  tokenConfere,
  hashIp,
  tentativasRecentes,
  lerDoacao,
  criarDoacao,
  atualizar,
  publicoDoacao,
  podePagarPix,
  patchAssinatura,
  aplicarOrder,
  resumoPadrinho,
  enviarEmail,
  avisarApham,
  emails,
  linkGestao,
} from './_lib/doacao.js'

// ============================================================================
//  /api/doacao — doações online da APHAM pelo Mercado Pago.
//
//  GET → contador público da campanha { padrinhos, meta } (sem dados pessoais).
//  POST { acao, ... }:
//    avulsa        doação única (Pix ou cartão), dados do Payment Brick
//    mensal        "Apadrinhe um aluno-atleta": metodo "cartao" (assinatura) ou
//                  "pix" (Pix todo mês; já devolve o QR do 1º mês)
//    status        situação do Pix em aberto (a tela do QR consulta)
//    minha         o doador vê a própria doação (id + token do link)
//    pagarPix      gera o QR do mês (Pix mensal)
//    trocarCartao / alterarValor / cancelar      gestão pelo próprio doador
//    admin-cancelar / admin-sincronizar          só o admin logado
//
//  Regras: o valor é sempre validado aqui; a mesma `chave` (uma por tentativa,
//  gerada no navegador) nunca cobra duas vezes; cada IP tem limite de tentativas
//  por hora (protege contra teste de cartão roubado); a doação é gravada antes
//  de ir ao Mercado Pago, para nenhum pagamento ficar sem registro.
// ============================================================================

const txt = (v, max = 120) => String(v ?? '').trim().slice(0, max)
const dig = (v) => String(v ?? '').replace(/\D/g, '')
const reais = (v) => Number(v).toFixed(2)
const RAZAO_MENSAL = 'Apadrinhe um aluno-atleta — APHAM'
// Tentativas de cartão por doação (o doador pode trocar de cartão após uma recusa).
const MAX_TENTATIVAS_CARTAO = 3
const FINALIZADAS = ['recusada', 'cancelada']
const DESCRICAO = { avulsa: 'Doação para a APHAM', mensal: 'Doação mensal — Apadrinhe um aluno-atleta (APHAM)' }

class ErroDoacao extends Error {
  constructor(status, msg) {
    super(msg)
    this.http = status
  }
}
const falha = (status, msg) => {
  throw new ErroDoacao(status, msg)
}

function validarDoador(b, tipo) {
  const nome = txt(b.nome)
  const email = txt(b.email, 160).toLowerCase()
  const telefone = txt(b.telefone, 30)
  const valor = arred(b.valor)
  const { min, max } = LIMITES[tipo]
  if (nome.length < 2) falha(400, 'Informe o seu nome.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) falha(400, 'Informe um e-mail válido (é para onde vai o recibo).')
  if (tipo === 'mensal' && dig(telefone).length < 10) falha(400, 'Informe o WhatsApp com DDD.')
  if (!(valor >= min && valor <= max)) falha(400, tipo === 'mensal' ? `A doação mensal é a partir de ${brl(min)} (R$ 1 por dia).` : `O valor deve ser entre ${brl(min)} e ${brl(max)}.`)
  return { nome, email, telefone, valor }
}

// Robôs (campo escondido preenchido) e excesso de tentativas pelo mesmo IP.
async function protegerEnvio(req, b) {
  if (b.site) falha(400, 'Envio inválido.')
  const ipHash = hashIp(req)
  const t = await tentativasRecentes(ipHash)
  if (t.recusas >= LIMITE_RECUSAS_HORA || t.total >= LIMITE_TENTATIVAS_HORA) falha(429, 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.')
  return ipHash
}

async function settings() {
  const [row] = (await sb('settings?select=data&id=eq.1')) || []
  return row?.data || {}
}

async function contador() {
  const rows = (await sb('doacoes_online?select=tipo:data->>tipo,status:data->>status')) || []
  const padrinhos = rows.filter((r) => r.tipo === 'mensal' && ['ativa', 'atrasada'].includes(r.status)).length
  const s = await settings()
  return { padrinhos, meta: Number(s.metaPadrinhos) || 120, ligado: s.doacoesOnline === true }
}

// Novas doações só com o interruptor ligado (Admin → Apadrinhamento). Quem já doa
// continua podendo ver, pagar o Pix do mês, mudar o valor ou cancelar.
async function exigirLigado() {
  if ((await settings()).doacoesOnline !== true) falha(503, 'As doações online começam em breve. Enquanto isso, doe pelo Pix comunicacao.apham@gmail.com.')
}

// Erro do Mercado Pago → mensagem para o doador (o detalhe técnico vai para o log).
function erroMp(e, padrao) {
  console.error('doacao mp', e.status, JSON.stringify(e.detalhe || String(e)).slice(0, 600))
  if (e.name === 'TimeoutError' || !e.status || e.status >= 500) return new ErroDoacao(502, 'O Mercado Pago não respondeu agora. Tente de novo em instantes.')
  return new ErroDoacao(400, padrao)
}

// Cria uma order de Pix (ou cartão) para uma doação.
async function criarOrderDoacao(d, { formData = {}, tipoCartao, chave, sufixo }) {
  const pix = !formData.payment_method_id || formData.payment_method_id === 'pix'
  const [nome, ...sobrenome] = d.nome.split(' ')
  const ident = formData.payer?.identification
  const order = await criarOrder(
    {
      type: 'online',
      processing_mode: 'automatic',
      total_amount: reais(d.valor),
      external_reference: d.id,
      description: DESCRICAO[d.tipo],
      payer: {
        email: formData.payer?.email || d.email,
        first_name: nome,
        ...(sobrenome.length ? { last_name: sobrenome.join(' ') } : {}),
        ...(ident?.number ? { identification: { type: ident.type, number: String(ident.number) } } : {}),
      },
      items: [{ title: d.tipo === 'mensal' ? 'Doação mensal — APHAM' : 'Doação — APHAM (handebol no Marajó)', unit_price: reais(d.valor), quantity: 1, external_code: 'doacao' }],
      transactions: {
        payments: [
          {
            amount: reais(d.valor),
            ...(pix ? { expiration_time: 'PT30M' } : {}),
            payment_method: pix
              ? { id: 'pix', type: 'bank_transfer' }
              : {
                  id: formData.payment_method_id,
                  type: tipoCartao === 'debit_card' ? 'debit_card' : 'credit_card',
                  token: formData.token,
                  installments: Number(formData.installments) || 1,
                  statement_descriptor: 'APHAM DOACAO',
                },
          },
        ],
      },
    },
    idempotencia(chave, sufixo)
  )
  return normalizarOrder(order)
}

// ------------------------------------------------------------------ ações

async function doacaoAvulsa(req, b) {
  if (!mpOk()) falha(503, 'Pagamento online ainda não configurado.')
  await exigirLigado()
  const ipHash = await protegerEnvio(req, b)
  const v = validarDoador(b, 'avulsa')
  const formData = b.formData || {}
  const pix = formData.payment_method_id === 'pix'
  if (!pix && !formData.token) falha(400, 'Preencha os dados do cartão.')
  const nova = { id: novoId('avulsa', b.chave), tipo: 'avulsa', ...v, token: novoToken(), status: 'criando', ipHash, criadoEm: new Date().toISOString() }
  let row = await criarDoacao(nova)
  // Envio repetido de uma doação que já foi ao Mercado Pago: devolve o que já existe
  // (a não ser que a tentativa anterior tenha sido recusada: aí tenta de novo).
  if (row.existente && row.data.pagamento?.id && !FINALIZADAS.includes(row.data.status)) {
    const mp = normalizarOrder(await lerOrder(row.data.pagamento.id))
    return { id: row.id, token: row.data.token, pagamento: mp.status, statusDetalhe: mp.detalhe, pix: mp.pix }
  }
  const tentativa = (Number(row.data.tentativas) || 0) + 1
  if (tentativa > MAX_TENTATIVAS_CARTAO) falha(429, 'Muitas tentativas nesta doação. Recarregue a página e tente de novo mais tarde.')
  ;({ row } = await atualizar(row, { tentativas: tentativa }))
  let mp
  try {
    mp = await criarOrderDoacao(row.data, { formData, tipoCartao: b.tipoCartao, chave: b.chave, sufixo: `avulsa-${tentativa}` })
  } catch (e) {
    await atualizar(row, { status: 'recusada', erro: String(e.message).slice(0, 200) })
    throw erroMp(e, 'O Mercado Pago não aceitou os dados do pagamento. Confira e tente de novo.')
  }
  row = await aplicarOrder(row, mp)
  return { id: row.id, token: row.data.token, pagamento: mp.status, statusDetalhe: mp.detalhe, pix: pix ? mp.pix : null }
}

async function doacaoMensal(req, b) {
  if (!mpOk()) falha(503, 'Pagamento online ainda não configurado.')
  await exigirLigado()
  const metodo = METODOS_MENSAL.includes(b.metodo) ? b.metodo : 'cartao'
  const ipHash = await protegerEnvio(req, b)
  const v = validarDoador(b, 'mensal')
  if (metodo === 'cartao' && !b.cardToken) falha(400, 'Preencha os dados do cartão.')
  const hoje = hojeBelem()
  const nova = {
    id: novoId('mensal', b.chave),
    tipo: 'mensal',
    metodo,
    ...v,
    token: novoToken(),
    status: 'pendente',
    diaCobranca: Math.min(Number(hoje.slice(8, 10)), 28),
    proximaCobranca: metodo === 'pix' ? hoje : null,
    pagamentos: [],
    totalPago: 0,
    ipHash,
    criadoEm: new Date().toISOString(),
  }
  let row = await criarDoacao(nova)

  // ---- Pix todo mês: grava e já devolve o QR do primeiro mês.
  if (metodo === 'pix') {
    const r = await gerarPixMensal(row, b.chave)
    return { id: row.id, token: row.data.token, status: row.data.status, pix: r.pix, pagamento: r.pagamento }
  }

  // ---- Cartão: assinatura do Mercado Pago (cobra todo mês sozinha).
  if (row.existente && row.data.mpId) return { id: row.id, token: row.data.token, status: row.data.status, link: linkGestao(row.data) }
  const tentativa = (Number(row.data.tentativas) || 0) + 1
  if (tentativa > MAX_TENTATIVAS_CARTAO) falha(429, 'Muitas tentativas nesta doação. Recarregue a página e tente de novo mais tarde.')
  ;({ row } = await atualizar(row, { tentativas: tentativa, status: 'pendente' }))
  let a
  try {
    a = normalizarAssinatura(
      await criarAssinatura(
        {
          reason: RAZAO_MENSAL,
          external_reference: row.id,
          payer_email: txt(b.emailCartao, 160) || v.email,
          card_token_id: String(b.cardToken),
          auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: v.valor, currency_id: 'BRL' },
          back_url: `${SITE()}/doe`,
          status: 'authorized',
        },
        idempotencia(b.chave, `assinatura-${tentativa}`)
      )
    )
  } catch (e) {
    await atualizar(row, { status: 'recusada', erro: String(e.message).slice(0, 200) })
    throw erroMp(e, 'O cartão não foi aceito para a doação mensal. Confira os dados ou use outro cartão de crédito.')
  }
  ;({ row } = await atualizar(row, patchAssinatura(row, a)))
  const d = row.data
  const enviado = await enviarEmail({ para: d.email, ...emails.boasVindas(d) })
  await avisarApham(`Novo padrinho: ${d.nome} — ${brl(d.valor)}/mês`, resumoPadrinho(d))
  return { id: row.id, token: d.token, status: d.status, emailEnviado: enviado, link: linkGestao(d) }
}

// QR do Pix mensal. Reaproveita o QR em aberto por até 25 minutos.
async function gerarPixMensal(row, chave) {
  const d = row.data
  const aberto = d.cobrancaPix
  if (aberto?.orderId && Date.now() - Date.parse(aberto.criadoEm) < 25 * 60e3 && Number(aberto.valor) === Number(d.valor)) {
    const mp = normalizarOrder(await lerOrder(aberto.orderId))
    if (mp.status === 'aguardando' && mp.pix) return { pix: mp.pix, pagamento: mp.status }
    if (mp.status === 'aprovado') {
      await aplicarOrder(row, mp)
      return { pix: null, pagamento: 'aprovado' }
    }
  }
  let mp
  try {
    mp = await criarOrderDoacao(d, { chave, sufixo: `pix-${d.proximaCobranca || 'inicio'}-${Math.floor(Date.now() / (25 * 60e3))}` })
  } catch (e) {
    throw erroMp(e, 'Não foi possível gerar o Pix agora. Tente de novo.')
  }
  await atualizar(row, { cobrancaPix: { orderId: mp.id, criadoEm: new Date().toISOString(), valor: d.valor } })
  return { pix: mp.pix, pagamento: mp.status }
}

// Ações com o link do doador (id + token).
async function gestao(acao, b) {
  let row = await lerDoacao(txt(b.id, 80))
  if (!row || !tokenConfere(row, b.token)) falha(404, 'Doação não encontrada. Confira o link.')
  const d = row.data

  if (acao === 'status') {
    const orderId = d.tipo === 'avulsa' ? d.pagamento?.id : d.cobrancaPix?.orderId
    if (!orderId) {
      const pago = d.tipo === 'avulsa' ? d.status === 'aprovada' : d.status === 'ativa' && (d.pagamentos || []).some((p) => p.status === 'aprovado')
      return { pagamento: pago ? 'aprovado' : 'aguardando' }
    }
    const mp = normalizarOrder(await lerOrder(orderId))
    if (mp.status !== 'aguardando') await aplicarOrder(row, mp)
    return { pagamento: mp.status }
  }

  if (acao === 'minha') {
    if (d.tipo === 'mensal' && d.metodo !== 'pix' && d.mpId && mpOk()) {
      try {
        ;({ row } = await atualizar(row, patchAssinatura(row, normalizarAssinatura(await lerAssinatura(d.mpId)))))
      } catch (e) {
        console.error('doacao minha sync', e.status || String(e))
      }
    }
    return { doacao: publicoDoacao(row) }
  }

  if (d.tipo !== 'mensal') falha(400, 'Só a doação mensal pode ser alterada.')
  if (d.status === 'cancelada') falha(400, 'Esta doação já foi cancelada.')
  const pix = d.metodo === 'pix'

  if (acao === 'pagarPix') {
    if (!pix) falha(400, 'Esta doação é no cartão.')
    if (!podePagarPix(d)) falha(400, 'A doação deste mês já está paga. Obrigado!')
    if (!mpOk()) falha(503, 'Pagamento online ainda não configurado.')
    return await gerarPixMensal(row)
  }

  if (acao === 'trocarCartao') {
    if (pix) falha(400, 'Esta doação é por Pix.')
    if (!b.cardToken) falha(400, 'Preencha os dados do novo cartão.')
    try {
      await alterarAssinatura(d.mpId, { card_token_id: String(b.cardToken) })
    } catch (e) {
      throw erroMp(e, 'O novo cartão não foi aceito. Confira os dados ou use outro cartão de crédito.')
    }
    ;({ row } = await atualizar(row, { cartaoTrocadoEm: new Date().toISOString() }))
    return { doacao: publicoDoacao(row) }
  }

  if (acao === 'alterarValor') {
    const valor = arred(b.valor)
    const { min, max } = LIMITES.mensal
    if (!(valor >= min && valor <= max)) falha(400, `A doação mensal é a partir de ${brl(min)} (R$ 1 por dia).`)
    if (!pix) {
      try {
        await alterarAssinatura(d.mpId, { auto_recurring: { transaction_amount: valor, currency_id: 'BRL' } })
      } catch (e) {
        throw erroMp(e, 'Não foi possível mudar o valor agora.')
      }
    }
    ;({ row } = await atualizar(row, { valor, cobrancaPix: null }))
    await avisarApham(`Padrinho mudou o valor: ${d.nome}`, `${d.nome} mudou a doação mensal de ${brl(d.valor)} para ${brl(valor)}.`)
    return { doacao: publicoDoacao(row) }
  }

  if (acao === 'cancelar') {
    if (!pix && d.mpId) {
      try {
        await alterarAssinatura(d.mpId, { status: 'cancelled' })
      } catch (e) {
        throw erroMp(e, 'Não foi possível cancelar agora. Tente de novo.')
      }
    }
    ;({ row } = await atualizar(row, { status: 'cancelada', canceladoEm: new Date().toISOString(), motivoCancelamento: txt(b.motivo, 300), canceladoPor: 'doador', cobrancaPix: null }))
    await enviarEmail({ para: d.email, ...emails.cancelada(row.data) })
    await avisarApham(`Padrinho cancelou: ${d.nome}`, `${d.nome} cancelou a doação mensal de ${brl(d.valor)}.${b.motivo ? `\nMotivo: ${txt(b.motivo, 300)}` : ''}\nWhatsApp: ${d.telefone}`)
    return { doacao: publicoDoacao(row) }
  }
  falha(400, 'Ação inválida.')
}

async function admin(req, acao, b) {
  if (!(await usuarioAdmin(req))) falha(401, 'Entre no painel como administrador.')
  let row = await lerDoacao(txt(b.id, 80))
  if (!row) falha(404, 'Doação não encontrada.')
  const d = row.data
  if (d.tipo !== 'mensal') falha(400, 'Só vale para doação mensal.')
  if (acao === 'admin-cancelar') {
    if (d.status !== 'cancelada' && d.metodo !== 'pix' && d.mpId) await alterarAssinatura(d.mpId, { status: 'cancelled' })
    ;({ row } = await atualizar(row, { status: 'cancelada', canceladoEm: d.canceladoEm || new Date().toISOString(), canceladoPor: 'admin', cobrancaPix: null }))
  } else if (d.metodo !== 'pix' && d.mpId) {
    ;({ row } = await atualizar(row, patchAssinatura(row, normalizarAssinatura(await lerAssinatura(d.mpId)))))
  }
  return { row }
}

export default async function handler(req, res) {
  if (!supabaseOk()) return res.status(503).json({ ok: false, erro: 'Doações online ainda não configuradas.' })

  if (req.method === 'GET') {
    try {
      res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300')
      const c = await contador()
      return res.status(200).json({ ok: true, configurado: mpOk() && c.ligado, padrinhos: c.padrinhos, meta: c.meta })
    } catch (e) {
      // Tabela ainda não criada (supabase/apadrinhamento.sql): a página mostra só o Pix direto.
      console.error('doacao contador', String(e))
      res.setHeader('Cache-Control', 'no-store')
      return res.status(200).json({ ok: true, configurado: false, padrinhos: 0, meta: 120 })
    }
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false, erro: 'Método não permitido' })
  const b = req.body && typeof req.body === 'object' ? req.body : {}
  const acao = String(b.acao || '')
  res.setHeader('Cache-Control', 'no-store')

  try {
    let r
    if (acao === 'avulsa') r = await doacaoAvulsa(req, b)
    else if (acao === 'mensal') r = await doacaoMensal(req, b)
    else if (['status', 'minha', 'pagarPix', 'trocarCartao', 'alterarValor', 'cancelar'].includes(acao)) r = await gestao(acao, b)
    else if (acao === 'admin-cancelar' || acao === 'admin-sincronizar') r = await admin(req, acao, b)
    else falha(400, 'Ação inválida.')
    return res.status(200).json({ ok: true, ...r })
  } catch (e) {
    if (e instanceof ErroDoacao) return res.status(e.http).json({ ok: false, erro: e.message })
    if (e.status) {
      const er = erroMp(e, 'O Mercado Pago recusou a operação. Tente de novo.')
      return res.status(er.http).json({ ok: false, erro: er.message })
    }
    console.error('doacao', acao, e)
    return res.status(500).json({ ok: false, erro: 'Não foi possível concluir agora. Tente de novo.' })
  }
}
