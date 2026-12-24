// ============================================================================
//  Prévias de link (WhatsApp, Facebook, Instagram) e sitemap.xml
//  Dados em src/data/paginas.js. Três usos:
//
//  1) No build (plugin do Vite, ver vite.config.js): depois de gerar o site,
//     cria dist/paginas/<página>.html (o index.html com título, descrição,
//     imagem e endereço da página) e o dist/sitemap.xml. Se a lista mudou
//     (álbum, time, rota nova) e ninguém rodou `npm run paginas`, o build
//     avisa e segue: a página nova fica com a prévia geral até rodar. Só para
//     se faltar a regra geral do vercel.json (sem ela o site inteiro cairia).
//  2) `npm run paginas` (no computador, depois de mudar a lista):
//       - gera as imagens 1200×630 das prévias em public/og (precisa do
//         Playwright com o Chromium instalado);
//       - reescreve os "rewrites" do vercel.json.
//
//  A regra geral do vercel.json (tudo → index.html) continua por último: um
//  endereço fora da lista abre normalmente, só com a prévia genérica.
// ============================================================================
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PAGINAS, SITE_URL, TITULO_BASE } from '../src/data/paginas.js'
import { albuns, clubes, projetos, reconhecimentos } from '../src/data/content.js'
import { projetosDetalhes, reconhecimentosDetalhes } from '../src/data/folders.js'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PASTA_HTML = 'paginas' // dist/paginas/*.html
const PASTA_IMAGENS = 'og' // public/og/*.jpg
const IMAGEM_PADRAO = '/'

