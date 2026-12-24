import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart, CheckCircle2, Gift, ArrowLeft, Building2, ArrowRight } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import BackToTop from '../components/BackToTop'
import Reveal from '../components/Reveal'
import PagamentoOnline from '../components/store/PagamentoOnline'
import ContagemRegressiva from '../components/doacao/ContagemRegressiva'
import PixDireto from '../components/doacao/PixDireto'
import { MP_PUBLIC_KEY } from '../lib/mercadopago'
import { acaoDoacao, dadosCampanha, inicioPadrao, dataLonga, cpfMascara, kitsInteiros, valorPadrinho, valorPorDia } from '../lib/doacao'
import { doacao as contaApham } from '../data/content'
import { formatBRL } from '../store/format'
import { useStore } from '../store/StoreContext'
import { foto, TELA_CHEIA } from '../lib/foto'

// /doe — porta de entrada das doações (botão "Apoie o nosso projeto"):
// campanha "Apadrinhe o Kit do Aluno Atleta!" com a contagem até o início das adesões e
// dois caminhos: Padrinho ou Madrinha (pessoa física → /apadrinhe, com a lista de
// meta e toda a explicação) e Parceiros do Projeto (empresas → /parceiros).
// Abaixo, a doação única de qualquer valor e a chave Pix (sempre liberadas).

