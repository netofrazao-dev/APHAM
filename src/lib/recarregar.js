import { lazy } from 'react'

// ============================================================================
//  Publicação nova com o site aberto
//  Cada publicação troca os nomes dos arquivos das páginas (/assets/...). Quem
//  estava com o site aberto, ao abrir outra página, pede um arquivo que não
//  existe mais. Aqui o site recarrega uma vez e já abre na versão nova, em vez
//  de mostrar "Algo deu errado". Se acabou de recarregar (20 s), não insiste.
// ============================================================================
const CHAVE = 'apham:recarregouEm'
let recarregando = false

export function recarregarUmaVez() {
  if (recarregando) return true
  try {
    const antes = Number(sessionStorage.getItem(CHAVE)) || 0
    if (Date.now() - antes < 20000) return false
    sessionStorage.setItem(CHAVE, String(Date.now()))
  } catch {
    return false
  }
  recarregando = true
  window.location.reload()
  return true
}

// lazy() que recarrega a página uma vez se o arquivo da página não vier.
export function lazyComRecarga(importar) {
  return lazy(() =>
    importar().catch((e) => {
      if (recarregarUmaVez()) return new Promise(() => {}) // fica no "carregando" até recarregar
      throw e
    })
  )
}
