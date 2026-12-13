import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { site } from '../data/content'

const BASE = 'APHAM · Associação de Praticantes de Handebol do Marajó'

function tituloPara(pathname) {
  if (pathname === '/') return BASE
  if (pathname.startsWith('/vender')) return 'Venda na loja da APHAM'
  if (pathname.startsWith('/lojista')) return 'Área do lojista · APHAM'
  if (pathname.startsWith('/loja/lojas/')) return 'Loja parceira · Loja APHAM'
  if (pathname.startsWith('/loja/produto')) return 'Produto · Loja APHAM'
  if (pathname.startsWith('/loja')) return 'Loja APHAM · Produtos oficiais do handebol'
  if (pathname.startsWith('/carrinho')) return 'Carrinho · Loja APHAM'
  if (pathname.startsWith('/checkout')) return 'Finalizar pedido · Loja APHAM'
  if (pathname.startsWith('/pedido')) return 'Acompanhar pedido · APHAM'
  if (pathname.startsWith('/admin')) return 'Painel · APHAM'
  if (pathname.startsWith('/projetos/')) return 'Projeto · APHAM'
  if (pathname.startsWith('/projetos')) return 'Projetos · APHAM'
  if (pathname.startsWith('/participar')) return 'Participar · APHAM'
  if (pathname.startsWith('/equipes/')) return 'Equipe · APHAM'
  if (pathname.startsWith('/equipes')) return 'Equipes · APHAM'
  if (pathname.startsWith('/competicoes')) return 'Competições · APHAM'
  if (pathname.startsWith('/galeria/')) return 'Álbum · Galeria · APHAM'
  if (pathname.startsWith('/galeria')) return 'Galeria · APHAM'
  if (pathname.startsWith('/contato')) return 'Fale Conosco · APHAM'
  if (pathname.startsWith('/reconhecimentos/')) return 'Reconhecimento · APHAM'
  if (pathname.startsWith('/reconhecimentos')) return 'Prêmios e Certificações · APHAM'
  if (pathname.startsWith('/incentivo/pessoa-fisica')) return 'Doe pelo Imposto de Renda · Lei de Incentivo · APHAM'
  if (pathname.startsWith('/incentivo/pessoa-juridica')) return 'Doe pela sua empresa · Lei de Incentivo · APHAM'
  if (pathname.startsWith('/incentivo')) return 'Lei de Incentivo ao Esporte · APHAM'
  if (pathname.startsWith('/cooperativa')) return 'Cooperativa Social · APHAM'
  if (pathname.startsWith('/documentario')) return 'Documentário · APHAM'
  if (pathname.startsWith('/lives')) return 'Lives APHAM · APHAM'
  if (pathname.startsWith('/marajo-solidario')) return 'Marajó Solidário · APHAM'
  if (pathname.startsWith('/novidades')) return 'Novidades · APHAM'
  if (pathname.startsWith('/posts-anteriores')) return 'Mais Antigas · APHAM'
  if (pathname.startsWith('/apoie')) return 'Apoie o nosso projeto · APHAM'
  if (pathname.startsWith('/quem-somos')) return 'Quem somos · APHAM'
  if (pathname.startsWith('/privacidade')) return 'Privacidade e Termos · APHAM'
  return BASE
}

// Rola para o topo (ou até a âncora, quando há #) e ajusta o título ao trocar de rota.
// Também roda ao clicar num link para a página atual (ex.: "Início" estando na home),
// pois cada clique gera uma nova `key`.
export default function ScrollToTop() {
  const { pathname, hash, key } = useLocation()
  useEffect(() => {
    document.title = tituloPara(pathname)
    // Endereço oficial da página (Google e prévias de link no WhatsApp/Facebook).
    const url = site.url + pathname
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', url)
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', url)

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