const novaChave = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`)

// Doação única (qualquer valor a partir de R$ 10), por Pix ou cartão.
function DoacaoUnica() {
  const [valor, setValor] = useState(50)
  const [outro, setOutro] = useState('')
  const [form, setForm] = useState({ nome: '', email: '', cpf: '' })
  const [etapa, setEtapa] = useState('dados')
  const [erro, setErro] = useState('')
  const ref = useRef(null)
  const chave = useRef(novaChave())
  const valorFinal = outro ? Number(String(outro).replace(',', '.')) || 0 : valor
  const pedido = useMemo(() => ({ id: 'doacao', total: valorFinal, cliente: { email: form.email } }), [valorFinal, form.email])
  if (etapa === 'pronto')
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
        <p className="mt-2 font-display text-lg font-bold text-navy-900">Obrigado pela sua doação! 💛</p>
        <p className="mt-1 text-sm text-ink/75">
          Enviamos o recibo em PDF para <strong className="text-navy-900">{form.email}</strong>.
        </p>
        {ref.current?.id && ref.current?.token && (
          <Link to={`/doe/minha-doacao?id=${encodeURIComponent(ref.current.id)}&t=${ref.current.token}`} className="mt-3 inline-block text-sm font-semibold text-cyan-700 hover:underline">
            Ver a doação e baixar o recibo
          </Link>
        )}
        <p className="mt-4 border-t border-emerald-200 pt-4 text-sm text-ink/75">
          Quer ir além?{' '}
          <Link to="/apadrinhe" className="font-semibold text-amber-700 hover:underline">
            Apadrinhe o Kit do Aluno Atleta
          </Link>
        </p>
      </div>
    )
  if (etapa === 'pagamento')
    return (
      <div>
        <button type="button" onClick={() => setEtapa('dados')} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-cyan-700 hover:underline">
          <ArrowLeft className="h-4 w-4" />
          {formatBRL(valorFinal)} · alterar
        </button>
        <PagamentoOnline
          pedido={pedido}
          // Doação única: cartão só à vista (o servidor cobra em 1x).
          metodos={{ creditCard: 'all', debitCard: 'all', bankTransfer: ['pix'], maxInstallments: 1 }}
          pagar={async (formData, tipoCartao) => {
            const r = await acaoDoacao('avulsa', { ...form, valor: valorFinal, formData, tipoCartao, chave: chave.current })
            ref.current = { id: r.id, token: r.token }
            return r
          }}
          consultar={() => acaoDoacao('status', ref.current)}
          onAprovado={() => setEtapa('pronto')}
        />
      </div>
    )
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (valorFinal < 10) return setErro('O valor mínimo é R$ 10,00.')
        if (form.cpf && form.cpf.replace(/\D/g, '').length !== 11) return setErro('Confira o CPF (ou deixe em branco).')
        setErro('')
        chave.current = novaChave()
        setEtapa('pagamento')
      }}
      className="space-y-4"
    >
      <div className="grid grid-cols-4 gap-2">
        {[20, 50, 100].map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => {
              setValor(v)
              setOutro('')
              setErro('')
            }}
            className={`rounded-xl border-2 py-2.5 font-display text-lg font-extrabold ${!outro && valor === v ? 'border-cyan-500 bg-cyan-50 text-cyan-800' : 'border-navy-100 bg-white text-navy-800'}`}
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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <input required value={form.nome} onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} placeholder="Seu nome" autoComplete="name" className="rounded-xl border border-navy-200 bg-paper px-4 py-2.5 outline-none focus:border-cyan-500" />
        <input required type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="Seu e-mail" autoComplete="email" className="rounded-xl border border-navy-200 bg-paper px-4 py-2.5 outline-none focus:border-cyan-500" />
        <input
          inputMode="numeric"
          value={form.cpf}
          onChange={(e) => setForm((f) => ({ ...f, cpf: cpfMascara(e.target.value) }))}
          placeholder="CPF (opcional, sai no recibo)"
          aria-label="CPF (opcional, sai no recibo)"
          className="rounded-xl border border-navy-200 bg-paper px-4 py-2.5 outline-none focus:border-cyan-500 sm:col-span-2"
        />
      </div>
      <p className="-mt-1 text-xs text-navy-500">Você recebe o recibo da doação em PDF no seu e-mail.</p>
      {erro && <p className="text-sm font-semibold text-red-600">{erro}</p>}
      <button type="submit" className="btn-primary w-full">
        Doar {formatBRL(valorFinal)} (Pix ou cartão)
      </button>
    </form>
  )
}

export default function DoePage() {
  const { settings } = useStore()
  const pausadas = settings?.doacoesPausadas === true
  const [dados, setDados] = useState(null)
  useEffect(() => {
    dadosCampanha().then(setDados)
  }, [])

  // online: pagamento online pronto (Mercado Pago + banco) e sem pausa.
  const online = !pausadas && Boolean(MP_PUBLIC_KEY) && dados?.configurado !== false
  const inicio = dados?.campanha?.inicio || inicioPadrao(settings)
  const alvo = Date.parse(`${inicio}T00:00:00-03:00`)
  const [aberta, setAberta] = useState(() => Date.now() >= alvo)
  useEffect(() => setAberta(Date.now() >= alvo), [alvo])
  const valor = dados?.campanha?.valor || valorPadrinho(settings)

  return (
    <div className="min-h-screen bg-paper">
      <Navbar />

      {/* Seja um colaborador da APHAM! 💛 */}
      <header className="relative overflow-hidden bg-navy-950 pb-16 pt-28 lg:pb-24 lg:pt-36">
        <img {...foto("/midia/eventos/campeoes-trofeu.jpg", TELA_CHEIA)} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-30" />
        <div className="absolute inset-0 bg-gradient-to-r from-navy-950 via-navy-950/85 to-navy-950/40" />
        <div className="section-pad container-x relative">
          <Reveal>
            <h1 className="max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
              Seja um colaborador <span className="text-amber-300">da APHAM!</span> 💛
            </h1>
            <p className="mt-5 max-w-2xl font-display text-xl font-bold text-white/90 sm:text-2xl">
              {valorPorDia(valor) < 1.65 ? `Doando de ${formatBRL(valorPorDia(valor))} até R$ 1,65 por dia` : `Doando a partir de ${formatBRL(valorPorDia(valor))} por dia`}, você muda a trajetória de uma criança ou de
              um jovem do Marajó.
            </p>
            {aberta && online && kitsInteiros(dados?.kits) > 0 && (
              <p className="mt-6 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/15">
                💛 {kitsInteiros(dados.kits)} {kitsInteiros(dados.kits) === 1 ? 'kit já tem padrinho' : 'kits já têm padrinho'}
              </p>
            )}
            {!aberta && (
              <div className="mt-8">
                <p className="mb-3 text-sm font-semibold uppercase tracking-[0.16em] text-amber-200">As adesões começam em {dataLonga(inicio)}</p>
                <ContagemRegressiva alvo={alvo} onFim={() => setAberta(true)} claro />
              </div>
            )}
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/apadrinhe" className="btn-accent">
                👉 Quero ser padrinho
              </Link>
              <Link to="/parceiros" className="btn bg-[#7cb342] text-navy-950 shadow-lift hover:bg-[#6ba233]">
                👉 Quero ser parceiro
              </Link>
            </div>
          </Reveal>
        </div>
      </header>

      <main>
        {/* Duas formas de ajudar: padrinho (pessoa física) ou parceiro (empresa). */}
        <section className="section-pad -mt-8 relative z-10">
          <div className="container-x grid max-w-5xl grid-cols-1 gap-4 md:grid-cols-2">
            <Link to="/apadrinhe" className="group flex h-full flex-col rounded-3xl bg-white p-6 shadow-lift ring-2 ring-amber-300">
              <span className="text-xs font-bold uppercase tracking-wide text-amber-700">Para você · pessoa física</span>
              <span className="mt-2 font-display text-2xl font-extrabold text-navy-900">💛 Padrinho ou Madrinha</span>
              <span className="mt-2 flex-1 text-ink/75">
                Apadrinhe o Kit do Aluno Atleta (tênis, meias, mochila e cadernos) com <strong className="text-navy-900">{formatBRL(valor)} por mês</strong>.
              </span>
              <span className="mt-4 inline-flex items-center gap-1.5 font-semibold text-amber-700">
                <Heart className="h-4 w-4" />
                Conhecer a campanha <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
            <Link to="/parceiros" className="group flex h-full flex-col rounded-3xl bg-white p-6 shadow-lift ring-1 ring-navy-100">
              <span className="text-xs font-bold uppercase tracking-wide text-cyan-700">Para a sua empresa</span>
              <span className="mt-2 font-display text-2xl font-extrabold text-navy-900">🤝 Parceiros do Projeto</span>
              <span className="mt-2 flex-1 text-ink/75">
                Sua empresa ajuda a manter a <strong className="text-navy-900">merenda</strong> e os <strong className="text-navy-900">materiais esportivos</strong> do Projeto, com o
                valor mensal que escolher, e a logo aparece no site.
              </span>
              <span className="mt-4 inline-flex items-center gap-1.5 font-semibold text-cyan-700">
                <Building2 className="h-4 w-4" />
                Conhecer o programa <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          </div>
        </section>

        {/* Doação única */}
        <section className="section-pad border-t border-navy-100 bg-white py-14 lg:py-20">
          <div className="container-x grid max-w-5xl grid-cols-1 gap-8 lg:grid-cols-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-xl font-bold text-navy-900">
                <Gift className="h-5 w-5 text-cyan-700" />
                Prefere fazer uma doação única?
              </h2>
              <p className="mt-2 text-sm text-ink/70">Qualquer valor ajuda a manter os treinos, os projetos e as ações sociais da APHAM.</p>
              <div className="mt-5">{online ? <DoacaoUnica /> : <p className="text-sm text-navy-500">A doação online abre em breve. Use o Pix ao lado.</p>}</div>
            </div>
            <PixDireto />
          </div>
        </section>

        <section className="section-pad py-12 text-center">
          <p className="font-display text-lg italic text-navy-800">“Nós Acreditamos... Com Fé, Esperança &amp; Amor!”</p>
          <p className="mt-2 font-display font-bold text-navy-900">APHAM – Associação de Praticantes de Handebol do Marajó</p>
          <p className="mt-1 text-sm text-navy-500">CNPJ {contaApham.cnpj} · Entidade de Utilidade Pública Estadual</p>
        </section>
      </main>

      <Footer />
      <BackToTop />
    </div>
  )
}
