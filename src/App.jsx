import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import ScrollToTop from './components/ScrollToTop'
import Home from './pages/Home'

// Carregadas sob demanda (reduz o tamanho inicial do site).
const Store = lazy(() => import('./pages/Store'))
const Product = lazy(() => import('./pages/Product'))
const Cart = lazy(() => import('./pages/Cart'))
const Checkout = lazy(() => import('./pages/Checkout'))
const OrderTracking = lazy(() => import('./pages/OrderTracking'))
const Privacidade = lazy(() => import('./pages/Privacidade'))
const Projetos = lazy(() => import('./pages/Projetos'))
const ProjetoPage = lazy(() => import('./pages/ProjetoPage'))
const ParticiparPage = lazy(() => import('./pages/ParticiparPage'))
const EquipesPage = lazy(() => import('./pages/EquipesPage'))
const TimePage = lazy(() => import('./pages/TimePage'))
const CompeticoesPage = lazy(() => import('./pages/CompeticoesPage'))
const GaleriaPage = lazy(() => import('./pages/GaleriaPage'))
const AlbumPage = lazy(() => import('./pages/AlbumPage'))
const ContatoPage = lazy(() => import('./pages/ContatoPage'))
const ReconhecimentosPage = lazy(() => import('./pages/ReconhecimentosPage'))
const ReconhecimentoPage = lazy(() => import('./pages/ReconhecimentoPage'))
const IncentivoPage = lazy(() => import('./pages/IncentivoPage'))
const IncentivoPFPage = lazy(() => import('./pages/IncentivoPFPage'))
const IncentivoPJPage = lazy(() => import('./pages/IncentivoPJPage'))
const CooperativaPage = lazy(() => import('./pages/CooperativaPage'))
const DocumentarioPage = lazy(() => import('./pages/DocumentarioPage'))
const LivesPage = lazy(() => import('./pages/LivesPage'))
const PostsAnteriores = lazy(() => import('./pages/PostsAnteriores'))
const NovidadePage = lazy(() => import('./pages/NovidadePage'))
const MarajoSolidarioPage = lazy(() => import('./pages/MarajoSolidarioPage'))
const QuemSomosPage = lazy(() => import('./pages/QuemSomosPage'))
const NotFound = lazy(() => import('./pages/NotFound'))
const DoePage = lazy(() => import('./pages/DoePage'))
const ParceirosPage = lazy(() => import('./pages/ParceirosPage'))
const ApadrinhePage = lazy(() => import('./pages/ApadrinhePage'))
const MinhaDoacaoPage = lazy(() => import('./pages/MinhaDoacaoPage'))
const VerificarReciboPage = lazy(() => import('./pages/VerificarReciboPage'))
const AdminApp = lazy(() => import('./pages/admin/AdminApp'))
const VenderPage = lazy(() => import('./pages/VenderPage'))
const LojistaApp = lazy(() => import('./pages/lojista/LojistaApp'))
const LojaParceiraPage = lazy(() => import('./pages/LojaParceiraPage'))
const TrocasPage = lazy(() => import('./pages/TrocasPage'))

function Loader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-navy-200 border-t-cyan-500" />
    </div>
  )
}

export default function App() {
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
