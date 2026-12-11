import crypto from 'node:crypto'
import { sb, emLista } from './supabase.js'
import { freteAtivo, cotarFrete } from './frete.js'

// ============================================================================
//  Pedidos da loja pagos pelo site (Mercado Pago).
//  O servidor refaz TODOS os valores a partir do banco (preço, promoção,
//  comissão das lojas parceiras, cupom e entrega): o que vem do navegador é só
//  "qual produto, tamanho, cor e quantidade". As regras de preço são as mesmas
//  de src/store/format.js, src/store/lojas.js e do checkout.
// ============================================================================

const arred = (v) => Math.round((Number(v) || 0) * 100) / 100
const precoFinal = (p) => (p.precoPromo != null && p.precoPromo !== '' ? Number(p.precoPromo) : Number(p.preco))
const comissaoPct = (s) => {
  const v = Number(s?.comissaoLojas)
  return Number.isFinite(v) && v >= 0 ? v : 10
}
// Preço na loja (o do cartão): o do lojista + a comissão da APHAM nos produtos das
// parceiras. Nos da APHAM, com "preço cadastrado = preço no Pix" ligado, o cartão
// sobe para que o desconto do Pix volte ao preço cadastrado (ver fatorCartao).
export const precoDeVenda = (p, settings) => {
  const base = arred(precoFinal(p))
  return p.lojaId ? arred(base * (1 + comissaoPct(settings) / 100)) : arred(base * fatorCartao(settings))
}
// Desconto do Pix (% em Configurações → Loja): o preço da vitrine é o do cartão
// (que paga a taxa do parcelamento) e no Pix sai mais barato. Só vale para os
// produtos da APHAM: nas lojas parceiras a comissão não cobre o desconto. Com
// cupom, o desconto é sobre o que sobra depois dele. Igual a src/store/lojas.js.
export const descontoPixPct = (s) => {
  const v = Number(s?.descontoPix)
  return Number.isFinite(v) && v > 0 ? Math.min(v, 50) : 0
}
export function descontoPixPedido(itens, subtotal, desconto, pct) {
  if (!pct || !(subtotal > 0)) return 0
  const proprios = itens.filter((i) => !i.lojaId)
  const cartao = proprios.reduce((s, i) => s + i.preco * i.qtd, 0)
  // Com "preço cadastrado = preço no Pix", cada item traz o preço do Pix (precoPix):
  // o desconto é a diferença exata, sem erro de arredondamento.
  const exato = proprios.length > 0 && proprios.every((i) => i.precoPix != null)
  const bruto = exato ? Math.max(0, cartao - proprios.reduce((s, i) => s + Number(i.precoPix) * i.qtd, 0)) : cartao * (pct / 100)
  return arred((bruto * Math.max(0, subtotal - desconto)) / subtotal)
}
// "Preço cadastrado = preço no Pix" (settings.pixNoPreco): cartão = preço ÷ (1 − %Pix).
// Igual a src/store/lojas.js.
export function fatorCartao(settings) {
  const pct = descontoPixPct(settings)
  return settings?.pixNoPreco && pct > 0 ? 1 / (1 - pct / 100) : 1
}
const texto = (v, max) => String(v ?? '').trim().slice(0, max)
// Igual a src/store/entrega.js → rotuloEntrega.
function rotuloEntrega(o) {
  if (o.entrega === 'envio') return o.freteServico ? `Envio para o Brasil — ${o.freteServico}` : 'Envio para o Brasil (frete a calcular)'
  return o.entrega === 'entrega' ? 'Entrega em Breves' : 'Retirada com a APHAM'
}
// Igual a src/store/entrega.js → enderecoTexto.
function enderecoTexto(e) {
  const linha1 = [e.rua, e.numero].filter(Boolean).join(', ') + (e.complemento ? ` (${e.complemento})` : '')
  const linha2 = [e.bairro, [e.cidade, e.uf].filter(Boolean).join('/')].filter(Boolean).join(', ')
  const cep = e.cep ? `CEP ${e.cep.slice(0, 5)}-${e.cep.slice(5)}` : ''
  return [linha1, linha2, cep].filter(Boolean).join(' — ')
}

