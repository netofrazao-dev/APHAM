import { useState } from 'react'
import { Images, Loader2, RotateCw } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { sbAlterar } from '../../store/sync'
import { ehFotoNosDados, enviarFotoParaStorage, motivoDoStorage } from '../../store/images'
import { Card } from './ui'

// ============================================================================
//  Mover para o Storage as fotos que ainda estão dentro dos dados
//  As fotos enviadas antes do supabase/fotos-storage.sql ficaram dentro dos
//  dados (texto base64). Aqui o admin confere quantas são e move todas: cada
//  foto vai para o bucket "fotos" e o registro passa a guardar só o endereço.
//  A troca é feita com a trava do sbAlterar (não apaga mudanças feitas no meio).
// ============================================================================
const TABELAS = ['produtos', 'novidades', 'stories', 'lives', 'categorias', 'lojas', 'settings']
const NOMES = { produtos: 'produtos', novidades: 'novidades', stories: 'stories', lives: 'lives', categorias: 'categorias', lojas: 'lojas parceiras', settings: 'configurações' }

async function lerLinhas(tabela) {
  const linhas = []
  for (let de = 0; de < 20000; de += 200) {
    const { data, error } = await supabase.from(tabela).select('id, data').order('id').range(de, de + 199)
    if (error) throw new Error(`Não deu para ler ${NOMES[tabela]}: ${error.message}`)
    linhas.push(...(data || []))
    if (!data || data.length < 200) break
  }
  return linhas
}
function fotosDe(valor, achadas = new Set()) {
  if (ehFotoNosDados(valor)) achadas.add(valor)
  else if (Array.isArray(valor)) valor.forEach((v) => fotosDe(v, achadas))
  else if (valor && typeof valor === 'object') Object.values(valor).forEach((v) => fotosDe(v, achadas))
  return achadas
}
function trocar(valor, mapa) {
  if (typeof valor === 'string') return mapa.get(valor) || valor
  if (Array.isArray(valor)) return valor.map((v) => trocar(v, mapa))
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, trocar(v, mapa)]))
  return valor
}

export async function conferirFotosNosDados() {
  const porTabela = {}
  let total = 0
  let bytes = 0
  for (const t of TABELAS) {
    const fotos = new Set()
    for (const l of await lerLinhas(t)) fotosDe(l.data, fotos)
    if (fotos.size) porTabela[t] = fotos.size
    total += fotos.size
    for (const f of fotos) bytes += f.length
  }
  return { total, porTabela, bytes }
}

export async function moverFotosParaStorage(aoAvancar = () => {}) {
  const mapa = new Map()
  let feitas = 0
  for (const t of TABELAS) {
    for (const linha of await lerLinhas(t)) {
      const fotos = fotosDe(linha.data)
      if (!fotos.size) continue
      for (const f of fotos) {
        if (mapa.has(f)) continue
        try {
          mapa.set(f, await enviarFotoParaStorage(f, 'painel/migradas'))
        } catch (e) {
          throw new Error(motivoDoStorage(e))
        }
        aoAvancar(++feitas, NOMES[t])
      }
      const r = await sbAlterar(t, linha.id, (atual) => {
        const novo = trocar(atual, mapa)
        return JSON.stringify(novo) === JSON.stringify(atual) ? null : novo
      })
      if (r === false) throw new Error(`As fotos foram enviadas, mas não deu para atualizar ${NOMES[t]} no banco. Recarregue e tente de novo (as já movidas não repetem).`)
    }
  }
  return feitas
}

const mb = (n) => `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`

export default function MoverFotos() {
  const [estado, setEstado] = useState({ etapa: 'inicio' }) // inicio | conferindo | conferido | movendo | pronto | erro
  const conferir = async () => {
    setEstado({ etapa: 'conferindo' })
    try {
      setEstado({ etapa: 'conferido', ...(await conferirFotosNosDados()) })
    } catch (e) {
      setEstado({ etapa: 'erro', erro: e.message })
    }
  }
  const mover = async () => {
    const total = estado.total
    setEstado({ etapa: 'movendo', feitas: 0, total })
    try {
      const feitas = await moverFotosParaStorage((n, onde) => setEstado({ etapa: 'movendo', feitas: n, total, onde }))
      setEstado({ etapa: 'pronto', feitas })
    } catch (e) {
      setEstado({ etapa: 'erro', erro: e.message })
    }
  }
  const { etapa } = estado
  return (
    <Card className="mt-6">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold text-navy-900">
        <Images className="h-5 w-5 text-cyan-700" /> Fotos no armazenamento
      </h2>
      <p className="mt-1 text-sm text-navy-600">
        As fotos enviadas pelo painel agora vão para o armazenamento de fotos do Supabase, e o site fica bem mais leve. As enviadas antes ficaram dentro dos dados: confira quantas
        são e mova todas de uma vez. Precisa do arquivo <code>supabase/fotos-storage.sql</code> já rodado.
      </p>
      <div className="mt-4 text-sm">
        {(etapa === 'inicio' || etapa === 'erro') && (
          <button type="button" onClick={conferir} className="inline-flex items-center gap-2 rounded-xl bg-navy-800 px-4 py-2.5 font-semibold text-white hover:bg-navy-900">
            Conferir fotos
          </button>
        )}
        {etapa === 'conferindo' && (
          <p className="inline-flex items-center gap-2 text-navy-600">
            <Loader2 className="h-4 w-4 animate-spin" /> Conferindo…
          </p>
        )}
        {etapa === 'conferido' && estado.total === 0 && <p className="font-semibold text-emerald-700">✓ Nenhuma foto dentro dos dados. Tudo no armazenamento.</p>}
        {etapa === 'conferido' && estado.total > 0 && (
          <>
            <p className="text-navy-700">
              {estado.total} {estado.total === 1 ? 'foto está' : 'fotos estão'} dentro dos dados ({mb(estado.bytes)}):{' '}
              {Object.entries(estado.porTabela)
                .map(([t, n]) => `${n} em ${NOMES[t]}`)
                .join(', ')}
              .
            </p>
            <button type="button" onClick={mover} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 font-semibold text-white hover:bg-cyan-700">
              Mover {estado.total} {estado.total === 1 ? 'foto' : 'fotos'} para o armazenamento
            </button>
          </>
        )}
        {etapa === 'movendo' && (
          <p className="inline-flex items-center gap-2 text-navy-700">
            <Loader2 className="h-4 w-4 animate-spin" /> Enviando {estado.feitas} de {estado.total}
            {estado.onde ? ` (${estado.onde})` : ''}… Não feche esta página.
          </p>
        )}
        {etapa === 'pronto' && (
          <div>
            <p className="font-semibold text-emerald-700">✓ Pronto: {estado.feitas} {estado.feitas === 1 ? 'foto movida' : 'fotos movidas'} para o armazenamento.</p>
            <button type="button" onClick={() => window.location.reload()} className="mt-2 inline-flex items-center gap-1.5 font-semibold text-cyan-700 hover:underline">
              <RotateCw className="h-4 w-4" /> Recarregar o painel
            </button>
          </div>
        )}
        {etapa === 'erro' && <p className="mt-3 font-semibold text-red-600">{estado.erro}</p>}
      </div>
    </Card>
  )
}
