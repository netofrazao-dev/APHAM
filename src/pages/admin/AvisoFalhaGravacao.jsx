import { AlertTriangle, RotateCw, X } from 'lucide-react'
import { useStore } from '../../store/StoreContext'

// Faixa vermelha no topo do painel quando uma gravação no banco falha (sessão
// expirada, foto grande demais, internet caiu…). Sem ela, a tela parecia salva,
// mas a mudança ficava só neste navegador e sumia ao recarregar.
export default function AvisoFalhaGravacao() {
  const { falhaGravacao, limparFalhaGravacao } = useStore()
  if (!falhaGravacao) return null
  // Foto que ficou dentro dos dados: salvou, só deixa o site mais pesado.
  if (falhaGravacao.leve)
    return (
      <div role="status" className="sticky top-0 z-40 mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 shadow-sm print:hidden">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <p className="min-w-0 flex-1">{falhaGravacao.texto}</p>
          <button type="button" onClick={limparFalhaGravacao} className="rounded-lg p-1 text-amber-600 hover:bg-amber-100" aria-label="Fechar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    )
  return (
    <div role="alert" className="sticky top-0 z-40 mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm print:hidden">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
        <div className="min-w-0 flex-1">
          <p className="font-bold">Não salvou no banco — a mudança ficou só neste navegador.</p>
          <p className="mt-0.5">{falhaGravacao.texto}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
          >
            <RotateCw className="h-3.5 w-3.5" />
            Recarregar e tentar de novo
          </button>
        </div>
        <button type="button" onClick={limparFalhaGravacao} className="rounded-lg p-1 text-red-500 hover:bg-red-100" aria-label="Fechar aviso">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
