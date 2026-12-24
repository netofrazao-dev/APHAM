import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { SITE_URL, paginaDe, tituloDe } from '../data/paginas'

// Rola para o topo (ou até a âncora, quando há #) e ajusta o título ao trocar de rota.
// Também roda ao clicar num link para a página atual (ex.: "Início" estando na home),
// pois cada clique gera uma nova `key`.
export default function ScrollToTop() {
  const { pathname, hash, key } = useLocation()
  useEffect(() => {
    // Título e descrição de src/data/paginas.js (as páginas com dados do banco,
    // como produto e álbum, trocam o título depois, quando os dados chegam).
    document.title = tituloDe(pathname)
    const pagina = paginaDe(pathname)
    if (pagina?.descricao) document.querySelector('meta[name="description"]')?.setAttribute('content', pagina.descricao)
    // Páginas pessoais (recibo, minha doação, pedido...) ficam fora do Google.
    let robots = document.querySelector('meta[name="robots"]')
    if (pagina?.privada && !robots) {
      robots = document.createElement('meta')
      robots.name = 'robots'
      robots.content = 'noindex, nofollow'
      document.head.appendChild(robots)
    } else if (!pagina?.privada && robots) robots.remove()
    // Endereço oficial da página (Google e prévias de link no WhatsApp/Facebook),
    // sem a barra no fim.
    const url = SITE_URL + (pagina?.caminho || (pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname))
    let canonica = document.querySelector('link[rel="canonical"]')
    if (!canonica) {
      canonica = document.createElement('link')
      canonica.rel = 'canonical'
      document.head.appendChild(canonica)
    }
    canonica.setAttribute('href', url)
    let ogUrl = document.querySelector('meta[property="og:url"]')
    if (!ogUrl) {
      ogUrl = document.createElement('meta')
      ogUrl.setAttribute('property', 'og:url')
      document.head.appendChild(ogUrl)
    }
    ogUrl.setAttribute('content', url)

    if (hash) {
      // Rola até a seção da âncora. Como algumas páginas carregam sob demanda,
      // tenta algumas vezes até o elemento existir na tela.
      const id = decodeURIComponent(hash.slice(1))
      let tentativas = 0
      const rolar = () => {
        const el = document.getElementById(id)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' })
        } else if (tentativas++ < 25) {
          setTimeout(rolar, 100)
        }
      }
      rolar()
      return
    }

    window.scrollTo({ top: 0, left: 0, behavior: 'instant' in window ? 'instant' : 'auto' })
  }, [pathname, hash, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
