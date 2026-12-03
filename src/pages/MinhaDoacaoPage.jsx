import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Loader2, CreditCard, Pencil, XCircle, Heart, CheckCircle2, AlertTriangle, QrCode } from 'lucide-react'
import PageShell from '../components/PageShell'
import CartaoMensal from '../components/CartaoMensal'
import PixQr from '../components/PixQr'
import { acaoDoacao, STATUS_DOACAO } from '../lib/doacao'
import { dataBR } from '../lib/doacoes'
import { formatBRL } from '../store/format'

// /doe/minha-doacao?id=...&t=... — o padrinho vê a própria doação e, sem senha,
// troca o cartão, muda o valor ou cancela. O link chega por e-mail.
export default function MinhaDoacaoPage() {
  const [params] = useSearchParams()
  const id = params.get('id')
  const token = params.get('t')
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const [modo, setModo] = useState('') // cartao | valor | cancelar | pix
  const [pix, setPix] = useState(null)
  const [novoValor, setNovoValor] = useState('')
  const [motivo, setMotivo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    document.title = 'Minha doação · APHAM'
    if (!id || !token) return setErro('Link incompleto. Use o link do e-mail de confirmação.')
    acaoDoacao('minha', { id, token })
      .then((r) => setD(r.doacao))
      .catch((e) => setErro(e.message))
  }, [id, token])

  const rodar = async (acao, extra, msg) => {
    setOcupado(true)
    setAviso('')
    try {
      const r = await acaoDoacao(acao, { id, token, ...extra })
      setD(r.doacao)
      setModo('')
      setAviso(msg)
    } catch (e) {
      setAviso('')
      throw e
    } finally {
      setOcupado(false)
    }
  }

  const [rotulo, cor] = STATUS_DOACAO[d?.status] || [d?.status, 'bg-navy-100 text-navy-600']
  const mensal = d?.tipo === 'mensal'
  const ativa = mensal && d.status !== 'cancelada'
  const ehPix = d?.metodo === 'pix'
  const recarregar = () => acaoDoacao('minha', { id, token }).then((r) => setD(r.doacao))
  const gerarPix = async () => {
    setOcupado(true)
    setAviso('')
    try {
      const r = await acaoDoacao('pagarPix', { id, token })
      if (r.pagamento === 'aprovado') {
        await recarregar()
        setAviso('Pagamento recebido! Obrigado 💙')
      } else {
        setPix(r.pix)
        setModo('pix')
      }
    } catch (e) {
      alert(e.message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <PageShell eyebrow="Doador APHAM" titulo="Minha doação" descricao="Acompanhe a sua doação e altere quando quiser.">
      <section className="section-pad py-12 lg:py-16">
        <div className="container-x max-w-2xl">
          {erro && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-red-800">
              <p className="font-semibold">{erro}</p>
              <Link to="/doe" className="btn-primary mt-5">
                Ir para a página de doação
              </Link>
            </div>
          )}
          {!erro && !d && (
            <p className="flex items-center justify-center gap-2 py-16 text-navy-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              Carregando…
            </p>
          )}
          {d && (
            <div className="space-y-5">
              <div className="rounded-3xl bg-white p-6 shadow-soft ring-1 ring-navy-100 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm text-navy-500">{mensal ? `Apadrinhe um aluno-atleta · ${ehPix ? 'Pix todo mês' : 'cartão de crédito'}` : 'Doação única'}</p>
                    <p className="mt-1 font-display text-3xl font-extrabold text-navy-900">
                      {formatBRL(d.valor)}
                      {mensal && <span className="text-lg font-semibold text-navy-500"> / mês</span>}
                    </p>
                    <p className="mt-1 text-sm text-navy-600">Olá, {String(d.nome).split(' ')[0]}! 💙</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-sm font-bold ${cor}`}>{rotulo}</span>
                </div>
                {mensal && d.status === 'atrasada' && (
                  <p className="mt-5 flex gap-2 rounded-xl bg-red-50 p-4 text-sm text-red-800">
                    <AlertTriangle className="h-5 w-5 shrink-0" />
                    {ehPix ? 'A doação deste mês está em aberto. Pague com Pix abaixo para continuar apadrinhando.' : 'O cartão não aprovou a última cobrança. Troque o cartão abaixo para continuar apadrinhando.'}
                  </p>
                )}
                {ativa && d.proximaCobranca && (
                  <p className="mt-5 text-sm text-navy-700">
                    {ehPix ? 'Vencimento' : 'Próxima cobrança'}: <strong>{dataBR(d.proximaCobranca)}</strong>
                  </p>
                )}
                {ativa && ehPix && d.podePagarPix && modo !== 'pix' && (
                  <button type="button" onClick={gerarPix} disabled={ocupado} className="btn-accent mt-5 w-full disabled:opacity-60">
                    {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
                    Pagar a doação {d.status === 'pendente' ? 'do primeiro mês' : 'deste mês'} com Pix · {formatBRL(d.valor)}
                  </button>
                )}
                {aviso && (
                  <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" />
                    {aviso}
                  </p>
                )}
              </div>

              {modo === 'pix' && pix && (
                <div>
                  <PixQr
                    pix={pix}
                    valor={d.valor}
                    consultar={() => acaoDoacao('status', { id, token })}
                    onAprovado={async () => {
                      setModo('')
                      setPix(null)
                      await recarregar()
                      setAviso('Pagamento recebido! Obrigado por apadrinhar 💙')
                    }}
                    onExpirado={() => {
                      setModo('')
                      setPix(null)
                      alert('O Pix expirou. Gere um novo código.')
                    }}
                  />
                  <button type="button" onClick={() => setModo('')} className="mt-3 text-sm font-semibold text-navy-500 hover:underline">
                    Voltar
                  </button>
                </div>
              )}

              {ativa && !modo && (
                <div className={`grid grid-cols-1 gap-3 ${ehPix ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
                  {!ehPix && (
                    <button type="button" onClick={() => setModo('cartao')} className="flex items-center justify-center gap-2 rounded-2xl border border-navy-200 bg-white p-4 font-semibold text-navy-800 hover:bg-navy-50">
                      <CreditCard className="h-5 w-5 text-cyan-600" />
                      Trocar cartão
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setNovoValor(String(d.valor))
                      setModo('valor')
                    }}
                    className="flex items-center justify-center gap-2 rounded-2xl border border-navy-200 bg-white p-4 font-semibold text-navy-800 hover:bg-navy-50"
                  >
                    <Pencil className="h-5 w-5 text-cyan-600" />
                    Mudar valor
                  </button>
                  <button type="button" onClick={() => setModo('cancelar')} className="flex items-center justify-center gap-2 rounded-2xl border border-red-200 bg-white p-4 font-semibold text-red-600 hover:bg-red-50">
                    <XCircle className="h-5 w-5" />
                    Cancelar
                  </button>
                </div>
              )}

              {modo === 'cartao' && (
                <div className="rounded-3xl bg-white p-6 shadow-soft ring-1 ring-navy-100">
                  <h2 className="mb-4 font-display text-lg font-bold text-navy-900">Novo cartão de crédito</h2>
                  <CartaoMensal valor={d.valor} email="" textoBotao="Salvar cartão" onToken={(c) => rodar('trocarCartao', { cardToken: c.token }, 'Cartão trocado! As próximas cobranças usam o cartão novo.')} />
                  <button type="button" onClick={() => setModo('')} className="mt-4 text-sm font-semibold text-navy-500 hover:underline">
                    Voltar
                  </button>
                </div>
              )}

              {modo === 'valor' && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    try {
                      await rodar('alterarValor', { valor: Number(String(novoValor).replace(',', '.')) }, 'Valor atualizado! Vale a partir da próxima cobrança.')
                    } catch (er) {
                      setAviso('')
                      alert(er.message)
                    }
                  }}
                  className="rounded-3xl bg-white p-6 shadow-soft ring-1 ring-navy-100"
                >
                  <h2 className="font-display text-lg font-bold text-navy-900">Novo valor por mês</h2>
                  <p className="mt-1 text-xs text-navy-500">A partir de R$ 30 (R$ 1 por dia). Acima disso, o quanto você quiser.</p>
                  <div className="mt-4 flex gap-2">
                    {[30, 50, 100].map((v) => (
                      <button key={v} type="button" onClick={() => setNovoValor(String(v))} className={`rounded-xl border-2 px-4 py-2 font-bold ${Number(novoValor) === v ? 'border-cyan-500 bg-cyan-50 text-cyan-800' : 'border-navy-100 text-navy-700'}`}>
                        {v}
                      </button>
                    ))}
                    <input inputMode="decimal" value={novoValor} onChange={(e) => setNovoValor(e.target.value.replace(/[^\d,.]/g, ''))} aria-label="Valor" className="w-28 rounded-xl border-2 border-navy-100 px-3 font-bold outline-none focus:border-cyan-500" />
                  </div>
                  <div className="mt-5 flex gap-3">
                    <button type="submit" disabled={ocupado} className="btn-accent">
                      {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Salvar
                    </button>
                    <button type="button" onClick={() => setModo('')} className="font-semibold text-navy-500 hover:underline">
                      Voltar
                    </button>
                  </div>
                </form>
              )}

              {modo === 'cancelar' && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    try {
                      await rodar('cancelar', { motivo }, 'Doação cancelada. Não haverá novas cobranças. Obrigado por tudo! 💙')
                    } catch (er) {
                      alert(er.message)
                    }
                  }}
                  className="rounded-3xl border border-red-200 bg-white p-6"
                >
                  <h2 className="font-display text-lg font-bold text-navy-900">Cancelar a doação mensal?</h2>
                  <p className="mt-2 text-sm text-ink/70">Se for por causa do valor, você pode diminuir em vez de cancelar. Toda ajuda faz diferença.</p>
                  <label className="mt-4 block text-sm font-semibold text-navy-800">
                    Quer contar o motivo? <span className="font-normal text-navy-400">(opcional)</span>
                    <textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} className="mt-1.5 w-full rounded-xl border border-navy-200 bg-paper px-3 py-2 outline-none focus:border-cyan-500" />
                  </label>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button type="submit" disabled={ocupado} className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                      {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Confirmar cancelamento
                    </button>
                    <button type="button" onClick={() => setModo('')} className="rounded-xl border border-navy-200 px-5 py-2.5 font-semibold text-navy-700">
                      Continuar apadrinhando
                    </button>
                  </div>
                </form>
              )}

              {mensal && d.pagamentos?.length > 0 && (
                <div className="rounded-3xl bg-white p-6 shadow-soft ring-1 ring-navy-100">
                  <h2 className="font-display text-lg font-bold text-navy-900">Suas doações</h2>
                  <ul className="mt-3 divide-y divide-navy-100 text-sm">
                    {d.pagamentos.map((p) => (
                      <li key={p.id} className="flex items-center justify-between py-2.5">
                        <span className="text-navy-700">{dataBR(p.data)}</span>
                        <span className="font-semibold text-navy-900">{formatBRL(p.valor)}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${p.status === 'aprovado' ? 'bg-emerald-100 text-emerald-700' : p.status === 'recusado' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                          {p.status === 'aprovado' ? 'Aprovada' : p.status === 'recusado' ? 'Recusada' : 'Pendente'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {d.status === 'cancelada' && (
                <div className="rounded-3xl bg-navy-950 p-6 text-center text-white">
                  <Heart className="mx-auto h-8 w-8 text-amber-300" />
                  <p className="mt-3 font-semibold">Quer voltar a apadrinhar?</p>
                  <Link to="/doe" className="btn-accent mt-4">
                    Apadrinhar de novo
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </PageShell>
  )
}