export async function montarPedido(entrada) {
  const itensIn = Array.isArray(entrada.itens) ? entrada.itens.slice(0, 50) : []
  if (!itensIn.length) return { erro: 'Carrinho vazio.' }
  const cliente = {
    nome: texto(entrada.cliente?.nome, 120),
    telefone: texto(entrada.cliente?.telefone, 40),
    email: texto(entrada.cliente?.email, 160),
  }
  if (!cliente.nome || !cliente.telefone) return { erro: 'Informe nome e telefone.' }
  if (!/^\S+@\S+\.\S+$/.test(cliente.email)) return { erro: 'Informe um e-mail válido para o pagamento.' }

  const ids = [...new Set(itensIn.map((i) => texto(i.id, 120)).filter(Boolean))]
  const [produtosRows, settingsRows, cuponsRows] = await Promise.all([
    sb(`produtos?select=id,data&id=in.${emLista(ids)}`),
    sb('settings?select=data&id=eq.1'),
    entrada.cupom ? sb('cupons?select=data') : Promise.resolve([]),
  ])
  const settings = settingsRows?.[0]?.data || {}
  const produtos = Object.fromEntries(produtosRows.map((r) => [r.id, { ...r.data, id: r.id }]))
  const lojaIds = [...new Set(Object.values(produtos).map((p) => p.lojaId).filter(Boolean))]
  const lojas = lojaIds.length
    ? Object.fromEntries((await sb(`lojas?select=id,status,data&id=in.${emLista(lojaIds)}`)).map((l) => [l.id, l]))
    : {}
  const pct = comissaoPct(settings)

  const itens = []
  const porProduto = {}
  for (const i of itensIn) {
    const p = produtos[texto(i.id, 120)]
    const qtd = Math.floor(Number(i.qtd))
    if (!p || p.ativo === false) return { erro: 'Um dos produtos não está mais disponível. Atualize o carrinho.' }
    if (!(qtd >= 1 && qtd <= 99)) return { erro: 'Quantidade inválida.' }
    const loja = p.lojaId ? lojas[p.lojaId] : null
    if (p.lojaId && loja?.status !== 'aprovada') return { erro: `“${p.nome}” não está mais à venda.` }
    porProduto[p.id] = (porProduto[p.id] || 0) + qtd
    if (p.estoque != null && porProduto[p.id] > Number(p.estoque)) return { erro: `Estoque insuficiente de “${p.nome}”.` }
    const tamanho = texto(i.tamanho, 20)
    const cor = texto(i.cor, 40)
    const modelo = texto(i.modelo, 40)
    if (tamanho && p.tamanhos?.length && !p.tamanhos.includes(tamanho)) return { erro: `Tamanho inválido em “${p.nome}”.` }
    if (cor && p.cores?.length && !p.cores.includes(cor)) return { erro: `Cor inválida em “${p.nome}”.` }
    if (modelo && p.modelos?.length && !p.modelos.includes(modelo)) return { erro: `Modelo inválido em “${p.nome}”.` }
    // Variações livres (ex.: Adesivo): uma opção válida de cada grupo do produto.
    const extras = {}
    for (const g of p.variacoes || []) {
      const valor = texto(i.extras?.[g.nome], 60)
      if (!valor || !(g.opcoes || []).includes(valor)) return { erro: `Escolha ${g.nome.toLowerCase()} em “${p.nome}”.` }
      extras[g.nome] = valor
    }
    // Foto da variação escolhida, igual a src/store/lojas.js → fotoDaVariacao.
    const iFoto = [
      cor && p.fotoDe?.[`cor:${cor}`],
      ...Object.entries(extras).map(([nome, valor]) => p.fotoDe?.[`v:${nome}:${valor}`]),
      modelo && p.fotoDe?.[`modelo:${modelo}`],
    ].find((x) => Number.isInteger(x))
    const base = arred(precoFinal(p))
    itens.push({
      id: p.id,
      nome: p.nome,
      preco: precoDeVenda(p, settings),
      ...(!p.lojaId && fatorCartao(settings) !== 1 ? { precoPix: base } : {}),
      imagem: p.imagens?.[iFoto ?? 0] || p.imagens?.[0] || '',
      tamanho,
      cor,
      modelo,
      ...(Object.keys(extras).length ? { extras } : {}),
      qtd,
      ...(p.lojaId ? { lojaId: p.lojaId, lojaNome: loja?.data?.nome || '', precoLojista: base, comissaoPct: pct } : {}),
    })
  }

  const subtotal = arred(itens.reduce((s, i) => s + i.preco * i.qtd, 0))
  let desconto = 0
  let cupomCodigo = ''
  if (entrada.cupom) {
    const c = cuponsRows
      .map((r) => r.data)
      .find((x) => x.ativo && (x.codigo || '').toLowerCase() === texto(entrada.cupom, 40).toLowerCase())
    if (!c) return { erro: 'Cupom inválido ou inativo.' }
    if (subtotal < (Number(c.minimo) || 0)) return { erro: 'Pedido mínimo não atingido para este cupom.' }
    desconto = arred(c.tipo === 'percent' ? (subtotal * Number(c.valor)) / 100 : Math.min(Number(c.valor), subtotal))
    cupomCodigo = c.codigo
  }
  // retirada | entrega (Breves, com taxa) | envio (todo o Brasil, frete pelo Melhor Envio
  // ou, sem cotação, calculado depois pela APHAM)
  const entrega = ['entrega', 'envio'].includes(entrada.entrega) ? entrada.entrega : 'retirada'
  const e = entrada.endereco && typeof entrada.endereco === 'object' ? entrada.endereco : {}
  const end = {
    cep: texto(e.cep, 9).replace(/\D/g, ''),
    rua: texto(e.rua, 160),
    numero: texto(e.numero, 20),
    complemento: texto(e.complemento, 120),
    bairro: texto(e.bairro, 80),
    cidade: texto(e.cidade, 80),
    uf: texto(e.uf, 2).toUpperCase(),
  }
  if (entrega !== 'retirada' && (!end.rua || !end.numero || !end.bairro || !end.cidade || !end.uf)) return { erro: 'Preencha o endereço de entrega.' }
  if (entrega === 'envio' && end.cep.length !== 8) return { erro: 'Informe um CEP válido.' }
  // Os Correios (Melhor Envio) pedem o CPF de quem recebe para gerar a etiqueta.
  if (entrega === 'envio') {
    const cpf = texto(entrada.cliente?.cpf, 20).replace(/\D/g, '')
    if (cpf.length !== 11) return { erro: 'Informe o CPF de quem vai receber (os Correios pedem).' }
    cliente.cpf = cpf
  }
  let frete = 0
  let envio = null // { freteServico, freteServicoId, fretePrazo }
  if (entrega === 'entrega') {
    const gratis = settings.entregaGratisAcima
    frete = gratis != null && gratis !== '' && subtotal >= Number(gratis) ? 0 : arred(settings.entregaTaxa)
  }
  // Refaz a cotação e usa o serviço que o cliente escolheu. Sem escolha (o
  // navegador não conseguiu cotar) ou sem cotação aqui, o frete fica "a calcular".
  const escolhido = texto(entrada.freteServico, 20)
  if (entrega === 'envio' && escolhido && freteAtivo(settings)) {
    let opcoes = []
    try {
      opcoes = await cotarFrete({
        cep: end.cep,
        itens: itens.map((i) => ({ produto: produtos[i.id], qtd: i.qtd, preco: i.preco })),
        settings,
      })
    } catch (err) {
      console.error('frete no pedido', err)
    }
    if (opcoes.length) {
      const op = opcoes.find((o) => o.id === escolhido)
      if (!op) return { erro: 'Essa opção de frete não está mais disponível. Escolha outra.' }
      frete = op.preco
      envio = { freteServico: op.nome, freteServicoId: op.id, fretePrazo: op.prazo }
    }
  }
  // Cliente escolheu Pix com desconto → o pedido fica "forma: pix" e só aceita Pix.
  const pctPix = descontoPixPct(settings)
  const descontoPix = entrada.forma === 'pix' ? descontoPixPedido(itens, subtotal, desconto, pctPix) : 0
  const forma = descontoPix > 0 ? 'pix' : ''
  const total = arred(Math.max(0, subtotal - desconto - descontoPix) + frete)
  if (total < 1) return { erro: 'Valor do pedido muito baixo para pagamento online.' }

  const pedido = {
    id: crypto.randomUUID(),
    numero: 'APHAM-' + Date.now().toString().slice(-6) + crypto.randomInt(10, 99),
    data: new Date().toISOString(),
    cliente,
    itens,
    subtotal,
    desconto,
    cupomCodigo,
    ...(forma ? { forma } : {}),
    ...(descontoPix > 0 ? { descontoPix, descontoPixPct: pctPix } : {}),
    frete,
    total,
    entrega,
    endereco: entrega === 'retirada' ? '' : enderecoTexto(end),
    ...(entrega === 'retirada' ? {} : { enderecoDetalhado: end }),
    ...(envio || {}),
    ...(entrega === 'envio' && !envio ? { freteACalcular: true } : {}),
    pagamento: 'online',
    pagamentoOnline: { status: 'aguardando' },
    obs: texto(entrada.obs, 1000),
    status: 'recebido',
  }
  return { pedido, lojaIds }
}

