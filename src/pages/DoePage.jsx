import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart, Repeat, Gift, ShieldCheck, CheckCircle2, ArrowLeft, Copy, Check, CreditCard, QrCode } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import BackToTop from '../components/BackToTop'
import Reveal from '../components/Reveal'
import CartaoMensal from '../components/CartaoMensal'
import PagamentoOnline from '../components/store/PagamentoOnline'
import PixQr from '../components/PixQr'
import { MP_PUBLIC_KEY } from '../lib/mercadopago'
import { acaoDoacao, contadorPadrinhos } from '../lib/doacao'
import { doacao as contaApham } from '../data/content'
import { formatBRL } from '../store/format'
import { useStore } from '../store/StoreContext'

// /doe — campanha "Apadrinhe um aluno-atleta": doação mensal (cartão de crédito,
// cobrado sozinho todo mês, ou Pix todo mês com lembrete) ou doação única por
// Pix/cartão. O dinheiro compra tênis, meias, uniformes e mochilas para os
// atletas que mais precisam. Mínimo da mensal: R$ 30 (R$ 1 por dia).

const VALORES = { mensal: [30, 50, 100], avulsa: [20, 50, 100] }
const MINIMO = { mensal: 30, avulsa: 10 }
// Uma chave por tentativa: o mesmo envio repetido não cobra duas vezes.
const novaChave = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`)
const ITENS = [
  ['👟', 'Tênis', 'para jogar sem se machucar'],
  ['🧦', 'Meias', 'o básico que falta'],
  ['👕', 'Uniforme', 'orgulho de vestir a camisa'],
  ['🎒', 'Mochila', 'para o treino e a escola'],
]
const PERGUNTAS = [
  ['Posso cancelar quando quiser?', 'Sim. No e-mail de confirmação vem um link para você trocar o cartão, mudar o valor ou cancelar, sem precisar falar com ninguém.'],
  ['É seguro?', 'O pagamento é feito pelo Mercado Pago. A APHAM não vê nem guarda os dados do seu cartão.'],
  ['Para onde vai o dinheiro?', 'Para comprar tênis, meias, uniformes e mochilas para os alunos-atletas que mais precisam, nos treinos gratuitos da APHAM em Breves, no Marajó.'],
  ['Quando o cartão é cobrado?', 'A primeira cobrança é feita na hora e as próximas, todo mês na mesma data. Alguns dias antes, avisamos por e-mail.'],
  ['Como funciona o Pix todo mês?', 'Você paga o primeiro Pix agora. Nos meses seguintes, mandamos um lembrete perto da data com o link do QR Code, e você paga em segundos pelo app do banco.'],
]

function Contador({ c }) {
  if (!c) return null
  const pct = Math.min(100, Math.round((c.padrinhos / c.meta) * 100))
  return (
    <div className="mt-8 max-w-md rounded-2xl bg-white/10 p-5 ring-1 ring-white/15 backdrop-blur">
      <div className="flex items-end justify-between font-display">
        <span className="text-3xl font-extrabold text-white">
          {c.padrinhos} <span className="text-base font-semibold text-white/70">padrinho{c.padrinhos === 1 ? '' : 's'}</span>
        </span>
        <span className="text-sm font-bold text-amber-300">meta: {c.meta}</span>
      </div>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/15">
        <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500 transition-all duration-700" style={{ width: `${Math.max(pct, 2)}%` }} />
      </div>
    </div>
  )
}

function PixDireto() {
  const [copiado, setCopiado] = useState(false)
  const chave = contaApham.pixChave
  return (
    <div className="rounded-2xl border border-navy-100 bg-paper p-5 text-sm text-navy-700">
      <p className="font-semibold text-navy-900">Prefere fazer um Pix direto?</p>
      <p className="mt-1">
        Chave Pix ({contaApham.pixTipo.toLowerCase()}): <strong className="break-all font-mono">{contaApham.pixChave}</strong>
      </p>
      <p className="mt-1 text-xs text-navy-500">Conta da APHAM no {contaApham.instituicao}. Confira o nome APHAM antes de confirmar.</p>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(chave)
            setCopiado(true)
            setTimeout(() => setCopiado(false), 2000)
          } catch {
            /* sem permissão: a chave continua visível */
          }
        }}
        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-navy-200 bg-white px-3 py-1.5 font-semibold text-navy-700 hover:bg-navy-50"
      >
        {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {copiado ? 'Chave copiada' : 'Copiar chave Pix'}
      </button>
    </div>
  )
}

export default function DoePage() {
  const { settings } = useStore()
  // Interruptor do painel (Admin → Apadrinhamento): desligado, a página só mostra o Pix direto.
  const ligado = settings?.doacoesOnline === true
  const [contador, setContador] = useState(null)
  const [tipo, setTipo] = useState('mensal')
  const [valor, setValor] = useState(30)
  const [outro, setOutro] = useState('')
  const [form, setForm] = useState({ nome: '', email: '', telefone: '' })
  const [etapa, setEtapa] = useState('dados') // dados | pagamento | pronto
  const [erro, setErro] = useState('')
  const [resultado, setResultado] = useState(null)
  const [avulsa, setAvulsa] = useState(null) // { id, token } da doação única
  const avulsaRef = useRef(null)
  const [metodo, setMetodo] = useState('cartao') // mensal: cartao | pix
  const [pixMensal, setPixMensal] = useState(null) // { id, token, pix } do 1º mês
  const [enviando, setEnviando] = useState(false)
  const chaveRef = useRef(novaChave())
  const robo = useRef(null)

  useEffect(() => {
    document.title = 'Apadrinhe um aluno-atleta · APHAM'
    contadorPadrinhos().then(setContador)
  }, [])

  const valorFinal = outro ? Number(String(outro).replace(',', '.')) || 0 : valor
  // Doação online só com a chave do Mercado Pago e o banco pronto (senão, só o Pix direto).
  const online = ligado && Boolean(MP_PUBLIC_KEY) && contador?.configurado !== false
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const mudarTipo = (t) => {
    setTipo(t)
    setValor(VALORES[t][0])
    setOutro('')
    setEtapa('dados')
    setErro('')
    setPixMensal(null)
  }
  const extras = () => ({ chave: chaveRef.current, site: robo.current?.value || '' })

  const continuar = (e) => {
    e.preventDefault()
    setErro('')
    if (valorFinal < MINIMO[tipo]) return setErro(`O valor mínimo é ${formatBRL(MINIMO[tipo])}.`)
    if (tipo === 'mensal' && form.telefone.replace(/\D/g, '').length < 10) return setErro('Informe o WhatsApp com DDD.')
    chaveRef.current = novaChave()
    setPixMensal(null)
    setEtapa('pagamento')
    window.scrollTo({ top: document.getElementById('doar')?.offsetTop - 80 || 0, behavior: 'smooth' })
  }

  const assinar = async (cartao) => {
    const r = await acaoDoacao('mensal', { ...form, ...extras(), metodo: 'cartao', valor: valorFinal, cardToken: cartao.token, emailCartao: cartao.payer?.email })
    setResultado({ tipo: 'mensal', ...r })
    setEtapa('pronto')
    contadorPadrinhos().then(setContador)
  }

  // Doação única: o pedido "virtual" que a tela de pagamento usa.
  const pedidoAvulsa = useMemo(() => ({ id: 'doacao', total: valorFinal, cliente: { email: form.email } }), [valorFinal, form.email])
  // Pix todo mês: cadastra e mostra o QR do primeiro mês.
  const iniciarPixMensal = async () => {
    setEnviando(true)
    setErro('')
    try {
      const r = await acaoDoacao('mensal', { ...form, ...extras(), metodo: 'pix', valor: valorFinal })
      if (r.pagamento === 'aprovado') {
        setResultado({ tipo: 'mensal', metodo: 'pix', ...r })
        setEtapa('pronto')
      } else setPixMensal(r)
    } catch (e) {
      setErro(e.message)
    } finally {
      setEnviando(false)
    }
  }

  const pagarAvulsa = async (formData, tipoCartao) => {
    const r = await acaoDoacao('avulsa', { ...form, ...extras(), valor: valorFinal, formData, tipoCartao })
    avulsaRef.current = { id: r.id, token: r.token }
    setAvulsa(avulsaRef.current)
    return r
  }
  const consultarAvulsa = () => acaoDoacao('status', avulsaRef.current)

  return (
    <div className="min-h-screen bg-paper">
      <Navbar />

      {/* Hero */}
      <header className="relative overflow-hidden bg-navy-950 pb-16 pt-28 lg:pb-24 lg:pt-36">
        <img src="/midia/eventos/campeoes-trofeu.jpg" alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-30" />
        <div className="absolute inset-0 bg-gradient-to-r from-navy-950 via-navy-950/85 to-navy-950/40" />
        <div className="section-pad container-x relative">
          <Reveal>
            <span className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-1.5 text-xs font-extrabold uppercase tracking-[0.18em] text-navy-950">
              <Heart className="h-3.5 w-3.5 fill-current" />
              Doador APHAM
            </span>
            <h1 className="mt-5 max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
              Apadrinhe um <span className="text-cyan-400">aluno-atleta</span>
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-white/80">
              Muitos dos nossos atletas, em Breves, no Marajó, não têm nem um tênis para jogar. Com <strong className="text-amber-300">R$ 1 por dia</strong>, você calça e veste
              um aluno-atleta da APHAM.
            </p>
            {ligado && contador?.configurado !== false && <Contador c={contador} />}
            {!ligado && (
              <p className="mt-6 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-amber-200 ring-1 ring-white/15">A campanha começa em janeiro. Enquanto isso, doe por Pix 💙</p>
            )}
            <a href="#doar" className="btn-accent mt-8">
              Quero ajudar
            </a>
          </Reveal>
        </div>
      </header>

      <main>
        {/* O que a doação compra */}
        <section className="section-pad py-14 lg:py-20">
          <div className="container-x">
            <Reveal className="mx-auto max-w-2xl text-center">
              <h2 className="font-display text-3xl font-extrabold text-navy-900">Sua doação vira</h2>
              <p className="mt-3 text-ink/70">Tudo para os alunos-atletas que mais precisam.</p>
            </Reveal>
            <div className="mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {ITENS.map(([e, t, d], i) => (
                <Reveal key={t} delay={0.05 * i}>
                  <div className="h-full rounded-2xl bg-white p-6 text-center shadow-soft ring-1 ring-navy-100">
                    <div className="text-5xl">{e}</div>
                    <p className="mt-3 font-display text-lg font-bold text-navy-900">{t}</p>
                    <p className="mt-1 text-sm text-ink/60">{d}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Formulário */}
        <section id="doar" className="section-pad scroll-mt-24 border-t border-navy-100 bg-white py-14 lg:py-20">
          <div className="container-x grid grid-cols-1 gap-10 lg:grid-cols-[1fr_420px] lg:gap-14">
            <div className="mx-auto w-full max-w-xl lg:mx-0">
              {etapa === 'pronto' ? (
                <div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-8 text-center">
                  <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
                  <h2 className="mt-4 font-display text-2xl font-extrabold text-navy-900">
                    {resultado?.tipo === 'mensal' ? 'Obrigado por apadrinhar um aluno-atleta!' : 'Obrigado pela sua doação!'}
                  </h2>
                  {resultado?.tipo === 'mensal' ? (
                    <>
                      <p className="mt-3 text-ink/75">
                        Sua doação de <strong>{formatBRL(valorFinal)} por mês</strong> está ativa. Enviamos um e-mail para <strong>{form.email}</strong> com o link para gerenciar
                        a doação ({resultado.metodo === 'pix' ? 'pagar o Pix dos próximos meses' : 'trocar o cartão'}, mudar o valor ou cancelar).
                      </p>
                      {resultado.id && resultado.token && (
                        <Link to={`/doe/minha-doacao?id=${encodeURIComponent(resultado.id)}&t=${resultado.token}`} className="btn-primary mt-6">
                          Ver minha doação
                        </Link>
                      )}
                    </>
                  ) : (
                    <p className="mt-3 text-ink/75">Recebemos {formatBRL(valorFinal)}. Ela vira tênis, meias, uniformes e mochilas para os nossos atletas. 💙</p>
                  )}
                </div>
              ) : (
                <>
                  <h2 className="font-display text-3xl font-extrabold text-navy-900">Faça a sua doação</h2>
                  <div className="mt-6 grid grid-cols-2 gap-2 rounded-2xl bg-navy-50 p-1.5" role="tablist">
                    {[
                      ['mensal', 'Todo mês', Repeat, 'Apadrinhar'],
                      ['avulsa', 'Uma vez', Gift, 'Doação única'],
                    ].map(([t, rotulo, Ic, sub]) => (
                      <button
                        key={t}
                        type="button"
                        role="tab"
                        aria-selected={tipo === t}
                        onClick={() => mudarTipo(t)}
                        className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-bold transition-colors ${tipo === t ? 'bg-white text-navy-900 shadow-soft' : 'text-navy-500 hover:text-navy-800'}`}
                      >
                        <Ic className="h-4 w-4" />
                        {rotulo}
                        <span className="hidden font-medium text-navy-400 sm:inline">· {sub}</span>
                      </button>
                    ))}
                  </div>

                  {etapa === 'dados' && (
                    <form onSubmit={continuar} className="mt-6 space-y-5">
                      {/* Campo escondido: só robôs preenchem. */}
                      <input ref={robo} type="text" name="site" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
                      <div>
                        <p className="mb-2 text-sm font-semibold text-navy-800">{tipo === 'mensal' ? 'Quanto por mês?' : 'Quanto você quer doar?'}</p>
                        <div className="grid grid-cols-4 gap-2">
                          {VALORES[tipo].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => {
                                setValor(v)
                                setOutro('')
                                setErro('')
                              }}
                              className={`rounded-xl border-2 py-3 font-display text-lg font-extrabold transition-colors ${!outro && valor === v ? 'border-cyan-500 bg-cyan-50 text-cyan-800' : 'border-navy-100 text-navy-800 hover:border-navy-300'}`}
                            >
                              {v}
                            </button>
                          ))}
                          <input
                            inputMode="decimal"
                            value={outro}
                            onChange={(e) => {
                              setOutro(e.target.value.replace(/[^\d,.]/g, ''))
                              setErro('')
                            }}
                            placeholder="Outro"
                            aria-label="Outro valor"
                            className={`rounded-xl border-2 px-2 text-center font-display text-lg font-extrabold outline-none ${outro ? 'border-cyan-500 bg-cyan-50' : 'border-navy-100'}`}
                          />
                        </div>
                        {tipo === 'mensal' && (
                          <p className="mt-2 text-xs text-navy-500">
                            {valorFinal >= 30 ? `${formatBRL(valorFinal)} por mês = ${formatBRL(valorFinal / 30)} por dia. ` : 'A partir de R$ 30 por mês (R$ 1 por dia). '}Cancele quando quiser.
                          </p>
                        )}
                      </div>
                      {tipo === 'mensal' && (
                        <div>
                          <p className="mb-2 text-sm font-semibold text-navy-800">Como você quer doar todo mês?</p>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {[
                              ['cartao', CreditCard, 'Cartão de crédito', 'Cobrado sozinho todo mês'],
                              ['pix', QrCode, 'Pix todo mês', 'Lembramos você com o QR Code'],
                            ].map(([m, Ic, t, sub]) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setMetodo(m)}
                                aria-pressed={metodo === m}
                                className={`flex items-start gap-3 rounded-xl border-2 p-3 text-left transition-colors ${metodo === m ? 'border-cyan-500 bg-cyan-50 ring-2 ring-cyan-100' : 'border-navy-100 bg-white opacity-80 hover:border-navy-300 hover:opacity-100'}`}
                              >
                                <Ic className={`mt-0.5 h-5 w-5 shrink-0 ${metodo === m ? 'text-cyan-700' : 'text-navy-400'}`} />
                                <span>
                                  <span className="block text-sm font-bold text-navy-900">{t}</span>
                                  <span className="block text-xs text-navy-500">{sub}</span>
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <label className="block sm:col-span-2">
                          <span className="mb-1.5 block text-sm font-semibold text-navy-800">Seu nome</span>
                          <input required value={form.nome} onChange={set('nome')} autoComplete="name" className="w-full rounded-xl border border-navy-200 bg-paper px-4 py-2.5 outline-none focus:border-cyan-500 focus:bg-white" />
                        </label>
                        <label className="block">
                          <span className="mb-1.5 block text-sm font-semibold text-navy-800">E-mail</span>
                          <input required type="email" value={form.email} onChange={set('email')} autoComplete="email" className="w-full rounded-xl border border-navy-200 bg-paper px-4 py-2.5 outline-none focus:border-cyan-500 focus:bg-white" />
                        </label>
                        <label className="block">
                          <span className="mb-1.5 block text-sm font-semibold text-navy-800">WhatsApp {tipo === 'avulsa' && <span className="font-normal text-navy-400">(opcional)</span>}</span>
                          <input required={tipo === 'mensal'} inputMode="tel" value={form.telefone} onChange={set('telefone')} autoComplete="tel" placeholder="(91) 9…" className="w-full rounded-xl border border-navy-200 bg-paper px-4 py-2.5 outline-none focus:border-cyan-500 focus:bg-white" />
                        </label>
                      </div>
                      {erro && <p className="text-sm font-semibold text-red-600">{erro}</p>}
                      {online ? (
                        <button type="submit" className="btn-accent w-full">
                          Continuar · {formatBRL(valorFinal)}
                          {tipo === 'mensal' ? ' por mês' : ''}
                        </button>
                      ) : (
                        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
                          {ligado ? 'A doação online ainda está sendo ativada.' : 'A doação online (todo mês ou única) começa em janeiro.'} Enquanto isso, faça um Pix para{' '}
                          <strong className="break-all">{contaApham.pixChave}</strong>.
                        </p>
                      )}
                    </form>
                  )}

                  {etapa === 'pagamento' && (
                    <div className="mt-6">
                      <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-navy-50 px-4 py-3 text-sm">
                        <span>
                          <strong className="text-navy-900">{formatBRL(valorFinal)}</strong>
                          {tipo === 'mensal' ? (metodo === 'pix' ? ' por mês, por Pix' : ' por mês, no cartão de crédito') : ' · doação única'}
                        </span>
                        <button type="button" onClick={() => setEtapa('dados')} className="inline-flex items-center gap-1 font-semibold text-cyan-700 hover:underline">
                          <ArrowLeft className="h-4 w-4" />
                          Alterar
                        </button>
                      </div>
                      {tipo === 'mensal' && metodo === 'pix' ? (
                        pixMensal?.pix ? (
                          <PixQr
                            pix={pixMensal.pix}
                            valor={valorFinal}
                            consultar={() => acaoDoacao('status', { id: pixMensal.id, token: pixMensal.token })}
                            onAprovado={() => {
                              setResultado({ tipo: 'mensal', metodo: 'pix', ...pixMensal })
                              setEtapa('pronto')
                              contadorPadrinhos().then(setContador)
                            }}
                            onExpirado={() => {
                              setPixMensal(null)
                              setErro('O Pix expirou. Gere um novo código.')
                            }}
                          />
                        ) : (
                          <div className="rounded-2xl border border-navy-100 p-5">
                            <p className="text-sm text-navy-700">
                              Você paga o <strong>primeiro mês agora</strong> com Pix. Nos próximos meses, mandamos um lembrete perto do dia {new Date().getDate() > 28 ? 28 : new Date().getDate()} com o
                              link do QR Code.
                            </p>
                            {erro && <p className="mt-3 text-sm font-semibold text-red-600">{erro}</p>}
                            <button type="button" onClick={iniciarPixMensal} disabled={enviando} className="btn-accent mt-4 w-full disabled:opacity-60">
                              {enviando ? 'Gerando o Pix…' : `Gerar Pix de ${formatBRL(valorFinal)}`}
                            </button>
                          </div>
                        )
                      ) : tipo === 'mensal' ? (
                        <CartaoMensal valor={valorFinal} email={form.email} onToken={assinar} textoBotao="Apadrinhar" />
                      ) : (
                        <PagamentoOnline
                          pedido={pedidoAvulsa}
                          pagar={pagarAvulsa}
                          consultar={consultarAvulsa}
                          onAprovado={() => {
                            setResultado({ tipo: 'avulsa', ...avulsa })
                            setEtapa('pronto')
                          }}
                        />
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <aside className="space-y-5">
              <div className="rounded-2xl bg-navy-950 p-6 text-white">
                <ShieldCheck className="h-7 w-7 text-cyan-400" />
                <h3 className="mt-3 font-display text-lg font-bold">Por que apadrinhar?</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/75">
                  Desde 2009, a APHAM oferece treinos gratuitos de handebol para crianças e jovens de Breves. Com uma doação fixa todo mês, conseguimos planejar e comprar o que
                  falta para quem mais precisa.
                </p>
              </div>
              <PixDireto />
              <div className="rounded-2xl border border-navy-100 p-5">
                <h3 className="font-display font-bold text-navy-900">Perguntas frequentes</h3>
                <dl className="mt-3 space-y-3 text-sm">
                  {PERGUNTAS.map(([p, r]) => (
                    <div key={p}>
                      <dt className="font-semibold text-navy-800">{p}</dt>
                      <dd className="mt-0.5 text-ink/70">{r}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </aside>
          </div>
        </section>
      </main>

      <Footer />
      <BackToTop />
    </div>
  )
}
