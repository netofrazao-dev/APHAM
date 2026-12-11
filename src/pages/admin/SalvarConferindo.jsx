import { useCallback, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { useStore } from '../../store/StoreContext'
import { supabase, isSupabaseEnabled } from '../../lib/supabaseClient'

// Salvar configurações com confirmação: updateSettings grava em segundo plano e não
// avisa se falhar (por exemplo, login expirado). Aqui o painel confere no banco que
// o valor ficou gravado antes de mostrar "Salvo".
// estado: '' | 'salvando' | 'ok' | 'erro'
export function useSalvarConferindo() {
  const { updateSettings } = useStore()
  const [estado, setEstado] = useState('')
  const salvar = useCallback(
    async (patch) => {
      updateSettings(patch)
      if (!isSupabaseEnabled) return setEstado('ok')
      setEstado('salvando')
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 600))
        const { data } = await supabase.from('settings').select('data').eq('id', 1).maybeSingle()
        if (Object.entries(patch).every(([k, v]) => String(data?.data?.[k] ?? '') === String(v ?? ''))) return setEstado('ok')
      }
      setEstado('erro')
    },
    [updateSettings]
  )
  return [estado, salvar, setEstado]
}

// Botão de salvar: mostra "Salvando…" e depois "Salvo" (conferido no banco).
export function BotaoSalvar({ estado, onClick, className = '', children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={estado === 'salvando'}
      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-70 ${estado === 'ok' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-navy-800 hover:bg-navy-900'} ${className}`}
    >
      {estado === 'salvando' ? <Loader2 className="h-4 w-4 animate-spin" /> : estado === 'ok' ? <Check className="h-4 w-4" /> : null}
      {estado === 'salvando' ? 'Salvando…' : estado === 'ok' ? 'Salvo' : children}
    </button>
  )
}

export function AvisoSalvo({ estado, children }) {
  if (estado === 'ok') return <p className="mt-2 text-sm font-semibold text-emerald-700">{children}</p>
  if (estado === 'erro')
    return <p className="mt-2 text-sm font-semibold text-red-600">Não consegui confirmar que salvou. Confira se o login do painel não expirou (saia e entre de novo) e tente outra vez.</p>
  return null
}
