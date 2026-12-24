import FOTOS from '../data/fotos.json'

// ============================================================================
//  Fotos fixas do site em vários tamanhos (srcset)
//  scripts/fotos-variantes.mjs gera nome-640w.jpg e nome-1024w.jpg ao lado
//  das fotos largas de public/midia e o mapa src/data/fotos.json
//  ([largura, altura, [larguras geradas]]). Com o srcset e o `sizes` (a largura
//  em que a foto aparece na tela), o navegador baixa só o tamanho que precisa.
//  Fotos que não estão no mapa (enviadas pelo painel, de outros sites) saem
//  como estão.
// ============================================================================

// Larguras comuns na tela (para o `sizes`). No celular a largura é um pouco
// menor que a real (90vw): o Chrome pega a primeira versão com densidade igual
// ou maior que a da tela, e num celular comum (412 px × 2,6) a foto de tela
// cheia pularia a de 1024 px para a original de 1600. Com 90vw ele fica com a
// de 1024 (95% da nitidez máxima: não dá para ver a diferença) e baixa ~60% menos.
const CEL = '90vw'
export const TELA_CHEIA = `(max-width: 639px) ${CEL}, 100vw`
export const CARTAO_3 = `(min-width: 1024px) 400px, (min-width: 640px) 50vw, ${CEL}` // grade de 3 colunas
export const CARTAO_2 = `(min-width: 1024px) 600px, (min-width: 640px) 50vw, ${CEL}` // grade de 2 colunas
export const MINIATURA = '(min-width: 1024px) 300px, (min-width: 640px) 33vw, 50vw' // grade de miniaturas
export const CONTEUDO = `(min-width: 1024px) 900px, (min-width: 640px) 100vw, ${CEL}` // foto no meio do texto

const variante = (src, l) => src.replace(/\.(jpe?g|webp)$/i, `-${l}w.$1`)

// Atributos para o <img>: src, e quando houver versões menores, srcSet e sizes.
// Com { dimensoes: true }, também width/height (reserva o espaço da foto antes
// de ela chegar; use só quando o CSS não fixa a altura nem a largura).
export function foto(src, sizes = TELA_CHEIA, { dimensoes = false } = {}) {
  const info = typeof src === 'string' ? FOTOS[src.split(/[?#]/)[0]] : null
  if (!info) return { src }
  const [w, h, ls] = info
  const props = { src }
  if (ls?.length) {
    props.srcSet = [...ls.map((l) => `${variante(src, l)} ${l}w`), `${src} ${w}w`].join(', ')
    props.sizes = sizes
  }
  if (dimensoes) Object.assign(props, { width: w, height: h })
  return props
}
