import crypto from 'node:crypto'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import QRCode from 'qrcode'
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
//  cargo de quem assina pela APHAM; sem isso, sai "Diretoria da APHAM") e a
//  imagem da assinatura dele (linha "config-recibo" da tabela doacoes_online,
//  que só o admin e o servidor leem; as configurações comuns do site são públicas).
//
//  AUTENTICIDADE: cada recibo traz um código de verificação (HMAC do pagamento
//  com o token secreto da doação) e um QR code para /recibo?n=<número>&c=<código>.
//  Lá qualquer pessoa confere se o recibo foi emitido pela APHAM (número, data,
//  valor e doador, sem dados pessoais completos). Sem o código, o número sozinho
//  não revela nada.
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

// ----- número e código de verificação -----
export const ID_CONFIG_RECIBO = 'config-recibo'
const SITE_URL = () => (process.env.SITE_URL || 'https://www.handebolmarajo.org').replace(/\/$/, '')
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // sem 0/O e 1/I, para ninguém confundir
// O pagamento de uma doação única fica em data.pagamento; os do padrinho/parceiro em data.pagamentos.
const pagamentoAvulsa = (row) => {
  const d = row.data
  return { id: d.pagamento?.id || row.id, valor: Number(d.pagamento?.valor) || Number(d.valor), data: d.pagoEm || d.pagamento?.atualizadoEm || d.criadoEm, metodo: d.pagamento?.metodo }
}
export const numeroRecibo = (rowId, pag) =>
  `${new Date(pag.data || Date.now()).getFullYear()}-${crypto.createHash('sha256').update(`${rowId}:${pag.id}`).digest('hex').slice(0, 8).toUpperCase()}`
