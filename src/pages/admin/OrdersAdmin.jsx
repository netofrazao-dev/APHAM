import { useState } from 'react'
import { Trash2, ChevronDown, MessageCircle } from 'lucide-react'
import { useStore } from '../../store/StoreContext'
import { formatBRL } from '../../store/format'
import { ORDER_STATUSES, statusInfo, statusCor, PAGAMENTO_ONLINE, HORAS_SEM_PAGAMENTO, pagamentoNaoConcluido } from '../../store/constants'
import { PageTitle, Card } from './ui'
import { variacoesTexto } from '../../store/lojas'
import { rotuloEntrega } from '../../store/entrega'
import GuiaEnvio from './GuiaEnvio'
import { itensForaDoEstoque } from '../../store/estoque'

const STATUS_IDS = [...ORDER_STATUSES.map((s) => s.id), 'cancelado']

export default function OrdersAdmin() {
  const { orders, updateOrder, deleteOrder } = useStore()
  const [aberto, setAberto] = useState(null)
  const [filtro, setFiltro] = useState('todos')
  const [verNaoPagos, setVerNaoPagos] = useState(false)

  const filtrados = filtro === 'todos' ? orders : orders.filter((o) => o.status === filtro)
  // Online abandonados (sem pagamento há horas) ficam num grupo fechado no fim.
  const naoPagos = filtrados.filter((o) => pagamentoNaoConcluido(o))
  const lista = filtrados.filter((o) => !pagamentoNaoConcluido(o))
  const total = orders.filter((o) => !pagamentoNaoConcluido(o)).length

  const excluir = (o) => {
    if (window.confirm(`Excluir o pedido ${o.numero}?`)) deleteOrder(o.id)
  }

  // Confirmar um pedido do WhatsApp baixa o estoque; cancelar pergunta se os
  // itens voltam para o estoque (ver store/estoque.js).
  const mudarStatus = (o, status) => {
    const devolverEstoque =
      status === 'cancelado' && itensForaDoEstoque(o) && window.confirm(`Devolver ao estoque os itens do pedido ${o.numero}?`)
    updateOrder(o.id, { status }, { devolverEstoque })
  }

  const linkWpp = (o) => `https://wa.me/${(o.cliente?.telefone || '').replace(/\D/g, '')}`

  const cartao = (o) => (
    <Card key={o.id} className="p-0">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <button type="button" onClick={() => setAberto(aberto === o.id ? null : o.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <ChevronDown className={`h-4 w-4 shrink-0 text-navy-400 transition-transform ${aberto === o.id ? 'rotate-180' : ''}`} />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-navy-900">{o.numero}</p>
            <p className="truncate text-xs text-navy-500">{o.cliente?.nome} · {new Date(o.data).toLocaleString('pt-BR')}</p>
          </div>
        </button>
        <span className="font-display text-sm font-bold text-navy-900">{formatBRL(o.total)}</span>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusCor[o.status] || 'bg-navy-100 text-navy-700'}`}>
          {statusInfo(o.status).label}
        </span>
      </div>

      {aberto === o.id && (
        <div className="border-t border-navy-100 p-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-500">Itens</p>
              <ul className="mt-2 space-y-1 text-sm text-navy-700">
                {o.itens?.map((i, idx) => (
                  <li key={idx} className="flex justify-between gap-3">
                    <span>
                      {i.qtd}x {i.nome}
                      {variacoesTexto(i) && <span className="text-navy-400"> ({variacoesTexto(i, ', ')})</span>}
                      {i.lojaId && <span className="ml-1.5 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-700">{i.lojaNome || 'Loja parceira'}</span>}
                    </span>
                    <span className="font-medium">{formatBRL(i.preco * i.qtd)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 space-y-0.5 border-t border-navy-100 pt-2 text-sm text-navy-600">
                <div className="flex justify-between"><span>Subtotal</span><span>{formatBRL(o.subtotal ?? o.total)}</span></div>
                {o.desconto > 0 && <div className="flex justify-between text-cyan-700"><span>Desconto {o.cupomCodigo ? `(${o.cupomCodigo})` : ''}</span><span>-{formatBRL(o.desconto)}</span></div>}
                {o.descontoPix > 0 && <div className="flex justify-between text-emerald-700"><span>Desconto do Pix ({o.descontoPixPct}%)</span><span>-{formatBRL(o.descontoPix)}</span></div>}
                {o.frete > 0 && <div className="flex justify-between"><span>{o.entrega === 'envio' ? 'Frete' : 'Entrega'}</span><span>{formatBRL(o.frete)}</span></div>}
                <div className="flex justify-between font-bold text-navy-900"><span>Total</span><span>{formatBRL(o.total)}</span></div>
              </div>
              {/* Divisão com as lojas parceiras */}
              {o.itens?.some((i) => i.lojaId) && (
                <div className="mt-3 rounded-xl bg-violet-50 p-3 text-xs text-violet-900">
                  <p className="font-bold uppercase tracking-wide">Repasse às lojas</p>
                  {[...new Set(o.itens.filter((i) => i.lojaId).map((i) => i.lojaId))].map((lid) => {
                    const its = o.itens.filter((i) => i.lojaId === lid)
                    const lojista = its.reduce((s, i) => s + (i.precoLojista ?? i.preco) * i.qtd, 0)
                    const cliente = its.reduce((s, i) => s + i.preco * i.qtd, 0)
                    return (
                      <div key={lid} className="mt-1 flex justify-between gap-2">
                        <span>{its[0].lojaNome || 'Loja parceira'}</span>
                        <span>
                          lojista {formatBRL(lojista)} · APHAM {formatBRL(cliente - lojista)}
                        </span>
                      </div>
                    )
                  })}
                  <p className="mt-1.5 text-violet-700/80">Entra no “A repassar” da loja quando o pedido for confirmado.</p>
                </div>
              )}
            </div>
            <div className="text-sm text-navy-700">
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-500">Cliente</p>
              <p className="mt-2">{o.cliente?.nome}</p>
              <p>{o.cliente?.telefone}</p>
              {o.cliente?.email && <p>{o.cliente.email}</p>}
              <p className="mt-2"><span className="text-navy-400">Entrega:</span> {rotuloEntrega(o)}{o.endereco ? ` — ${o.endereco}` : ''}</p>
              {o.freteACalcular && <p className="mt-1 text-xs font-semibold text-amber-700">Calcule o frete para o CEP e mande o valor ao cliente pelo WhatsApp.</p>}
              {o.freteServico && (
                <p className="mt-1 text-xs font-semibold text-cyan-700">
                  Frete cobrado no pedido: {o.freteServico} · {formatBRL(o.frete)}{o.fretePrazo ? ` (até ${o.fretePrazo} dias úteis)` : ''}.
                </p>
              )}
              {o.cliente?.cpf && <p><span className="text-navy-400">CPF:</span> {o.cliente.cpf}</p>}
              <p><span className="text-navy-400">Pagamento:</span> {o.pagamento === 'online' ? `Mercado Pago — ${PAGAMENTO_ONLINE[o.pagamentoOnline?.status] || 'aguardando'}` : o.pagamento === 'pix' ? 'Pix' : 'A combinar'}</p>
              {o.obs && <p className="mt-1"><span className="text-navy-400">Obs:</span> {o.obs}</p>}
            </div>
          </div>

          {o.entrega === 'envio' && o.status !== 'cancelado' && <GuiaEnvio o={o} />}

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-navy-100 pt-4">
            <label className="text-sm font-medium text-navy-700">
              Status:{' '}
              <select value={o.status} onChange={(e) => mudarStatus(o, e.target.value)} className="ml-1 rounded-lg border border-navy-200 bg-white px-2 py-1.5 text-sm">
                {STATUS_IDS.map((s) => (
                  <option key={s} value={s}>{statusInfo(s).label}</option>
                ))}
              </select>
            </label>
            {o.cliente?.telefone && (
              <a href={linkWpp(o)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-cyan-600">
                <MessageCircle className="h-4 w-4" />
                WhatsApp do cliente
              </a>
            )}
            <button type="button" onClick={() => excluir(o)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50">
              <Trash2 className="h-4 w-4" />
              Excluir
            </button>
          </div>
        </div>
      )}
    </Card>
  )

  return (
    <div>
      <PageTitle title="Pedidos" subtitle={`${total} pedido(s)`}>
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)} className="rounded-xl border border-navy-200 bg-white px-3 py-2 text-sm text-navy-800">
          <option value="todos">Todos</option>
          {STATUS_IDS.map((s) => (
            <option key={s} value={s}>{statusInfo(s).label}</option>
          ))}
        </select>
      </PageTitle>

      {lista.length === 0 ? (
        <Card className="text-sm text-navy-500">Nenhum pedido {filtro !== 'todos' ? 'com esse status' : 'ainda'}.</Card>
      ) : (
        <div className="space-y-3">
          {lista.map(cartao)}
        </div>
      )}

      {naoPagos.length > 0 && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setVerNaoPagos((v) => !v)}
            className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl border border-dashed border-navy-200 bg-white px-4 py-3 text-left text-sm hover:bg-navy-50"
          >
            <ChevronDown className={`h-4 w-4 shrink-0 text-navy-400 transition-transform ${verNaoPagos ? 'rotate-180' : ''}`} />
            <span className="font-semibold text-navy-800">Pagamento não concluído ({naoPagos.length})</span>
            <span className="text-xs text-navy-400">online, sem pagamento há mais de {HORAS_SEM_PAGAMENTO} horas</span>
          </button>
          {verNaoPagos && (
            <>
              <p className="mt-2 text-xs text-navy-500">
                O cliente abriu o pagamento e não terminou: desistiu, o Pix expirou ou o cartão foi recusado. Não precisa fazer nada.
                Se o pagamento for aprovado depois, o pedido volta sozinho para a lista de cima. Pode excluir os que não interessam.
              </p>
              <div className="mt-3 space-y-3 opacity-80">{naoPagos.map(cartao)}</div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