// Igual a slugTime, em src/lib/clubes.js (endereço da página do time).
const slugTime = (nome) =>
  (nome || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

// Nome do arquivo de uma página: '/incentivo/pessoa-fisica' → 'incentivo-pessoa-fisica';
// o de um grupo de rotas ('/loja/produto/') → 'grupo-loja-produto'.
const nomeDe = (p) => {
  if (p.caminho === '/') return 'inicio'
  const nome = (p.caminho || p.prefixo).replace(/^\/|\/$/g, '').replace(/\//g, '-')
  return p.caminho ? nome : `grupo-${nome}`
}

// Páginas de cada álbum, projeto, time e prêmio (dados do código).
function paginasComParametro() {
  const lista = []
  for (const a of albuns)
    lista.push({
      caminho: `/galeria/${a.slug}`,
      titulo: `${a.titulo} · Galeria · APHAM`,
      descricao: a.descricao,
      foto: (a.capa || '').replace('/mini/', '/'),
      chamada: a.titulo,
    })
  for (const p of projetos.lista) {
    const d = projetosDetalhes[p.slug]
    if (!d) continue
    lista.push({ caminho: `/projetos/${p.slug}`, titulo: `${d.titulo} · Projetos · APHAM`, descricao: p.resumo || d.descricao, foto: p.foto, chamada: p.nome })
  }
  for (const c of clubes)
    lista.push({
      caminho: `/equipes/${slugTime(c.nome)}`,
      titulo: `${c.nome} · Equipes · APHAM`,
      descricao: `${c.nomeCompleto || c.nome}, ${c.cidade || 'Marajó'}. ${c.lema || ''}`.trim(),
      foto: c.escudo,
      layout: 'peca',
      chamada: c.nomeCompleto || c.nome,
    })
  for (const r of reconhecimentos) {
    const d = reconhecimentosDetalhes[r.slug]
    if (!d) continue
    lista.push({ caminho: `/reconhecimentos/${r.slug}`, titulo: `${d.titulo} · APHAM`, descricao: r.descricao || d.descricao, foto: d.capa?.img || r.img, layout: 'peca', chamada: d.titulo })
  }
  return lista
}

// Todas as páginas que ganham um HTML próprio, com o arquivo de imagem resolvido.
export function todasAsPaginas() {
  const base = [...PAGINAS, ...paginasComParametro()]
  const porCaminho = new Map(base.filter((p) => p.caminho).map((p) => [p.caminho, p]))
  const imagemDe = (p, visto = new Set()) => {
    if (p.foto) return `/${PASTA_IMAGENS}/${nomeDe(p)}.jpg`
    const outra = porCaminho.get(p.usa || IMAGEM_PADRAO)
    if (!outra || visto.has(outra)) return `/${PASTA_IMAGENS}/inicio.jpg`
    visto.add(p)
    return imagemDe(outra, visto)
  }
  return base.map((p) => {
    if (p.mesmaQue) {
      const alvo = porCaminho.get(p.mesmaQue)
      return { ...alvo, caminho: p.caminho, canonica: alvo.caminho, arquivo: nomeDe(alvo), apelido: true, imagem: imagemDe(alvo) }
    }
    const temArquivo = Boolean(p.caminho || p.grupo || p.privada)
    return {
      ...p,
      arquivo: temArquivo ? nomeDe(p) : null,
      canonica: p.caminho && !p.privada ? p.caminho : null,
      imagem: imagemDe(p),
    }
  })
}

// ---------------------------------------------------------------- rewrites --
export function rewritesEsperados() {
  const r = []
  // Endereços exatos primeiro (o time /equipes/canibal antes do grupo /equipes/…),
  // depois os grupos, do mais longo ao mais curto.
  const lista = todasAsPaginas().sort((a, b) => Boolean(a.prefixo) - Boolean(b.prefixo) || (b.prefixo || '').length - (a.prefixo || '').length)
  for (const p of lista) {
    if (!p.arquivo || p.caminho === '/') continue
    const destino = `/${PASTA_HTML}/${p.arquivo}.html`
    if (p.caminho) r.push({ source: p.caminho, destination: destino })
    else {
      const base = p.prefixo.replace(/\/$/, '')
      // '/admin' também é da área '/admin/' (se não tiver página própria).
      if (p.privada && !r.some((x) => x.source === base)) r.push({ source: base, destination: destino })
      r.push({ source: `${base}/:resto*`, destination: destino })
    }
  }
  return r
}
const REGRA_GERAL = { source: '/((?!api/|assets/).*)', destination: '/index.html' }

// ------------------------------------------------------------------- HTML --
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function trocarMeta(html, attr, nome, valor) {
  const re = new RegExp(`<meta\\s+${attr}="${nome.replace(/[:.]/g, '\\$&')}"\\s+content="[^"]*"\\s*/?>`, 's')
  if (!re.test(html)) throw new Error(`index.html sem a tag <meta ${attr}="${nome}">`)
  return html.replace(re, `<meta ${attr}="${nome}" content="${esc(valor)}" />`)
}
function htmlDaPagina(modelo, p) {
  const titulo = p.titulo || TITULO_BASE
  const tituloPrevia = p.tituloPrevia || titulo
  const descricao = p.descricao || 'Associação de Praticantes de Handebol do Marajó — desde 2009 em Breves/PA. Muito mais que handebol.'
  const imagem = SITE_URL + p.imagem
  let h = modelo.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(titulo)}</title>`)
  h = trocarMeta(h, 'name', 'description', descricao)
  h = trocarMeta(h, 'property', 'og:title', tituloPrevia)
  h = trocarMeta(h, 'property', 'og:description', descricao)
  h = trocarMeta(h, 'property', 'og:image', imagem)
  h = trocarMeta(h, 'property', 'og:image:alt', tituloPrevia)
  h = trocarMeta(h, 'name', 'twitter:title', tituloPrevia)
  h = trocarMeta(h, 'name', 'twitter:description', descricao)
  h = trocarMeta(h, 'name', 'twitter:image', imagem)
  if (p.canonica) {
    h = h.replace(/<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${SITE_URL}${p.canonica}" />`)
    h = trocarMeta(h, 'property', 'og:url', SITE_URL + p.canonica)
  } else {
    // Várias páginas no mesmo arquivo (produto, novidade): sem endereço oficial
    // fixo; o site acerta o endereço quando abre.
    h = h.replace(/\s*<link rel="canonical" href="[^"]*"\s*\/?>/, '').replace(/\s*<meta property="og:url" content="[^"]*"\s*\/?>/, '')
  }
  if (p.privada) h = h.replace('</title>', '</title>\n    <meta name="robots" content="noindex, nofollow" />')
  return h
}

