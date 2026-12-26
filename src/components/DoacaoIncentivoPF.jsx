import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Calculator, CalendarClock, ExternalLink, FileText, Mail, MessageCircle, TriangleAlert, Wallet } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { formatBRL } from '../store/format'
import { site } from '../data/content'
import { linkWhatsApp } from '../lib/conteudo'
import { calcularIncentivo, campoReais, lerReais, prazoIncentivo } from '../lib/incentivo'
import Reveal from './Reveal'
import { CampoReais, ContaCaptacao, Passo, VoltarLei } from './incentivo/partes'
import CalculoPeloSalario from './incentivo/CalculoPeloSalario'
import CalculoPeloInforme from './incentivo/CalculoPeloInforme'

const RECEITA =
  'https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/cidadania-fiscal/destinacao-irpf/projetos-esportivos'

// O exemplo do texto da campanha: imposto devido de R$ 5.000, doação de R$ 300,
// R$ 800 a pagar → passa a pagar R$ 500.
const EXEMPLO = { devido: '5.000,00', retido: '', outras: '', doacao: '300,00', saldo: '800,00', tipoSaldo: 'pagar' }
const VAZIO = { devido: '', retido: '', outras: '', doacao: '', saldo: '', tipoSaldo: 'pagar' }

// Resultado da declaração sem a doação, pelo imposto devido menos o já retido na
// fonte: sobra imposto a pagar ou volta restituição. Sem um dos dois, fica vazio.
function saldoCalculado({ devido, retido }) {
  const d = lerReais(devido)
  const r = lerReais(retido)
  if (d == null || r == null) return { saldo: '' }
  const dif = Math.round((d - r) * 100) / 100
  return { saldo: campoReais(Math.abs(dif)), tipoSaldo: dif > 0 ? 'pagar' : 'restituir' }
}

// Resultado da declaração em palavras: "R$ 500,00 a pagar", "R$ 1.100,00 de restituição".
function saldoEmTexto(v) {
  if (Math.abs(v) < 0.005) return 'nada a pagar nem a restituir'
  return v > 0 ? `${formatBRL(v)} a pagar` : `${formatBRL(-v)} de restituição`
}

