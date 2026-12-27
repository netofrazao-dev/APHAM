import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, Copy, Minus, Plus } from 'lucide-react'
import { contaCaptacao } from '../../data/folders'
import { campoReais, lerReais } from '../../lib/incentivo'

// Peças das subpáginas da Lei de Incentivo (pessoa física e pessoa jurídica).

const inputCls =
  'w-full rounded-xl border border-navy-200 bg-white py-2.5 pl-11 pr-4 font-semibold text-navy-900 outline-none focus:border-cyan-500'

export function CampoReais({ id, rotulo, dica, valor, onChange }) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold text-navy-900">
        {rotulo}
      </label>
      <div className="relative mt-1.5">
        <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-sm font-semibold text-navy-400">R$</span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => {
            const n = lerReais(valor)
            if (n != null) onChange(campoReais(n))
          }}
          placeholder="0,00"
          className={inputCls}
          aria-describedby={dica ? `${id}-dica` : undefined}
        />
      </div>
      {dica && (
        <p id={`${id}-dica`} className="mt-1.5 text-xs text-ink/60">
          {dica}
        </p>
      )}
    </div>
  )
}

export function Copiar({ texto, rotulo }) {
  const [ok, setOk] = useState(false)
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto)
      setOk(true)
      setTimeout(() => setOk(false), 1600)
    } catch {
      /* sem permissão: ignora */
    }
  }
  return (
    <button
      type="button"
      onClick={copiar}
      aria-label={`Copiar ${rotulo}`}
      className="inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-navy-50 px-2.5 text-xs font-semibold text-navy-800 transition-colors hover:bg-navy-100"
    >
      {ok ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
      {/* Em tela estreita fica só o ícone, para o CNPJ caber na mesma linha. */}
      <span className="hidden min-[420px]:inline">{ok ? 'Copiado' : 'Copiar'}</span>
    </button>
  )
}

export function LinhaConta({ rotulo, valor, copiar }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">{rotulo}</p>
        <p className="select-all whitespace-nowrap font-display text-base font-extrabold text-navy-900 sm:text-lg">{valor}</p>
      </div>
      {copiar && <Copiar texto={copiar} rotulo={rotulo.toLowerCase()} />}
    </div>
  )
}

export function Passo({ n, titulo, children }) {
  return (
    // No celular o conteúdo ocupa a largura toda (sem recuo); a partir do sm fica alinhado ao título.
    <li className="grid grid-cols-[auto_1fr] items-center gap-x-3 sm:gap-x-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-800 font-display text-sm font-extrabold text-white">
        {n}
      </span>
      <h3 className="font-display text-lg font-extrabold leading-snug text-navy-900">{titulo}</h3>
      <div className="col-span-2 mt-2 min-w-0 space-y-3 text-sm text-ink/75 sm:col-span-1 sm:col-start-2">{children}</div>
    </li>
  )
}

// Dados da Conta Captação do projeto, com botão de copiar.
export function ContaCaptacao() {
  return (
    <div className="divide-y divide-navy-100 rounded-2xl bg-paper px-4 ring-1 ring-navy-100">
      <LinhaConta rotulo="Banco" valor={`${contaCaptacao.banco} (${contaCaptacao.codigoBanco})`} />
      <LinhaConta rotulo="Agência" valor={contaCaptacao.agencia} copiar={contaCaptacao.agencia} />
      <LinhaConta rotulo="Conta Captação" valor={contaCaptacao.conta} copiar={contaCaptacao.conta} />
      <LinhaConta rotulo="CNPJ da APHAM" valor={contaCaptacao.cnpj} copiar={contaCaptacao.cnpj.replace(/\D/g, '')} />
      <p className="py-2.5 text-xs text-navy-600">Titular: {contaCaptacao.titular}</p>
    </div>
  )
}

export function VoltarLei() {
  return (
    <Link to="/incentivo" className="inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 hover:underline">
      <ArrowLeft className="h-4 w-4" />
      Voltar para a Lei de Incentivo
    </Link>
  )
}

// Linha de um resumo de valores (cálculo pelo salário e pelo informe).
export function Linha({ rotulo, valor, forte }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className={forte ? 'text-sm font-semibold text-navy-900' : 'text-sm text-ink/70'}>{rotulo}</dt>
      <dd className={`shrink-0 whitespace-nowrap ${forte ? 'font-display text-lg font-extrabold text-navy-900' : 'font-semibold text-navy-900'}`}>
        {valor}
      </dd>
    </div>
  )
}

// Contador de dependentes (− 0 +).
export function Dependentes({ id, valor, onChange }) {
  return (
    <div>
      <p className="text-sm font-semibold text-navy-900" id={`${id}-rotulo`}>
        Dependentes
      </p>
      <div className="mt-1.5 inline-flex items-center gap-1 rounded-xl bg-white p-1 ring-1 ring-navy-200" role="group" aria-labelledby={`${id}-rotulo`}>
        <button
          type="button"
          onClick={() => onChange(Math.max(0, valor - 1))}
          disabled={valor === 0}
          aria-label="Menos um dependente"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-navy-800 hover:bg-navy-50 disabled:opacity-30"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-8 text-center font-display text-lg font-extrabold text-navy-900" aria-live="polite">
          {valor}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(20, valor + 1))}
          aria-label="Mais um dependente"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-navy-800 hover:bg-navy-50"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
