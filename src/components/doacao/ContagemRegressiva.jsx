import { useEffect, useState } from 'react'

// Contagem regressiva até `alvo` (timestamp em ms). Chama onFim quando chega a zero.
export default function ContagemRegressiva({ alvo, onFim, claro = false }) {
  const [agora, setAgora] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => {
      const n = Date.now()
      setAgora(n)
      if (n >= alvo) {
        clearInterval(t)
        onFim?.()
      }
    }, 1000)
    return () => clearInterval(t)
  }, [alvo, onFim])
  const falta = Math.max(0, alvo - agora)
  const partes = [
    [Math.floor(falta / 86400e3), 'dias'],
    [Math.floor((falta % 86400e3) / 3600e3), 'horas'],
    [Math.floor((falta % 3600e3) / 60e3), 'min'],
    [Math.floor((falta % 60e3) / 1000), 'seg'],
  ]
  return (
    <div className="flex gap-2 sm:gap-3" role="timer" aria-label={`Faltam ${partes[0][0]} dias, ${partes[1][0]} horas e ${partes[2][0]} minutos`}>
      {partes.map(([n, r]) => (
        <div key={r} className={`min-w-[4.25rem] rounded-2xl px-3 py-2.5 text-center ${claro ? 'bg-white/10 ring-1 ring-white/20' : 'bg-white shadow-soft ring-1 ring-navy-100'}`}>
          <p className={`font-display text-3xl font-extrabold tabular-nums sm:text-4xl ${claro ? 'text-amber-300' : 'text-navy-900'}`}>{String(n).padStart(2, '0')}</p>
          <p className={`text-[11px] font-semibold uppercase tracking-wider ${claro ? 'text-white/70' : 'text-navy-500'}`}>{r}</p>
        </div>
      ))}
    </div>
  )
}
