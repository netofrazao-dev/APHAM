import { Link } from 'react-router-dom'
import { ArrowRight, BadgeCheck, Building2, FileText, Handshake, Mail, MessageCircle, Percent } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { site } from '../data/content'
import { linkWhatsApp } from '../lib/conteudo'
import Reveal from './Reveal'
import { ContaCaptacao, Passo, VoltarLei } from './incentivo/partes'

const APRESENTACAO = '/midia/documentos/apresentacao-escola-de-esportes.pdf#toolbar=0&navpanes=0'

const COMO_FUNCIONA = [
  { icone: Building2, titulo: 'Quem pode', texto: 'Empresas tributadas pelo Lucro Real.' },
  {
    icone: Percent,
    titulo: 'Quanto',
    texto: 'Até 2% do IRPJ devido em cada período de apuração. A contabilidade da empresa calcula o valor exato.',
  },
  {
    icone: Handshake,
    titulo: 'Doação ou patrocínio',
    texto: 'Na doação, a empresa apoia sem divulgação da marca. No patrocínio, associa a marca ao projeto, conforme as cotas da apresentação.',
  },
  {
    icone: BadgeCheck,
    titulo: 'Sem custo extra',
    texto: 'O valor é abatido do imposto que a empresa já pagaria e vai para a conta oficial do projeto, acompanhada pelo Ministério do Esporte.',
  },
]

// Subpágina "Doar como pessoa jurídica" da Lei de Incentivo (/incentivo/pessoa-juridica).
export default function DoacaoIncentivoPJ() {
  const { settings } = useStore()

  const mensagem = [
    'Olá! Represento uma empresa e quero apoiar a Escola de Esportes pela Lei de Incentivo ao Esporte (pessoa jurídica). Podem me enviar as informações?',
    '',
    'Empresa: ',
    'CNPJ: ',
    'Nome do contato: ',
  ].join('\n')
  const assunto = 'Empresa quer apoiar a Escola de Esportes — Lei de Incentivo ao Esporte'
  const email = `mailto:${site.email}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(mensagem)}`

  return (
    <section className="section-pad py-10 lg:py-14">
      <div className="container-x">
        <VoltarLei />
        <Reveal className="mx-auto mt-6 max-w-3xl text-center">
          <p className="text-ink/70">
            A Escola de Esportes — Aprendendo com Valores é aprovada pelo Ministério do Esporte e está em captação até 21/05/2028. A sua empresa
            pode financiar esporte, reforço escolar e educação cidadã para adolescentes de Breves com parte do Imposto de Renda que já pagaria.
          </p>
        </Reveal>

        <div className="mx-auto mt-10 grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start lg:gap-8">
          <Reveal>
            <div className="rounded-3xl border border-navy-100 bg-white p-5 shadow-lift sm:p-7">
              <h2 className="font-display text-xl font-extrabold text-navy-900">Como funciona</h2>
              <ul className="mt-5 space-y-5">
                {COMO_FUNCIONA.map(({ icone: Ic, titulo, texto }) => (
                  <li key={titulo} className="flex gap-3">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700">
                      <Ic className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="font-semibold text-navy-900">{titulo}</h3>
                      <p className="mt-0.5 text-sm text-ink/75">{texto}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <a href={APRESENTACAO} target="_blank" rel="noopener noreferrer" className="btn-primary mt-6 w-full sm:w-auto">
                <FileText className="h-4 w-4" />
                Ver a apresentação e as cotas
              </a>
            </div>
          </Reveal>

          <Reveal delay={0.06}>
            <div className="rounded-3xl border border-navy-100 bg-white p-5 shadow-lift sm:p-7">
              <h2 className="font-display text-xl font-extrabold text-navy-900">Como doar</h2>
              <ol className="mt-5 space-y-6">
                <Passo n={1} titulo="Fale com a APHAM">
                  <p>Enviamos a apresentação do projeto, as cotas de patrocínio e os dados para a contabilidade da sua empresa.</p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <a
                      href={linkWhatsApp(settings, mensagem)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn bg-[#25d366] px-5 py-2.5 text-navy-950 hover:bg-[#1ebe5b]"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Falar pelo WhatsApp
                    </a>
                    <a href={email} className="inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 hover:underline">
                      <Mail className="h-4 w-4" />
                      ou por e-mail
                    </a>
                  </div>
                </Passo>

                <Passo n={2} titulo="Deposite na Conta Captação">
                  <p>
                    Faça um depósito ou transferência da conta da empresa, identificando com o <strong className="text-navy-900">CNPJ</strong>.
                  </p>
                  <ContaCaptacao />
                </Passo>

                <Passo n={3} titulo="Receba o recibo">
                  <p>
                    Envie o comprovante para a APHAM. Emitimos o recibo, que a contabilidade usa para abater o valor do IRPJ devido no período.
                  </p>
                </Passo>
              </ol>
            </div>
          </Reveal>
        </div>

        <Reveal className="mx-auto mt-10 max-w-2xl text-center">
          <p className="font-display text-lg font-extrabold text-navy-900 sm:text-xl">
            Associe a sua empresa a um projeto que leva esporte e educação à juventude do Marajó.
          </p>
          <Link to="/incentivo" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 hover:underline">
            Conheça o projeto aprovado e o painel de doações
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Reveal>
      </div>
    </section>
  )
}
