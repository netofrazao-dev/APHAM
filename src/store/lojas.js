import { precoFinal } from './format'

// ============================================================================
//  Lojas parceiras: preço com a parte da APHAM, slug da loja e financeiro.
//  O lojista cadastra o preço que ele quer receber; na vitrine aparece esse
//  preço + a comissão da APHAM (% único, em Configurações do painel).
// ============================================================================

export const COMISSAO_PADRAO = 10
export const comissaoPct = (settings) => {
  const v = Number(settings?.comissaoLojas)
  return Number.isFinite(v) && v >= 0 ? v : COMISSAO_PADRAO
}

export const arred = (v) => Math.round((Number(v) || 0) * 100) / 100

// `fator`: acréscimo do cartão nos produtos da APHAM quando o preço cadastrado é
// o do Pix (ver fatorCartao abaixo). Nas lojas parceiras não se aplica.
const comComissao = (valor, produto, pct, fator = 1) => (produto?.lojaId ? arred(valor * (1 + pct / 100)) : arred(valor * fator))

// Preço que o cliente paga no cartão (com promoção e com a parte da APHAM, se for de loja parceira).
export const precoVitrine = (p, pct, fator = 1) => comComissao(precoFinal(p), p, pct, fator)
// Preço "de" (sem promoção), para o riscado.
export const precoCheioVitrine = (p, pct, fator = 1) => comComissao(Number(p.preco), p, pct, fator)

// Desconto do Pix (% em Configurações → Loja): o preço da vitrine é o do cartão
// e no Pix sai mais barato. Só nos produtos da APHAM (nas lojas parceiras a
// comissão não cobre). Com cupom, vale sobre o que sobra. Igual a api/_lib/pedido.js.
export const descontoPixPct = (settings) => {
  const v = Number(settings?.descontoPix)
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
// "Preço cadastrado = preço no Pix" (settings.pixNoPreco, chave no painel de Produtos):
// o cartão sobe o bastante para que o desconto do Pix volte exatamente ao preço
// cadastrado. Com 17%: cartão = preço ÷ 0,83 (R$ 50 → R$ 60,24; 17% off → R$ 50,00).
// Igual a api/_lib/pedido.js.
export const fatorCartao = (settings) => {
  const pct = descontoPixPct(settings)
  return settings?.pixNoPreco && pct > 0 ? 1 / (1 - pct / 100) : 1
}
// "R$ X no Pix" na vitrine (null = sem desconto para este produto).
export const precoPixVitrine = (p, pct, pctPix, fator = 1) => {
  if (!pctPix || p.lojaId) return null
  return fator !== 1 ? arred(precoFinal(p)) : arred(precoVitrine(p, pct) * (1 - pctPix / 100))
}

export function slugLoja(nome) {
  return (nome || 'loja')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
export const urlLoja = (l) => `/loja/lojas/${l.slug || slugLoja(l.nome)}`

// Variações do produto: tamanhos, cores, modelos e grupos livres em `variacoes`
// ([{ nome: 'Adesivo', opcoes: ['Escudo', 'Nome'] }]); no carrinho, os grupos
// livres vão em `extras` ({ Adesivo: 'Escudo' }). `fotoDe` liga cada opção a uma
// foto (índice em `imagens`), ex.: { 'cor:Azul': 2, 'v:Adesivo:Escudo': 1 }.
export const chaveVariacao = (tipo, valor) => `${tipo}:${valor}`
export const tipoExtra = (nome) => `v:${nome}`
export const fotoDaVariacao = (produto, { cor, modelo, extras } = {}) => {
  const f = produto?.fotoDe || {}
  const i = [
    cor && f[chaveVariacao('cor', cor)],
    ...Object.entries(extras || {}).map(([nome, valor]) => f[chaveVariacao(tipoExtra(nome), valor)]),
    modelo && f[chaveVariacao('modelo', modelo)],
  ].find((x) => Number.isInteger(x))
  return produto?.imagens?.[i ?? 0] || produto?.imagens?.[0] || ''
}
// "M · Feminina · Azul · Escudo" (para carrinho, pedido e mensagens).
export const variacoesTexto = (i, sep = ' · ') =>
  [i.tamanho, i.modelo, i.cor, ...Object.values(i.extras || {})].filter(Boolean).join(sep)

// Item do carrinho de um produto (guarda o valor do lojista e a comissão do momento).
export function itemCarrinho(produto, pct, extra = {}, fator = 1) {
  const base = {
    id: produto.id,
    nome: produto.nome,
    preco: precoVitrine(produto, pct, fator),
    ...(!produto.lojaId && fator !== 1 ? { precoPix: arred(precoFinal(produto)) } : {}),
    tamanho: '',
    cor: '',
    modelo: '',
    qtd: 1,
    ...extra,
  }
  base.imagem = extra.imagem || fotoDaVariacao(produto, base)
  if (!produto.lojaId) return base
  return { ...base, lojaId: produto.lojaId, lojaNome: produto.lojaNome || '', precoLojista: arred(precoFinal(produto)), comissaoPct: pct }
}

// Pedidos que contam para o repasse: pagamento confirmado em diante.
export const STATUS_PAGOS = ['confirmado', 'preparo', 'rota', 'entregue']

// Vendas de uma loja: total pago pelo cliente, parte do lojista e parte da APHAM.
export function vendasDaLoja(pedidos, lojaId) {
  let cliente = 0
  let lojista = 0
  let qtd = 0
  const lista = []
  for (const o of pedidos || []) {
    const itens = (o.itens || []).filter((i) => i.lojaId === lojaId)
    if (!itens.length) continue
    const pago = STATUS_PAGOS.includes(o.status)
    const c = itens.reduce((s, i) => s + i.preco * i.qtd, 0)
    const l = itens.reduce((s, i) => s + (i.precoLojista ?? i.preco) * i.qtd, 0)
    lista.push({ pedido: o, itens, cliente: arred(c), lojista: arred(l), pago })
    if (pago) {
      cliente += c
      lojista += l
      qtd++
    }
  }
  return { pedidos: lista, qtdPagos: qtd, cliente: arred(cliente), lojista: arred(lojista), apham: arred(cliente - lojista) }
}

export function saldoDaLoja(pedidos, repasses, lojaId) {
  const v = vendasDaLoja(pedidos, lojaId)
  const repassado = arred((repasses || []).filter((r) => r.lojaId === lojaId).reduce((s, r) => s + Number(r.valor), 0))
  return { ...v, repassado, aReceber: arred(v.lojista - repassado) }
}

export const STATUS_LOJA = {
  pendente: { label: 'Em análise', cor: 'bg-amber-100 text-amber-800' },
  aprovada: { label: 'Aprovada', cor: 'bg-emerald-100 text-emerald-700' },
  recusada: { label: 'Recusada', cor: 'bg-red-100 text-red-700' },
  suspensa: { label: 'Suspensa', cor: 'bg-navy-100 text-navy-700' },
}
