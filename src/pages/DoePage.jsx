import { useEffect, useMemo, useRef, useState } from 'react'
import { Heart, CheckCircle2, Copy, Check, QrCode, FileText, CreditCard, Zap, Gift, ArrowLeft, Building2, MessageCircle } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import BackToTop from '../components/BackToTop'
import Reveal from '../components/Reveal'
import PagamentoOnline from '../components/store/PagamentoOnline'
import AdesaoPadrinho from '../components/doacao/AdesaoPadrinho'
import AvatarAluno from '../components/doacao/AvatarAluno'
import ContagemRegressiva from '../components/doacao/ContagemRegressiva'
import { MP_PUBLIC_KEY } from '../lib/mercadopago'
import { acaoDoacao, carregarAlunos, dadosCampanha } from '../lib/doacao'
import { doacao as contaApham, site } from '../data/content'
import { formatBRL } from '../store/format'
import { useStore } from '../store/StoreContext'

// /doe — campanha "Apadrinhe um Aluno Atleta!" (textos da APHAM): R$ 30,00 por
// mês, 11 doações (janeiro a novembro) para um projeto de 12 meses, Kit do Aluno
// Atleta. O padrinho escolhe um aluno da lista e faz a adesão (Pix ou boleto
// mensal, ou cartão em até 10x). Abaixo, a doação única de qualquer valor.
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
const novaChave = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`)

function Titulo({ children, claro = false }) {
  return <h2 className={`font-display text-2xl font-extrabold tracking-tight sm:text-3xl ${claro ? 'text-white' : 'text-navy-900'}`}>{children}</h2>
}

// Link da empresa: aceita site completo ou @instagram.
const linkEmpresa = (l) => {
  const v = String(l || '').trim()
  if (!v) return ''
  if (/^https?:\/\//i.test(v)) return v
  if (v.startsWith('@')) return `https://instagram.com/${v.slice(1)}`
  return `https://${v}`
}

// 🏢 Empresas que apoiam a campanha (Admin → Apadrinhamento) + convite.
function EmpresasApoiadoras({ lista, whatsapp }) {
  const convite = encodeURIComponent('Olá! Minha empresa quer apoiar a campanha Apadrinhe um Aluno Atleta da APHAM. Como funciona?')
  return (
    <section className="section-pad border-t border-navy-100 bg-white py-14 lg:py-20">
      <div className="container-x">
        <Reveal className="mx-auto max-w-2xl text-center">
          <Titulo>🏢 Empresas que apoiam a campanha</Titulo>
          <p className="mt-3 text-ink/75">{lista.length ? 'Obrigado a quem acredita no esporte e na educação do Marajó.' : 'Sua empresa pode ser a primeira a apoiar os alunos atletas do Marajó.'}</p>
        </Reveal>
        {lista.length > 0 && (
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            {lista.map((e, i) => {
              const href = linkEmpresa(e.link)
              const Tag = href ? 'a' : 'div'
              return (
                <Reveal key={`${e.nome}-${i}`} delay={0.04 * i} className="w-[calc(50%-0.5rem)] sm:w-56">
                  <Tag
                    {...(href ? { href, target: '_blank', rel: 'noopener noreferrer' } : {})}
                    className={`flex h-full flex-col items-center rounded-2xl border border-navy-100 bg-paper p-4 text-center ${href ? 'transition-shadow hover:shadow-lift' : ''}`}
                  >
                    <span className="flex h-24 w-full items-center justify-center rounded-xl bg-white p-3">
                      {e.logo ? (
                        <img src={e.logo} alt={`Logo ${e.nome}`} loading="lazy" className="max-h-full max-w-full object-contain" />
                      ) : (
                        <Building2 className="h-10 w-10 text-navy-300" />
                      )}
                    </span>
                    <span className="mt-3 font-display text-sm font-bold text-navy-900">{e.nome}</span>
                    {e.apoio && <span className="mt-0.5 text-xs text-navy-500">{e.apoio}</span>}
                  </Tag>
                </Reveal>
              )
            })}
          </div>
        )}
        <div className="mx-auto mt-10 flex max-w-2xl flex-col items-center gap-3 rounded-2xl bg-navy-50 p-6 text-center sm:flex-row sm:text-left">
          <Building2 className="h-10 w-10 shrink-0 text-cyan-600" />
          <p className="flex-1 text-sm text-navy-700">
            <strong className="text-navy-900">Sua empresa quer apoiar?</strong> Apadrinhe alunos atletas, contribua com os kits e tenha a sua marca aqui.
          </p>
          <a href={`${whatsapp}?text=${convite}`} target="_blank" rel="noopener noreferrer" className="btn bg-[#25d366] text-white hover:bg-[#1ebe5b]">
            <MessageCircle className="h-4 w-4" />
            Falar com a APHAM
          </a>
        </div>
      </div>
    </section>
  )
}

