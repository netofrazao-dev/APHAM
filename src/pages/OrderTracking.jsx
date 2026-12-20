import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Search, PackageSearch } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { formatBRL } from '../store/format'
import { statusInfo } from '../store/constants'
import StoreHeader from '../components/store/StoreHeader'
import StoreFooter from '../components/store/StoreFooter'
import OrderTimeline from '../components/store/OrderTimeline'
import { statusPedido } from '../lib/mercadopago'

export default function OrderTracking() {
  const { numero } = useParams()
  const navigate = useNavigate()
  const { orders, atualizarPedidoLocal } = useStore()
  const [busca, setBusca] = useState('')

  const local = numero ? orders.find((o) => o.numero.toLowerCase() === numero.toLowerCase()) : null

  // Link do e-mail de confirmação (/pedido/NUMERO?c=CODIGO): abre em qualquer
  // aparelho, com o andamento do pedido (os itens e valores estão no e-mail).
  const [params] = useSearchParams()
  const codigo = params.get('c')
  const [remoto, setRemoto] = useState(null) // null | 'carregando' | 'erro' | { numero, status, ... }
  useEffect(() => {
    if (local || !codigo || !numero) return
    let vivo = true
    setRemoto('carregando')
    statusPedido(codigo, numero)
      .then((r) => vivo && setRemoto(r))
      .catch(() => vivo && setRemoto('erro'))
    return () => {
      vivo = false
    }
  }, [local, codigo, numero])
  const doLink =
    remoto && typeof remoto === 'object'
      ? {
          numero: remoto.numero,
          status: remoto.status,
          rastreio: remoto.rastreio,
          ...(remoto.pagamento ? { pagamento: 'online', pagamentoOnline: { status: remoto.pagamento } } : {}),
        }
      : null
  const order = local || doLink

  // Pedido salvo neste aparelho: busca o status atual no servidor (a APHAM ou o
  // Mercado Pago podem ter atualizado). Sem servidor configurado, fica o local.
  const orderId = local?.id
  const orderNumero = local?.numero
  useEffect(() => {
    if (!orderId) return
    statusPedido(orderId, orderNumero)
      .then((r) => atualizarPedidoLocal(orderId, { status: r.status, ...(r.pagamento ? { pagamentoOnline: { status: r.pagamento } } : {}), ...(r.rastreio ? { rastreio: r.rastreio } : {}) }))
      .catch(() => {})
  }, [orderId, orderNumero, atualizarPedidoLocal])

  const buscar = (e) => {
    e.preventDefault()
    if (busca.trim()) navigate(`/pedido/${busca.trim()}`)
  }

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <StoreHeader />
      <div className="container-x section-pad flex-1 py-10">
        <h1 className="font-display text-2xl font-extrabold text-navy-900 sm:text-3xl">Acompanhar pedido</h1>

        {/* Busca */}
        <form onSubmit={buscar} className="mt-6 flex max-w-md gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Número do pedido (ex.: APHAM-123456)"
              className="w-full rounded-full border border-navy-200 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-cyan-500"
            />
          </div>
          <button type="submit" className="rounded-full bg-navy-800 px-5 text-sm font-semibold text-white hover:bg-navy-900">Buscar</button>
        </form>

        {numero && !order && remoto === 'carregando' && <p className="mt-8 text-sm text-navy-500">Buscando o pedido…</p>}

        {numero && !order && remoto !== 'carregando' && (
          <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-navy-200 py-16 text-center">
            <PackageSearch className="h-10 w-10 text-navy-300" />
            <p className="text-navy-600">Pedido <strong>{numero}</strong> não encontrado neste dispositivo.</p>
            <p className="max-w-md text-sm text-navy-400">
              {codigo
                ? 'Não consegui abrir este pedido agora. Confira a internet e tente de novo, ou fale com a APHAM pelo WhatsApp.'
                : 'O acompanhamento fica salvo no navegador em que o pedido foi feito. De outro aparelho, use o link do e-mail de confirmação.'}
            </p>
          </div>
        )}

        {order && (
          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <div className="rounded-2xl border border-navy-100 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-display text-lg font-extrabold text-navy-900">{order.numero}</p>
                    {order.data && <p className="text-xs text-navy-500">{new Date(order.data).toLocaleString('pt-BR')}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {order.pagamento === 'online' && order.status === 'recebido' && (
                      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                        Aguardando pagamento
                      </span>
                    )}
                    <span className="rounded-full bg-cyan-100 px-3 py-1 text-xs font-semibold text-cyan-700">
                      {statusInfo(order.status).label}
                    </span>
                  </div>
                </div>
                <div className="mt-6">
                  <OrderTimeline status={order.status} />
                </div>
                {order.rastreio && (
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cyan-50 p-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-cyan-700">Postado nos Correios · código de rastreio</p>
                      <p className="font-mono text-lg font-bold text-navy-900">{order.rastreio}</p>
                    </div>
                    <a href={`https://melhorrastreio.com.br/rastreio/${encodeURIComponent(order.rastreio)}`} target="_blank" rel="noopener noreferrer" className="btn-accent">
                      Rastrear entrega
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-1">
              <div className="rounded-2xl border border-navy-100 bg-white p-6">
                <h2 className="font-display font-bold text-navy-900">Resumo</h2>
                {local ? (
                  <>
                    <ul className="mt-4 space-y-2 text-sm text-navy-700">
                      {order.itens?.map((i, idx) => (
                        <li key={idx} className="flex justify-between gap-3">
                          <span>{i.qtd}x {i.nome}</span>
                          <span className="font-medium">{formatBRL(i.preco * i.qtd)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-4 flex items-center justify-between border-t border-navy-100 pt-4">
                      <span className="font-display font-bold text-navy-900">Total</span>
                      <span className="font-display text-lg font-extrabold text-navy-900">{formatBRL(order.total)}</span>
                    </div>
                  </>
                ) : (
                  <p className="mt-4 text-sm text-navy-600">Os itens e os valores do pedido estão no e-mail de confirmação.</p>
                )}
              </div>
            </div>
          </div>
        )}

        <Link to="/loja" className="mt-8 inline-block text-sm font-medium text-navy-600 hover:text-cyan-700">← Voltar à loja</Link>
      </div>
      <StoreFooter />
    </div>
  )
}
