import { supabaseOk, sb, usuarioAdmin, lerTudo } from './_lib/supabase.js'
import { contaDoacoes } from '../src/data/contaDoacoes.js'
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
  MAX_PARCELAS_CARTAO,
  LIMITE_TENTATIVAS_HORA,
  LIMITE_RECUSAS_HORA,
  PADRINHO_ATIVO,
  kitsDaCampanha,
  arred,
  brl,
  campanha,
  vencimentosRestantes,
  cpfValido,
  cnpjValido,
  ehParceiro,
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
  podePagarParcela,
  patchAssinatura,
  aplicarOrder,
  orderEmAberto,
  conferirOrder,
  resumoPadrinho,
  enviarEmail,
  enviarComRecibo,
  ultimoErroEmail,
  listarDoacoes,
  remetenteEmail,
  remetenteConfigurado,
  avisarApham,
  emails,
  linkGestao,
} from './_lib/doacao.js'
import { reciboDoPagamento, verificarRecibo, ID_CONFIG_RECIBO } from './_lib/recibo.js'

// ============================================================================
//  /api/doacao — doações online da APHAM pelo Mercado Pago.
//
//  GET → dados públicos da campanha: { padrinhos, meta, campanha: { ano, valor,
//        parcelas } } (sem nenhum dado pessoal).
//  POST { acao, ... }:
//    mensal        adesão à campanha "Apadrinhe o Kit do Aluno Atleta" (um kit)
//                  + metodo "pix" | "boleto" (já devolve o 1º Pix/boleto) |
//                  "cartao_parcelado" (total em até 10x, dados do Payment Brick).
//                  Com perfil "parceiro": empresa Parceira do Projeto (empresa,
//                  CNPJ e valor mensal escolhido).
//    avulsa        doação única (Pix ou cartão), qualquer valor
//    status        situação do Pix/boleto/pagamento em aberto
//    minha         o doador vê a própria doação (id + token do link)
//    pagarParcela  gera o Pix ou boleto da próxima parcela (alias: pagarPix)
//    cancelar      encerra as próximas parcelas (Pix/boleto)
//    trocarCartao  (assinatura mensal no cartão, modo antigo)
//    recibo        recibo em PDF (base64) de um pagamento aprovado (pagamentoId)
//    admin-cancelar / admin-sincronizar / admin-recibo      só o admin logado
//
//  Regras: valores sempre definidos aqui (R$ 30 fixos, parcelas até novembro);
//  a mesma `chave` (uma por tentativa, gerada no navegador) nunca cobra duas
//  vezes; limite de tentativas por IP (teste de cartão roubado); a doação é
//  gravada antes de ir ao Mercado Pago; novas adesões só com o interruptor de
//  Admin → Apadrinhamento ligado.
// ============================================================================

const txt = (v, max = 120) => String(v ?? '').trim().slice(0, max)
const dig = (v) => String(v ?? '').replace(/\D/g, '')
const reais = (v) => Number(v).toFixed(2)
const RAZAO_MENSAL = 'Apadrinhe o Kit do Aluno Atleta — APHAM'
const RAZAO_PARCEIRO = 'Parceiros do Projeto — APHAM'
const razao = (d) => (ehParceiro(d) ? RAZAO_PARCEIRO : RAZAO_MENSAL)
const programa = (d) => (ehParceiro(d) ? 'parceria' : 'apadrinhamento')
const MAX_TENTATIVAS_CARTAO = 3
const FINALIZADAS = ['recusada', 'cancelada']
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')

class ErroDoacao extends Error {
  constructor(status, msg) {
    super(msg)
    this.http = status
  }
}
const falha = (status, msg) => {
  throw new ErroDoacao(status, msg)
}

function validarDoador(b, nomeCompleto = false) {
  const nome = txt(b.nome).replace(/\s+/g, ' ')
  const email = txt(b.email, 160).toLowerCase()
  const telefone = txt(b.telefone, 30)
  if (nome.length < 2) falha(400, 'Informe o seu nome.')
  if (nomeCompleto && !nome.includes(' ')) falha(400, 'Informe o seu nome completo (nome e sobrenome).')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) falha(400, 'Informe um e-mail válido (é para onde vai o recibo).')
  // CPF é opcional: quando vem, sai no recibo da doação.
  const cpf = dig(b.cpf)
  if (cpf && !cpfValido(cpf)) falha(400, 'O CPF informado não é válido. Confira ou deixe em branco.')
  return { nome, email, telefone, ...(cpf ? { documento: cpf } : {}) }
}

