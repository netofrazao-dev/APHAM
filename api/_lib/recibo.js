import crypto from 'node:crypto'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { sb } from './supabase.js'
import { LOGO_RECIBO_JPG } from './logo-recibo.js'

// ============================================================================
//  Recibo de doação em PDF (vai anexado no e-mail de cada pagamento aprovado e
//  pode ser baixado pelo link de gestão do doador ou pelo painel).
//
//  Um recibo por pagamento aprovado: doação única, cada parcela do padrinho ou
//  do parceiro, ou o total pago no cartão parcelado. Traz o valor (com extenso),
//  os dados do doador (nome, CPF/CNPJ quando informado, e-mail) e os da APHAM
//  como beneficiária. O número é fixo para cada pagamento (o mesmo recibo sai
//  igual sempre que for gerado de novo).
//
//  Admin → Apadrinhamento → Configurações: "Responsável pelos recibos" (nome e
//  cargo de quem assina pela APHAM). Sem isso, sai "Diretoria da APHAM".
// ============================================================================

export const APHAM = {
  nome: 'APHAM – Associação de Praticantes de Handebol do Marajó',
  cnpj: '11.089.865/0001-92',
  endereco: 'Rua Justo Chermont, Centro – Breves/PA',
  titulo: 'Entidade de Utilidade Pública Estadual – Lei Estadual nº 10.594/2024',
  site: 'www.handebolmarajo.org',
}

