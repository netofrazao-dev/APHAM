import { useState } from 'react'
import { Copy, Check } from 'lucide-react'
import { doacao as contaApham } from '../../data/content'

// Chave Pix da APHAM (conta oficial de doações no Mercado Pago), com botão de copiar.
export default function PixDireto() {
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