// Boleto registrado: CPF (ou o CNPJ da empresa parceira) e endereço de quem paga.
function validarPagador(b, cnpj) {
  const p = b.pagador || {}
  const cpf = dig(p.cpf)
  if (!cnpj && !cpfValido(cpf)) falha(400, 'Para o boleto, informe um CPF válido.')
  const endereco = {
    cep: dig(p.cep).slice(0, 8),
    rua: txt(p.rua, 120),
    numero: txt(p.numero, 20) || 'S/N',
    bairro: txt(p.bairro, 80),
    cidade: txt(p.cidade, 80),
    uf: txt(p.uf, 2).toUpperCase(),
    complemento: txt(p.complemento, 80),
  }
  if (endereco.cep.length !== 8 || !endereco.rua || !endereco.bairro || !endereco.cidade || !UFS.includes(endereco.uf)) falha(400, 'Para o boleto, preencha o endereço completo (CEP, rua, bairro, cidade e UF).')
  return cnpj ? { cnpj, endereco } : { cpf, endereco }
}

// Robôs (campo escondido preenchido) e excesso de tentativas pelo mesmo IP.
// Doações pagas não contam no limite. Cartões recusados só travam novas tentativas
// com cartão: o Pix não serve para testar cartão roubado.
async function protegerEnvio(req, b, { cartao = false } = {}) {
  if (b.site) falha(400, 'Envio inválido.')
  const ipHash = hashIp(req)
  const t = await tentativasRecentes(ipHash)
  if (t.semPagamento >= LIMITE_TENTATIVAS_HORA) falha(429, 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.')
  if (cartao && t.recusas >= LIMITE_RECUSAS_HORA) falha(429, 'Muitos cartões recusados por esta internet na última hora. Espere alguns minutos ou doe com Pix.')
  return ipHash
}

async function settings() {
  const [row] = (await sb('settings?select=data&id=eq.1')) || []
  return row?.data || {}
}

// Pausa de emergência (Admin → Apadrinhamento) bloqueia doações novas. As
// adesões de padrinhos só abrem na data de início da campanha (padrão: 4 de
// janeiro). Quem já doa continua podendo ver, pagar as parcelas e cancelar.
const dataBRCurta = (iso) => iso.split('-').reverse().join('/')
// Antes da data, o admin logado (painel) pode aderir para testar: a adesão fica
// marcada como teste e não entra nos contadores públicos.
async function exigirLiberado({ adesao = false, req = null } = {}) {
  const s = await settings()
  if (s.doacoesPausadas === true) falha(503, `As doações online estão pausadas no momento. Você pode doar pelo Pix ${contaDoacoes.pixChave}.`)
  if (adesao) {
    const c = campanha(s)
    if (!c.aberta && req && (await usuarioAdmin(req))) return { ...s, testeAdmin: true }
    if (!c.aberta) falha(403, `As adesões começam em ${dataBRCurta(c.inicio)}. Enquanto isso, você pode doar pelo Pix ${contaDoacoes.pixChave}.`)
  }
  return s
}

async function dadosPublicos() {
  const todas = await lerTudo(
    'doacoes_online?select=id,tipo:data->>tipo,perfil:data->>perfil,status:data->>status,teste:data->>teste,parcelasTotal:data->>parcelasTotal,destino:data->>destino,valor:data->>valor&order=id'
  )
  const rows = todas.filter((r) => r.teste !== 'true') // adesões de teste do admin não contam
  const s = await settings()
  const c = campanha(s)
  return {
    padrinhos: rows.filter((r) => r.tipo === 'mensal' && r.perfil !== 'parceiro' && PADRINHO_ATIVO.includes(r.status)).length,
    // Kits proporcionais às parcelas, com as doações de padrinho lançadas à mão.
    kits: kitsDaCampanha(rows, c.valor),
    parceiros: rows.filter((r) => r.tipo === 'mensal' && r.perfil === 'parceiro' && PADRINHO_ATIVO.includes(r.status)).length,
    metaParceiros: Number(s.metaParceiros) || 30,
    meta: Number(s.metaPadrinhos) || 150,
    pausadas: s.doacoesPausadas === true,
    campanha: { ano: c.ano, valor: c.valor, dia: c.dia, parcelas: vencimentosRestantes(c).length, inicio: c.inicio, aberta: c.aberta },
  }
}

// Erro do Mercado Pago → mensagem para o doador (o detalhe técnico vai para o log).
function erroMp(e, padrao) {
  console.error('doacao mp', e.status, JSON.stringify(e.detalhe || String(e)).slice(0, 600))
  if (e.name === 'TimeoutError' || !e.status || e.status >= 500) return new ErroDoacao(502, 'O Mercado Pago não respondeu agora. Tente de novo em instantes.')
  return new ErroDoacao(400, padrao)
}

// Order no Mercado Pago para uma doação: Pix, boleto ou cartão.
async function criarOrderDoacao(d, { metodo, valor, formData = {}, tipoCartao, maxParcelas, chave, sufixo, titulo }) {
  // Boleto da empresa parceira sai no nome da empresa (se tiver nome e sobrenome).
  const nomeBoleto = metodo === 'boleto' && ehParceiro(d) && String(d.empresa || '').trim().includes(' ') ? d.empresa : d.nome
  const [nome, ...sobrenome] = String(nomeBoleto).trim().split(/\s+/)
  const ident = metodo === 'boleto' ? (d.pagador.cnpj ? { type: 'CNPJ', number: d.pagador.cnpj } : { type: 'CPF', number: d.pagador.cpf }) : formData.payer?.identification
  const end = d.pagador?.endereco
  let payment_method
  if (metodo === 'pix') payment_method = { id: 'pix', type: 'bank_transfer' }
  else if (metodo === 'boleto') payment_method = { id: 'boleto', type: 'ticket' }
  else {
    const parcelas = Math.min(Math.max(Number(formData.installments) || 1, 1), maxParcelas || 1)
    payment_method = {
      id: formData.payment_method_id,
      type: tipoCartao === 'debit_card' ? 'debit_card' : 'credit_card',
      token: formData.token,
      installments: parcelas,
      statement_descriptor: 'APHAM DOACAO',
    }
  }
  const order = await criarOrder(
    {
      type: 'online',
      processing_mode: 'automatic',
      total_amount: reais(valor),
      external_reference: d.id,
      description: titulo,
      payer: {
        email: formData.payer?.email || d.email,
        first_name: nome,
        ...(sobrenome.length ? { last_name: sobrenome.join(' ') } : {}),
        ...(ident?.number ? { identification: { type: ident.type || 'CPF', number: String(ident.number) } } : {}),
        ...(metodo === 'boleto'
          ? { address: { zip_code: end.cep, street_name: end.rua, street_number: end.numero, neighborhood: end.bairro, city: end.cidade, state: end.uf, ...(end.complemento ? { complement: end.complemento } : {}) } }
          : {}),
      },
      items: [{ title: titulo, unit_price: reais(valor), quantity: 1, external_code: 'doacao' }],
      transactions: {
        payments: [
          {
            amount: reais(valor),
            ...(metodo === 'pix' ? { expiration_time: 'PT30M' } : metodo === 'boleto' ? { expiration_time: 'P3D' } : {}),
            payment_method,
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
  await exigirLiberado()
  const formData = b.formData || {}
  const pix = formData.payment_method_id === 'pix'
  const ipHash = await protegerEnvio(req, b, { cartao: !pix })
  const v = validarDoador(b)
  const valor = arred(b.valor)
  if (!(valor >= LIMITES.avulsa.min && valor <= LIMITES.avulsa.max)) falha(400, `O valor deve ser entre ${brl(LIMITES.avulsa.min)} e ${brl(LIMITES.avulsa.max)}.`)
  if (!pix && !formData.token) falha(400, 'Preencha os dados do cartão.')
  const nova = { id: novoId('avulsa', b.chave), tipo: 'avulsa', ...v, valor, token: novoToken(), status: 'criando', ipHash, criadoEm: new Date().toISOString() }
  let row = await criarDoacao(nova)
  if (row.existente && row.data.pagamento?.id && !FINALIZADAS.includes(row.data.status)) {
    const mp = normalizarOrder(await lerOrder(row.data.pagamento.id))
    return { id: row.id, token: row.data.token, pagamento: mp.status, statusDetalhe: mp.detalhe, pix: mp.pix }
  }
  const tentativa = (Number(row.data.tentativas) || 0) + 1
  if (tentativa > MAX_TENTATIVAS_CARTAO) falha(429, 'Muitas tentativas nesta doação. Recarregue a página e tente de novo mais tarde.')
  ;({ row } = await atualizar(row, { tentativas: tentativa }))
  let mp
  try {
    mp = await criarOrderDoacao(row.data, { metodo: pix ? 'pix' : 'cartao', valor, formData, tipoCartao: b.tipoCartao, maxParcelas: 1, chave: b.chave, sufixo: `avulsa-${tentativa}`, titulo: 'Doação — APHAM (handebol no Marajó)' })
  } catch (e) {
    await atualizar(row, { status: 'recusada', erro: String(e.message).slice(0, 200) })
    throw erroMp(e, 'O Mercado Pago não aceitou os dados do pagamento. Confira e tente de novo.')
  }
  row = await aplicarOrder(row, mp)
  return { id: row.id, token: row.data.token, pagamento: mp.status, statusDetalhe: mp.detalhe, pix: pix ? mp.pix : null }
}

async function adesao(req, b) {
  if (!mpOk()) falha(503, 'Pagamento online ainda não configurado.')
  const s = await exigirLiberado({ adesao: true, req })
  const teste = s.testeAdmin === true
  const parceiro = b.perfil === 'parceiro'
  const metodos = parceiro ? METODOS_MENSAL.filter((m) => m !== 'cartao') : METODOS_MENSAL
  const metodo = metodos.includes(b.metodo) ? b.metodo : 'pix'
  const ipHash = await protegerEnvio(req, b, { cartao: metodo === 'cartao_parcelado' || metodo === 'cartao' })
  const v = validarDoador(b, true)
  if (dig(v.telefone).length < 10) falha(400, 'Informe o WhatsApp com DDD.')
  const c = campanha(s)
  const vencimentos = vencimentosRestantes(c)
  if (!vencimentos.length) falha(400, `As adesões da campanha ${c.ano} estão encerradas. Obrigado pelo interesse!`)
  const id = novoId(parceiro ? 'parceiro' : 'mensal', b.chave)

  // Padrinho: um kit, valor fixo. Parceiro: empresa, CNPJ e valor da empresa.
  let quem
  if (parceiro) {
    const empresa = txt(b.empresa, 120).replace(/\s+/g, ' ')
    const cnpj = dig(b.cnpj)
    const valor = arred(b.valor)
    if (empresa.length < 2) falha(400, 'Informe o nome da empresa.')
    if (!cnpjValido(cnpj)) falha(400, 'Informe um CNPJ válido.')
    if (!(valor >= LIMITES.parceiro.min && valor <= LIMITES.parceiro.max)) falha(400, `O valor mensal deve ser de pelo menos ${brl(LIMITES.parceiro.min)}.`)
    quem = { perfil: 'parceiro', empresa, cnpj, valor }
  } else {
    quem = { perfil: 'padrinho', valor: c.valor }
  }
  const pagador = metodo === 'boleto' ? validarPagador(b, quem.cnpj) : undefined
  if (metodo === 'cartao_parcelado' && !b.formData?.token) falha(400, 'Preencha os dados do cartão.')
  if (metodo === 'cartao' && !b.cardToken) falha(400, 'Preencha os dados do cartão.')

  let row = await criarDoacao({
    id,
    tipo: 'mensal',
    metodo,
    ...v,
    ...quem,
    campanha: c.ano,
    vencimentos,
    parcelasTotal: vencimentos.length,
    parcelasPagas: 0,
    proximaCobranca: vencimentos[0],
    ...(pagador ? { pagador } : {}),
    token: novoToken(),
    status: 'pendente',
    pagamentos: [],
    totalPago: 0,
    ipHash,
    ...(teste ? { teste: true } : {}),
    criadoEm: new Date().toISOString(),
  })
  const base = { id: row.id, token: row.data.token, empresa: row.data.empresa || null, parcelas: row.data.parcelasTotal, valor: row.data.valor }

  // ---- Pix ou boleto mensal: já devolve a 1ª parcela.
  if (metodo === 'pix' || metodo === 'boleto') {
    const r = await gerarCobranca(row, b.chave)
    return { ...base, status: row.data.status, ...r }
  }

  // ---- Cartão parcelado: o total (valor × parcelas) de uma vez, em até 10x.
  if (metodo === 'cartao_parcelado') {
    if (row.existente && row.data.status === 'concluida') return { ...base, status: 'concluida', pagamento: 'aprovado' }
    const tentativa = (Number(row.data.tentativas) || 0) + 1
    if (tentativa > MAX_TENTATIVAS_CARTAO) falha(429, 'Muitas tentativas nesta adesão. Recarregue a página e tente de novo mais tarde.')
    ;({ row } = await atualizar(row, { tentativas: tentativa, status: 'pendente' }))
    const total = arred(row.data.valor * row.data.parcelasTotal)
    let mp
    try {
      mp = await criarOrderDoacao(row.data, {
        metodo: 'cartao',
        valor: total,
        formData: b.formData,
        tipoCartao: 'credit_card',
        maxParcelas: MAX_PARCELAS_CARTAO,
        chave: b.chave,
        sufixo: `parcelado-${tentativa}`,
        titulo: `${razao(row.data)} — ${row.data.parcelasTotal} meses`,
      })
    } catch (e) {
      await atualizar(row, { status: 'recusada', erro: String(e.message).slice(0, 200) })
      throw erroMp(e, 'O cartão não foi aceito. Confira os dados ou use outro cartão de crédito.')
    }
    ;({ row } = { row: await aplicarOrder(row, mp) })
    // Cartão em análise: guarda a order para a tela de pagamento e a rotina diária
    // confirmarem depois (e a adesão não ser cancelada enquanto isso).
    if (row.data.status === 'pendente' && ['em_analise', 'aguardando'].includes(mp.status)) {
      ;({ row } = await atualizar(row, { cobrancaAberta: { orderId: mp.id, metodo: 'cartao_parcelado', parcela: 1, valor: total, criadoEm: new Date().toISOString() } }))
    }
    return { ...base, status: row.data.status, pagamento: mp.status, statusDetalhe: mp.detalhe }
  }

  // ---- Cartão mensal (assinatura do Mercado Pago; modo antigo).
  if (row.existente && row.data.mpId) return { ...base, status: row.data.status, link: linkGestao(row.data) }
  const tentativa = (Number(row.data.tentativas) || 0) + 1
  if (tentativa > MAX_TENTATIVAS_CARTAO) falha(429, 'Muitas tentativas nesta adesão. Recarregue a página e tente de novo mais tarde.')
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
          auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: c.valor, currency_id: 'BRL' },
          back_url: `${SITE()}/apadrinhe`,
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
  await enviarEmail({ para: d.email, ...emails.boasVindas(d) })
  await avisarApham(`Novo padrinho: ${d.nome}`, resumoPadrinho(d))
  return { ...base, status: d.status, link: linkGestao(d) }
}

// Pix ou boleto da próxima parcela. Reaproveita o que está em aberto (Pix por
// até 25 min; boleto por até 3 dias, enquanto for da mesma parcela).
async function gerarCobranca(row, chave) {
  const d = row.data
  const metodo = d.metodo
  const parcela = (Number(d.parcelasPagas) || 0) + 1
  const aberta = d.cobrancaAberta
  const validade = metodo === 'boleto' ? 3 * 86400e3 - 3600e3 : 25 * 60e3
  if (aberta?.orderId && aberta.metodo === metodo && aberta.parcela === parcela && Date.now() - Date.parse(aberta.criadoEm) < validade) {
    const mp = normalizarOrder(await lerOrder(aberta.orderId))
    if (mp.status === 'aguardando' && (mp.pix || mp.boleto || aberta.boleto)) return { pagamento: mp.status, pix: mp.pix, boleto: mp.boleto || aberta.boleto || null }
    if (mp.status === 'aprovado') {
      await aplicarOrder(row, mp)
      return { pagamento: 'aprovado', pix: null, boleto: null }
    }
  }
  let mp
  try {
    mp = await criarOrderDoacao(d, {
      metodo,
      valor: d.valor,
      chave,
      sufixo: `${metodo}-p${parcela}-${Math.floor(Date.now() / validade)}`,
      titulo: `${razao(d)} — parcela ${parcela} de ${d.parcelasTotal}`,
    })
  } catch (e) {
    throw erroMp(e, metodo === 'boleto' ? 'Não foi possível gerar o boleto. Confira o CPF e o endereço e tente de novo.' : 'Não foi possível gerar o Pix agora. Tente de novo.')
  }
  await atualizar(row, { cobrancaAberta: { orderId: mp.id, metodo, parcela, valor: d.valor, criadoEm: new Date().toISOString(), ...(mp.boleto ? { boleto: mp.boleto } : {}) } })
  return { pagamento: mp.status, pix: mp.pix, boleto: mp.boleto }
}

// Ações com o link do doador (id + token).
async function gestao(acao, b) {
  let row = await lerDoacao(txt(b.id, 80))
  if (!row || !tokenConfere(row, b.token)) falha(404, 'Doação não encontrada. Confira o link.')
  const d = row.data

  if (acao === 'status') {
    const orderId = d.tipo === 'avulsa' ? d.pagamento?.id : d.cobrancaAberta?.orderId
    if (!orderId) {
      const pago = d.tipo === 'avulsa' ? d.status === 'aprovada' : (d.pagamentos || []).some((p) => p.status === 'aprovado')
      return { pagamento: pago ? 'aprovado' : 'aguardando' }
    }
    const mp = normalizarOrder(await lerOrder(orderId))
    if (mp.status !== 'aguardando') await aplicarOrder(row, mp)
    return { pagamento: mp.status }
  }

  if (acao === 'recibo') return await recibo(row, b.pagamentoId)

  if (acao === 'minha') {
    // Pagou e o aviso do Mercado Pago ainda não chegou (boleto compensado, Pix pago
    // com a página fechada): confere agora, para a página já mostrar a parcela paga.
    if (mpOk() && orderEmAberto(d)) {
      try {
        ;({ row } = await conferirOrder(row))
      } catch (e) {
        console.error('doacao minha conferir', e.status || String(e))
      }
    }
    if (d.tipo === 'mensal' && d.metodo === 'cartao' && d.mpId && mpOk()) {
      try {
        ;({ row } = await atualizar(row, patchAssinatura(row, normalizarAssinatura(await lerAssinatura(d.mpId)))))
      } catch (e) {
        console.error('doacao minha sync', e.status || String(e))
      }
    }
    return { doacao: publicoDoacao(row) }
  }

  if (d.tipo !== 'mensal') falha(400, 'Só a doação mensal pode ser alterada.')
  if (d.status === 'cancelada') falha(400, `A ${programa(d)} já foi cancelada.`)

  if (acao === 'pagarParcela' || acao === 'pagarPix') {
    if (!['pix', 'boleto'].includes(d.metodo)) falha(400, `A ${programa(d)} não é por Pix ou boleto.`)
    if (!podePagarParcela(d)) falha(400, d.status === 'concluida' ? 'Todas as parcelas já foram pagas. Obrigado!' : 'A parcela deste mês já está paga. Obrigado!')
    if (!mpOk()) falha(503, 'Pagamento online ainda não configurado.')
    return await gerarCobranca(row)
  }

  if (acao === 'trocarCartao') {
    if (d.metodo !== 'cartao') falha(400, `A ${programa(d)} não usa cartão mensal.`)
    if (!b.cardToken) falha(400, 'Preencha os dados do novo cartão.')
    try {
      await alterarAssinatura(d.mpId, { card_token_id: String(b.cardToken) })
    } catch (e) {
      throw erroMp(e, 'O novo cartão não foi aceito. Confira os dados ou use outro cartão de crédito.')
    }
    ;({ row } = await atualizar(row, { cartaoTrocadoEm: new Date().toISOString() }))
    return { doacao: publicoDoacao(row) }
  }

  if (acao === 'alterarValor') falha(400, ehParceiro(d) ? 'Para mudar o valor da parceria, fale com a APHAM pelo WhatsApp.' : `O valor da campanha é fixo (${brl(d.valor)} por mês).`)

  if (acao === 'cancelar') {
    if (d.metodo === 'cartao_parcelado' || d.status === 'concluida') falha(400, `A ${programa(d)} já está paga. Para qualquer ajuste, fale com a APHAM pelo WhatsApp.`)
    if (d.metodo === 'cartao' && d.mpId) {
      try {
        await alterarAssinatura(d.mpId, { status: 'cancelled' })
      } catch (e) {
        throw erroMp(e, 'Não foi possível cancelar agora. Tente de novo.')
      }
    }
    ;({ row } = await atualizar(row, { status: 'cancelada', canceladoEm: new Date().toISOString(), motivoCancelamento: txt(b.motivo, 300), canceladoPor: 'doador', cobrancaAberta: null }))
    await enviarEmail({ para: d.email, ...emails.cancelada(row.data) })
    if (ehParceiro(d))
      await avisarApham(
        `Parceiro cancelou: ${d.empresa}`,
        `${d.empresa} (responsável: ${d.nome}) cancelou a parceria (${d.parcelasPagas || 0} de ${d.parcelasTotal || '?'} parcelas pagas).${b.motivo ? `\nMotivo: ${txt(b.motivo, 300)}` : ''}\nWhatsApp: ${d.telefone}`
      )
    else await avisarApham(
      `Padrinho cancelou: ${d.nome}`,
      `${d.nome} cancelou o apadrinhamento do Kit do Aluno Atleta (${d.parcelasPagas || 0} de ${d.parcelasTotal || '?'} parcelas pagas).${b.motivo ? `\nMotivo: ${txt(b.motivo, 300)}` : ''}\nWhatsApp: ${d.telefone}`
    )
    return { doacao: publicoDoacao(row) }
  }
  falha(400, 'Ação inválida.')
}

// E-mails de exemplo (painel → Apadrinhamento): um de cada tipo, com dados de
// exemplo e o recibo em PDF, para o admin conferir sem pagar nada.
async function emailsTeste(req, b) {
  if (!(await usuarioAdmin(req))) falha(401, 'Entre no painel como administrador.')
  const para = txt(b.para, 160)
  if (!/^\S+@\S+\.\S+$/.test(para)) falha(400, 'Informe um e-mail válido.')
  if (!process.env.RESEND_API_KEY) falha(503, 'Falta a variável RESEND_API_KEY na Vercel.')
  const agora = new Date().toISOString()
  const base = { email: para, token: 'exemplo', campanha: 2027, parcelasTotal: 11, proximaCobranca: '2027-02-10', criadoEm: agora }
  const pag = (id, valor, metodo, parcela) => [{ id, status: 'aprovado', valor, data: agora, metodo, parcela }]
  const pad = { ...base, id: 'pad-exemplo', tipo: 'mensal', perfil: 'padrinho', nome: 'Maria Oliveira', valor: 30, metodo: 'pix', parcelasPagas: 1, status: 'ativa', pagamentos: pag('EXEMPLO-1', 30, 'pix', 1) }
  const pad2 = { ...pad, parcelasPagas: 2, pagamentos: pag('EXEMPLO-2', 30, 'pix', 2) }
  const pad11 = { ...pad, parcelasPagas: 11, status: 'concluida', pagamentos: pag('EXEMPLO-11', 30, 'pix', 11) }
  const par = { ...base, id: 'par-exemplo', tipo: 'mensal', perfil: 'parceiro', nome: 'Carlos Almeida', empresa: 'Comercial Exemplo Ltda', documento: '11222333000181', cnpj: '11222333000181', valor: 50, metodo: 'boleto', parcelasPagas: 1, status: 'ativa', pagamentos: pag('EXEMPLO-P1', 50, 'boleto', 1) }
  const avu = { ...base, id: 'doa-exemplo', tipo: 'avulsa', nome: 'Maria Oliveira', valor: 10, status: 'aprovada', pagamento: { id: 'EXEMPLO-A', valor: 10, metodo: 'pix', atualizadoEm: agora }, pagoEm: agora }
  const lista = [
    ['Doação única: agradecimento', avu, emails.agradecimento, true],
    ['Padrinho: boas-vindas', pad, emails.boasVindas, true],
    ['Padrinho: lembrete do vencimento', pad, emails.lembrete],
    ['Padrinho: vence hoje', pad, emails.venceHoje],
    ['Padrinho: parcela em aberto', pad, emails.recusado],
    ['Padrinho: parcela recebida', pad2, emails.recebidoParcela, true],
    ['Padrinho: apadrinhamento completo', pad11, emails.concluida, true],
    ['Padrinho: cancelamento', pad, emails.cancelada],
    ['Parceiro: boas-vindas', par, emails.boasVindas, true],
  ]
  const aviso = '⚠️ E-MAIL DE EXEMPLO, enviado pelo painel da APHAM para conferência. Nomes, valores, links e recibo são fictícios.\n\n'
  const falhas = []
  for (const [titulo, d, modelo, comRecibo] of lista) {
    const m = modelo(d)
    const email = { assunto: `[EXEMPLO] ${m.assunto}`, texto: aviso + m.texto }
    const ok = comRecibo ? await enviarComRecibo({ id: d.id, data: d }, null, email) : await enviarEmail({ para, assunto: email.assunto, texto: email.texto })
    if (!ok) falhas.push(titulo) // enviarEmail já espaça os envios (o Resend aceita ~2 por segundo)
  }
  if (falhas.length === lista.length) falha(502, `Nenhum e-mail saiu. ${motivoEmail()}`)
  return { enviados: lista.length - falhas.length, total: lista.length, falhas }
}

// Por que o Resend recusou: explicação em português + remetente em uso + resposta original.
// Quando o NOTIFY_FROM não chega ao site, diz qual publicação respondeu e lista
// variáveis com nome parecido (só os nomes, nunca os valores) para achar erro de digitação.
function motivoEmail() {
  const e = ultimoErroEmail() || { status: 0, msg: 'sem resposta' }
  const de = remetenteEmail()
  const m = e.msg.toLowerCase()
  const publicacao = [process.env.VERCEL_ENV, process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) && `commit ${process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7)}`].filter(Boolean).join(', ')
  let dica
  if (!remetenteConfigurado()) {
    const parecidas = Object.keys(process.env).filter((k) => !['NOTIFY_FROM', 'NOTIFY_EMAIL'].includes(k) && /notif|from|remet|sender/i.test(k) && !/notifier|^(VERCEL|AWS|LAMBDA|NODE|npm_)/i.test(k))
    dica =
      `A variável NOTIFY_FROM não chegou a esta publicação do site${publicacao ? ` (${publicacao})` : ''}, então ele usou o remetente de teste do Resend, que só entrega para o dono da conta. ` +
      (parecidas.length
        ? `Achei variável com nome parecido: ${parecidas.map((k) => `“${k}”`).join(', ')}. O nome precisa ser exatamente NOTIFY_FROM (maiúsculas, sem espaços). `
        : 'Na Vercel, confira: o nome exato NOTIFY_FROM (sem espaços), a opção Production marcada e se é o mesmo projeto que tem o domínio handebolmarajo.org. ') +
      'Valor: APHAM <doacoes@handebolmarajo.org>. Depois, faça Redeploy da publicação mais recente de Production.'
  } else if (/onboarding@resend\.dev/i.test(de)) dica = 'O NOTIFY_FROM da Vercel ainda está com o endereço de teste do Resend. Troque para APHAM <doacoes@handebolmarajo.org> e faça Redeploy.'
  else if (/testing emails|own email|not verified/.test(m)) dica = `O NOTIFY_FROM já está certo, mas o domínio ${de.match(/@([^>\s]+)/)?.[1] || 'do remetente'} ainda não está verificado no Resend. Em resend.com/domains ele precisa aparecer como "Verified".`
  else if (e.status === 401 || (e.status === 403 && /api key|unauthori/.test(m))) dica = 'A chave RESEND_API_KEY da Vercel não vale mais (foi apagada ou trocada no Resend). Crie outra no Resend, troque na Vercel e faça Redeploy.'
  else if (/domain/.test(m)) dica = 'O domínio do remetente não está verificado no Resend (Domains). Ele precisa estar "Verified".'
  else if (e.status === 422 || /from/.test(m)) dica = 'O NOTIFY_FROM da Vercel está em formato inválido. Use exatamente: APHAM <doacoes@handebolmarajo.org>'
  else if (e.status === 429) dica = 'O Resend recusou por excesso de envios. Espere 1 minuto e tente de novo.'
  else dica = 'Confira os Logs no Resend.'
  return `${dica} Remetente usado: ${de}. Resposta do Resend: ${e.status || '—'} ${e.msg}`
}

// Verificação pública do recibo (página /recibo): número + código de verificação.
async function conferirRecibo(b) {
  const rows = (await listarDoacoes()).filter((r) => r.id !== ID_CONFIG_RECIBO)
  return { recibo: verificarRecibo(rows, txt(b.numero, 20), txt(b.codigo, 20)) }
}

// Recibo de exemplo (painel), para conferir a assinatura e o layout. Dados fictícios.
async function reciboExemplo(req) {
  if (!(await usuarioAdmin(req))) falha(401, 'Entre no painel como administrador.')
  const agora = new Date().toISOString()
  const row = {
    id: 'pad-exemplo',
    data: { tipo: 'mensal', perfil: 'padrinho', nome: 'Maria Oliveira (exemplo)', email: 'exemplo@email.com', token: 'exemplo', campanha: 2027, parcelasTotal: 11, metodo: 'pix', pagamentos: [{ id: 'EXEMPLO-1', status: 'aprovado', valor: 30, data: agora, metodo: 'pix', parcela: 1 }] },
  }
  const r = await reciboDoPagamento(row, 'EXEMPLO-1')
  return { recibo: { arquivo: 'recibo-apham-EXEMPLO.pdf', numero: r.numero, pdf: r.base64 } }
}

// Recibo em PDF (base64) de um pagamento aprovado.
async function recibo(row, pagamentoId) {
  const r = await reciboDoPagamento(row, pagamentoId ? txt(pagamentoId, 80) : null)
  if (!r) falha(404, 'Ainda não há pagamento aprovado para emitir o recibo.')
  return { recibo: { arquivo: r.arquivo, numero: r.numero, pdf: r.base64 } }
}

async function admin(req, acao, b) {
  if (!(await usuarioAdmin(req))) falha(401, 'Entre no painel como administrador.')
  let row = await lerDoacao(txt(b.id, 80))
  if (!row) falha(404, 'Doação não encontrada.')
  if (acao === 'admin-recibo') return await recibo(row, b.pagamentoId)
  const d = row.data
  if (d.tipo !== 'mensal') falha(400, 'Só vale para doação mensal.')
  if (acao === 'admin-cancelar') {
    if (d.status !== 'cancelada' && d.metodo === 'cartao' && d.mpId) await alterarAssinatura(d.mpId, { status: 'cancelled' })
    ;({ row } = await atualizar(row, { status: 'cancelada', canceladoEm: d.canceladoEm || new Date().toISOString(), canceladoPor: 'admin', cobrancaAberta: null }))
  } else if (d.metodo === 'cartao' && d.mpId) {
    ;({ row } = await atualizar(row, patchAssinatura(row, normalizarAssinatura(await lerAssinatura(d.mpId)))))
  }
  return { row }
}

export default async function handler(req, res) {
  if (!supabaseOk()) return res.status(503).json({ ok: false, erro: 'Doações online ainda não configuradas.' })

  if (req.method === 'GET') {
    try {
      res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=120')
      const p = await dadosPublicos()
      return res.status(200).json({ ok: true, configurado: mpOk() && !p.pausadas, padrinhos: p.padrinhos, kits: p.kits, meta: p.meta, parceiros: p.parceiros, metaParceiros: p.metaParceiros, campanha: p.campanha })
    } catch (e) {
      // Tabelas ainda não criadas (supabase/apadrinhamento.sql): a página mostra só o Pix direto.
      console.error('doacao publico', String(e))
      res.setHeader('Cache-Control', 'no-store')
      return res.status(200).json({ ok: true, configurado: false, padrinhos: 0, kits: 0, meta: 150, parceiros: 0, metaParceiros: 30 })
    }
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false, erro: 'Método não permitido' })
  const b = req.body && typeof req.body === 'object' ? req.body : {}
  const acao = String(b.acao || '')
  res.setHeader('Cache-Control', 'no-store')

  try {
    let r
    if (acao === 'avulsa') r = await doacaoAvulsa(req, b)
    else if (acao === 'mensal') r = await adesao(req, b)
    else if (['status', 'minha', 'recibo', 'pagarParcela', 'pagarPix', 'trocarCartao', 'alterarValor', 'cancelar'].includes(acao)) r = await gestao(acao, b)
    else if (['admin-cancelar', 'admin-sincronizar', 'admin-recibo'].includes(acao)) r = await admin(req, acao, b)
    else if (acao === 'admin-emails-teste') r = await emailsTeste(req, b)
    else if (acao === 'verificar-recibo') r = await conferirRecibo(b)
    else if (acao === 'admin-recibo-exemplo') r = await reciboExemplo(req)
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
