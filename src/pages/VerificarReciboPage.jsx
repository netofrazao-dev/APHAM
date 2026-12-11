import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, XCircle, Loader2, ShieldCheck, AlertTriangle } from 'lucide-react'
import PageShell from '../components/PageShell'
import { acaoDoacao } from '../lib/doacao'
import { formatBRL } from '../store/format'

// /recibo — confere se um recibo de doação foi emitido pela APHAM.
// O QR code do recibo abre /recibo?n=<número>&c=<código> e a conferência é automática;
// quem tem o papel na mão digita o número e o código impressos no quadro "Autenticidade".
// O servidor só mostra dados resumidos (primeiro nome e iniciais do doador, valor, data).

const inputCls =
  'w-full rounded-xl border border-navy-200 bg-white px-4 py-3 font-mono text-base uppercase tracking-wider text-navy-900 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20'

export default function VerificarReciboPage() {
  const [params] = useSearchParams()
  const [numero, setNumero] = useState(params.get('n') || '')
  const [codigo, setCodigo] = useState(params.get('c') || '')
  const [estado, setEstado] = useState(null) // null | 'carregando' | { recibo } | { erro }

  const conferir = async (n = numero, c = codigo) => {
    if (!n.trim() || !c.trim()) return
    setEstado('carregando')
    try {
      const r = await acaoDoacao('verificar-recibo', { numero: n.trim(), codigo: c.trim() })
      setEstado({ recibo: r.recibo })
    } catch (e) {
      setEstado({ erro: e.message })
    }
  }

  useEffect(() => {
    document.title = 'Verificar recibo · APHAM'
    if (params.get('n') && params.get('c')) conferir(params.get('n'), params.get('c'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const rec = estado?.recibo

  return (
    <PageShell eyebrow="Doações" titulo="Verificar recibo" descricao="Confira se um recibo de doação foi emitido pela APHAM.">
      <section className="section-pad py-12 lg:py-16">
        <div className="container-x max-w-xl space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              conferir()
            }}
            className="rounded-3xl bg-white p-6 shadow-soft ring-1 ring-navy-100 sm:p-8"
          >
            <p className="flex items-start gap-2 text-sm text-navy-600">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-cyan-600" />
              Digite o número e o código que estão no quadro “Autenticidade deste recibo”, no rodapé do PDF. Ou aponte a câmera do celular para o QR code do recibo.
            </p>
            <label className="mt-5 block">
              <span className="mb-1.5 block text-sm font-semibold text-navy-800">Número do recibo</span>
              <input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="2027-1A2B3C4D" maxLength={20} autoComplete="off" className={inputCls} />
            </label>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-sm font-semibold text-navy-800">Código de verificação</span>
              <input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="ABCD-EFGH-JKLM" maxLength={20} autoComplete="off" className={inputCls} />
            </label>
            <button type="submit" disabled={estado === 'carregando' || !numero.trim() || !codigo.trim()} className="btn-primary mt-5 w-full disabled:opacity-60">
              {estado === 'carregando' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Verificar
            </button>
          </form>

          {estado?.erro && (
            <div className="flex items-start gap-3 rounded-3xl border border-red-200 bg-red-50 p-5 text-red-800">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <p>{estado.erro}</p>
            </div>
          )}

          {rec?.valido && (
            <div className="rounded-3xl border border-emerald-200 bg-white p-6 shadow-soft sm:p-8">
              <p className="flex items-center gap-2 font-display text-xl font-extrabold text-emerald-700">
                <CheckCircle2 className="h-7 w-7" />
                Recibo verdadeiro
              </p>
              <p className="mt-2 text-sm text-ink/70">Este recibo foi emitido pela APHAM. Confira se os dados abaixo são os mesmos do papel ou do PDF.</p>
              <dl className="mt-5 divide-y divide-navy-100 overflow-hidden rounded-2xl border border-navy-100 text-sm">
                {[
                  ['Número', rec.numero],
                  ['Valor', formatBRL(rec.valor)],
                  ['Data do pagamento', rec.data],
                  ['Doador(a)', rec.doador],
                  ['Referente a', rec.referencia],
                  ['Emitido por', `${rec.emitente} · CNPJ ${rec.cnpj}`],
                ].map(([k, v]) => (
                  <div key={k} className="grid grid-cols-1 gap-0.5 px-4 py-3 sm:grid-cols-[10rem_1fr]">
                    <dt className="font-semibold text-navy-900">{k}</dt>
                    <dd className="text-ink/80">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-navy-400">Por privacidade, o nome de pessoas aparece só com o primeiro nome e as iniciais.</p>
            </div>
          )}

          {rec && !rec.valido && (
            <div className="flex items-start gap-3 rounded-3xl border border-red-200 bg-white p-6 shadow-soft">
              <XCircle className="mt-0.5 h-7 w-7 shrink-0 text-red-600" />
              <div>
                <p className="font-display text-lg font-extrabold text-red-700">{rec.cancelado ? 'Recibo cancelado' : 'Recibo não encontrado'}</p>
                <p className="mt-1 text-sm text-ink/70">
                  {rec.cancelado
                    ? 'Este recibo foi emitido pela APHAM, mas o pagamento foi devolvido depois. Ele não vale mais como comprovante de doação.'
                    : 'Confira se o número e o código foram digitados exatamente como estão no recibo. Se continuar assim, o recibo não foi emitido pela APHAM. Em caso de dúvida, fale com a gente pelo WhatsApp.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>
    </PageShell>
  )
}
