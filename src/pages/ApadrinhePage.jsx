import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart, QrCode, FileText, CreditCard, Zap, Building2, ArrowRight } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import BackToTop from '../components/BackToTop'
import Reveal from '../components/Reveal'
import AdesaoPadrinho from '../components/doacao/AdesaoPadrinho'
import AvisoTeste from '../components/doacao/AvisoTeste'
import AvatarAluno from '../components/doacao/AvatarAluno'
import ContagemRegressiva from '../components/doacao/ContagemRegressiva'
import PixDireto from '../components/doacao/PixDireto'
import { MP_PUBLIC_KEY } from '../lib/mercadopago'
import { carregarAlunos, dadosCampanha, inicioPadrao, dataLonga } from '../lib/doacao'
import { doacao as contaApham } from '../data/content'
import { formatBRL } from '../store/format'
import { useStore } from '../store/StoreContext'

// /apadrinhe — campanha "Apadrinhe um Aluno Atleta!" (textos da APHAM): R$ 30,00
// por mês, 11 doações (janeiro a novembro) para um projeto de 12 meses, Kit do
// Aluno Atleta. O padrinho escolhe um aluno da lista e faz a adesão (Pix ou boleto
// mensal, ou cartão em até 10x). Entrada pela página /doe (cartão "Padrinho ou
// Madrinha"); empresas vão para /parceiros.
// Antes da data de início (padrão 4 de janeiro) a lista aparece com a contagem
// regressiva e a adesão fica travada; o Pix e a doação única continuam liberados.

const KIT = [
  ['👟', '1 tênis', 'adequado à prática esportiva'],
  ['🧦', '2 pares de meias', 'soquete'],
  ['🎒', '1 mochila', 'personalizada do Projeto'],
  ['📚', '2 cadernos', 'de 12 matérias'],
]
const PASSOS = [
  ['Acesse', 'a lista de alunos atletas cadastrados aqui no site da APHAM.'],
  ['Escolha', 'o aluno atleta que você deseja apadrinhar.'],
  ['Faça a sua adesão', 'e escolha a forma de contribuição que for melhor para você.'],
]

function Titulo({ children, claro = false }) {
  return <h2 className={`font-display text-2xl font-extrabold tracking-tight sm:text-3xl ${claro ? 'text-white' : 'text-navy-900'}`}>{children}</h2>
}

