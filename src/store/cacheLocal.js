// ============================================================================
//  Cópia local (localStorage) do catálogo, sem as fotos grandes.
//  As fotos enviadas pelo painel ficam dentro dos dados (data:image/...;base64)
//  e cada uma tem 100–200 KB. O navegador reserva só uns 5 MB para o site: com
//  o catálogo inteiro guardado, enchia e o carrinho e os pedidos do cliente
//  deixavam de ser salvos. Com o banco ligado, o catálogo vem dele a cada
//  visita; a cópia local serve só para a primeira pintura da tela, então as
//  fotos grandes viram um marcador (uma imagem transparente de 1 px).
//  O marcador NUNCA pode ir para o banco: sync.js recusa gravar o que tem ele.
// ============================================================================

const MARCA = '#apham-cache'
export const FOTO_DE_CACHE = `data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7${MARCA}`
const GRANDE = 2000 // caracteres

export const ehFotoDeCache = (src) => typeof src === 'string' && src.endsWith(MARCA)
export const temFotoDeCache = (valor) => JSON.stringify(valor ?? null).includes(MARCA)

// Mesma estrutura, com as fotos grandes trocadas pelo marcador.
export function enxugar(valor) {
  if (typeof valor === 'string') return valor.length > GRANDE && valor.startsWith('data:') ? FOTO_DE_CACHE : valor
  if (Array.isArray(valor)) return valor.map(enxugar)
  if (valor && typeof valor === 'object') {
    const novo = {}
    for (const [k, v] of Object.entries(valor)) novo[k] = enxugar(v)
    return novo
  }
  return valor
}
