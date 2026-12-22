import { useState } from 'react'
import { AlertTriangle, Loader2, X } from 'lucide-react'
import { isSupabaseEnabled, supabase } from '../../../lib/supabaseClient'
import { DESTINOS, FORMAS_MANUAIS, hojeBelem } from '../../../lib/relatorios'
import { Field, btnGhost, btnPrimary, inputCls } from '../ui'

// ============================================================================
//  Doação recebida por fora do site (Pix direto na chave da APHAM,
//  transferência, depósito, dinheiro), lançada à mão para entrar nos relatórios.
//  Fica na tabela doacoes_online (só o admin lê e grava) com tipo 'manual'; os
//  lembretes e recibos do servidor ignoram esse tipo. As de destino 'padrinho'
//  entram no contador de kits do site pelo valor (11 × o valor mensal = 1 kit).
// ============================================================================

const DESTINOS_MANUAIS = ['unica', 'padrinho', 'parceiro']

// "1.234,56" / "2.000" / "1234.56" / "1234" → número (ponto como milhar, no jeito brasileiro)
export function lerValor(txt) {
  const t = String(txt).trim().replace(/[^\d,.-]/g, '')
  const milhar = t.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(t)
  const n = milhar ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN
}
const valorTexto = (v) => (v ? Number(v).toFixed(2).replace('.', ',') : '')
const chave = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
const novoId = () => `man-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export default function RegistrarDoacao({ inicial, existentes = [], destinoPadrao, onSalvo, onFechar }) {
  const hoje = hojeBelem()
  const [f, setF] = useState(() => ({
    dia: inicial?.dia || hoje,
    valor: valorTexto(inicial?.valor),
    nome: inicial?.nome || '',
    destino: inicial?.destino || (DESTINOS_MANUAIS.includes(destinoPadrao) ? destinoPadrao : 'unica'),
    forma: inicial?.forma || 'pix',
    obs: inicial?.obs || '',
  }))
  const [estado, setEstado] = useState(null) // { salvando } | { erro } | { repetida }
  const set = (k) => (e) => {
    setF((x) => ({ ...x, [k]: e.target.value }))
    if (estado?.erro || estado?.repetida) setEstado(null)
  }

  const salvar = async (e) => {
    e.preventDefault()
    const valor = lerValor(f.valor)
    if (!(valor > 0)) return setEstado({ erro: 'Informe o valor recebido (ex.: 50 ou 1.500,00).' })
    if (!f.dia || f.dia > hoje) return setEstado({ erro: 'A data não pode ser depois de hoje.' })
    if (f.dia < '2020-01-01') return setEstado({ erro: 'Confira a data.' })
    // Mesmo dia, mesmo valor e mesmo nome: provavelmente já foi lançada.
    const igual = existentes.find((d) => d.id !== inicial?.id && d.dia === f.dia && Math.abs((Number(d.valor) || 0) - valor) < 0.005 && chave(d.nome) === chave(f.nome))
    if (igual && !estado?.repetida) return setEstado({ repetida: true })
    if (!isSupabaseEnabled) return setEstado({ erro: 'O banco de dados não está ligado neste site.' })

    setEstado({ salvando: true })
    const id = inicial?.id || novoId()
    const agora = new Date().toISOString()
    const data = {
      id,
      tipo: 'manual',
      dia: f.dia,
      valor,
      nome: f.nome.trim().replace(/\s+/g, ' '),
      destino: DESTINOS_MANUAIS.includes(f.destino) ? f.destino : 'unica',
      forma: FORMAS_MANUAIS[f.forma] ? f.forma : 'pix',
      obs: f.obs.trim().slice(0, 300),
      criadoEm: inicial?.criadoEm || agora,
      ...(inicial ? { atualizadoEm: agora } : {}),
    }
    const { error } = await supabase.from('doacoes_online').upsert({ id, data })
    if (error) {
      setEstado({ erro: /jwt|auth|permission|row-level/i.test(error.message) ? 'Não consegui salvar: o login do painel pode ter expirado. Saia e entre de novo.' : `Não consegui salvar: ${error.message}` })
      return
    }
    onSalvo(data)
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-navy-950/60 p-4 backdrop-blur-sm print:hidden" role="dialog" aria-modal="true" aria-labelledby="titulo-registrar">
      <form onSubmit={salvar} className="my-8 w-full max-w-lg rounded-2xl bg-paper p-6 shadow-lift">
        <div className="mb-1 flex items-center justify-between">
          <h2 id="titulo-registrar" className="font-display text-lg font-extrabold text-navy-900">
            {inicial ? 'Editar doação lançada' : 'Registrar doação recebida'}
          </h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-navy-500 hover:bg-navy-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mb-5 text-sm text-navy-500">Para o que chegou por fora do site: Pix direto na chave da APHAM, transferência, depósito ou dinheiro. Entra nos relatórios e no arquivo do contador.</p>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Data do recebimento *">
              <input required type="date" max={hoje} value={f.dia} onChange={set('dia')} className={inputCls} />
            </Field>
            <Field label="Valor (R$) *">
              <input required inputMode="decimal" value={f.valor} onChange={set('valor')} className={inputCls} placeholder="50,00" autoFocus={!inicial} />
            </Field>
          </div>
          <Field label="Nome de quem doou" hint="Como aparece no extrato/comprovante. Em branco = Anônimo.">
            <input value={f.nome} onChange={set('nome')} className={inputCls} placeholder="Ex.: Maria da Silva" maxLength={120} />
          </Field>
          <Field
            label="Destino da doação *"
            hint={
              f.destino === 'padrinho'
                ? 'Entra no contador de kits do site: cada 11 parcelas do valor mensal do padrinho somam 1 kit. Não lance aqui parcela de quem já é padrinho pelo site, senão conta duas vezes.'
                : undefined
            }
          >
            <select value={f.destino} onChange={set('destino')} className={inputCls}>
              {DESTINOS_MANUAIS.map((k) => (
                <option key={k} value={k}>
                  {DESTINOS[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Como o dinheiro chegou">
            <select value={f.forma} onChange={set('forma')} className={inputCls}>
              {Object.entries(FORMAS_MANUAIS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Observação (opcional)" hint="Só aparece aqui no painel.">
            <input value={f.obs} onChange={set('obs')} className={inputCls} placeholder="Ex.: comprovante enviado no WhatsApp" maxLength={300} />
          </Field>
          <p className="rounded-xl bg-navy-50 px-3 py-2 text-xs text-navy-600">
            Doação da <strong>Lei de Incentivo ao Esporte</strong>? Lance no <strong>Painel da Lei de Incentivo</strong>: ela já entra nos relatórios sozinha.
          </p>
        </div>

        {estado?.erro && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{estado.erro}</p>}
        {estado?.repetida && (
          <p className="mt-4 flex gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Já existe uma doação lançada com a <strong>mesma data, valor e nome</strong>. Se for outra doação mesmo, clique em salvar de novo.
            </span>
          </p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onFechar} className={btnGhost}>
            Cancelar
          </button>
          <button type="submit" disabled={estado?.salvando} className={btnPrimary}>
            {estado?.salvando && <Loader2 className="h-4 w-4 animate-spin" />}
            {estado?.salvando ? 'Salvando…' : estado?.repetida ? 'Salvar mesmo assim' : 'Salvar'}
          </button>
        </div>
      </form>
    </div>
  )
}