export function codigoRecibo(row, pagId) {
  const chave = row.data?.token || `${row.id}:${process.env.SUPABASE_SERVICE_ROLE_KEY || ''}`
  const h = crypto.createHmac('sha256', String(chave)).update(`recibo:${pagId}`).digest()
  let c = ''
  for (let i = 0; i < 12; i++) c += ALFABETO[h[i] % 32]
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`
}
export const linkVerificacao = (numero, codigo) => `${SITE_URL()}/recibo?n=${encodeURIComponent(numero)}&c=${encodeURIComponent(codigo)}`

// ----- qual pagamento vira recibo -----
// Devolve os dados do recibo de um pagamento aprovado da doação, ou null.
export function dadosRecibo(row, pagamentoId) {
  const d = row.data
  let pag
  if (d.tipo === 'avulsa') {
    if (d.status !== 'aprovada') return null
    pag = pagamentoAvulsa(row)
  } else {
    const aprovados = (d.pagamentos || []).filter((p) => p.status === 'aprovado')
    pag = pagamentoId ? aprovados.find((p) => String(p.id) === String(pagamentoId)) : aprovados[0]
    if (!pag) return null
  }
  const parceiro = d.perfil === 'parceiro'
  const referencia =
    d.tipo === 'avulsa'
      ? 'Doação única'
      : `${parceiro ? 'Parceiros do Projeto' : 'Apadrinhe o Kit do Aluno Atleta'}${d.campanha ? ` ${d.campanha}` : ''} – ${
          typeof pag.parcela === 'string' ? `parcelas ${pag.parcela} (valor total)` : pag.parcela ? `parcela ${pag.parcela} de ${d.parcelasTotal}` : 'contribuição mensal'
        }`
  const finalidade =
    d.tipo === 'avulsa'
      ? 'às atividades esportivas, educacionais e sociais da APHAM'
      : parceiro
        ? 'ao programa “Parceiros do Projeto” (merenda dos alunos atletas e materiais esportivos)'
        : 'à campanha “Apadrinhe o Kit do Aluno Atleta”'
  const numero = numeroRecibo(row.id, pag)
  const codigo = codigoRecibo(row, pag.id)
  return {
    numero,
    verificacao: { codigo, url: linkVerificacao(numero, codigo) },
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
// Imagem da assinatura (PNG com fundo transparente, enviada pelo painel), em base64.
async function assinaturaImagem() {
  try {
    const [row] = (await sb(`doacoes_online?select=data&id=eq.${ID_CONFIG_RECIBO}`)) || []
    const u = row?.data?.assinatura
    return typeof u === 'string' && u.startsWith('data:image/png;base64,') ? u.slice(22) : null
  } catch {
    return null
  }
}

// ----- verificação pública (/recibo) -----
// Procura o recibo pelo número e confere o código. Número sem o código certo = não encontrado.
const soCodigo = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
function mascararNome(nome) {
  const [primeiro, ...resto] = limpo(nome).split(' ').filter(Boolean)
  return [primeiro, ...resto.filter((p) => p.length > 2).map((p) => `${p[0]}.`)].filter(Boolean).join(' ')
}
export function verificarRecibo(rows, numero, codigo) {
  const n = String(numero || '').toUpperCase().replace(/[^0-9A-F-]/g, '')
  const c = soCodigo(codigo)
  if (!/^\d{4}-[0-9A-F]{8}$/.test(n) || c.length !== 12) return { valido: false }
  for (const row of rows) {
    const d = row.data || {}
    const pags = d.tipo === 'avulsa' ? [pagamentoAvulsa(row)] : d.tipo === 'mensal' ? d.pagamentos || [] : []
    for (const p of pags) {
      if (!p?.id || numeroRecibo(row.id, p) !== n) continue
      const certo = Buffer.from(soCodigo(codigoRecibo(row, p.id)))
      if (!crypto.timingSafeEqual(certo, Buffer.from(c.padEnd(12).slice(0, 12)))) return { valido: false }
      const r = dadosRecibo(row, p.id)
      // Pagamento devolvido ou estornado depois da emissão: o recibo deixa de valer.
      if (!r) return { valido: false, cancelado: true, numero: n }
      return {
        valido: true,
        numero: r.numero,
        data: dataBR(r.data), // igual à do PDF (horário de Belém)
        valor: r.valor,
        referencia: r.referencia,
        doador: r.doador.responsavel ? r.doador.nome : mascararNome(r.doador.nome),
        emitente: APHAM.nome,
        cnpj: APHAM.cnpj,
      }
    }
  }
  return { valido: false }
}

// ----- o PDF -----
const AZUL = rgb(0.07, 0.11, 0.24)
const CIANO = rgb(0.07, 0.55, 0.85)
const CINZA = rgb(0.38, 0.42, 0.5)
const LINHA = rgb(0.85, 0.88, 0.92)

export async function gerarReciboPdf(r, { assinatura, assinaturaPng } = {}) {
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

  // Rodapé de autenticidade: à esquerda o quadro com o QR code, o número e o
  // código de verificação; à direita a assinatura (imagem do painel, se houver).
  const caixaH = 96
  const by = Math.max(92, y - 24 - caixaH)
  const colEsq = r.verificacao ? W * 0.57 : 0
  const cx = r.verificacao ? M + colEsq + (W - colEsq) / 2 : M + W / 2
  const centro = (t, yy, op) => page.drawText(limpo(t), { x: cx - op.f.widthOfTextAtSize(limpo(t), op.s) / 2, y: yy, size: op.s, font: op.f, color: op.c || AZUL })

  if (r.verificacao) {
    page.drawRectangle({ x: M, y: by, width: colEsq, height: caixaH, color: rgb(0.97, 0.98, 1), borderColor: LINHA, borderWidth: 1 })
    const qr = QRCode.create(r.verificacao.url, { errorCorrectionLevel: 'M' })
    const n = qr.modules.size
    const lado = 74
    const mod = lado / n
    const qx = M + 10
    const qy = by + (caixaH - lado) / 2
    for (let lin = 0; lin < n; lin++) {
      let ini = -1
      for (let col = 0; col <= n; col++) {
        const escuro = col < n && qr.modules.get(lin, col)
        if (escuro && ini < 0) ini = col
        if (!escuro && ini >= 0) {
          page.drawRectangle({ x: qx + ini * mod, y: qy + lado - (lin + 1) * mod, width: (col - ini) * mod, height: mod + 0.02, color: AZUL })
          ini = -1
        }
      }
    }
    const tx = qx + lado + 12
    const largura = M + colEsq - tx - 8
    let ty = by + caixaH - 16
    texto('AUTENTICIDADE DESTE RECIBO', tx, ty, { f: negrito, s: 8, c: CIANO })
    ty -= 12
    for (const l of quebrar(`Aponte a câmera para o QR code ou acesse ${APHAM.site}/recibo e informe:`, normal, 8, largura)) {
      texto(l, tx, ty, { s: 8, c: CINZA })
      ty -= 10
    }
    ty -= 6
    texto('Nº', tx, ty, { f: negrito, s: 8, c: CINZA })
    texto(r.numero, tx + 38, ty, { f: negrito, s: 10 })
    ty -= 14
    texto('Código', tx, ty, { f: negrito, s: 8, c: CINZA })
    texto(r.verificacao.codigo, tx + 38, ty, { f: negrito, s: 10 })
  }

  // Assinatura
  let img = null
  if (assinaturaPng) {
    try {
      img = await pdf.embedPng(Buffer.from(assinaturaPng, 'base64'))
    } catch {
      img = null
    }
  }
  const ly = by + 36
  const meiaLinha = Math.min(110, (W - colEsq) / 2 - 8)
  if (img) {
    const esc = Math.min((meiaLinha * 2) / img.width, 50 / img.height)
    const iw = img.width * esc
    const ih = img.height * esc
    page.drawImage(img, { x: cx - iw / 2, y: ly - 3, width: iw, height: ih })
  }
  page.drawLine({ start: { x: cx - meiaLinha, y: ly }, end: { x: cx + meiaLinha, y: ly }, thickness: 0.8, color: CINZA })
  const ass = limpo(assinatura) || 'Diretoria da APHAM'
  centro(ass, ly - 13, { f: negrito, s: 9.5 })
  quebrar(APHAM.nome, normal, 7.5, meiaLinha * 2 + 10).forEach((l, i) => centro(l, ly - 24 - i * 9, { f: normal, s: 7.5, c: CINZA }))

  // Rodapé
  const rodape = [
    'Recibo emitido eletronicamente pelo site www.handebolmarajo.org. A doação é espontânea e não corresponde a pagamento por produto ou serviço.',
    '“Nós Acreditamos... Com Fé, Esperança & Amor!”',
  ]
  let yr = 64
  const meio = (t, yy, op) => page.drawText(limpo(t), { x: M + W / 2 - op.f.widthOfTextAtSize(limpo(t), op.s) / 2, y: yy, size: op.s, font: op.f, color: op.c })
  page.drawLine({ start: { x: M, y: yr + 18 }, end: { x: M + W, y: yr + 18 }, thickness: 1, color: LINHA })
  for (const l of quebrar(rodape[0], normal, 8, W)) {
    meio(l, yr, { f: normal, s: 8, c: CINZA })
    yr -= 11
  }
  meio(rodape[1], yr - 4, { f: italico, s: 9, c: AZUL })

  return pdf.save()
}

// Recibo de um pagamento (ou null se não houver pagamento aprovado) pronto para
// anexar no e-mail (Resend: conteúdo em base64) ou devolver ao navegador.
export async function reciboDoPagamento(row, pagamentoId) {
  const r = dadosRecibo(row, pagamentoId)
  if (!r) return null
  const [assinatura, assinaturaPng] = await Promise.all([responsavel(), assinaturaImagem()])
  const bytes = await gerarReciboPdf(r, { assinatura, assinaturaPng })
  return { arquivo: r.arquivo, numero: r.numero, base64: Buffer.from(bytes).toString('base64') }
}