// ----- valor por extenso (reais e centavos) -----
const UNI = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const CEN = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']
function ate999(n) {
  if (n === 0) return ''
  if (n === 100) return 'cem'
  const c = Math.floor(n / 100)
  const r = n % 100
  const partes = []
  if (c) partes.push(CEN[c])
  if (r) partes.push(r < 20 ? UNI[r] : DEZ[Math.floor(r / 10)] + (r % 10 ? ` e ${UNI[r % 10]}` : ''))
  return partes.join(' e ')
}
function inteiroPorExtenso(n) {
  if (n === 0) return 'zero'
  const grupos = [] // [valor, singular, plural] do maior para o menor
  const milhoes = Math.floor(n / 1e6)
  const milhares = Math.floor((n % 1e6) / 1000)
  const resto = n % 1000
  if (milhoes) grupos.push(milhoes === 1 ? 'um milhão' : `${ate999(milhoes)} milhões`)
  if (milhares) grupos.push(milhares === 1 ? 'mil' : `${ate999(milhares)} mil`)
  if (resto) grupos.push(ate999(resto))
  // "e" antes do último grupo quando ele é menor que 100 ou é centena redonda (ex.: mil e duzentos).
  if (grupos.length > 1 && resto && (resto < 100 || resto % 100 === 0)) {
    const ultimo = grupos.pop()
    return `${grupos.join(', ')} e ${ultimo}`
  }
  return grupos.join(' ')
}
export function valorPorExtenso(valor) {
  const centavosTotal = Math.round((Number(valor) || 0) * 100)
  const reais = Math.floor(centavosTotal / 100)
  const centavos = centavosTotal % 100
  const partes = []
  if (reais) {
    // "um milhão de reais", "dois milhões de reais"
    const de = reais % 1e6 === 0 ? ' de' : ''
    partes.push(`${inteiroPorExtenso(reais)}${de} ${reais === 1 ? 'real' : 'reais'}`)
  }
  if (centavos) partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`)
  return partes.length ? partes.join(' e ') : 'zero real'
}

// ----- formatação -----
const brl = (v) => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const dataBR = (iso) => {
  const d = new Date(new Date(iso || Date.now()).getTime() - 3 * 3600e3).toISOString().slice(0, 10)
  return d.split('-').reverse().join('/')
}
export function documentoFormatado(doc) {
  const d = String(doc || '').replace(/\D/g, '')
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
  return ''
}
const NOME_FORMA = (metodo, metodoDoacao) => {
  const m = String(metodo || metodoDoacao || '').toLowerCase()
  if (m === 'pix') return 'Pix'
  if (m === 'boleto' || m.startsWith('bol')) return 'Boleto bancário'
  if (metodoDoacao === 'cartao_parcelado') return 'Cartão de crédito parcelado'
  if (m) return 'Cartão de crédito'
  return 'Mercado Pago'
}
// As fontes padrão do PDF só têm o alfabeto latino (WinAnsi): tira emoji e afins.
const EXTRAS = '–—“”‘’•…€'
export const limpo = (s) =>
  Array.from(String(s ?? '').normalize('NFC'))
    .filter((ch) => {
      const c = ch.codePointAt(0)
      return (c >= 0x20 && c < 0x7f) || (c >= 0xa0 && c <= 0xff) || EXTRAS.includes(ch)
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()

// ----- qual pagamento vira recibo -----
// Devolve os dados do recibo de um pagamento aprovado da doação, ou null.
export function dadosRecibo(row, pagamentoId) {
  const d = row.data
  let pag
  if (d.tipo === 'avulsa') {
    if (d.status !== 'aprovada') return null
    pag = { id: d.pagamento?.id || row.id, valor: Number(d.pagamento?.valor) || Number(d.valor), data: d.pagoEm || d.pagamento?.atualizadoEm || d.criadoEm, metodo: d.pagamento?.metodo }
  } else {
    const aprovados = (d.pagamentos || []).filter((p) => p.status === 'aprovado')
    pag = pagamentoId ? aprovados.find((p) => String(p.id) === String(pagamentoId)) : aprovados[0]
    if (!pag) return null
  }
  const parceiro = d.perfil === 'parceiro'
  const referencia =
    d.tipo === 'avulsa'
      ? 'Doação única'
      : `${parceiro ? 'Parceiros do Projeto' : 'Apadrinhe um Aluno Atleta'}${d.campanha ? ` ${d.campanha}` : ''} – ${
          typeof pag.parcela === 'string' ? `parcelas ${pag.parcela} (valor total)` : pag.parcela ? `parcela ${pag.parcela} de ${d.parcelasTotal}` : 'contribuição mensal'
        }`
  const finalidade =
    d.tipo === 'avulsa'
      ? 'às atividades esportivas, educacionais e sociais da APHAM'
      : parceiro
        ? 'ao programa “Parceiros do Projeto” (merenda dos alunos atletas e materiais esportivos)'
        : `à campanha “Apadrinhe um Aluno Atleta” (Kit do Aluno Atleta${d.alunoNome ? ` de ${d.alunoNome}` : ''})`
  const ano = new Date(pag.data || Date.now()).getFullYear()
  const numero = `${ano}-${crypto.createHash('sha256').update(`${row.id}:${pag.id}`).digest('hex').slice(0, 8).toUpperCase()}`
  return {
    numero,
    valor: Number(pag.valor) || 0,
    data: pag.data,
    forma: NOME_FORMA(pag.metodo, d.metodo),
    referencia,
    finalidade,
    codigoPagamento: pag.id,
    doador: parceiro
      ? { nome: limpo(d.empresa), documento: d.cnpj, rotuloDoc: 'CNPJ', email: limpo(d.email), responsavel: limpo(d.nome) }
      : { nome: limpo(d.nome), documento: d.documento || d.pagador?.cpf || '', rotuloDoc: 'CPF', email: limpo(d.email) },
    arquivo: `recibo-apham-${numero}.pdf`,
  }
}

async function responsavel() {
  try {
    const [row] = (await sb('settings?select=data&id=eq.1')) || []
    return limpo(row?.data?.reciboResponsavel || '')
  } catch {
    return ''
  }
}

// ----- o PDF -----
const AZUL = rgb(0.07, 0.11, 0.24)
const CIANO = rgb(0.07, 0.55, 0.85)
const CINZA = rgb(0.38, 0.42, 0.5)
const LINHA = rgb(0.85, 0.88, 0.92)

export async function gerarReciboPdf(r, { assinatura } = {}) {
  const pdf = await PDFDocument.create()
  pdf.setTitle(`Recibo de doação ${r.numero} – APHAM`)
  pdf.setAuthor('APHAM')
  pdf.setCreator(APHAM.site)
  const page = pdf.addPage([595.28, 841.89]) // A4
  const normal = await pdf.embedFont(StandardFonts.Helvetica)
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold)
  const italico = await pdf.embedFont(StandardFonts.HelveticaOblique)
  const M = 50
  const W = 595.28 - 2 * M
  let y = 841.89 - 48

  const texto = (t, x, yy, { f = normal, s = 10, c = AZUL } = {}) => page.drawText(limpo(t), { x, y: yy, size: s, font: f, color: c })
  // Quebra o texto em linhas que cabem na largura.
  const quebrar = (t, f, s, largura) => {
    const linhas = []
    let atual = ''
    for (const p of limpo(t).split(' ')) {
      const teste = atual ? `${atual} ${p}` : p
      if (f.widthOfTextAtSize(teste, s) > largura && atual) {
        linhas.push(atual)
        atual = p
      } else atual = teste
    }
    if (atual) linhas.push(atual)
    return linhas
  }
  const paragrafo = (t, { f = normal, s = 10.5, c = AZUL, x = M, largura = W, entre = 15 } = {}) => {
    for (const l of quebrar(t, f, s, largura)) {
      texto(l, x, y, { f, s, c })
      y -= entre
    }
  }

  // Cabeçalho: logo + título
  try {
    const logo = await pdf.embedJpg(Buffer.from(LOGO_RECIBO_JPG, 'base64'))
    const lw = 150
    const lh = (logo.height / logo.width) * lw
    page.drawImage(logo, { x: M, y: y - lh + 10, width: lw, height: lh })
  } catch {
    texto('APHAM', M, y - 20, { f: negrito, s: 24, c: CIANO })
  }
  const dir = (t, yy, op) => {
    const f = op.f || normal
    page.drawText(limpo(t), { x: M + W - f.widthOfTextAtSize(limpo(t), op.s), y: yy, size: op.s, font: f, color: op.c || AZUL })
  }
  dir('RECIBO DE DOAÇÃO', y - 8, { f: negrito, s: 18 })
  dir(`Nº ${r.numero}`, y - 28, { f: negrito, s: 11, c: CIANO })
  dir(`Emitido em ${dataBR(Date.now())}`, y - 44, { s: 9, c: CINZA })
  y -= 100
  page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 1, color: LINHA })
  y -= 34

  // Valor em destaque
  page.drawRectangle({ x: M, y: y - 44, width: W, height: 64, color: rgb(0.94, 0.97, 1), borderColor: rgb(0.8, 0.9, 0.98), borderWidth: 1 })
  texto('VALOR DA DOAÇÃO', M + 16, y - 2, { f: negrito, s: 8.5, c: CINZA })
  texto(brl(r.valor), M + 16, y - 28, { f: negrito, s: 22 })
  const ext = quebrar(`(${valorPorExtenso(r.valor)})`, italico, 10, W - 200)
  ext.forEach((l, i) => texto(l, M + 200, y - 16 - i * 13, { f: italico, s: 10, c: CINZA }))
  y -= 78

  // Declaração
  const doc = documentoFormatado(r.doador.documento)
  paragrafo(
    `A ${APHAM.nome}, inscrita no CNPJ sob o nº ${APHAM.cnpj}, declara, para os devidos fins, que recebeu de ${r.doador.nome}` +
      `${doc ? `, ${r.doador.rotuloDoc} ${doc}` : ''}, a importância de ${brl(r.valor)} (${valorPorExtenso(r.valor)}), a título de doação, ` +
      `destinada ${r.finalidade}, paga em ${dataBR(r.data)} por ${r.forma.toLowerCase().startsWith('pix') ? 'Pix' : r.forma.toLowerCase()}.`,
    { s: 11, entre: 16.5 }
  )
  y -= 16

  // Quadros: doador e beneficiária
  const quadro = (titulo, linhas, x, largura) => {
    let yy = y
    texto(titulo, x, yy, { f: negrito, s: 8.5, c: CIANO })
    yy -= 16
    for (const [rot, val] of linhas) {
      if (!val) continue
      texto(rot, x, yy, { f: negrito, s: 9, c: CINZA })
      for (const l of quebrar(val, normal, 10, largura)) {
        yy -= 12.5
        texto(l, x, yy, { s: 10 })
      }
      yy -= 15
    }
    return yy
  }
  const meia = (W - 24) / 2
  const y1 = quadro(
    'DOADOR(A)',
    [
      [r.doador.responsavel ? 'Empresa' : 'Nome', r.doador.nome],
      [r.doador.rotuloDoc, doc || 'não informado'],
      ['Responsável', r.doador.responsavel],
      ['E-mail', r.doador.email],
    ],
    M,
    meia
  )
  const y2 = quadro(
    'BENEFICIÁRIA',
    [
      ['Entidade', APHAM.nome],
      ['CNPJ', APHAM.cnpj],
      ['Endereço', APHAM.endereco],
      ['Título', APHAM.titulo],
    ],
    M + meia + 24,
    meia
  )
  y = Math.min(y1, y2) - 6
  page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 1, color: LINHA })
  y -= 22

  // Detalhes do pagamento
  texto('DETALHES DA DOAÇÃO', M, y, { f: negrito, s: 8.5, c: CIANO })
  y -= 18
  for (const [rot, val] of [
    ['Referência', r.referencia],
    ['Data do pagamento', dataBR(r.data)],
    ['Forma de pagamento', `${r.forma}, via Mercado Pago`],
    ['Código do pagamento', String(r.codigoPagamento || '')],
  ]) {
    texto(rot, M, y, { f: negrito, s: 9.5, c: CINZA })
    const ls = quebrar(val, normal, 10, W - 140)
    ls.forEach((l, i) => texto(l, M + 140, y - i * 13, { s: 10 }))
    y -= 13 * ls.length + 6
  }

  // Assinatura
  y -= 46
  const cx = M + W / 2
  page.drawLine({ start: { x: cx - 120, y }, end: { x: cx + 120, y }, thickness: 0.8, color: CINZA })
  const ass = limpo(assinatura) || 'Diretoria da APHAM'
  const centro = (t, yy, op) => page.drawText(limpo(t), { x: cx - op.f.widthOfTextAtSize(limpo(t), op.s) / 2, y: yy, size: op.s, font: op.f, color: op.c || AZUL })
  centro(ass, y - 14, { f: negrito, s: 10 })
  centro(APHAM.nome, y - 27, { f: normal, s: 8.5, c: CINZA })

  // Rodapé
  const rodape = [
    'Recibo emitido eletronicamente pelo site www.handebolmarajo.org. A doação é espontânea e não corresponde a pagamento por produto ou serviço.',
    '“Nós Acreditamos... Com Fé, Esperança & Amor!”',
  ]
  let yr = 64
  page.drawLine({ start: { x: M, y: yr + 18 }, end: { x: M + W, y: yr + 18 }, thickness: 1, color: LINHA })
  for (const l of quebrar(rodape[0], normal, 8, W)) {
    centro(l, yr, { f: normal, s: 8, c: CINZA })
    yr -= 11
  }
  centro(rodape[1], yr - 4, { f: italico, s: 9, c: AZUL })

  return pdf.save()
}

// Recibo de um pagamento (ou null se não houver pagamento aprovado) pronto para
// anexar no e-mail (Resend: conteúdo em base64) ou devolver ao navegador.
export async function reciboDoPagamento(row, pagamentoId) {
  const r = dadosRecibo(row, pagamentoId)
  if (!r) return null
  const bytes = await gerarReciboPdf(r, { assinatura: await responsavel() })
  return { arquivo: r.arquivo, numero: r.numero, base64: Buffer.from(bytes).toString('base64') }
}