export async function salvarPedido(pedido, lojaIds = []) {
  await sb('pedidos', {
    method: 'POST',
    prefer: 'return=minimal',
    body: { id: pedido.id, numero: pedido.numero, status: pedido.status, data: pedido, ...(lojaIds.length ? { lojas: lojaIds } : {}) },
  })
}

// Aplica uma order do Mercado Pago (já resumida por normalizarOrder) ao pedido.
// Usado ao pagar, no aviso do Mercado Pago e na consulta de status.
// Pagamento aprovado → pedido "confirmado" (a mesma etapa que a APHAM marcava à
// mão). Idempotente: o estoque só baixa uma vez.
export async function aplicarPagamento(row, mp) {
  const pedido = row.data
  if (mp.referencia !== row.id) return row
  const status = mp.status
  const anterior = pedido.pagamentoOnline || {}
  // Não deixa uma tentativa recusada/antiga sobrescrever uma já aprovada.
  if (anterior.status === 'aprovado' && String(anterior.id) !== String(mp.id)) return row
  const valorOk = mp.valor >= Number(pedido.total) - 0.01
  const aprovado = status === 'aprovado' && valorOk

  const novo = {
    ...pedido,
    pagamentoOnline: {
      ...anterior,
      id: mp.id,
      status: aprovado || status !== 'aprovado' ? status : 'em_analise',
      metodo: mp.metodo,
      tipo: mp.tipo,
      parcelas: mp.parcelas,
      atualizadoEm: new Date().toISOString(),
    },
  }
  let statusPedido = row.status
  if (aprovado && row.status === 'recebido') statusPedido = 'confirmado'
  if (status === 'estornado' && row.status !== 'cancelado') statusPedido = 'cancelado'
  novo.status = statusPedido

  const primeiraAprovacao = aprovado && !pedido.estoqueBaixado
  if (primeiraAprovacao) novo.estoqueBaixado = true
  await sb(`pedidos?id=eq.${encodeURIComponent(row.id)}`, {
    method: 'PATCH',
    prefer: 'return=minimal',
    body: { status: statusPedido, data: novo },
  })
  if (primeiraAprovacao) {
    await baixarEstoque(pedido.itens).catch(() => {})
    await avisarAprovado(novo).catch(() => {})
  }
  return { ...row, status: statusPedido, data: novo }
}

