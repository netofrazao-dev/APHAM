// ============================================================================
//  Relatórios do painel (doações e loja), por mês, trimestre, semestre e ano.
//  Funções puras: recebem as listas já carregadas e devolvem os números e as
//  séries dos gráficos. As datas são contadas no horário de Belém (UTC−3).
//
//  O que conta:
//  - Doações: parcelas aprovadas de padrinhos e parceiros, doações únicas
//    aprovadas (doacoes_online, sem as adesões de teste), as doações recebidas
//    por fora do site e lançadas à mão no painel (tipo 'manual', ex.: Pix direto
//    na chave da APHAM) e as doações da Lei de Incentivo cadastradas no painel.
//    Devolvidas/estornadas não contam.
//  - Loja: pedidos pagos (online aprovado; Pix/a combinar já confirmados pela
//    APHAM) e não cancelados. Pedidos em aberto aparecem à parte.
// ============================================================================
import { kitsDaCampanha, valorPadrinho } from './doacao'

export const SERIES_DOACAO = [
  { id: 'padrinho', nome: 'Padrinhos (kits)', cor: '#257de0' },
  { id: 'parceiro', nome: 'Parceiros (empresas)', cor: '#f47230' },
  { id: 'unica', nome: 'Doações livres', cor: '#00b894' },
  { id: 'lei', nome: 'Lei de Incentivo', cor: '#f2a600' },
]
// Destino de cada doação (o mesmo que sai no recibo), para o contador.
export const DESTINOS = {
  padrinho: 'Apadrinhe o Kit do Aluno Atleta',
  parceiro: 'Parceiros do Projeto',
  unica: 'Doação livre para a APHAM',
  lei: 'Lei de Incentivo ao Esporte',
}
// Filtro de destino dos relatórios: todos juntos ou cada um separado.
export const FILTROS_DESTINO = [
  { id: 'todos', nome: 'Todos juntos', fontes: null },
  { id: 'padrinho', nome: 'Padrinhos', fontes: ['padrinho'] },
  { id: 'parceiro', nome: 'Parceiros', fontes: ['parceiro'] },
  { id: 'unica', nome: 'Doações livres', fontes: ['unica'] },
  { id: 'lei', nome: 'Lei de Incentivo', fontes: ['lei'] },
]
export const filtroDestino = (id) => FILTROS_DESTINO.find((f) => f.id === id) || FILTROS_DESTINO[0]
const passa = (fontes, fonte) => !fontes || fontes.includes(fonte)

// Doações lançadas à mão: por onde o dinheiro chegou.
export const FORMAS_MANUAIS = {
  pix: 'Pix na chave da APHAM',
  transferencia: 'Transferência / TED',
  deposito: 'Depósito',
  dinheiro: 'Dinheiro',
}
export const SERIES_LOJA = [
  { id: 'apham', nome: 'Produtos da APHAM', cor: '#257de0' },
  { id: 'parceiras', nome: 'Lojas parceiras', cor: '#f47230' },
]

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const TIPOS_PERIODO = [
  { id: 'mes', nome: 'Mês', meses: 1 },
  { id: 'trimestre', nome: 'Trimestre', meses: 3 },
  { id: 'semestre', nome: 'Semestre', meses: 6 },
  { id: 'ano', nome: 'Ano', meses: 12 },
]

const arred = (v) => Math.round((Number(v) || 0) * 100) / 100
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

// Data (AAAA-MM-DD) no horário de Belém. Datas que já vêm só com o dia ficam como estão.
export function diaBelem(iso) {
  const s = String(iso || '')
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const t = Date.parse(s)
  if (!Number.isFinite(t)) return ''
  return new Date(t - 3 * 3600e3).toISOString().slice(0, 10)
}
export const hojeBelem = () => diaBelem(new Date().toISOString())