function sitemap(paginas) {
  const urls = paginas.filter((p) => p.canonica && !p.apelido).map((p) => `  <url><loc>${SITE_URL}${p.canonica === '/' ? '/' : p.canonica}</loc></url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}

// ------------------------------------------------------------- conferências --
function conferir() {
  const avisos = []
  const vercel = JSON.parse(fs.readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8'))
  const rewrites = vercel.rewrites || []
  const ultima = rewrites[rewrites.length - 1]
  if (!ultima || ultima.source !== REGRA_GERAL.source || ultima.destination !== REGRA_GERAL.destination) {
    throw new Error(`Prévias de link: a última regra do vercel.json tem de ser ${JSON.stringify(REGRA_GERAL)} (sem ela, o site inteiro dá "não encontrado"). Rode "npm run paginas".`)
  }
  // vercel.json com os mesmos rewrites da lista.
  if (JSON.stringify(rewrites) !== JSON.stringify([...rewritesEsperados(), REGRA_GERAL])) avisos.push('o vercel.json não está igual à lista de src/data/paginas.js')
  // Imagens das prévias.
  for (const p of todasAsPaginas()) if (!fs.existsSync(path.join(RAIZ, 'public', p.imagem))) avisos.push(`falta a imagem ${p.imagem} (${p.caminho || p.prefixo})`)
  // Toda rota do App.jsx tem título na lista.
  const app = fs.readFileSync(path.join(RAIZ, 'src/App.jsx'), 'utf8')
  const lista = todasAsPaginas()
  for (const [, rota] of app.matchAll(/<Route\s+path="([^"]+)"/g)) {
    if (rota === '*') continue
    const fixa = rota.split(/[:*]/)[0]
    const ok = rota === fixa ? lista.some((p) => p.caminho === rota) : lista.some((p) => p.prefixo === fixa)
    if (!ok) avisos.push(`a rota ${rota} (src/App.jsx) não está em src/data/paginas.js`)
  }
  return { avisos, rewrites }
}

// Imagem que existe: a da página, senão a da página "mãe" (/galeria para um
// álbum novo), senão a da página inicial.
function imagemQueExiste(p, porCaminho) {
  const existe = (img) => img && fs.existsSync(path.join(RAIZ, 'public', img))
  if (existe(p.imagem)) return p.imagem
  let c = p.caminho || p.prefixo || '/'
  while (c.length > 1) {
    c = c.replace(/\/+$/, '').replace(/\/[^/]*$/, '') || '/'
    const mae = porCaminho.get(c)
    if (mae && existe(mae.imagem)) return mae.imagem
  }
  return `/${PASTA_IMAGENS}/inicio.jpg`
}

// Gera os HTML das páginas e o sitemap numa pasta de build pronta.
export function gerarPaginas(pastaBuild) {
  const { avisos, rewrites } = conferir()
  const modelo = fs.readFileSync(path.join(pastaBuild, 'index.html'), 'utf8')
  const porCaminho = new Map(todasAsPaginas().filter((p) => p.caminho).map((p) => [p.caminho, p]))
  const paginas = todasAsPaginas().map((p) => ({ ...p, imagem: imagemQueExiste(p, porCaminho) }))
  fs.rmSync(path.join(pastaBuild, PASTA_HTML), { recursive: true, force: true })
  fs.mkdirSync(path.join(pastaBuild, PASTA_HTML), { recursive: true })
  // A página inicial é o próprio index.html (e a reserva dos endereços fora da lista).
  const inicio = paginas.find((p) => p.caminho === '/')
  fs.writeFileSync(path.join(pastaBuild, 'index.html'), htmlDaPagina(modelo, inicio))
  const feitos = new Set()
  for (const p of paginas) {
    if (!p.arquivo || p.caminho === '/' || feitos.has(p.arquivo)) continue
    feitos.add(p.arquivo)
    fs.writeFileSync(path.join(pastaBuild, PASTA_HTML, `${p.arquivo}.html`), htmlDaPagina(modelo, p))
  }
  // Regra do vercel.json para uma página que saiu da lista (ex.: álbum apagado):
  // cria o arquivo com a prévia geral, para o endereço não dar 404.
  for (const r of rewrites) {
    const m = r.destination.match(new RegExp(`^/${PASTA_HTML}/([\\w-]+)\\.html$`))
    if (!m || feitos.has(m[1])) continue
    feitos.add(m[1])
    avisos.push(`o vercel.json manda ${r.source} para uma página que não está mais na lista`)
    fs.writeFileSync(path.join(pastaBuild, PASTA_HTML, `${m[1]}.html`), htmlDaPagina(modelo, inicio))
  }
  fs.writeFileSync(path.join(pastaBuild, 'sitemap.xml'), sitemap(paginas))
  return { n: feitos.size, avisos }
}

export function paginasDoSite() {
  let pasta
  return {
    name: 'apham-paginas',
    apply: 'build',
    configResolved(c) {
      pasta = path.resolve(c.root, c.build.outDir)
    },
    closeBundle() {
      const { n, avisos } = gerarPaginas(pasta)
      console.log(`prévias de link: ${n} páginas e sitemap.xml`)
      if (avisos.length) {
        console.warn(`\n⚠ Prévias de link desatualizadas (o site funciona; essas páginas ficam com a prévia geral):\n  - ${avisos.join('\n  - ')}\n  Para acertar, rode "npm run paginas" e mande as mudanças.\n`)
      }
    },
  }
}

// -------------------------------------------------- imagens das prévias (CLI) --
// Chamada com a parte em destaque; palavras com hífen não quebram ("Itaú-Unicef").
const semQuebra = (t) => esc(t).replace(/\S+-\S+/g, (w) => `<span style="white-space:nowrap">${w}</span>`)
const corte = (texto, destaque) => {
  if (!destaque || !texto.includes(destaque)) return semQuebra(texto)
  const i = texto.indexOf(destaque)
  return `${semQuebra(texto.slice(0, i))}<span class="d">${semQuebra(destaque)}</span>${semQuebra(texto.slice(i + destaque.length))}`
}
const arquivoUrl = (rel) => 'file://' + path.join(RAIZ, 'public', rel)

function htmlDaImagem(p) {
  const chamada = p.chamada || (p.titulo || '').replace(/\s*·\s*(Loja )?APHAM$/, '').split(' · ')[0]
  const fonte = 'file://' + path.join(RAIZ, 'node_modules/@fontsource-variable/sora/files/sora-latin-wght-normal.woff2')
  const foto = arquivoUrl(p.foto)
  const logo = arquivoUrl('/midia/logo-apham.png')
  const css = `
    @font-face { font-family: Sora; src: url(${fonte}) format('woff2'); font-weight: 100 900; }
    * { margin: 0; box-sizing: border-box; }
    body { width: 1200px; height: 630px; overflow: hidden; background: #0a1430; font-family: Sora, sans-serif; color: #fff; }
    .fundo { position: absolute; inset: 0; background: url(${foto}) center/cover; }
    .sombra { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(10,20,48,.94) 0%, rgba(10,20,48,.82) 45%, rgba(10,20,48,.25) 100%); }
    .peca { position: absolute; right: 56px; top: 50%; transform: translateY(-50%); max-width: 430px; max-height: 500px; border-radius: 22px; box-shadow: 0 20px 60px rgba(0,0,0,.5); background: #fff; }
    .texto { position: absolute; left: 72px; bottom: 76px; width: ${p.layout === 'peca' ? 600 : 800}px; }
    .logo { position: absolute; left: 66px; top: 54px; height: 92px; filter: drop-shadow(0 2px 10px rgba(0,0,0,.5)); }
    h1 { font-size: ${chamada.length > 34 ? 58 : 68}px; line-height: 1.05; font-weight: 800; letter-spacing: -0.02em; text-wrap: balance; }
    .d { color: #fcd34d; }
    .site { margin-top: 22px; font-size: 24px; font-weight: 600; color: rgba(255,255,255,.75); }
    .barra { position: absolute; left: 0; right: 0; bottom: 0; height: 12px; background: linear-gradient(90deg, #12a0e6, #fcd34d); }`
  const peca = p.layout === 'peca'
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
    ${peca ? `<div class="sombra" style="background:linear-gradient(135deg,#0a1430,#16306b)"></div><img class="peca" src="${foto}">` : `<div class="fundo"></div><div class="sombra"></div>`}
    <img class="logo" src="${logo}">
    <div class="texto"><h1>${corte(chamada, p.destaque)}</h1><p class="site">handebolmarajo.org</p></div>
    <div class="barra"></div></body></html>`
}

async function gerarImagens(somente) {
  const { createRequire } = await import('node:module')
  const require = createRequire(import.meta.url)
  let playwright
  try {
    playwright = require('playwright')
  } catch {
    try {
      playwright = createRequire(path.join(process.env.HOME || '/', 'x.js'))('playwright')
    } catch {
      throw new Error('Para desenhar as imagens das prévias é preciso o Playwright: rode "npm i -D playwright" e "npx playwright install chromium", depois "npm run paginas" de novo.')
    }
  }
  const sharp = (await import('sharp')).default
  const pasta = path.join(RAIZ, 'public', PASTA_IMAGENS)
  fs.mkdirSync(pasta, { recursive: true })
  const browser = await playwright.chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  const feitas = new Set()
  for (const p of todasAsPaginas()) {
    if (!p.foto || feitas.has(p.imagem) || (somente && !p.imagem.includes(somente))) continue
    feitas.add(p.imagem)
    const destino = path.join(RAIZ, 'public', p.imagem)
    let png
    if (p.layout === 'pura') png = await sharp(path.join(RAIZ, 'public', p.foto)).resize(1200, 630, { fit: 'cover' }).png().toBuffer()
    else {
      const tmp = path.join(pasta, '.modelo.html')
      fs.writeFileSync(tmp, htmlDaImagem(p))
      await page.goto('file://' + tmp)
      await page.evaluate(() => document.fonts.ready)
      await page.waitForLoadState('networkidle')
      png = await page.screenshot({ type: 'png' })
      fs.rmSync(tmp)
    }
    await sharp(png).jpeg({ quality: 80, mozjpeg: true }).toFile(destino)
    console.log(`${p.imagem}  ${Math.round(fs.statSync(destino).size / 1024)} KB`)
  }
  // Imagens que ninguém usa mais.
  const usadas = new Set(todasAsPaginas().map((p) => path.basename(p.imagem)))
  for (const f of fs.readdirSync(pasta)) if (f.endsWith('.jpg') && !usadas.has(f) && !somente) fs.rmSync(path.join(pasta, f))
  await browser.close()
}

function atualizarVercel() {
  const arq = path.join(RAIZ, 'vercel.json')
  const vercel = JSON.parse(fs.readFileSync(arq, 'utf8'))
  vercel.rewrites = [...rewritesEsperados(), REGRA_GERAL]
  fs.writeFileSync(arq, JSON.stringify(vercel, null, 2) + '\n')
  console.log(`vercel.json: ${vercel.rewrites.length} rewrites`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, arg] = process.argv.slice(2)
  if (cmd === 'imagens') await gerarImagens(arg)
  else if (cmd === 'vercel') atualizarVercel()
  else if (cmd === 'gerar') { const { n, avisos } = gerarPaginas(path.resolve(arg || 'dist')); console.log(n, 'páginas'); avisos.forEach((a) => console.warn('aviso:', a)) }
  else console.log('uso: node scripts/paginas.mjs imagens [nome] | vercel | gerar [pasta]')
}