async function baixarEstoque(itens) {
  const qtd = {}
  for (const i of itens) qtd[i.id] = (qtd[i.id] || 0) + i.qtd
  const rows = await sb(`produtos?select=id,data&id=in.${emLista(Object.keys(qtd))}`)
  await Promise.all(
    rows
      .filter((r) => r.data.estoque != null)
      .map((r) =>
        sb(`produtos?id=eq.${encodeURIComponent(r.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: { data: { ...r.data, estoque: Math.max(0, Number(r.data.estoque) - qtd[r.id]) } },
        })
      )
  )
}

// E-mail para a APHAM quando um pagamento é aprovado (se o Resend estiver configurado).
async function avisarAprovado(p) {
  const key = process.env.RESEND_API_KEY
  const to = process.env.NOTIFY_EMAIL
  if (!key || !to) return
  const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  const linhas = p.itens.map((i) => {
    const v = [i.tamanho, i.modelo, i.cor, ...Object.values(i.extras || {})].filter(Boolean).join(', ')
    return `• ${i.qtd}x ${i.nome}${v ? ` (${v})` : ''} — ${brl(i.preco * i.qtd)}`
  })
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.NOTIFY_FROM || 'APHAM <onboarding@resend.dev>',
      to,
      subject: `Pagamento aprovado — pedido ${p.numero} — ${brl(p.total)}`,
      text: [
        `Pagamento aprovado pelo Mercado Pago (${p.pagamentoOnline.metodo}).`,
        `Pedido: ${p.numero}`,
        '',
        ...linhas,
        '',
        p.desconto > 0 ? `Cupom ${p.cupomCodigo}: -${brl(p.desconto)}` : '',
        p.descontoPix > 0 ? `Desconto do Pix (${p.descontoPixPct}%): -${brl(p.descontoPix)}` : '',
        `Total: ${brl(p.total)}`,
        `Cliente: ${p.cliente.nome} · ${p.cliente.telefone} · ${p.cliente.email}`,
        `Entrega: ${rotuloEntrega(p)}${p.endereco ? ` — ${p.endereco}` : ''}`,
        p.freteServico ? `Frete: ${brl(p.frete)} — comprar a etiqueta (${p.freteServico}) no Melhor Envio` : '',
        p.obs ? `Obs: ${p.obs}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    }),
  })
}

// O que o navegador pode saber do pedido (sem dados de outras pessoas).
export const resumoPublico = (row) => ({
  id: row.id,
  numero: row.numero,
  status: row.status,
  pagamento: row.data.pagamentoOnline?.status || null,
  rastreio: row.data.rastreio || null,
})