// ----- Períodos -----
const chaveMes = (ano, m) => `${ano}-${String(m + 1).padStart(2, '0')}`
// Período: { tipo, ano, idx } → meses (AAAA-MM), rótulos e limites.
export function periodo(tipo, ano, idx = 0) {
  const n = TIPOS_PERIODO.find((t) => t.id === tipo)?.meses || 1
  const m0 = idx * n
  const meses = Array.from({ length: n }, (_, i) => chaveMes(ano, m0 + i))
  const rotulo =
    tipo === 'mes' ? `${cap(MESES[m0])} de ${ano}` : tipo === 'trimestre' ? `${idx + 1}º trimestre de ${ano}` : tipo === 'semestre' ? `${idx + 1}º semestre de ${ano}` : String(ano)
  const ultimoDia = new Date(Date.UTC(ano, m0 + n, 0)).getUTCDate()
  return {
    tipo,
    ano,
    idx,
    meses,
    rotulo,
    nomeTipo: { mes: 'mês', trimestre: 'trimestre', semestre: 'semestre', ano: 'ano' }[tipo],
    inicio: `${meses[0]}-01`,
    fim: `${meses[n - 1]}-${String(ultimoDia).padStart(2, '0')}`,
  }
}
export function periodoDoDia(tipo, dia) {
  const [a, m] = dia.split('-').map(Number)
  const n = TIPOS_PERIODO.find((t) => t.id === tipo)?.meses || 1
  return periodo(tipo, a, Math.floor((m - 1) / n))
}
// Anda n períodos para frente (n > 0) ou para trás (n < 0).
export function deslocar(p, n) {
  const qtd = 12 / (TIPOS_PERIODO.find((t) => t.id === p.tipo)?.meses || 1)
  const abs = p.ano * qtd + p.idx + n
  return periodo(p.tipo, Math.floor(abs / qtd), ((abs % qtd) + qtd) % qtd)
}
const dentro = (dia, p) => dia && dia >= p.inicio && dia <= p.fim
// Base de comparação. Com o período ainda em andamento, compara com o anterior
// até o mesmo ponto (1 a 11/dez contra 1 a 11/nov), e não com o anterior inteiro.
function comparavel(p, ant, hoje) {
  if (!(hoje && hoje >= p.inicio && hoje <= p.fim)) return { ...ant, parcial: false }
  const dias = Math.round((Date.parse(hoje) - Date.parse(p.inicio)) / 864e5)
  const corte = new Date(Date.parse(ant.inicio) + dias * 864e5).toISOString().slice(0, 10)
  return { ...ant, fim: corte < ant.fim ? corte : ant.fim, parcial: true }
}

// Divisões do gráfico de evolução: dias no relatório do mês, meses nos outros.
function divisoes(p) {
  if (p.tipo === 'mes') {
    const n = Number(p.fim.slice(8, 10))
    return Array.from({ length: n }, (_, i) => {
      const dia = `${p.meses[0]}-${String(i + 1).padStart(2, '0')}`
      return { chave: dia, rotulo: String(i + 1), titulo: `${i + 1} de ${MESES[Number(p.meses[0].slice(5)) - 1]}`, de: (d) => d === dia }
    })
  }
  return p.meses.map((mes) => {
    const m = Number(mes.slice(5)) - 1
    return { chave: mes, rotulo: MESES_CURTOS[m], titulo: `${cap(MESES[m])} de ${mes.slice(0, 4)}`, de: (d) => d.slice(0, 7) === mes }
  })
}
// Histórico para ver o crescimento: os 12 meses até o fim do período (ou, no
// relatório do ano, os últimos 5 anos).
function historico(p) {
  if (p.tipo === 'ano') {
    return Array.from({ length: 5 }, (_, i) => {
      const ano = p.ano - 4 + i
      return { chave: String(ano), rotulo: String(ano), titulo: String(ano), de: (d) => d.slice(0, 4) === String(ano), destaque: ano === p.ano }
    })
  }
  const [a, m] = p.meses[p.meses.length - 1].split('-').map(Number)
  return Array.from({ length: 12 }, (_, i) => {
    const t = new Date(Date.UTC(a, m - 12 + i, 1))
    const mes = chaveMes(t.getUTCFullYear(), t.getUTCMonth())
    const mm = t.getUTCMonth()
    return {
      chave: mes,
      rotulo: `${MESES_CURTOS[mm]}${mm === 0 || i === 0 ? `/${String(t.getUTCFullYear()).slice(2)}` : ''}`,
      titulo: `${cap(MESES[mm])} de ${t.getUTCFullYear()}`,
      de: (d) => d.slice(0, 7) === mes,
      destaque: p.meses.includes(mes),
    }
  })
}

