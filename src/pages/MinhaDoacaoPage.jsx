import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Loader2, CreditCard, XCircle, Heart, CheckCircle2, AlertTriangle, QrCode, FileText, MessageCircle, Download } from 'lucide-react'
import PageShell from '../components/PageShell'
import CartaoMensal from '../components/CartaoMensal'
import PixQr from '../components/PixQr'
import BoletoBox from '../components/doacao/BoletoBox'
import { acaoDoacao, STATUS_DOACAO, NOME_METODO, baixarRecibo } from '../lib/doacao'
import { dataBR } from '../lib/doacoes'
import { formatBRL } from '../store/format'
import { site } from '../data/content'

// /doe/minha-doacao?id=...&t=... — o padrinho acompanha o apadrinhamento
// (aluno, parcelas pagas, próximo vencimento) e paga a parcela do mês por Pix
// ou boleto, sem senha. O link chega por e-mail.
export default function MinhaDoacaoPage() {
  const [params] = useSearchParams()
  const id = params.get('id')
  const token = params.get('t')
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const [modo, setModo] = useState('') // pix | boleto | cartao | cancelar
  const [cobranca, setCobranca] = useState(null)
  const [motivo, setMotivo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState('')
  const [baixando, setBaixando] = useState('')
  const recibo = async (pagamentoId) => {
    setBaixando(pagamentoId || 'unico')
    try {
      const r = await acaoDoacao('recibo', { id, token, pagamentoId })
      baixarRecibo(r.recibo)
    } catch (e) {
      alert(e.message)
    } finally {
      setBaixando('')
    }
  }

  const recarregar = () =>
    acaoDoacao('minha', { id, token })
      .then((r) => setD(r.doacao))
      .catch((e) => setErro(e.message))
  useEffect(() => {
    document.title = 'Meu apadrinhamento · APHAM'
    if (!id || !token) return setErro('Link incompleto. Use o link do e-mail de confirmação.')
    recarregar()
  }, [id, token]) // eslint-disable-line react-hooks/exhaustive-deps

  const pagarParcela = async () => {
    setOcupado(true)
    setAviso('')
    try {
      const r = await acaoDoacao('pagarParcela', { id, token })
      if (r.pagamento === 'aprovado') {
        await recarregar()
        setAviso('Pagamento recebido! Obrigado 💛')
      } else {
        setCobranca(r)
        setModo(d.metodo)
      }
    } catch (e) {
      alert(e.message)
    } finally {
      setOcupado(false)
    }
  }
  const cancelar = async (e) => {
    e.preventDefault()
    setOcupado(true)
    try {
      const r = await acaoDoacao('cancelar', { id, token, motivo })
      setD(r.doacao)
      setModo('')
      setAviso(`${parceiro ? 'Parceria cancelada' : 'Apadrinhamento cancelado'}. Não haverá novas cobranças. Obrigado por tudo! 💛`)
    } catch (er) {
      alert(er.message)
    } finally {
      setOcupado(false)
    }
  }

  const [rotulo, cor] = STATUS_DOACAO[d?.status] || [d?.status, 'bg-navy-100 text-navy-600']
  const mensal = d?.tipo === 'mensal'
  const parceiro = d?.perfil === 'parceiro'
  const programa = parceiro ? 'parceria' : 'apadrinhamento'
  useEffect(() => {
    if (parceiro) document.title = 'Minha parceria · APHAM'
  }, [parceiro])
  const manual = mensal && ['pix', 'boleto'].includes(d.metodo)
  const aberta = mensal && !['cancelada', 'concluida', 'recusada'].includes(d.status)
  const pct = d?.parcelasTotal ? Math.round((d.parcelasPagas / d.parcelasTotal) * 100) : 0

  return (
    <PageShell
      eyebrow={parceiro ? 'Parceiros do Projeto' : 'Apadrinhe um Aluno Atleta'}
      titulo={parceiro ? 'Minha parceria' : mensal ? 'Meu apadrinhamento' : 'Minha doação'}
      descricao="Acompanhe a sua contribuição para a APHAM."
    >
      <section className="section-pad py-12 lg:py-16">
        <div className="container-x max-w-2xl">
          {erro && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-red-800">
              <p className="font-semibold">{erro}</p>
              <Link to="/doe" className="btn-primary mt-5">
                Ir para a página da campanha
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
                    <p className="text-sm text-navy-600">Olá, {String(d.nome).split(' ')[0]}! 💛</p>
                    {mensal ? (
                      <p className="mt-1 font-display text-2xl font-extrabold text-navy-900">
                        {parceiro ? `🤝 ${d.empresa || 'Parceria'}` : d.alunoNome ? `Padrinho(a) de ${d.alunoNome}` : 'Apadrinhamento'}
                      </p>
                    ) : (
                      <p className="mt-1 font-display text-3xl font-extrabold text-navy-900">{formatBRL(d.valor)}</p>
                    )}
                    {mensal && (
                      <p className="mt-1 text-sm text-navy-500">
                        {formatBRL(d.valor)} por mês · {NOME_METODO[d.metodo] || d.metodo}
                        {d.campanha ? ` · campanha ${d.campanha}` : ''}
                      </p>
                    )}
                  </div>
                  <span className={`rounded-full px-3 py-1 text-sm font-bold ${cor}`}>{rotulo}</span>
                </div>

                {mensal && d.parcelasTotal && (
                  <div className="mt-5">
                    <div className="flex justify-between text-sm font-semibold text-navy-700">
                      <span>
                        {d.parcelasPagas} de {d.parcelasTotal} parcelas pagas
                      </span>
                      <span>{formatBRL(d.totalPago)}</span>
                    </div>
                    <div className="mt-2 h-3 overflow-hidden rounded-full bg-navy-100">
                      <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500" style={{ width: `${Math.max(pct, 3)}%` }} />
                    </div>
                  </div>
                )}
                {manual && d.status === 'atrasada' && (
                  <p className="mt-5 flex gap-2 rounded-xl bg-red-50 p-4 text-sm text-red-800">
                    <AlertTriangle className="h-5 w-5 shrink-0" />A parcela deste mês está em aberto. Pague abaixo para {parceiro ? 'manter a parceria' : 'continuar apadrinhando'}.
                  </p>
                )}
                {aberta && d.proximaCobranca && (
                  <p className="mt-4 text-sm text-navy-700">
                    {manual ? `Próxima parcela (${d.parcelasPagas + 1} de ${d.parcelasTotal})` : 'Próxima cobrança'}: vence em <strong>{dataBR(d.proximaCobranca)}</strong>
                  </p>
                )}
                {d.status === 'concluida' && (
                  <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm font-semibold text-amber-900">
                    {parceiro ? 'Parceria completa' : 'Apadrinhamento completo'}! Obrigado por fazer parte dessa história. 💛
                  </p>
                )}
                {d.status === 'pendente' && d.metodo === 'boleto' && d.boletoAberto && !modo && (
                  <p className="mt-4 text-sm text-navy-600">O boleto da 1ª parcela está aguardando a compensação (até 3 dias úteis depois do pagamento).</p>
                )}
                {manual && d.podePagar && !modo && (
                  <button type="button" onClick={pagarParcela} disabled={ocupado} className="btn-accent mt-5 w-full disabled:opacity-60">
                    {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : d.metodo === 'boleto' ? <FileText className="h-4 w-4" /> : <QrCode className="h-4 w-4" />}
                    {d.metodo === 'boleto' ? 'Gerar o boleto' : 'Pagar com Pix'} da parcela {d.parcelasPagas + 1} · {formatBRL(d.valor)}
                  </button>
                )}
                {!mensal && d.recibo && (
                  <button type="button" onClick={() => recibo()} disabled={baixando === 'unico'} className="btn-primary mt-5 w-full disabled:opacity-60">
                    {baixando === 'unico' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                    Baixar o recibo (PDF)
                  </button>
                )}
                {aviso && (
                  <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" />
                    {aviso}
                  </p>
                )}
              </div>

              {modo === 'pix' && cobranca?.pix && (
                <div>
                  <PixQr
                    pix={cobranca.pix}
                    valor={d.valor}
                    consultar={() => acaoDoacao('status', { id, token })}
                    onAprovado={async () => {
                      setModo('')
                      setCobranca(null)
                      await recarregar()
                      setAviso(parceiro ? 'Pagamento recebido! Obrigado, parceiro 🤝' : 'Pagamento recebido! Obrigado por apadrinhar 💛')
                    }}
                    onExpirado={() => {
                      setModo('')
                      setCobranca(null)
                      alert('O Pix expirou. Gere um novo código.')
                    }}
                  />
                  <button type="button" onClick={() => setModo('')} className="mt-3 text-sm font-semibold text-navy-500 hover:underline">
                    Voltar
                  </button>
                </div>
              )}
              {modo === 'boleto' && cobranca?.boleto && (
                <div>
                  <BoletoBox boleto={cobranca.boleto} valor={d.valor} parcela={d.parcelasPagas + 1} />
                  <button type="button" onClick={() => setModo('')} className="mt-3 text-sm font-semibold text-navy-500 hover:underline">
                    Voltar
                  </button>
                </div>
              )}

              {modo === 'cartao' && (
                <div className="rounded-3xl bg-white p-6 shadow-soft ring-1 ring-navy-100">
                  <h2 className="mb-4 font-display text-lg font-bold text-navy-900">Novo cartão de crédito</h2>
                  <CartaoMensal
                    valor={d.valor}
                    email=""
                    textoBotao="Salvar cartão"
                    onToken={async (c) => {
                      const r = await acaoDoacao('trocarCartao', { id, token, cardToken: c.token })
                      setD(r.doacao)
                      setModo('')
                      setAviso('Cartão trocado!')
                    }}
                  />
                  <button type="button" onClick={() => setModo('')} className="mt-4 text-sm font-semibold text-navy-500 hover:underline">
                    Voltar
                  </button>
                </div>
              )}

              {aberta && !modo && (manual || d.metodo === 'cartao') && (
                <div className="flex flex-wrap gap-3">
                  {d.metodo === 'cartao' && (
                    <button type="button" onClick={() => setModo('cartao')} className="inline-flex items-center gap-2 rounded-2xl border border-navy-200 bg-white px-4 py-3 font-semibold text-navy-800 hover:bg-navy-50">
                      <CreditCard className="h-5 w-5 text-cyan-600" />
                      Trocar cartão
                    </button>
                  )}
                  <button type="button" onClick={() => setModo('cancelar')} className="inline-flex items-center gap-2 rounded-2xl border border-red-200 bg-white px-4 py-3 font-semibold text-red-600 hover:bg-red-50">
                    <XCircle className="h-5 w-5" />
                    Cancelar {programa}
                  </button>
                </div>
              )}

              {modo === 'cancelar' && (
                <form onSubmit={cancelar} className="rounded-3xl border border-red-200 bg-white p-6">
                  <h2 className="font-display text-lg font-bold text-navy-900">Cancelar a {programa}?</h2>
                  <p className="mt-2 text-sm text-ink/70">
                    {parceiro
                      ? 'As próximas parcelas não serão cobradas.'
                      : `As próximas parcelas não serão cobradas e ${d.alunoNome || 'o aluno'} volta para a lista, à espera de um novo padrinho.`}
                  </p>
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
                      {parceiro ? 'Manter a parceria' : 'Continuar apadrinhando'}
                    </button>
                  </div>
                </form>
              )}

              {d.pagamentos?.length > 0 && (
                <div className="rounded-3xl bg-white p-6 shadow-soft ring-1 ring-navy-100">
                  <h2 className="font-display text-lg font-bold text-navy-900">Pagamentos</h2>
                  <p className="mt-0.5 text-xs text-navy-500">Cada pagamento aprovado tem o seu recibo em PDF (também enviado por e-mail).</p>
                  <ul className="mt-3 divide-y divide-navy-100 text-sm">
                    {d.pagamentos.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                        <span className="text-navy-700">
                          {dataBR(p.data)}
                          {p.parcela ? <span className="text-navy-400"> · parcela {p.parcela}</span> : null}
                        </span>
                        <span className="font-semibold text-navy-900">{formatBRL(p.valor)}</span>
                        <span className="flex items-center gap-2">
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${p.status === 'aprovado' ? 'bg-emerald-100 text-emerald-700' : p.status === 'recusado' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                            {p.status === 'aprovado' ? 'Pago' : p.status === 'recusado' ? 'Recusado' : 'Pendente'}
                          </span>
                          {p.status === 'aprovado' && (
                            <button
                              type="button"
                              onClick={() => recibo(p.id)}
                              disabled={baixando === p.id}
                              className="inline-flex items-center gap-1 rounded-lg border border-navy-200 px-2 py-1 text-xs font-semibold text-navy-700 hover:bg-navy-50 disabled:opacity-60"
                              aria-label={`Baixar recibo do pagamento de ${dataBR(p.data)}`}
                            >
                              {baixando === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                              Recibo
                            </button>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {mensal && d.metodo === 'cartao_parcelado' && (
                <a href={site.whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-cyan-700 hover:underline">
                  <MessageCircle className="h-4 w-4" />
                  Precisa de ajuda? Fale com a APHAM no WhatsApp
                </a>
              )}

              {d.status === 'cancelada' && (
                <div className="rounded-3xl bg-navy-950 p-6 text-center text-white">
                  <Heart className="mx-auto h-8 w-8 text-amber-300" />
                  <p className="mt-3 font-semibold">{parceiro ? 'Quer voltar a ser parceiro?' : 'Quer voltar a apadrinhar?'}</p>
                  <Link to={parceiro ? '/parceiros' : '/apadrinhe'} className="btn-accent mt-4">
                    {parceiro ? 'Ver o programa Parceiros do Projeto' : 'Ver os alunos atletas'}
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
