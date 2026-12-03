import { useState } from 'react'
import { Copy, Check, ExternalLink, FileText } from 'lucide-react'
import { formatBRL } from '../../store/format'

// Boleto gerado: linha digitável para copiar e link para abrir/imprimir.
export default function BoletoBox({ boleto, valor, parcela }) {
  const [copiado, setCopiado] = useState(false)
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(String(boleto.linha || '').replace(/\s/g, ''))
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      /* sem permissão: a linha continua visível */
    }
  }
  return (
    <div className="rounded-2xl border border-navy-100 bg-white p-6 text-center">
      <FileText className="mx-auto h-8 w-8 text-cyan-600" />
      <h3 className="mt-2 font-display text-lg font-bold text-navy-900">Boleto gerado{parcela ? ` · parcela ${parcela}` : ''}</h3>
      <p className="mt-1 font-display text-2xl font-extrabold text-navy-900">{formatBRL(valor)}</p>
      {boleto.linha && (
        <div className="mx-auto mt-4 max-w-md">
          <p className="break-all rounded-xl bg-navy-50 p-3 text-left font-mono text-xs text-navy-700">{boleto.linha}</p>
          <button type="button" onClick={copiar} className="btn-accent mt-3 w-full">
            {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copiado ? 'Código copiado!' : 'Copiar código de barras'}
          </button>
        </div>
      )}
      {boleto.url && (
        <a href={boleto.url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 hover:underline">
          Abrir o boleto (imprimir ou salvar PDF)
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
      <p className="mt-4 text-xs text-navy-500">Pague até o vencimento no app do banco ou em lotéricas. A confirmação chega em até 3 dias úteis, por e-mail.</p>
    </div>
  )
}