function PixDireto() {
  const [copiado, setCopiado] = useState(false)
  return (
    <div className="rounded-2xl border border-navy-100 bg-white p-5 text-sm text-navy-700">
      <p className="font-semibold text-navy-900">Pix da APHAM ({contaApham.pixTipo.toLowerCase()})</p>
      <p className="mt-1 break-all font-mono text-base font-bold text-navy-900">{contaApham.pixChave}</p>
      <p className="mt-1 text-xs text-navy-500">Conta oficial da APHAM para doações ({contaApham.instituicao}). Confira o nome APHAM antes de confirmar.</p>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(contaApham.pixChave)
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

// Doação única (qualquer valor a partir de R$ 10), por Pix ou cartão.
function DoacaoUnica() {
  const [valor, setValor] = useState(50)
  const [outro, setOutro] = useState('')
  const [form, setForm] = useState({ nome: '', email: '' })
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
      </div>
      {erro && <p className="text-sm font-semibold text-red-600">{erro}</p>}
      <button type="submit" className="btn-primary w-full">
        Doar {formatBRL(valorFinal)} (Pix ou cartão)
      </button>
    </form>
  )
}

// Início das adesões: o do servidor, o das Configurações ou 4 de janeiro (Belém).
function inicioPadrao(settings) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(settings?.campanhaInicio || ''))) return settings.campanhaInicio
  const d = new Date()
  return `${d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear()}-01-04`
}
const dataLonga = (iso) => {
  const [a, m, d] = iso.split('-').map(Number)
  return `${d} de ${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][m - 1]} de ${a}`
}

export default function DoePage() {
  const { settings } = useStore()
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
  const adesaoLiberada = online && aberta
  const valor = dados?.campanha?.valor || 30
  const total = valor * 11
  const apadrinhados = new Set(dados?.apadrinhados || [])
  const lista = (alunos || []).map((a) => ({ ...a, apadrinhado: apadrinhados.has(a.id) })).sort((a, b) => Number(a.apadrinhado) - Number(b.apadrinhado))
  const livres = lista.filter((a) => !a.apadrinhado).length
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
              Com apenas {formatBRL(valor)} por mês, você muda a trajetória de uma criança ou de um jovem do Marajó.
            </p>
            {aberta && online && dados && (
              <p className="mt-6 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/15">
                💛 {dados.padrinhos} {dados.padrinhos === 1 ? 'aluno atleta já tem padrinho' : 'alunos atletas já têm padrinho'}
              </p>
            )}
            {!aberta && (
              <div className="mt-8">
                <p className="mb-3 text-sm font-semibold uppercase tracking-[0.16em] text-amber-200">As adesões começam em {dataLonga(inicio)}</p>
                <ContagemRegressiva alvo={alvo} onFim={() => setAberta(true)} claro />
              </div>
            )}
            <div className="mt-8">
              <button type="button" onClick={irParaAlunos} className="btn-accent">
                👉 Quero ser padrinho
              </button>
            </div>
          </Reveal>
        </div>
      </header>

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
                [QrCode, 'PIX', 'mensal'],
                [Zap, 'PIX Automático', 'débito mensal automático, sem precisar lembrar', true],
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
                <button type="button" onClick={irParaAlunos} className="btn-accent mt-7">
                  👉 QUERO SER PADRINHO
                </button>
              </div>
            </div>
          </Reveal>
        </section>

        <EmpresasApoiadoras lista={settings?.apoiadoresCampanha || []} whatsapp={site.whatsapp} />

        {/* Doação única */}
        <section className="section-pad border-t border-navy-100 bg-white py-14 lg:py-20">
          <div className="container-x grid max-w-5xl grid-cols-1 gap-8 lg:grid-cols-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-xl font-bold text-navy-900">
                <Gift className="h-5 w-5 text-cyan-600" />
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

      {escolhido && (
        <AdesaoPadrinho
          aluno={escolhido}
          campanha={dados?.campanha}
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
