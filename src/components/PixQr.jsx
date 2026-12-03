import { useEffect, useRef, useState } from 'react'
import { Copy, Check, Loader2, Clock } from 'lucide-react'
import { formatBRL } from '../store/format'

// QR Code do Pix com "copia e cola" e confirmação automática: consulta o
// pagamento a cada 4 s (consultar() → { pagamento }) até ser aprovado.
export default function PixQr({ pix, valor, consultar, onAprovado, onExpirado }) {
  const [copiado, setCopiado] = useState(false)
  const aprovadoRef = useRef(onAprovado)
  aprovadoRef.current = onAprovado
  const expiradoRef = useRef(onExpirado)
  expiradoRef.current = onExpirado
  const consultarRef = useRef(consultar)
  consultarRef.current = consultar

  useEffect(() => {
    let ativo = true
    const t = setInterval(async () => {
      try {
        const r = await consultarRef.current()
        if (!ativo) return
        if (r.pagamento === 'aprovado') {
          clearInterval(t)
          aprovadoRef.current?.(r)
        } else if (['recusado', 'cancelado'].includes(r.pagamento)) {
          clearInterval(t)
          expiradoRef.current?.()
        }
      } catch {
        /* tenta de novo no próximo ciclo */
      }
    }, 4000)
    return () => {
      ativo = false
      clearInterval(t)
    }
  }, [pix?.codigo])

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(pix.codigo)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      /* sem permissão: o código continua visível para copiar à mão */
    }
  }

  return (
    <div className="rounded-2xl border border-navy-100 bg-white p-6 text-center">
      <h3 className="font-display text-lg font-bold text-navy-900">Pague com Pix</h3>
      <p className="mt-1 text-sm text-navy-600">
        Abra o app do seu banco, escolha <strong>Pix → Ler QR Code</strong> ou use o copia e cola.
      </p>
      {pix?.imagem && <img src={`data:image/png;base64,${pix.imagem}`} alt="QR Code do Pix" className="mx-auto mt-5 h-56 w-56 rounded-xl border border-navy-100 p-2" />}
      <p className="mt-4 font-display text-2xl font-extrabold text-navy-900">{formatBRL(valor)}</p>
      <div className="mx-auto mt-4 max-w-md">
        <p className="break-all rounded-xl bg-navy-50 p-3 text-left font-mono text-xs text-navy-700">{pix?.codigo}</p>
        <button type="button" onClick={copiar} className="btn-accent mt-3 w-full">
          {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copiado ? 'Código copiado!' : 'Copiar código Pix'}
        </button>
      </div>
      <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-cyan-50 px-4 py-2 text-sm font-medium text-cyan-800">
        <Loader2 className="h-4 w-4 animate-spin" />
        Aguardando o pagamento — a confirmação aparece aqui sozinha
      </p>
      <p className="mt-3 inline-flex items-center justify-center gap-1.5 text-xs text-navy-500">
        <Clock className="h-3.5 w-3.5" />O código vale por 30 minutos.
      </p>
    </div>
  )
}