export default function ApadrinhePage() {
  const { settings, isAdmin } = useStore()
  const pausadas = settings?.doacoesPausadas === true
  const [dados, setDados] = useState(null)
  const [alunos, setAlunos] = useState(null)
  const [escolhido, setEscolhido] = useState(null)

  const recarregar = () => {
    dadosCampanha().then(setDados)
    carregarAlunos().then(setAlunos)
  }
  useEffect(() => {
    document.title = 'Apadrinhe um Aluno Atleta · APHAM'
    recarregar()
  }, [])

  // online: pagamento online pronto (Mercado Pago + banco) e sem pausa.
  const online = !pausadas && Boolean(MP_PUBLIC_KEY) && dados?.configurado !== false
  const inicio = dados?.campanha?.inicio || inicioPadrao(settings)
  const alvo = Date.parse(`${inicio}T00:00:00-03:00`)
  const [aberta, setAberta] = useState(() => Date.now() >= alvo)
  useEffect(() => setAberta(Date.now() >= alvo), [alvo])
  // Modo de teste: antes da data, o admin logado já consegue aderir (o servidor confere).
  const teste = online && !aberta && isAdmin
  const adesaoLiberada = online && (aberta || teste)
  const valor = dados?.campanha?.valor || 30
  const total = valor * 11
  const apadrinhados = new Set(dados?.apadrinhados || [])
  const lista = (alunos || []).map((a) => ({ ...a, apadrinhado: apadrinhados.has(a.id) })).sort((a, b) => Number(a.apadrinhado) - Number(b.apadrinhado))
  const livres = lista.filter((a) => !a.apadrinhado).length
  // Meta da campanha (Apadrinhamento no painel), igual à barra de /parceiros.
  const padrinhos = dados?.padrinhos || 0
  const meta = dados?.meta || 120
  const pct = Math.min(100, Math.round((padrinhos / meta) * 100))
  const irParaAlunos = () => document.getElementById('alunos')?.scrollIntoView({ behavior: 'smooth' })

  return (
    <div className="min-h-screen bg-paper">
      <Navbar />

      {/* 💛 Apadrinhe um Aluno Atleta! */}
      <header className="relative overflow-hidden bg-navy-950 pb-16 pt-28 lg:pb-24 lg:pt-36">
        <img src="/midia/eventos/campeoes-trofeu.jpg" alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-30" />
        <div className="absolute inset-0 bg-gradient-to-r from-navy-950 via-navy-950/85 to-navy-950/40" />
        <div className="section-pad container-x relative">
          <Reveal>
            <h1 className="max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
              💛 Apadrinhe um <span className="text-amber-300">Aluno Atleta!</span>
            </h1>
            <p className="mt-5 max-w-2xl font-display text-xl font-bold text-white/90 sm:text-2xl">
              Doando R$ 1,00 por dia, você se torna padrinho ou madrinha de um dos nossos alunos atletas em 2027.
            </p>
            {dados && (
              <div className="mt-7 max-w-md">
                <div className="flex justify-between text-sm font-semibold text-white">
                  <span>
                    {padrinhos} de {meta} alunos atletas com padrinho
                  </span>
                  <span>{pct}%</span>
                </div>
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500" style={{ width: `${Math.max(pct, 2)}%` }} />
                </div>
              </div>
            )}
            {!aberta && (
              <div className="mt-8">
                <p className="mb-3 text-sm font-semibold uppercase tracking-[0.16em] text-amber-200">As adesões começam em {dataLonga(inicio)}</p>
                <ContagemRegressiva alvo={alvo} onFim={() => setAberta(true)} claro />
              </div>
            )}
            <div className="mt-8">
              <button type="button" onClick={irParaAlunos} className="btn-accent">
                👉 Escolher meu aluno atleta
              </button>
            </div>
          </Reveal>
        </div>
      </header>

      {teste && <AvisoTeste inicio={inicio} />}

      <main>
        {/* Por que apadrinhar? */}
        <section className="section-pad py-14 lg:py-20">
          <Reveal className="container-x max-w-3xl">
            <Titulo>Por que apadrinhar?</Titulo>
            <p className="mt-4 text-lg leading-relaxed text-ink/80">
              A APHAM (Associação de Praticantes de Handebol do Marajó) atua desde 2009 em Breves e acredita no esporte como ferramenta de educação e cidadania. Muitos dos nossos
              alunos atletas não têm o material básico para treinar e estudar.
            </p>
            <p className="mt-4 text-lg leading-relaxed text-ink/80">
              Ao se tornar <strong className="text-navy-900">Padrinho ou Madrinha</strong>, você garante que um aluno atleta tenha o que precisa para se desenvolver{' '}
              <strong className="text-navy-900">dentro da quadra e na sala de aula</strong>.
            </p>
          </Reveal>
        </section>

        {/* 📋 Como funciona a campanha */}
        <section className="section-pad border-t border-navy-100 bg-white py-14 lg:py-20">
          <div className="container-x max-w-3xl">
            <Reveal>
              <Titulo>📋 Como funciona a campanha</Titulo>
              <dl className="mt-6 divide-y divide-navy-100 overflow-hidden rounded-2xl border border-navy-100">
                {[
                  ['Contribuição mensal', `${formatBRL(valor)} (valor fixo)`],
                  ['Duração do Projeto', 'Janeiro a dezembro (12 meses)'],
                  ['Período das doações', 'Janeiro a novembro (11 meses)'],
                  ['Valor total por padrinho', formatBRL(total)],
                ].map(([k, v]) => (
                  <div key={k} className="grid grid-cols-1 gap-1 px-5 py-4 sm:grid-cols-2">
                    <dt className="font-semibold text-navy-900">{k}</dt>
                    <dd className="text-ink/80">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-6 rounded-2xl border-l-4 border-amber-400 bg-amber-50 p-5">
                <p className="font-display font-bold text-navy-900">📅 Por que 11 doações para 12 meses de projeto?</p>
                <p className="mt-2 leading-relaxed text-ink/80">
                  Julho é mês de <strong>férias</strong>, e o Projeto não tem atividades. Mesmo assim, a contribuição de julho é mantida e <strong>paga as atividades de dezembro</strong>.
                  Assim, o aluno atleta tem acompanhamento até o fim do ano e o padrinho encerra as doações em novembro.
                </p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 🎒 Para onde vai o seu dinheiro? */}
        <section className="section-pad py-14 lg:py-20">
          <div className="container-x">
            <Reveal className="mx-auto max-w-2xl text-center">
              <Titulo>🎒 Para onde vai o seu dinheiro?</Titulo>
              <p className="mt-3 text-ink/75">
                Todo o valor arrecadado vai para a compra do <strong className="text-navy-900">Kit do Aluno Atleta</strong>, que contém:
              </p>
            </Reveal>
            <div className="mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {KIT.map(([e, t, d], i) => (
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

        {/* ✅ Como se tornar padrinho em 3 passos */}
        <section className="section-pad border-t border-navy-100 bg-white py-14 lg:py-20">
          <div className="container-x">
            <Reveal className="text-center">
              <Titulo>✅ Como se tornar padrinho em 3 passos</Titulo>
            </Reveal>
            <ol className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
              {PASSOS.map(([t, d], i) => (
                <Reveal key={t} delay={0.05 * i}>
                  <li className="flex h-full gap-4 rounded-2xl border border-navy-100 bg-paper p-5">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cyan-500 font-display text-lg font-extrabold text-white">{i + 1}</span>
                    <p className="text-ink/80">
                      <strong className="text-navy-900">{t}</strong> {d}
                    </p>
                  </li>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* Lista de alunos atletas */}
        <section id="alunos" className="section-pad scroll-mt-24 py-14 lg:py-20">
          <div className="container-x">
            <Reveal className="mx-auto max-w-2xl text-center">
              <Titulo>Escolha o seu aluno atleta</Titulo>
              {alunos && lista.length > 0 && (
                <p className="mt-3 text-ink/70">
                  {livres > 0 ? `${livres} ${livres === 1 ? 'aluno atleta está' : 'alunos atletas estão'} esperando um padrinho ou madrinha.` : 'Todos os alunos atletas já têm padrinho. Obrigado! 💛'}
                </p>
              )}
            </Reveal>
            {!aberta && (
              <div className="mx-auto mt-8 flex max-w-2xl flex-col items-center gap-4 rounded-3xl bg-navy-950 p-6 text-center">
                <p className="font-display text-lg font-bold text-white">O apadrinhamento abre em {dataLonga(inicio)}. Já vá escolhendo o seu aluno atleta! 💛</p>
                <ContagemRegressiva alvo={alvo} onFim={() => setAberta(true)} claro />
                <p className="text-sm text-white/70">Enquanto isso, você pode ajudar com um Pix: {contaApham.pixChave}</p>
              </div>
            )}
            {alunos === null ? (
              <p className="mt-8 text-center text-navy-500">Carregando os alunos atletas…</p>
            ) : lista.length === 0 ? (
              <div className="mx-auto mt-8 max-w-xl space-y-4 text-center">
                <p className="rounded-2xl bg-white p-6 text-navy-600 ring-1 ring-navy-100">Os alunos atletas da campanha aparecem aqui em breve.</p>
                {aberta && <PixDireto />}
              </div>
            ) : (
              <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {lista.map((a) => (
                  <div key={a.id} className={`flex flex-col rounded-2xl bg-white p-5 shadow-soft ring-1 ring-navy-100 ${a.apadrinhado ? 'opacity-70' : ''}`}>
                    <div className="flex items-center gap-4">
                      <AvatarAluno aluno={a} />
                      <div className="min-w-0">
                        <p className="font-display text-xl font-extrabold text-navy-900">{a.nome}</p>
                        <p className="text-sm text-navy-500">{[a.idade && `${a.idade} anos`, a.categoria].filter(Boolean).join(' · ')}</p>
                      </div>
                    </div>
                    {a.sobre && <p className="mt-3 flex-1 text-sm leading-relaxed text-ink/75">{a.sobre}</p>}
                    {a.apadrinhado ? (
                      <p className="mt-4 rounded-xl bg-amber-50 py-2.5 text-center text-sm font-bold text-amber-800">Já tem padrinho 💛</p>
                    ) : adesaoLiberada ? (
                      <button type="button" onClick={() => setEscolhido(a)} className="btn-accent mt-4 w-full">
                        <Heart className="h-4 w-4" />
                        Apadrinhar {String(a.nome).split(' ')[0]}
                      </button>
                    ) : (
                      <button type="button" disabled className="mt-4 w-full cursor-not-allowed rounded-full bg-navy-100 py-3 text-sm font-bold text-navy-500" title="As adesões ainda não começaram">
                        🔒 {aberta ? 'Em breve' : `Abre em ${inicio.split('-').reverse().slice(0, 2).join('/')}`}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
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
            <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                [FileText, 'Boleto bancário', 'mensal'],
                [QrCode, 'Pix', 'mensal'],
                [Zap, 'Pix Automático', 'débito mensal automático, sem precisar lembrar', true],
                [CreditCard, 'Cartão de crédito', 'valor total parcelado em até 10x sem juros'],
              ].map(([Ic, t, d, breve]) => (
                <div key={t} className="flex items-start gap-3 rounded-2xl border border-navy-100 bg-paper p-4">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-100 text-cyan-700">
                    <Ic className="h-5 w-5" />
                  </span>
                  <p className="text-ink/80">
                    <strong className="text-navy-900">{t}</strong>: {d}
                    {breve && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase text-amber-800">em breve</span>}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 🤝 Juntos, fazemos a diferença! */}
        <section className="section-pad py-14 lg:py-20">
          <Reveal className="container-x">
            <div className="relative overflow-hidden rounded-[2rem] bg-navy-950 p-8 text-center shadow-lift sm:p-12">
              <div className="absolute inset-0 dot-grid opacity-15" />
              <div className="relative">
                <Titulo claro>🤝 Juntos, fazemos a diferença!</Titulo>
                <p className="mx-auto mt-4 max-w-2xl text-lg text-white/80">
                  Com R$ 1,00 por dia, você ajuda a dar dignidade, disciplina e oportunidade a quem sonha com um futuro melhor por meio do esporte e da educação.
                </p>
              </div>
            </div>
          </Reveal>
        </section>

        {/* Empresa ou doação única: outros caminhos. */}
        <section className="section-pad border-t border-navy-100 bg-white py-10">
          <div className="container-x grid max-w-4xl grid-cols-1 gap-3 sm:grid-cols-2">
            <Link to="/parceiros" className="group flex items-center gap-3 rounded-2xl border border-navy-100 bg-paper p-4 hover:shadow-soft">
              <Building2 className="h-8 w-8 shrink-0 text-[#7cb342]" />
              <span className="flex-1 text-sm text-navy-700">
                <strong className="block text-navy-900">Tem uma empresa?</strong>Seja um Parceiro do Projeto
              </span>
              <ArrowRight className="h-4 w-4 text-navy-400 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link to="/doe" className="group flex items-center gap-3 rounded-2xl border border-navy-100 bg-paper p-4 hover:shadow-soft">
              <Heart className="h-8 w-8 shrink-0 text-amber-500" />
              <span className="flex-1 text-sm text-navy-700">
                <strong className="block text-navy-900">Prefere doar uma vez?</strong>Doação única de qualquer valor ou Pix
              </span>
              <ArrowRight className="h-4 w-4 text-navy-400 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </section>

        <section className="section-pad py-12 text-center">
          <p className="font-display text-lg italic text-navy-800">“Nós Acreditamos... Com Fé, Esperança &amp; Amor!”</p>
          <p className="mt-2 font-display font-bold text-navy-900">APHAM – Associação de Praticantes de Handebol do Marajó</p>
          <p className="mt-1 text-sm text-navy-500">CNPJ {contaApham.cnpj} · Entidade de Utilidade Pública Estadual</p>
        </section>
      </main>

      {escolhido && (
        <AdesaoPadrinho
          aluno={escolhido}
          campanha={dados?.campanha}
          teste={teste}
          onFechar={() => {
            setEscolhido(null)
            recarregar()
          }}
          onConcluido={() => dadosCampanha().then(setDados)}
        />
      )}
      <Footer />
      <BackToTop />
    </div>
  )
}