const soma = (lista, f = (x) => x.valor) => arred(lista.reduce((s, x) => s + (Number(f(x)) || 0), 0))
// Variação em % contra o período anterior (null quando não dá para comparar).
export const variacao = (atual, antes) => (antes > 0 ? (atual - antes) / antes : null)

// Agrupa e ordena do maior para o menor.
function ranking(lista, chave, valor = (x) => x.valor, extra = () => ({})) {
  const m = new Map()
  for (const x of lista) {
    const k = chave(x)
    if (!k) continue
    const g = m.get(k) || { nome: k, valor: 0, qtd: 0, ...extra(x) }
    g.valor += Number(valor(x)) || 0
    g.qtd += 1
    m.set(k, g)
  }
  return [...m.values()].map((g) => ({ ...g, valor: arred(g.valor) })).sort((a, b) => b.valor - a.valor || b.qtd - a.qtd)
}

// Linha acumulada do período e do anterior, alinhadas pela posição (dia ou mês).
function acumulados(p, eventos, valor = (e) => e.valor, hoje) {
  const ant = deslocar(p, -1)
  const dA = divisoes(p)
  const dB = divisoes(ant)
  const n = Math.max(dA.length, dB.length)
  const corte = hoje && hoje >= p.inicio && hoje <= p.fim ? hoje : null
  let sa = 0
  let sb = 0
  const atual = []
  const anterior = []
  for (let i = 0; i < n; i++) {
    const a = dA[i]
    const b = dB[i]
    if (a) {
      sa += soma(eventos.filter((e) => a.de(e.dia)), valor)
      // Período em andamento: a linha para no dia/mês de hoje.
      atual.push(corte && a.chave > (p.tipo === 'mes' ? corte : corte.slice(0, 7)) ? null : arred(sa))
    } else atual.push(null)
    if (b) {
      sb += soma(eventos.filter((e) => b.de(e.dia)), valor)
      anterior.push(arred(sb))
    } else anterior.push(null)
  }
  const rotulos = Array.from({ length: n }, (_, i) => (dA[i] || dB[i]).rotulo)
  const titulos = Array.from({ length: n }, (_, i) => (p.tipo === 'mes' ? `Dia ${i + 1}` : dA[i]?.titulo || `${i + 1}º mês`))
  return { rotulos, titulos, atual, anterior, rotuloAnterior: ant.rotulo }
}

