import { useState } from 'react'
import { Link } from 'react-router-dom'
import { TriangleAlert } from 'lucide-react'
import { formatBRL } from '../../store/format'
import { ANO_TABELAS, impostoPeloInforme, lerReais } from '../../lib/incentivo'
import { CampoReais, Dependentes, Linha } from './partes'

// "Tem o informe de rendimentos? Calcule por ele": com os números do quadro 3
// do informe (e os gastos dedutíveis), faz o ajuste anual da declaração
// completa e devolve o imposto devido e o retido na fonte.
export default function CalculoPeloInforme({ onUsar }) {
  const [v, setV] = useState({ rendimentos: '', inss: '', previdencia: '', pensao: '', retido: '', saude: '', educacao: '' })
  const [dependentes, setDependentes] = useState(0)
  const campo = (nome) => ({ valor: v[nome], onChange: (x) => setV((a) => ({ ...a, [nome]: x })) })

  const rend = lerReais(v.rendimentos)
  const r =
    rend > 0
      ? impostoPeloInforme({
          rendimentos: rend,
          inss: lerReais(v.inss),
          previdencia: lerReais(v.previdencia),
          pensao: lerReais(v.pensao),
          retido: lerReais(v.retido),
          dependentes,
          saude: lerReais(v.saude),
          educacao: lerReais(v.educacao),
        })
      : null
  const aMais = r ? r.devidoCompleta - r.devidoSimplificada : 0

  return (
    <div className="rounded-2xl bg-paper p-4 ring-1 ring-navy-100 sm:p-5">
      <p className="text-sm font-semibold text-navy-900">Calcule pelo informe de rendimentos</p>
      <p className="mt-1 text-xs text-ink/60">
        É o comprovante que a empresa ou o órgão pagador entrega todo ano. Use o quadro 3. Tem mais de um informe? Some os valores de cada linha.
      </p>

      <div className="mt-3 space-y-4">
        <CampoReais id="inf-rendimentos" rotulo="Total dos rendimentos" dica="Quadro 3, linha 1 (inclusive férias)." {...campo('rendimentos')} />
        <CampoReais id="inf-inss" rotulo="Contribuição previdenciária oficial (INSS)" dica="Quadro 3, linha 2." {...campo('inss')} />
        <CampoReais
          id="inf-previdencia"
          rotulo="Previdência complementar (opcional)"
          dica="Quadro 3, linha 3: PGBL, fundo de pensão, Funpresp. Conta até 12% dos rendimentos."
          {...campo('previdencia')}
        />
        <CampoReais id="inf-pensao" rotulo="Pensão alimentícia (opcional)" dica="Quadro 3, linha 4." {...campo('pensao')} />
        <CampoReais id="inf-retido" rotulo="Imposto retido na fonte" dica="Quadro 3, linha 5." {...campo('retido')} />
        <Dependentes id="inf-dep" valor={dependentes} onChange={setDependentes} />
        <CampoReais
          id="inf-saude"
          rotulo="Gastos com saúde no ano (opcional)"
          dica="Plano de saúde (o desconto em folha está no quadro 7 do informe), consultas, exames, dentista, terapias. Sem limite."
          {...campo('saude')}
        />
        <CampoReais
          id="inf-educacao"
          rotulo="Gastos com educação no ano (opcional)"
          dica="Escola, faculdade, curso técnico. Conta até R$ 3.561,50 por pessoa (você e cada dependente)."
          {...campo('educacao')}
        />
      </div>

      {r && (
        <div className="mt-4" aria-live="polite">
          <dl className="divide-y divide-navy-100 rounded-xl bg-white px-4 ring-1 ring-navy-100">
            <Linha rotulo="Deduções da declaração completa" valor={formatBRL(r.deducoes)} />
            <Linha rotulo="Imposto devido no ano (declaração completa)" valor={formatBRL(r.devidoCompleta)} forte />
            <Linha rotulo="Imposto retido na fonte" valor={formatBRL(r.retido)} />
            <div className="py-2">
              <dt className="text-sm font-semibold text-navy-900">Sem a doação, a declaração daria</dt>
              <dd className="mt-0.5 font-display text-lg font-extrabold text-navy-900">
                {Math.abs(r.saldo) < 0.005 ? 'nada a pagar nem a restituir' : r.saldo > 0 ? `${formatBRL(r.saldo)} a pagar` : `${formatBRL(-r.saldo)} de restituição`}
              </dd>
            </div>
          </dl>

          {r.devidoCompleta > 0 ? (
            <button type="button" onClick={() => onUsar(r.devidoCompleta, r.retido)} className="btn-accent mt-3 w-full px-5 py-2.5">
              Usar esses valores na conta
            </button>
          ) : (
            <p className="mt-3 rounded-xl bg-white p-3 text-sm text-navy-900 ring-1 ring-navy-100">
              Com esses números você fica <strong>isento</strong> em {ANO_TABELAS}: não há imposto para abater. Você ainda pode apoiar com uma{' '}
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
                  <strong>completa</strong>, que para você daria {formatBRL(r.devidoCompleta)}.
                </span>
              ) : (
                <span>
                  Na declaração <strong>simplificada</strong> o seu imposto seria {formatBRL(r.devidoSimplificada)}. A doação só é abatida na{' '}
                  <strong>completa</strong>, que para você sai {formatBRL(aMais)} mais cara. Doando pela completa, o projeto recebe a doação inteira e o
                  custo para você é só essa diferença.
                </span>
              )}
            </p>
          )}
        </div>
      )}

      <p className="mt-3 text-xs text-ink/55">
        Estimativa com as tabelas de {ANO_TABELAS} (já com a isenção para quem ganha até R$ 5 mil por mês). Quem tem aluguel, trabalho autônomo ou
        outras rendas fora do informe: use o valor da sua declaração.
      </p>
    </div>
  )
}
