import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileText, QrCode, Zap, CreditCard, MessageCircle, Heart, CheckCircle2 } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import BackToTop from '../components/BackToTop'
import Reveal from '../components/Reveal'
import AdesaoPadrinho, { MINIMO_PARCEIRO } from '../components/doacao/AdesaoPadrinho'
import AvisoTeste from '../components/doacao/AvisoTeste'
import ContagemRegressiva from '../components/doacao/ContagemRegressiva'
import { MP_PUBLIC_KEY } from '../lib/mercadopago'
import { dadosCampanha, inicioPadrao, dataLonga, valorPadrinho } from '../lib/doacao'
import { doacao as contaApham, site } from '../data/content'
import { formatBRL } from '../store/format'
import { useStore } from '../store/StoreContext'
import { foto, TELA_CHEIA } from '../lib/foto'

// /parceiros — programa "Parceiros do Projeto" (textos da APHAM): empresas que
// apoiam o Projeto com doações recorrentes para a merenda e os materiais
// esportivos. Valor mensal definido pela empresa (mínimo R$ 50), 11 doações de
// janeiro a novembro, meta de 30 empresas. As logos aparecem no rodapé do site.
// Diferente do padrinho (/apadrinhe): pessoa física, R$ 30 fixos, um Kit do Aluno Atleta.

const AJUDA = [
  ['🍎', 'Alimentação (merenda)', 'Lanche para os alunos atletas que participam das atividades do Projeto no contraturno escolar.'],
  ['🏐', 'Materiais esportivos', 'Bolas, cones e outros equipamentos de treino para as aulas.'],
]
const PORQUE = [
  <>
    Sua empresa apoia uma causa social com <strong className="text-navy-900">impacto real</strong> na comunidade do Marajó
  </>,
  <>
    Parceria com uma entidade séria, com <strong className="text-navy-900">CNPJ</strong> e reconhecida como de{' '}
    <strong className="text-navy-900">Utilidade Pública Estadual</strong>
  </>,
  <>Sua marca fica associada ao esporte, à educação e ao futuro de crianças e jovens</>,
]

function Titulo({ children, claro = false }) {
  return <h2 className={`font-display text-2xl font-extrabold tracking-tight sm:text-3xl ${claro ? 'text-white' : 'text-navy-900'}`}>{children}</h2>
}