export default function DoacaoIncentivoPF() {
  const { settings } = useStore()
  const [f, setF] = useState(EXEMPLO)
  const [exemplo, setExemplo] = useState(true)
  const [doacaoTocada, setDoacaoTocada] = useState(false)
  // A pessoa digitou o resultado da declaração: ele deixa de ser calculado.
  const [saldoTocado, setSaldoTocado] = useState(false)
  // Ajuda para achar o imposto: null, 'informe' ou 'salario'.
  const [ajuda, setAjuda] = useState(null)
  const prazo = useMemo(() => prazoIncentivo(), [])

  const devido = lerReais(f.devido)
  const saldoBase = lerReais(f.saldo)
  const c = calcularIncentivo({
    devido,
    outras: lerReais(f.outras),
    doacao: lerReais(f.doacao),
    saldo: saldoBase == null ? null : f.tipoSaldo === 'pagar' ? saldoBase : -saldoBase,
  })

  const atualizar = (mudancas, { refazerSaldo = false } = {}) => {
    const campos = Object.keys(mudancas)
    const mexeu = (...c) => c.some((x) => campos.includes(x))
    // Trocar entre "a pagar" e "restituição" no exemplo continua sendo o exemplo.
    const saiDoExemplo = exemplo && !(campos.length === 1 && campos[0] === 'tipoSaldo')
    if (saiDoExemplo) setExemplo(false)

    let tocado = refazerSaldo ? false : saldoTocado
    if (mexeu('saldo')) tocado = String(mudancas.saldo).trim() !== ''
    else if (mexeu('tipoSaldo') && !exemplo && lerReais(f.saldo) != null) tocado = true
    setSaldoTocado(tocado)

    setF((atual) => {
      const novo = { ...atual, ...mudancas }
      // Os R$ 800 do exemplo não ficam na conta de quem digita os próprios números.
      if (saiDoExemplo && !mexeu('saldo')) novo.saldo = ''
      // Enquanto a pessoa não digitou o valor da doação, ele acompanha o limite.
      if (mexeu('devido', 'outras') && !doacaoTocada) {
        const r = calcularIncentivo({ devido: lerReais(novo.devido), outras: lerReais(novo.outras) })
        novo.doacao = r.limite > 0 ? campoReais(r.limite) : ''
      }
      // Enquanto a pessoa não digitou o resultado, ele sai do devido menos o retido.
      if (mexeu('devido', 'retido') && !tocado) Object.assign(novo, saldoCalculado(novo))
      return novo
    })
    if (mexeu('doacao')) setDoacaoTocada(true)
  }
  const mudar = (campo) => (valor) => atualizar({ [campo]: valor })

  const limpar = () => {
    setF(VAZIO)
    setExemplo(false)
    setDoacaoTocada(false)
    setSaldoTocado(false)
  }
  const verExemplo = () => {
    setF(EXEMPLO)
    setExemplo(true)
    setDoacaoTocada(false)
    setSaldoTocado(false)
  }
  const saldoAutomatico = !saldoTocado && lerReais(f.devido) != null && lerReais(f.retido) != null

  // Mensagem do comprovante: leva o valor só quando a pessoa usou os próprios números.
  const valorMsg = !exemplo && c.valor > 0 ? formatBRL(c.valor) : ''
  const mensagem = [
    'Olá! Fiz uma doação pela Lei de Incentivo ao Esporte para o projeto Escola de Esportes (Conta Captação no Banco do Brasil) e quero receber o recibo.',
    '',
    `Valor: ${valorMsg}`,
    'Data do depósito: ',
    'Nome completo: ',
    'CPF: ',
    '',
    'Segue o comprovante.',
  ].join('\n')
  const assunto = 'Comprovante de doação — Lei de Incentivo ao Esporte'
  const email = `mailto:${site.email}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(mensagem)}`

  const prazoTexto =
    prazo.faltam === 0 ? 'Hoje é o último dia' : prazo.faltam === 1 ? 'Falta 1 dia' : `Faltam ${prazo.faltam} dias`

  return (
    <section className="section-pad py-10 lg:py-14">
      <div className="container-x">
        <VoltarLei />
        <Reveal className="mx-auto mt-6 max-w-3xl text-center">
          <p className="text-ink/70">
            A Escola de Esportes — Aprendendo com Valores une handebol, reforço escolar e educação cidadã para adolescentes de Breves. Quem faz a
            declaração <strong className="text-navy-900">completa</strong> pode destinar até <strong className="text-navy-900">7% do imposto devido</strong>{' '}
            ao projeto, sem gastar nada a mais: você deposita agora e o valor volta na declaração, como imposto a menos ou restituição a mais.
          </p>
          <p className="mt-5 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl bg-amber-50 px-4 py-2 text-sm text-navy-900 ring-1 ring-amber-200">
            <CalendarClock className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Doações até <strong>31/12/{prazo.ano}</strong> entram na declaração de <strong>{prazo.declaracao}</strong>
            </span>
            {prazo.faltam <= 45 && <strong className="text-amber-700">· {prazoTexto}</strong>}
          </p>
        </Reveal>

        <div className="mx-auto mt-10 grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start lg:gap-8">
          {/* Calculadora */}
          <Reveal>
            <div className="rounded-3xl border border-navy-100 bg-white p-5 shadow-lift sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-display text-xl font-extrabold text-navy-900">
                  <Calculator className="h-5 w-5 text-cyan-600" />
                  Quanto posso doar?
                </h2>
                {exemplo ? (
                  <button type="button" onClick={limpar} className="rounded-full bg-cyan-100 px-3 py-1 text-xs font-bold text-cyan-800 hover:bg-cyan-200">
                    Exemplo · usar meus números
                  </button>
                ) : (
                  <button type="button" onClick={verExemplo} className="text-xs font-semibold text-cyan-700 hover:underline">
                    Ver o exemplo
                  </button>
                )}
              </div>
              <p className="mt-1 text-sm text-ink/60">Faça a conta com os seus números. Nada do que você digita sai do seu aparelho.</p>

              <div className="mt-5 space-y-4">
                <div>
                  <CampoReais
                    id="pf-devido"
                    rotulo="Imposto devido no ano"
                    dica={'Está no resumo da declaração, na linha "Imposto devido". Use a do ano passado como referência.'}
                    valor={f.devido}
                    onChange={mudar('devido')}
                  />
                  <div className="mt-2 flex flex-col items-start gap-1.5">
                    {[
                      ['informe', FileText, 'Tem o informe de rendimentos? Calcule por ele', 'Fechar o cálculo pelo informe'],
                      ['salario', Wallet, 'Não sabe? Calcule pelo salário bruto', 'Fechar o cálculo pelo salário'],
                    ].map(([id, Icone, abrir, fechar]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setAjuda((a) => (a === id ? null : id))}
                        aria-expanded={ajuda === id}
                        aria-controls={`pf-ajuda-${id}`}
                        className="inline-flex items-center gap-1.5 text-left text-sm font-semibold text-cyan-700 hover:underline"
                      >
                        <Icone className="h-4 w-4 shrink-0" />
                        {ajuda === id ? fechar : abrir}
                      </button>
                    ))}
                  </div>
                  {ajuda && (
                    <div id={`pf-ajuda-${ajuda}`} className="mt-3">
                      {(() => {
                        const usar = (devidoAno, retidoAno) => {
                          atualizar({ devido: campoReais(devidoAno), retido: campoReais(retidoAno) }, { refazerSaldo: true })
                          setAjuda(null)
                          document.getElementById('pf-devido')?.focus({ preventScroll: true })
                          document.getElementById('pf-devido')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                        }
                        return ajuda === 'informe' ? <CalculoPeloInforme onUsar={usar} /> : <CalculoPeloSalario onUsar={usar} />
                      })()}
                    </div>
                  )}
                </div>

                <CampoReais
                  id="pf-retido"
                  rotulo={
                    <>
                      Imposto retido na fonte no ano <span className="font-normal text-ink/60">(opcional)</span>
                    </>
                  }
                  dica={'Está no informe de rendimentos, na linha "Imposto sobre a renda retido na fonte" (tem mais de um? some os valores). Com ele, a conta mostra a sua restituição ou o imposto a pagar.'}
                  valor={f.retido}
                  onChange={mudar('retido')}
                />

                <details className="group rounded-xl">
                  <summary className="cursor-pointer list-none text-sm font-semibold text-cyan-700 hover:underline [&::-webkit-details-marker]:hidden">
                    <span className="group-open:hidden">+ Já doou para outros incentivos este ano?</span>
                    <span className="hidden group-open:inline">Outros incentivos este ano</span>
                  </summary>
                  <div className="mt-2">
                    <CampoReais
                      id="pf-outras"
                      rotulo="Outras doações incentivadas"
                      dica="Lei Rouanet, Fundos da Criança e do Adolescente, Fundos do Idoso… Elas dividem o mesmo limite de 7%."
                      valor={f.outras}
                      onChange={mudar('outras')}
                    />
                  </div>
                </details>
              </div>

              <div className="mt-5 rounded-2xl bg-navy-950 p-5 text-white" aria-live="polite">
                <p className="text-xs font-semibold uppercase tracking-wide text-cyan-300">Você pode doar até</p>
                <p className="mt-1 font-display text-3xl font-extrabold text-cyan-300 sm:text-4xl">{formatBRL(c.limite)}</p>
                <p className="mt-1 text-sm text-white/65">
                  {devido == null
                    ? 'Informe o imposto devido para calcular.'
                    : devido === 0
                      ? 'Sem imposto devido, não há valor para abater.'
                      : c.limite === 0
                      ? 'O limite de 7% já foi usado com outros incentivos.'
                      : `7% de ${formatBRL(devido)}${c.teto !== c.limite ? `, menos ${formatBRL(c.teto - c.limite)} de outros incentivos` : ''}`}
                </p>
              </div>

              <div className="mt-5 space-y-4">
                <CampoReais id="pf-doacao" rotulo="Quanto você vai doar" valor={f.doacao} onChange={mudar('doacao')} />
                {c.excedente > 0 && c.limite > 0 && (
                  <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-navy-900 ring-1 ring-amber-200">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      Acima do seu limite: só {formatBRL(c.abatido)} são abatidos do imposto. Os outros {formatBRL(c.excedente)} viram doação sem desconto.
                    </span>
                  </p>
                )}

                <div>
                  <p className="text-sm font-semibold text-navy-900" id="pf-saldo-rotulo">
                    Sem a doação, a sua declaração daria <span className="font-normal text-ink/60">(opcional)</span>
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-2" role="group" aria-labelledby="pf-saldo-rotulo">
                    {[
                      ['pagar', 'Imposto a pagar'],
                      ['restituir', 'Restituição'],
                    ].map(([id, rotulo]) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={f.tipoSaldo === id}
                        onClick={() => mudar('tipoSaldo')(id)}
                        className={`rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
                          f.tipoSaldo === id ? 'bg-navy-800 text-white' : 'bg-white text-navy-700 ring-1 ring-navy-200 hover:bg-navy-50'
                        }`}
                      >
                        {rotulo}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2">
                    <CampoReais
                      id="pf-saldo"
                      rotulo={f.tipoSaldo === 'pagar' ? 'Valor a pagar' : 'Valor a restituir'}
                      dica={saldoAutomatico ? 'Calculado pelo imposto devido menos o retido na fonte. Se a sua declaração deu outro valor, é só trocar.' : undefined}
                      valor={f.saldo}
                      onChange={mudar('saldo')}
                    />
                  </div>
                </div>
              </div>

              {c.abatido > 0 && (
                <div className="mt-5 rounded-2xl bg-paper p-4 ring-1 ring-navy-100" aria-live="polite">
                  {c.resultado == null ? (
                    <>
                      <p className="text-sm text-navy-900">
                        Doando {formatBRL(c.abatido)}, você paga <strong>{formatBRL(c.abatido)} a menos</strong> de imposto ou recebe{' '}
                        <strong>{formatBRL(c.abatido)} a mais</strong> de restituição.
                      </p>
                      {lerReais(f.retido) == null && (
                        <div className="mt-3 border-t border-navy-100 pt-3 text-sm text-ink/75">
                          <p>
                            Para ver <strong className="text-navy-900">quanto fica a sua restituição ou o imposto a pagar</strong>, informe também o imposto
                            retido na fonte: é ele que diz se sobra imposto ou se volta dinheiro.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              const campo = document.getElementById('pf-retido')
                              campo?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                              campo?.focus({ preventScroll: true })
                            }}
                            className="mt-2 inline-flex items-center gap-1.5 font-semibold text-cyan-700 hover:underline"
                          >
                            Informar o imposto retido na fonte
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-navy-500">Sem doar</dt>
                        <dd className="mt-1 font-semibold text-navy-900">{saldoEmTexto(c.resultado + c.abatido)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Doando {formatBRL(c.abatido)}</dt>
                        <dd className="mt-1 font-display text-base font-extrabold text-emerald-700">{saldoEmTexto(c.resultado)}</dd>
                      </div>
                    </dl>
                  )}
                </div>
              )}

              <p className="mt-4 text-xs text-ink/55">
                É uma estimativa. O limite exato é calculado pelo programa da Receita na declaração. O cálculo é sobre o imposto devido, não sobre o
                saldo a pagar nem sobre a restituição.
              </p>
            </div>
          </Reveal>

          {/* Como doar */}
          <Reveal delay={0.06}>
            <div className="rounded-3xl border border-navy-100 bg-white p-5 shadow-lift sm:p-7">
              <h2 className="font-display text-xl font-extrabold text-navy-900">Como doar</h2>
              <ol className="mt-5 space-y-6">
                <Passo n={1} titulo={`Deposite até 31/12/${prazo.ano}`}>
                  <p>
                    Faça um depósito ou transferência para a <strong className="text-navy-900">Conta Captação</strong> do projeto, identificando com o seu{' '}
                    <strong className="text-navy-900">CPF</strong>.
                  </p>
                  <ContaCaptacao />
                  {prazo.ultimoMes && (
                    <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-navy-900 ring-1 ring-amber-200">
                      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>
                        Não deixe para o dia 31: nesse dia os bancos não abrem ao público e a transferência pode ficar para janeiro, fora do prazo.
                      </span>
                    </p>
                  )}
                </Passo>

                <Passo n={2} titulo="Envie o comprovante">
                  <p>Mande o comprovante para a APHAM e receba o recibo da doação.</p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <a
                      href={linkWhatsApp(settings, mensagem)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn bg-[#25d366] px-5 py-2.5 text-white hover:bg-[#1ebe5b]"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Enviar pelo WhatsApp
                    </a>
                    <a href={email} className="inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 hover:underline">
                      <Mail className="h-4 w-4" />
                      ou por e-mail
                    </a>
                  </div>
                </Passo>

                <Passo n={3} titulo={`Declare em ${prazo.declaracao}`}>
                  <p>
                    Na sua próxima declaração, informe a doação na ficha <strong className="text-navy-900">Doações Efetuadas</strong>, código{' '}
                    <strong className="text-navy-900">43 – Incentivo ao Desporto</strong>, com o CNPJ da APHAM e o valor do recibo.
                  </p>
                </Passo>
              </ol>

              <a
                href={RECEITA}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 hover:underline"
              >
                Saiba mais no site da Receita Federal
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          </Reveal>
        </div>

        <Reveal className="mx-auto mt-10 max-w-2xl text-center">
          <p className="font-display text-lg font-extrabold text-navy-900 sm:text-xl">
            Doe pelo Imposto de Renda e ajude mais jovens a estudar, treinar e crescer no Marajó.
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