// ============================================================================
//  DOAÇÕES
// ============================================================================
const formaDe = (m) => {
  const s = String(m || '').toLowerCase()
  if (!s) return ''
  if (s.includes('pix')) return 'Pix'
  if (s.includes('bol')) return 'Boleto'
  return 'Cartão'
}
const nomeDoador = (d) => (d.perfil === 'parceiro' ? d.empresa || d.nome : d.nome) || 'Sem nome'
const chaveNome = (nome) =>
  String(nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')

// Cada valor recebido vira um "evento": { dia, valor, fonte, forma, nome, doador }.
export function eventosDoacao({ online = [], lei = [] }) {
  const ev = []
  for (const d of online) {
    if (!d || d.teste || d.tipo === 'config') continue
    if (d.tipo === 'mensal') {
      const fonte = d.perfil === 'parceiro' ? 'parceiro' : 'padrinho'
      for (const pg of d.pagamentos || []) {
        if (pg.status !== 'aprovado') continue
        ev.push({
          dia: diaBelem(pg.data),
          valor: arred(pg.valor),
          fonte,
          forma: formaDe(d.metodo === 'cartao_parcelado' || d.metodo === 'cartao' ? 'cartao' : pg.metodo || d.metodo),
          nome: nomeDoador(d),
          doador: `on:${d.id}`,
          ref: `Parcela ${pg.parcela ?? ''}`.trim(),
        })
      }
    } else if (d.tipo === 'manual') {
      // Recebida por fora do site (Pix na chave, transferência, dinheiro) e lançada no painel.
      const fonte = ['padrinho', 'parceiro', 'unica'].includes(d.destino) ? d.destino : 'unica'
      const nome = String(d.nome || '').trim()
      ev.push({
        dia: diaBelem(d.dia),
        valor: arred(d.valor),
        fonte,
        forma: FORMAS_MANUAIS[d.forma] || FORMAS_MANUAIS.pix,
        nome: nome || 'Anônimo',
        doador: nome ? `nm:${chaveNome(nome)}` : `man:${d.id}`,
        ref: 'Lançada no painel',
        manual: true,
        id: d.id,
        obs: d.obs || '',
      })
    } else if (d.tipo === 'avulsa' && d.status === 'aprovada') {
      ev.push({
        dia: diaBelem(d.pagoEm || d.pagamento?.atualizadoEm || d.criadoEm),
        valor: arred(d.pagamento?.valor ?? d.valor),
        fonte: 'unica',
        forma: formaDe(d.pagamento?.metodo || d.metodo) || 'Pix',
        nome: nomeDoador(d),
        doador: d.email ? `em:${String(d.email).toLowerCase()}` : `on:${d.id}`,
        ref: 'Doação única',
      })
    }
  }
  for (const d of lei) {
    if (!(Number(d.valor) > 0)) continue
    ev.push({ dia: diaBelem(d.data), valor: arred(d.valor), fonte: 'lei', forma: '', nome: d.nome || 'Sem nome', doador: `lei:${String(d.nome || d.id).toLowerCase()}`, ref: 'Lei de Incentivo' })
  }
  return ev.filter((e) => e.dia && e.valor > 0).map((e) => ({ ...e, destino: DESTINOS[e.fonte] }))
}

// Entradas (1º pagamento aprovado) e saídas (cancelamento de quem já tinha pago).
export function movimentosAdesao(online = []) {
  const mov = []
  for (const d of online) {
    if (!d || d.teste || d.tipo !== 'mensal') continue
    const pagos = (d.pagamentos || []).filter((p) => p.status === 'aprovado').map((p) => diaBelem(p.data)).filter(Boolean).sort()
    if (!pagos.length) continue
    mov.push({ tipo: 'entrada', dia: pagos[0], perfil: d.perfil === 'parceiro' ? 'parceiro' : 'padrinho' })
    if (d.status === 'cancelada' && d.canceladoEm) mov.push({ tipo: 'saida', dia: diaBelem(d.canceladoEm), perfil: d.perfil === 'parceiro' ? 'parceiro' : 'padrinho' })
  }
  return mov
}

const ATIVOS = ['ativa', 'atrasada', 'concluida']

export function relatorioDoacoes({ online = [], lei = [], periodo: p, settings = {}, hoje = hojeBelem(), destino = 'todos' }) {
  const { fontes } = filtroDestino(destino)
  const series = SERIES_DOACAO.filter((s) => passa(fontes, s.id))
  const todos = eventosDoacao({ online, lei }).filter((e) => passa(fontes, e.fonte))
  const ant = deslocar(p, -1)
  const comp = comparavel(p, ant, hoje)
  const ev = todos.filter((e) => dentro(e.dia, p))
  const evAnt = todos.filter((e) => dentro(e.dia, comp))
  const total = soma(ev)
  const totalAnt = soma(evAnt)
  const doadores = new Set(ev.map((e) => e.doador)).size
  const doadoresAnt = new Set(evAnt.map((e) => e.doador)).size

  const div = divisoes(p)
  const evolucao = {
    rotulos: div.map((d) => d.rotulo),
    titulos: div.map((d) => d.titulo),
    series: series.map((s) => ({ ...s, valores: div.map((d) => soma(ev.filter((e) => e.fonte === s.id && d.de(e.dia)))) })),
  }
  const hist = historico(p)
  const crescimento = {
    rotulos: hist.map((h) => h.rotulo),
    titulos: hist.map((h) => h.titulo),
    destaque: hist.map((h) => h.destaque),
    valores: hist.map((h) => soma(todos.filter((e) => h.de(e.dia)))),
  }
  const mov = movimentosAdesao(online).filter((m) => passa(fontes, m.perfil))
  const adesoes = {
    rotulos: hist.map((h) => h.rotulo),
    titulos: hist.map((h) => h.titulo),
    destaque: hist.map((h) => h.destaque),
    entradas: hist.map((h) => mov.filter((m) => m.tipo === 'entrada' && h.de(m.dia)).length),
    saidas: hist.map((h) => mov.filter((m) => m.tipo === 'saida' && h.de(m.dia)).length),
  }
  const novos = mov.filter((m) => m.tipo === 'entrada' && dentro(m.dia, p)).length
  const novosAnt = mov.filter((m) => m.tipo === 'entrada' && dentro(m.dia, comp)).length
  const saidas = mov.filter((m) => m.tipo === 'saida' && dentro(m.dia, p)).length

  const mensais = online.filter((d) => d && !d.teste && d.tipo === 'mensal')
  const ativosPad = mensais.filter((d) => d.perfil !== 'parceiro' && ATIVOS.includes(d.status)).length
  const ativosPar = mensais.filter((d) => d.perfil === 'parceiro' && ATIVOS.includes(d.status)).length

  const tabela = div.map((d, i) => {
    const linha = { rotulo: d.titulo }
    for (const s of evolucao.series) linha[s.id] = s.valores[i]
    linha.total = arred(evolucao.series.reduce((t, s) => t + s.valores[i], 0))
    return linha
  })

  return {
    periodo: p,
    anterior: ant,
    comparacao: { parcial: comp.parcial, ate: comp.fim },
    total,
    totalAnt,
    totalAntCheio: soma(todos.filter((e) => dentro(e.dia, ant))),
    qtd: ev.length,
    qtdAnt: evAnt.length,
    ticket: ev.length ? arred(total / ev.length) : 0,
    ticketAnt: evAnt.length ? arred(totalAnt / evAnt.length) : 0,
    doadores,
    doadoresAnt,
    novos,
    novosAnt,
    saidas,
    destino: filtroDestino(destino).id,
    maior: ev.reduce((m, e) => (!m || e.valor > m.valor ? e : m), null),
    porFonte: series.map((s) => ({ ...s, valor: soma(ev.filter((e) => e.fonte === s.id)), qtd: ev.filter((e) => e.fonte === s.id).length })),
    porForma: ranking(
      ev.filter((e) => e.forma),
      (e) => e.forma
    ),
    maiores: ranking(ev, (e) => e.doador, (e) => e.valor, (e) => ({ rotulo: e.nome, fonte: e.fonte })).map((g) => ({ ...g, id: g.nome, nome: g.rotulo })).slice(0, 10),
    evolucao,
    crescimento,
    acumulado: acumulados(p, todos, (e) => e.valor, hoje),
    adesoes,
    ativos: {
      padrinhos: ativosPad,
      // Kits contados como no site: cada padrinho vale as parcelas que tem
      // no ano (de 11), e as doações lançadas à mão para padrinho entram pelo valor.
      kits: kitsDaCampanha(online, valorPadrinho(settings)),
      parceiros: ativosPar,
      meta: Number(settings.metaPadrinhos) || 150,
      metaParceiros: Number(settings.metaParceiros) || 30,
      emAtraso: mensais.filter((d) => d.status === 'atrasada').length,
      emAtrasoPadrinhos: mensais.filter((d) => d.status === 'atrasada' && d.perfil !== 'parceiro').length,
      emAtrasoParceiros: mensais.filter((d) => d.status === 'atrasada' && d.perfil === 'parceiro').length,
    },
    tabela,
    eventos: ev.sort((a, b) => a.dia.localeCompare(b.dia)),
  }
}

// ============================================================================
//  LOJA
// ============================================================================
export function pedidoPago(o) {
  if (!o || o.status === 'cancelado') return false
  if (o.pagamento === 'online') return o.pagamentoOnline?.status === 'aprovado'
  return o.status !== 'recebido'
}
export const pedidoEmAberto = (o) => o && o.status !== 'cancelado' && !pedidoPago(o)

export function formaPedido(o) {
  if (o.pagamento === 'online') {
    const p = o.pagamentoOnline || {}
    if (p.tipo === 'bank_transfer' || String(p.metodo || '').includes('pix') || o.forma === 'pix') return 'Pix'
    if (p.tipo === 'debit_card') return 'Cartão de débito'
    return 'Cartão de crédito'
  }
  return o.pagamento === 'pix' ? 'Pix' : 'A combinar'
}
const ENTREGAS = { retirada: 'Retirada na APHAM', entrega: 'Entrega em Breves', envio: 'Envio para o Brasil' }
const STATUS_LOJA = { recebido: 'Recebido', confirmado: 'Confirmado', preparo: 'Em preparo', rota: 'Em rota', entregue: 'Entregue', cancelado: 'Cancelado' }

export function relatorioLoja({ pedidos = [], produtos = [], categorias = [], lojas = [], periodo: p, hoje = hojeBelem() }) {
  const ant = deslocar(p, -1)
  const comp = comparavel(p, ant, hoje)
  const comDia = pedidos.filter(Boolean).map((o) => ({ ...o, dia: diaBelem(o.data || o.criadoEm) }))
  const pagos = comDia.filter(pedidoPago)
  const doPer = pagos.filter((o) => dentro(o.dia, p))
  const doAnt = pagos.filter((o) => dentro(o.dia, comp))
  const total = (o) => Number(o.total) || 0
  const faturamento = soma(doPer, total)
  const faturamentoAnt = soma(doAnt, total)
  const itens = doPer.flatMap((o) => (o.itens || []).map((i) => ({ ...i, pedido: o })))
  const qtdItens = itens.reduce((s, i) => s + (Number(i.qtd) || 0), 0)
  const qtdItensAnt = doAnt.flatMap((o) => o.itens || []).reduce((s, i) => s + (Number(i.qtd) || 0), 0)
  const bruto = (i) => (Number(i.preco) || 0) * (Number(i.qtd) || 0)

  const div = divisoes(p)
  const evolucao = {
    rotulos: div.map((d) => d.rotulo),
    titulos: div.map((d) => d.titulo),
    series: SERIES_LOJA.map((s) => ({
      ...s,
      valores: div.map((d) =>
        soma(
          doPer.filter((o) => d.de(o.dia)),
          // Valor do pedido dividido entre APHAM e parceiras pela proporção dos itens.
          (o) => {
            const its = o.itens || []
            const b = its.reduce((t, i) => t + bruto(i), 0)
            const parte = its.filter((i) => (s.id === 'parceiras' ? i.lojaId : !i.lojaId)).reduce((t, i) => t + bruto(i), 0)
            return b > 0 ? (total(o) * parte) / b : s.id === 'apham' ? total(o) : 0
          }
        )
      ),
    })),
  }
  const pedidosPorDivisao = { rotulos: evolucao.rotulos, titulos: evolucao.titulos, valores: div.map((d) => doPer.filter((o) => d.de(o.dia)).length) }
  const hist = historico(p)
  const crescimento = {
    rotulos: hist.map((h) => h.rotulo),
    titulos: hist.map((h) => h.titulo),
    destaque: hist.map((h) => h.destaque),
    valores: hist.map((h) => soma(pagos.filter((o) => h.de(o.dia)), total)),
  }
  const prodPorId = Object.fromEntries(produtos.map((x) => [x.id, x]))
  const catPorId = Object.fromEntries(categorias.map((c) => [c.id, c.nome]))
  const lojaPorId = Object.fromEntries(lojas.map((l) => [l.id, l.nome]))
  const topProdutos = ranking(itens, (i) => i.nome || prodPorId[i.id]?.nome, bruto)
    .map((g) => ({ ...g, qtd: itens.filter((i) => (i.nome || prodPorId[i.id]?.nome) === g.nome).reduce((s, i) => s + (Number(i.qtd) || 0), 0) }))
    .sort((a, b) => b.qtd - a.qtd || b.valor - a.valor)
    .slice(0, 10)
  const porCategoria = ranking(itens, (i) => catPorId[prodPorId[i.id]?.categoria] || (i.lojaId ? 'Lojas parceiras' : 'Sem categoria'), bruto)
  const lojasParceiras = ranking(
    itens.filter((i) => i.lojaId),
    (i) => i.lojaNome || lojaPorId[i.lojaId] || 'Loja parceira',
    bruto,
    () => ({ comissao: 0 })
  ).map((g) => ({
    ...g,
    comissao: arred(
      itens
        .filter((i) => i.lojaId && (i.lojaNome || lojaPorId[i.lojaId] || 'Loja parceira') === g.nome)
        .reduce((s, i) => s + (bruto(i) - (Number(i.precoLojista) || Number(i.preco) || 0) * (Number(i.qtd) || 0)), 0)
    ),
  }))
  const todosDoPer = comDia.filter((o) => dentro(o.dia, p))
  const abertos = todosDoPer.filter(pedidoEmAberto)
  const brutoParceiras = soma(itens.filter((i) => i.lojaId), bruto)
  const brutoApham = soma(itens.filter((i) => !i.lojaId), bruto)

  const tabela = div.map((d, i) => ({
    rotulo: d.titulo,
    pedidos: pedidosPorDivisao.valores[i],
    apham: evolucao.series[0].valores[i],
    parceiras: evolucao.series[1].valores[i],
    total: arred(evolucao.series[0].valores[i] + evolucao.series[1].valores[i]),
  }))

  return {
    periodo: p,
    anterior: ant,
    comparacao: { parcial: comp.parcial, ate: comp.fim },
    faturamento,
    faturamentoAnt,
    faturamentoAntCheio: soma(pagos.filter((o) => dentro(o.dia, ant)), total),
    pedidos: doPer.length,
    pedidosAnt: doAnt.length,
    ticket: doPer.length ? arred(faturamento / doPer.length) : 0,
    ticketAnt: doAnt.length ? arred(faturamentoAnt / doAnt.length) : 0,
    itens: qtdItens,
    itensAnt: qtdItensAnt,
    evolucao,
    pedidosPorDivisao,
    crescimento,
    acumulado: acumulados(p, pagos, total, hoje),
    topProdutos,
    porCategoria,
    porForma: ranking(doPer, formaPedido, total),
    porEntrega: ranking(doPer, (o) => ENTREGAS[o.entrega] || ENTREGAS.retirada, total),
    porStatus: Object.entries(STATUS_LOJA)
      .map(([id, nome]) => ({ id, nome, qtd: todosDoPer.filter((o) => (o.status || 'recebido') === id).length }))
      .filter((s) => s.qtd > 0),
    origem: [
      { ...SERIES_LOJA[0], valor: brutoApham },
      { ...SERIES_LOJA[1], valor: brutoParceiras },
    ],
    lojasParceiras,
    comissaoParceiras: soma(lojasParceiras, (g) => g.comissao),
    descontos: {
      cupons: soma(doPer, (o) => o.desconto),
      pix: soma(doPer, (o) => o.descontoPix),
      frete: soma(doPer, (o) => o.frete),
    },
    abertos: { qtd: abertos.length, valor: soma(abertos, total) },
    cancelados: todosDoPer.filter((o) => o.status === 'cancelado').length,
    tabela,
    lista: doPer.sort((a, b) => a.dia.localeCompare(b.dia)),
  }
}

// ----- Planilha (CSV, separado por ponto e vírgula, abre direto no Excel) -----
const celula = (v) => {
  const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '')
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export const csv = (linhas) => '﻿' + linhas.map((l) => l.map(celula).join(';')).join('\r\n')
export const dataBRdia = (dia) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : '')