export default function ParceirosPage() {
  const { settings, isAdmin } = useStore()
  const pausadas = settings?.doacoesPausadas === true
  const [dados, setDados] = useState(null)
  const [aberto, setAberto] = useState(false)

  useEffect(() => {
    document.title = 'Parceiros do Projeto · APHAM'
    dadosCampanha().then(setDados)
  }, [])

  const online = !pausadas && Boolean(MP_PUBLIC_KEY) && dados?.configurado !== false
  const inicio = dados?.campanha?.inicio || inicioPadrao(settings)
  const alvo = Date.parse(`${inicio}T00:00:00-03:00`)
  const [liberada, setLiberada] = useState(() => Date.now() >= alvo)
  useEffect(() => setLiberada(Date.now() >= alvo), [alvo])
  // Modo de teste: antes da data, o admin logado já consegue aderir (o servidor confere).
  const teste = online && !liberada && isAdmin
  const adesaoLiberada = online && (liberada || teste)
  const parceiros = dados?.parceiros || 0
  const meta = dados?.metaParceiros || 30
  const pct = Math.min(100, Math.round((parceiros / meta) * 100))
  const convite = `${site.whatsapp}?text=${encodeURIComponent('Olá! Minha empresa quer ser Parceira do Projeto da APHAM. Como funciona?')}`
  const irParaAdesao = () => document.getElementById('quero-ser-parceiro')?.scrollIntoView({ behavior: 'smooth' })

  return (
    <div className="min-h-screen bg-paper">
      <Navbar />

      {/* 🤝 Parceiros do Projeto */}
      <header className="relative overflow-hidden bg-navy-950 pb-16 pt-28 lg:pb-24 lg:pt-36">
        <img {...foto("/midia/eventos/campeoes-trofeu.jpg", TELA_CHEIA)} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-25" />
        <div className="absolute inset-0 bg-gradient-to-r from-navy-950 via-navy-950/85 to-navy-950/40" />
        <div className="section-pad container-x relative">
          <Reveal>
            <h1 className="max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
              🤝 Parceiros do <span className="text-cyan-300">Projeto</span>
            </h1>
            <p className="mt-5 max-w-2xl font-display text-xl font-bold text-white/90 sm:text-2xl">Sua empresa, doando apenas R$ 1,65 por dia, ajuda a formar atletas e cidadãos no Marajó.</p>
            {dados && (
              <div className="mt-7 max-w-md">
                <div className="flex justify-between text-sm font-semibold text-white">
                  <span>
                    {parceiros} de {meta} empresas parceiras
                  </span>
                  <span>{pct}%</span>
                </div>
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-gradient-to-r from-cyan-300 to-cyan-500" style={{ width: `${Math.max(pct, 2)}%` }} />
                </div>
              </div>
            )}
            {!liberada && (
              <div className="mt-8">
                <p className="mb-3 text-sm font-semibold uppercase tracking-[0.16em] text-cyan-200">As adesões começam em {dataLonga(inicio)}</p>
                <ContagemRegressiva alvo={alvo} onFim={() => setLiberada(true)} claro />
              </div>
            )}
            <div className="mt-8">
              <button type="button" onClick={irParaAdesao} className="btn bg-[#7cb342] text-white shadow-lift hover:bg-[#6ba233]">
                👉 Quero ser parceiro
              </button>
            </div>
          </Reveal>
        </div>
      </header>

      {teste && <AvisoTeste inicio={inicio} />}

      <main>
        <section className="section-pad py-14 lg:py-20">
          <Reveal className="container-x max-w-3xl">
            <p className="text-lg leading-relaxed text-ink/80">
              Desde 2009, a <strong className="text-navy-900">APHAM</strong> usa o esporte em Breves como ferramenta de educação e transformação social. O programa{' '}
              <strong className="text-navy-900">Parceiros do Projeto</strong> é para empresas que querem apoiar o Projeto com doações recorrentes, ajudando a manter as atividades
              durante todo o ano.
            </p>
            <p className="mt-4 rounded-2xl bg-white p-4 text-sm text-navy-600 ring-1 ring-navy-100">
              <Heart className="mr-1.5 inline h-4 w-4 text-amber-500" />
              É pessoa física? Você pode{' '}
              <Link to="/apadrinhe" className="font-semibold text-cyan-700 hover:underline">
                apadrinhar o Kit do Aluno Atleta
              </Link>{' '}
              com {formatBRL(dados?.campanha?.valor || valorPadrinho(settings))} por mês.
            </p>
          </Reveal>
        </section>

        {/* 🎯 O que a sua doação ajuda a manter */}
        <section className="section-pad border-t border-navy-100 bg-white py-14 lg:py-20">
          <div className="container-x max-w-4xl">
            <Reveal className="text-center">
              <Titulo>🎯 O que a sua doação ajuda a manter</Titulo>
            </Reveal>
            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {AJUDA.map(([e, t, d], i) => (
                <Reveal key={t} delay={0.05 * i}>
                  <div className="h-full rounded-2xl bg-paper p-6 ring-1 ring-navy-100">
                    <div className="text-5xl">{e}</div>
                    <p className="mt-3 font-display text-lg font-bold text-navy-900">{t}</p>
                    <p className="mt-1 text-ink/70">{d}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* 📋 Como funciona */}
        <section className="section-pad py-14 lg:py-20">
          <div className="container-x max-w-3xl">
            <Reveal>
              <Titulo>📋 Como funciona</Titulo>
              <dl className="mt-6 divide-y divide-navy-100 overflow-hidden rounded-2xl border border-navy-100 bg-white">
                {[
                  ['Duração do Projeto', 'Janeiro a dezembro'],
                  ['Doações recorrentes', '11 meses (janeiro a novembro)'],
                  ['Valor mensal', `Definido pela empresa parceira (a partir de ${formatBRL(MINIMO_PARCEIRO)})`],
                ].map(([k, v]) => (
                  <div key={k} className="grid grid-cols-1 gap-1 px-5 py-4 sm:grid-cols-2">
                    <dt className="font-semibold text-navy-900">{k}</dt>
                    <dd className="text-ink/80">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-6 rounded-2xl border-l-4 border-amber-400 bg-amber-50 p-5">
                <p className="leading-relaxed text-ink/80">
                  📅 Julho é mês de <strong>férias</strong>, sem atividades. A doação desse mês <strong>paga as atividades de dezembro</strong>.
                </p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 💳 Formas de contribuição */}
        <section className="section-pad border-t border-navy-100 bg-white py-14 lg:py-20">
          <div className="container-x max-w-4xl">
            <Reveal className="text-center">
              <Titulo>💳 Formas de contribuição</Titulo>
              <p className="mt-3 text-ink/75">
                Todas as doações vão para a <strong className="text-navy-900">conta oficial da APHAM para doações</strong>:
              </p>
            </Reveal>
            <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                [FileText, 'Boleto bancário ou Pix', 'mensal', QrCode],
                [Zap, 'Pix Automático', 'débito mensal', null, true],
                [CreditCard, 'Cartão de crédito', `valor total em até 10x sem juros`],
              ].map(([Ic, t, d, Ic2, breve]) => (
                <div key={t} className="flex items-start gap-3 rounded-2xl border border-navy-100 bg-paper p-4">
                  <span className="inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-cyan-100 px-2.5 text-cyan-700">
                    <Ic className="h-5 w-5" />
                    {Ic2 && <Ic2 className="h-5 w-5" />}
                  </span>
                  <p className="text-ink/80">
                    <strong className="text-navy-900">{t}</strong> ({d})
                    {breve && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase text-amber-800">em breve</span>}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 🌟 Por que ser um Parceiro do Projeto? */}
        <section className="section-pad py-14 lg:py-20">
          <div className="container-x max-w-3xl">
            <Reveal>
              <Titulo>🌟 Por que ser um Parceiro do Projeto?</Titulo>
              <ul className="mt-6 space-y-3">
                {PORQUE.map((t, i) => (
                  <li key={i} className="flex gap-3 rounded-2xl bg-white p-4 text-ink/80 ring-1 ring-navy-100">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>

        {/* 👉 QUERO SER PARCEIRO */}
        <section id="quero-ser-parceiro" className="section-pad scroll-mt-24 pb-14 lg:pb-20">
          <Reveal className="container-x">
            <div className="relative overflow-hidden rounded-[2rem] bg-navy-950 p-8 text-center shadow-lift sm:p-12">
              <div className="absolute inset-0 dot-grid opacity-15" />
              <div className="relative flex flex-col items-center">
                <Titulo claro>Sua empresa no time da APHAM</Titulo>
                <p className="mx-auto mt-3 max-w-xl text-white/75">
                  Escolha o valor mensal (a partir de {formatBRL(MINIMO_PARCEIRO)}) e a forma de pagamento. A logo da sua empresa aparece no rodapé do site, junto com os nossos
                  apoiadores.
                </p>
                {adesaoLiberada ? (
                  <button type="button" onClick={() => setAberto(true)} className="btn mt-7 bg-[#7cb342] px-8 py-4 text-base text-white shadow-lift hover:bg-[#6ba233]">
                    👉 QUERO SER PARCEIRO
                  </button>
                ) : (
                  <>
                    {!liberada && (
                      <div className="mt-7 flex flex-col items-center gap-3">
                        <p className="font-display font-bold text-white">As adesões abrem em {dataLonga(inicio)}</p>
                        <ContagemRegressiva alvo={alvo} onFim={() => setLiberada(true)} claro />
                      </div>
                    )}
                    <button type="button" disabled className="mt-6 cursor-not-allowed rounded-full bg-white/10 px-8 py-4 font-bold text-white/60 ring-1 ring-white/15">
                      🔒 QUERO SER PARCEIRO · {liberada ? 'em breve' : `abre em ${inicio.split('-').reverse().slice(0, 2).join('/')}`}
                    </button>
                    <a href={convite} target="_blank" rel="noopener noreferrer" className="btn mt-4 bg-[#25d366] text-white hover:bg-[#1ebe5b]">
                      <MessageCircle className="h-4 w-4" />
                      Quero conversar com a APHAM
                    </a>
                  </>
                )}
              </div>
            </div>
          </Reveal>
        </section>

        <section className="section-pad pb-12 text-center">
          <p className="font-display text-lg italic text-navy-800">“Nós Acreditamos... Com Fé, Esperança &amp; Amor!”</p>
          <p className="mt-2 font-display font-bold text-navy-900">APHAM – Associação de Praticantes de Handebol do Marajó</p>
          <p className="mt-1 text-sm text-navy-500">CNPJ {contaApham.cnpj}</p>
        </section>
      </main>

      {aberto && (
        <AdesaoPadrinho
          perfil="parceiro"
          campanha={dados?.campanha}
          teste={teste}
          onFechar={() => {
            setAberto(false)
            dadosCampanha().then(setDados)
          }}
          onConcluido={() => dadosCampanha().then(setDados)}
        />
      )}
      <Footer />
      <BackToTop />
    </div>
  )
}
