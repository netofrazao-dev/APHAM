// ============================================================================
//  Versões menores das fotos fixas do site (public/midia)
//  Para cada foto JPG/WebP larga, gera nome-640w.ext e nome-1024w.ext (mesma
//  qualidade visual, bem menos bytes) e grava src/data/fotos.json com o
//  tamanho de cada foto e as larguras geradas. O site usa isso no srcset
//  (src/lib/foto.js): o celular baixa a versão do tamanho da tela; a galeria em
//  tela cheia continua com a original.
//
//  Rodar depois de colocar fotos novas em public/midia:  npm run fotos
// ============================================================================
import sharp from 'sharp'
import fs from 'node:fs'
import path from 'node:path'

const RAIZ = path.resolve('public/midia')
const SAIDA = path.resolve('src/data/fotos.json')
const LARGURAS = [640, 1024]
const VARIANTE = /-\d+w\.(jpe?g|webp)$/i
// Fotos com texto (folders, documentos, slides): qualidade um pouco maior.
const comTexto = (p) => /(folders|documentos|apresentacao-escola|folder-pagina|oficio|certificado|selo)/i.test(p)

const fotos = []
const andar = (d) => {
  for (const f of fs.readdirSync(d).sort()) {
    const p = path.join(d, f)
    if (fs.statSync(p).isDirectory()) andar(p)
    else if (/\.(jpe?g|webp)$/i.test(f) && !VARIANTE.test(f)) fotos.push(p)
  }
}
andar(RAIZ)

const mapa = {}
let geradas = 0
for (const p of fotos) {
  const { width: w, height: h } = await sharp(p).rotate().metadata().then((m) => (m.orientation >= 5 ? { width: m.height, height: m.width } : m))
  const url = '/midia/' + path.relative(RAIZ, p).split(path.sep).join('/')
  const ws = LARGURAS.filter((l) => w > l * 1.25)
  for (const l of ws) {
    const destino = p.replace(/\.(jpe?g|webp)$/i, `-${l}w.$1`)
    if (fs.existsSync(destino) && fs.statSync(destino).mtimeMs >= fs.statSync(p).mtimeMs) continue
    const q = comTexto(p) ? 82 : 74
    const img = sharp(p).rotate().resize({ width: l })
    await (/\.webp$/i.test(p) ? img.webp({ quality: q, effort: 6 }) : img.jpeg({ quality: q, mozjpeg: true })).toFile(destino)
    geradas++
  }
  mapa[url] = ws.length ? [w, h, ws] : [w, h]
}
// Apaga versões de fotos que não existem mais.
const todas = []
const andarTudo = (d) => fs.readdirSync(d).forEach((f) => { const p = path.join(d, f); fs.statSync(p).isDirectory() ? andarTudo(p) : todas.push(p) })
andarTudo(RAIZ)
for (const p of todas.filter((x) => VARIANTE.test(x))) {
  const orig = p.replace(/-\d+w\.(jpe?g|webp)$/i, '.$1')
  if (!fs.existsSync(orig)) fs.unlinkSync(p)
}
fs.writeFileSync(SAIDA, JSON.stringify(mapa) + '\n')
console.log(`${fotos.length} fotos, ${Object.values(mapa).filter((v) => v[2]).length} com versões menores (${geradas} arquivos novos). Mapa em src/data/fotos.json.`)
