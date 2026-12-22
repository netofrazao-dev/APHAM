import { Suspense, useEffect } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import ScrollToTop from './components/ScrollToTop'
import Home from './pages/Home'
import { lazyComRecarga } from './lib/recarregar'
import { carregarLogin } from './lib/supabaseClient'

// Carregadas sob demanda (reduz o tamanho inicial do site). Depois de uma
// publicação nova, recarrega uma vez se a página não vier (lib/recarregar.js).
const Store = lazyComRecarga(() => import('./pages/Store'))
const Product = lazyComRecarga(() => import('./pages/Product'))
const Cart = lazyComRecarga(() => import('./pages/Cart'))
const Checkout = lazyComRecarga(() => import('./pages/Checkout'))
const OrderTracking = lazyComRecarga(() => import('./pages/OrderTracking'))
const Privacidade = lazyComRecarga(() => import('./pages/Privacidade'))
const Projetos = lazyComRecarga(() => import('./pages/Projetos'))
const ProjetoPage = lazyComRecarga(() => import('./pages/ProjetoPage'))
const ParticiparPage = lazyComRecarga(() => import('./pages/ParticiparPage'))
const EquipesPage = lazyComRecarga(() => import('./pages/EquipesPage'))
const TimePage = lazyComRecarga(() => import('./pages/TimePage'))
const CompeticoesPage = lazyComRecarga(() => import('./pages/CompeticoesPage'))
const GaleriaPage = lazyComRecarga(() => import('./pages/GaleriaPage'))
const AlbumPage = lazyComRecarga(() => import('./pages/AlbumPage'))
const ContatoPage = lazyComRecarga(() => import('./pages/ContatoPage'))
const ReconhecimentosPage = lazyComRecarga(() => import('./pages/ReconhecimentosPage'))
const ReconhecimentoPage = lazyComRecarga(() => import('./pages/ReconhecimentoPage'))
const IncentivoPage = lazyComRecarga(() => import('./pages/IncentivoPage'))
const IncentivoPFPage = lazyComRecarga(() => import('./pages/IncentivoPFPage'))
const IncentivoPJPage = lazyComRecarga(() => import('./pages/IncentivoPJPage'))
const CooperativaPage = lazyComRecarga(() => import('./pages/CooperativaPage'))
const DocumentarioPage = lazyComRecarga(() => import('./pages/DocumentarioPage'))
const LivesPage = lazyComRecarga(() => import('./pages/LivesPage'))
const PostsAnteriores = lazyComRecarga(() => import('./pages/PostsAnteriores'))
const NovidadePage = lazyComRecarga(() => import('./pages/NovidadePage'))
const MarajoSolidarioPage = lazyComRecarga(() => import('./pages/MarajoSolidarioPage'))
const QuemSomosPage = lazyComRecarga(() => import('./pages/QuemSomosPage'))
const NotFound = lazyComRecarga(() => import('./pages/NotFound'))
const DoePage = lazyComRecarga(() => import('./pages/DoePage'))
const ParceirosPage = lazyComRecarga(() => import('./pages/ParceirosPage'))
const ApadrinhePage = lazyComRecarga(() => import('./pages/ApadrinhePage'))
const MinhaDoacaoPage = lazyComRecarga(() => import('./pages/MinhaDoacaoPage'))
const VerificarReciboPage = lazyComRecarga(() => import('./pages/VerificarReciboPage'))
const AdminApp = lazyComRecarga(() => import('./pages/admin/AdminApp'))
const VenderPage = lazyComRecarga(() => import('./pages/VenderPage'))
const LojistaApp = lazyComRecarga(() => import('./pages/lojista/LojistaApp'))
const LojaParceiraPage = lazyComRecarga(() => import('./pages/LojaParceiraPage'))
const TrocasPage = lazyComRecarga(() => import('./pages/TrocasPage'))

function Loader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-navy-200 border-t-cyan-500" />
    </div>
  )
}

// Páginas com login (painel, área do lojista, cadastro de lojas): baixa o
// cliente de login do Supabase. No resto do site o visitante não precisa dele.
const COM_LOGIN = /^\/(admin|lojista|vender)(\/|$)/

export default function App() {
  const { pathname } = useLocation()
  useEffect(() => {
    if (COM_LOGIN.test(pathname)) carregarLogin().catch(() => {})
  }, [pathname])
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<Loader />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/projetos" element={<Projetos />} />
          <Route path="/projetos/:slug" element={<ProjetoPage />} />
          <Route path="/participar" element={<ParticiparPage />} />
          <Route path="/equipes" element={<EquipesPage />} />
          <Route path="/equipes/:slug" element={<TimePage />} />
          <Route path="/competicoes" element={<CompeticoesPage />} />
          <Route path="/galeria" element={<GaleriaPage />} />
          <Route path="/galeria/:slug" element={<AlbumPage />} />
          <Route path="/contato" element={<ContatoPage />} />
          <Route path="/reconhecimentos" element={<ReconhecimentosPage />} />
          <Route path="/reconhecimentos/:slug" element={<ReconhecimentoPage />} />
          <Route path="/incentivo" element={<IncentivoPage />} />
          <Route path="/incentivo/pessoa-fisica" element={<IncentivoPFPage />} />
          <Route path="/incentivo/pessoa-juridica" element={<IncentivoPJPage />} />
          <Route path="/cooperativa" element={<CooperativaPage />} />
          <Route path="/documentario" element={<DocumentarioPage />} />
          <Route path="/lives" element={<LivesPage />} />
          <Route path="/posts-anteriores" element={<PostsAnteriores />} />
          <Route path="/novidades/:id" element={<NovidadePage />} />
          <Route path="/marajo-solidario" element={<MarajoSolidarioPage />} />
          {/* A antiga página Apoie agora leva direto à campanha. */}
          <Route path="/apoie" element={<Navigate to="/doe" replace />} />
          <Route path="/doe" element={<DoePage />} />
          <Route path="/apadrinhe" element={<ApadrinhePage />} />
          <Route path="/parceiros" element={<ParceirosPage />} />
          <Route path="/doe/minha-doacao" element={<MinhaDoacaoPage />} />
          <Route path="/recibo" element={<VerificarReciboPage />} />
          <Route path="/quem-somos" element={<QuemSomosPage />} />
          <Route path="/loja" element={<Store />} />
          <Route path="/loja/produto/:id" element={<Product />} />
          <Route path="/loja/trocas" element={<TrocasPage />} />
          <Route path="/carrinho" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/pedido" element={<OrderTracking />} />
          <Route path="/pedido/:numero" element={<OrderTracking />} />
          <Route path="/privacidade" element={<Privacidade />} />
          <Route path="/admin/*" element={<AdminApp />} />
          <Route path="/vender" element={<VenderPage />} />
          <Route path="/lojista/*" element={<LojistaApp />} />
          <Route path="/loja/lojas/:slug" element={<LojaParceiraPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </>
  )
}