export function csvDoacoes(r) {
  const nomeFonte = Object.fromEntries(SERIES_DOACAO.map((s) => [s.id, s.nome]))
  return csv([
    [`Relatório de doações — ${r.destino && r.destino !== 'todos' ? `${filtroDestino(r.destino).nome} — ` : ''}${r.periodo.rotulo}`],
    [],
    ['Data', 'Origem', 'Destino', 'Doador(a)', 'Forma', 'Referência', 'Valor (R$)'],
    ...r.eventos.map((e) => [dataBRdia(e.dia), nomeFonte[e.fonte], e.destino, e.nome, e.forma || '—', e.ref, e.valor]),
    [],
    ['Total', '', '', '', '', '', r.total],
  ])
}
export function csvLoja(r) {
  return csv([
    [`Relatório da loja — ${r.periodo.rotulo}`],
    [],
    ['Data', 'Pedido', 'Cliente', 'Status', 'Pagamento', 'Entrega', 'Itens', 'Subtotal (R$)', 'Descontos (R$)', 'Frete (R$)', 'Total (R$)'],
    ...r.lista.map((o) => [
      dataBRdia(o.dia),
      o.numero,
      o.cliente?.nome || '',
      STATUS_LOJA[o.status] || o.status,
      formaPedido(o),
      ENTREGAS[o.entrega] || ENTREGAS.retirada,
      (o.itens || []).map((i) => `${i.qtd}× ${i.nome}`).join(', '),
      Number(o.subtotal) || 0,
      arred((Number(o.desconto) || 0) + (Number(o.descontoPix) || 0)),
      Number(o.frete) || 0,
      Number(o.total) || 0,
    ]),
    [],
    ['Total', '', '', '', '', '', '', '', '', '', r.faturamento],
  ])
}

