import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Minus, Plus, TriangleAlert } from 'lucide-react'
import { formatBRL } from '../../store/format'
import { ANO_TABELAS, impostoPeloSalario, lerReais } from '../../lib/incentivo'
import { CampoReais } from './partes'

// Simulador oficial da Receita (mostra o imposto do mês a partir do salário).
export const SIMULADOR_RECEITA = 'https://www27.receita.fazenda.gov.br/simulador-irpf/'

function Linha({ rotulo, valor, forte }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className={forte ? 'text-sm font-semibold text-navy-900' : 'text-sm text-ink/70'}>{rotulo}</dt>
      <dd className={`shrink-0 whitespace-nowrap ${forte ? 'font-display text-lg font-extrabold text-navy-900' : 'font-semibold text-navy-900'}`}>
        {valor}
      </dd>
    </div>
  )
}

// "Não sabe o imposto devido? Calcule pelo salário": estima o imposto de quem
// tem carteira assinada e devolve o imposto devido no ano (declaração completa)
// e o descontado no contracheque nos 12 meses (o retido na fonte).
export default function CalculoPeloSalario({ onUsar }) {
  const [salario, setSalario] = useState('')
  const [dependentes, setDependentes] = useState(0)
  const [outras, setOutras] = useState('')

  const s = lerReais(salario)
  const r = s > 0 ? impostoPeloSalario({ salario: s, dependentes, outras: lerReais(outras) }) : null
  const aMais = r ? r.devidoCompleta - r.devidoSimplificada : 0

  return (
    <div className="rounded-2xl bg-paper p-4 ring-1 ring-navy-100 sm:p-5">
      <p className="text-sm font-semibold text-navy-900">Calcule pelo salário (carteira assinada)</p>

      <div className="mt-3 space-y-4">
        <CampoReais id="pf-salario" rotulo="Salário bruto por mês" valor={salario} onChange={setSalario} />

        <div>
          <p className="text-sm font-semibold text-navy-900" id="pf-dep-rotulo">
            Dependentes
          </p>
          <div className="mt-1.5 inline-flex items-center gap-1 rounded-xl bg-white p-1 ring-1 ring-navy-200" role="group" aria-labelledby="pf-dep-rotulo">
            <button
              type="button"
              onClick={() => setDependentes((d) => Math.max(0, d - 1))}
              disabled={dependentes === 0}
              aria-label="Menos um dependente"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-navy-800 hover:bg-navy-50 disabled:opacity-30"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-8 text-center font-display text-lg font-extrabold text-navy-900" aria-live="polite">
              {dependentes}
            </span>
            <button
              type="button"
              onClick={() => setDependentes((d) => Math.min(20, d + 1))}
              aria-label="Mais um dependente"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-navy-800 hover:bg-navy-50"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        <CampoReais
          id="pf-deducoes"
          rotulo="Outras deduções no ano (opcional)"
          dica="Gastos com saúde, educação e previdência privada (PGBL) que você vai declarar."
          valor={outras}
          onChange={setOutras}
        />
      </div>

      {r && (
        <div className="mt-4" aria-live="polite">
          <dl className="divide-y divide-navy-100 rounded-xl bg-white px-4 ring-1 ring-navy-100">
            <Linha rotulo="INSS por mês" valor={formatBRL(r.inss)} />
            <Linha rotulo="Imposto descontado por mês" valor={formatBRL(r.retidoMes)} />
            <Linha rotulo="Imposto descontado no ano (12 salários)" valor={formatBRL(r.retidoMes * 12)} />
            <Linha rotulo="Imposto devido no ano (declaração completa)" valor={formatBRL(r.devidoCompleta)} forte />
          </dl>

          {r.devidoCompleta > 0 ? (
            <button type="button" onClick={() => onUsar(r.devidoCompleta, r.retidoMes * 12)} className="btn-accent mt-3 w-full px-5 py-2.5">
              Usar {formatBRL(r.devidoCompleta)} na conta
            </button>
          ) : (
            <p className="mt-3 rounded-xl bg-white p-3 text-sm text-navy-900 ring-1 ring-navy-100">
              Com esse salário você fica <strong>isento</strong> em {ANO_TABELAS}: não há imposto para abater. Você ainda pode apoiar com uma{' '}
              <Link to="/doe" className="font-semibold text-cyan-700 hover:underline">
                doação comum ou apadrinhando o Kit do Aluno Atleta
              </Link>
              .
            </p>
          )}

          {r.devidoCompleta > 0 && aMais >= 1 && (
            <p className="mt-3 flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-navy-900 ring-1 ring-amber-200">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              {r.devidoSimplificada === 0 ? (
                <span>
                  Na declaração <strong>simplificada</strong> você fica <strong>isento</strong> em {ANO_TABELAS}. A doação só é abatida na{' '}
                  <strong>completa</strong>, que para você daria {formatBRL(r.devidoCompleta)}. Sem gastos com saúde, educação ou previdência privada, a
                  simplificada é melhor — e você ainda pode apoiar com uma{' '}
                  <Link to="/doe" className="font-semibold text-cyan-700 hover:underline">
                    doação comum
                  </Link>
                  .
                </span>
              ) : (
                <span>
                  Na declaração <strong>simplificada</strong> o seu imposto seria {formatBRL(r.devidoSimplificada)}. A doação só é abatida na{' '}
                  <strong>completa</strong>, que para você sai {formatBRL(aMais)} mais cara. Se tiver gastos com saúde, educação ou previdência
                  privada, coloque acima: com eles a completa pode compensar.
                </span>
              )}
            </p>
          )}
        </div>
      )}

      <p className="mt-3 text-xs text-ink/55">
        Estimativa com as tabelas de {ANO_TABELAS} (já com a isenção para quem ganha até R$ 5 mil), 12 salários e sem o 13º, que tem imposto
        separado. Aposentados, autônomos e quem tem outras rendas: use o valor da sua declaração.
      </p>
      <a
        href={SIMULADOR_RECEITA}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 hover:underline"
      >
        Simulador do imposto da Receita Federal
        <ExternalLink className="h-4 w-4" />
      </a>
    </div>
  )
}