// ============================================================================
//  CONTADOR: espelho do extrato (só os recebimentos), para importar no sistema
//  contábil. Uma linha por valor recebido: Data, Valor, Nome, Destino.
//  Sem título nem linha de total no arquivo, para a importação não tropeçar.
// ============================================================================
export function extratoContador({ online = [], lei = [], pedidos = [], periodo: p, incluirLoja = false, destino = 'todos' }) {
  const { fontes } = filtroDestino(destino)
  // Vendas da loja só entram no relatório com todos os destinos juntos.
  if (fontes) incluirLoja = false
  const linhas = eventosDoacao({ online, lei })
    .filter((e) => dentro(e.dia, p) && passa(fontes, e.fonte))
    .map((e) => ({ dia: e.dia, valor: e.valor, nome: e.nome, destino: e.destino, tipo: 'doacao', fonte: e.fonte, manual: !!e.manual }))
  if (incluirLoja) {
    for (const o of pedidos) {
      if (!pedidoPago(o)) continue
      const dia = diaBelem(o.data || o.criadoEm)
      if (!dentro(dia, p) || !(Number(o.total) > 0)) continue
      linhas.push({ dia, valor: arred(o.total), nome: o.cliente?.nome || 'Cliente da loja', destino: `Venda na loja${o.numero ? ` (pedido ${o.numero})` : ''}`, tipo: 'loja' })
    }
  }
  linhas.sort((a, b) => a.dia.localeCompare(b.dia) || a.nome.localeCompare(b.nome, 'pt-BR'))
  const porDestino = ranking(linhas, (l) => (l.tipo === 'loja' ? 'Vendas da loja' : l.destino))
  return { linhas, total: soma(linhas), porDestino }
}
// Valor sem separador de milhar e com vírgula (1234,56), como os sistemas contábeis importam.
const valorContabil = (v) => (Math.round((Number(v) || 0) * 100) / 100).toFixed(2).replace('.', ',')
export function csvContador(linhas) {
  return csv([['Data', 'Valor', 'Nome', 'Destino'], ...linhas.map((l) => [dataBRdia(l.dia), valorContabil(l.valor), l.nome, l.destino])])
}
