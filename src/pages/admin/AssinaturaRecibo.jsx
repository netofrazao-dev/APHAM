import { useEffect, useRef, useState } from 'react'
import { Upload, Trash2, Loader2, Download, Check } from 'lucide-react'
import { supabase, isSupabaseEnabled } from '../../lib/supabaseClient'
import { acaoDoacaoAdmin, baixarRecibo } from '../../lib/doacao'

// Assinatura do responsável que sai nos recibos em PDF.
// A foto (caneta escura em papel branco) é limpa aqui no navegador: o fundo vira
// transparente, a tinta fica azul-escura e a imagem é recortada e reduzida (~20 KB).
// Fica na linha "config-recibo" da tabela doacoes_online, que só o admin e o
// servidor leem (as configurações comuns do site são públicas).

const ID = 'config-recibo'
const TINTA = [20, 30, 75]

function abrirImagem(file) {
  return new Promise((ok, erro) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => ok({ img, url })
    img.onerror = () => {
      URL.revokeObjectURL(url)
      erro(new Error('Não consegui abrir essa imagem. Use uma foto JPG ou PNG.'))
    }
    img.src = url
  })
}

// Foto → PNG transparente só com a tinta. O brilho do papel é medido por região
// (blocos de 24 px), o que tira sombras e cantos mais escuros da foto do celular.
export async function limparAssinatura(file) {
  const { img, url } = await abrirImagem(file)
  try {
    const esc = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * esc))
    const h = Math.max(1, Math.round(img.naturalHeight * esc))
    const cv = document.createElement('canvas')
    cv.width = w
    cv.height = h
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    const px = ctx.getImageData(0, 0, w, h).data
    const lum = new Float32Array(w * h)
    for (let i = 0, j = 0; j < w * h; i += 4, j++) lum[j] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]

    // Papel por região: o pixel mais claro de cada bloco, depois o máximo entre vizinhos.
    const B = 24
    const bw = Math.ceil(w / B)
    const bh = Math.ceil(h / B)
    const blocos = new Float32Array(bw * bh)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = Math.floor(y / B) * bw + Math.floor(x / B)
      if (lum[y * w + x] > blocos[k]) blocos[k] = lum[y * w + x]
    }
    const papel = new Float32Array(bw * bh)
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      let m = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = by + dy
        const xx = bx + dx
        if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) m = Math.max(m, blocos[yy * bw + xx])
      }
      papel[by * bw + bx] = m
    }

    // Só conta como papel a região clara (mesa, sombra forte e fundo escuro ficam de fora).
    const ordenado = [...papel].sort((a, b) => a - b)
    const papelMin = 0.6 * ordenado[Math.floor(ordenado.length * 0.9)]

    // Tinta: o quanto o pixel é mais escuro que o papel em volta.
    const alfa = new Uint8ClampedArray(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const j = y * w + x
      const p = papel[Math.floor(y / B) * bw + Math.floor(x / B)]
      if (p < papelMin) continue
      alfa[j] = Math.max(0, Math.min(255, ((p - lum[j] - 28) / 60) * 255))
    }

    // Foto com mesa, beirada do papel ou sombra forte: o que encosta na borda da foto
    // não é a assinatura. Em fundo branco uniforme (assinatura escaneada ou recortada
    // bem rente), nada é apagado, para não perder traços que tocam a borda.
    const fundoIrregular = ordenado[0] < papelMin || ordenado[ordenado.length - 1] - ordenado[Math.floor(ordenado.length * 0.1)] > 40
    const fila = new Int32Array(fundoIrregular ? w * h : 0)
    let ini = 0
    let fim = 0
    const marcar = (j) => {
      if (alfa[j] > 12) {
        alfa[j] = 0
        fila[fim++] = j
      }
    }
    if (fundoIrregular) {
      for (let x = 0; x < w; x++) {
        marcar(x)
        marcar((h - 1) * w + x)
      }
      for (let y = 0; y < h; y++) {
        marcar(y * w)
        marcar(y * w + w - 1)
      }
    }
    while (ini < fim) {
      const j = fila[ini++]
      const x = j % w
      if (x > 0) marcar(j - 1)
      if (x < w - 1) marcar(j + 1)
      if (j >= w) marcar(j - w)
      if (j < w * (h - 1)) marcar(j + w)
    }

    // Recorte: linhas e colunas com pelo menos 3 pixels de tinta (ignora sujeirinhas).
    const temTinta = (n) => n >= 3
    const cols = new Uint32Array(w)
    const lins = new Uint32Array(h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alfa[y * w + x] > 90) {
      cols[x]++
      lins[y]++
    }
    let x0 = cols.findIndex(temTinta)
    let y0 = lins.findIndex(temTinta)
    if (x0 < 0 || y0 < 0) throw new Error('Não encontrei a assinatura na foto. Assine com caneta escura em papel branco e fotografe de perto, com boa luz.')
    let x1 = w - 1 - [...cols].reverse().findIndex(temTinta)
    let y1 = h - 1 - [...lins].reverse().findIndex(temTinta)
    const pad = 6
    x0 = Math.max(0, x0 - pad)
    y0 = Math.max(0, y0 - pad)
    x1 = Math.min(w - 1, x1 + pad)
    y1 = Math.min(h - 1, y1 + pad)
    const cw = x1 - x0 + 1
    const ch = y1 - y0 + 1
    // Tinta demais (ou espalhada pela foto toda num fundo irregular) = não é papel branco.
    // Assinatura recortada bem rente, em fundo branco, ocupa a imagem toda e tudo bem.
    const tinta = cols.reduce((a, n) => a + n, 0)
    if (tinta > w * h * 0.25 || (fundoIrregular && cw * ch > w * h * 0.85))
      throw new Error('A foto parece não ter fundo branco. Fotografe só a assinatura, em papel branco, bem de perto.')

    // Saída: até 800 × 240 px, tinta azul-escura sobre fundo transparente.
    const k = Math.min(1, 800 / cw, 240 / ch)
    const ow = Math.max(1, Math.round(cw * k))
    const oh = Math.max(1, Math.round(ch * k))
    const tmp = document.createElement('canvas')
    tmp.width = cw
    tmp.height = ch
    const tctx = tmp.getContext('2d')
    const out = tctx.createImageData(cw, ch)
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const o = (y * cw + x) * 4
      out.data[o] = TINTA[0]
      out.data[o + 1] = TINTA[1]
      out.data[o + 2] = TINTA[2]
      out.data[o + 3] = alfa[(y + y0) * w + (x + x0)]
    }
    tctx.putImageData(out, 0, 0)
    const saida = document.createElement('canvas')
    saida.width = ow
    saida.height = oh
    const fctx = saida.getContext('2d')
    fctx.imageSmoothingQuality = 'high'
    fctx.drawImage(tmp, 0, 0, ow, oh)
    return saida.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

export default function AssinaturaRecibo({ responsavel }) {
  const [salva, setSalva] = useState(undefined) // undefined = carregando; null = sem assinatura
  const [nova, setNova] = useState(null)
  const [msg, setMsg] = useState(null) // { ok, texto }
  const [ocupado, setOcupado] = useState('')
  const arquivo = useRef(null)

  useEffect(() => {
    if (!isSupabaseEnabled) return setSalva(null)
    supabase
      .from('doacoes_online')
      .select('data')
      .eq('id', ID)
      .maybeSingle()
      .then(({ data }) => setSalva(data?.data?.assinatura || null))
  }, [])

  const escolher = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setMsg(null)
    setOcupado('limpando')
    try {
      setNova(await limparAssinatura(f))
    } catch (er) {
      setMsg({ ok: false, texto: er.message })
    }
    setOcupado('')
  }

  const gravar = async (assinatura) => {
    setOcupado('salvando')
    setMsg(null)
    const { error } = await supabase.from('doacoes_online').upsert({ id: ID, data: { id: ID, tipo: 'config', assinatura, atualizadoEm: new Date().toISOString() } })
    setOcupado('')
    if (error) return setMsg({ ok: false, texto: `Não consegui salvar: ${error.message}` })
    setSalva(assinatura)
    setNova(null)
    setMsg({ ok: true, texto: assinatura ? 'Assinatura salva. Os próximos recibos já saem com ela.' : 'Assinatura removida. Os recibos saem só com a linha e o nome.' })
  }

  const exemplo = async () => {
    setOcupado('exemplo')
    setMsg(null)
    try {
      const r = await acaoDoacaoAdmin('admin-recibo-exemplo')
      baixarRecibo(r.recibo)
    } catch (er) {
      setMsg({ ok: false, texto: er.message })
    }
    setOcupado('')
  }

  const mostrar = nova || salva
  return (
    <div className="mt-5 rounded-2xl border border-navy-100 bg-paper p-4">
      <p className="text-sm font-semibold text-navy-800">Assinatura nos recibos</p>
      <p className="mt-1 text-xs text-navy-500">
        Assine com caneta escura numa folha branca, tire uma foto de perto e envie aqui. O fundo é removido sozinho. A assinatura aparece no recibo em PDF, ao lado do QR code
        que qualquer pessoa usa para conferir se o recibo é verdadeiro.
      </p>

      <div className="mt-4 flex flex-col items-center rounded-xl bg-white px-4 pb-3 pt-4 ring-1 ring-navy-100">
        <div className="flex h-16 w-full max-w-xs items-end justify-center">
          {salva === undefined ? (
            <Loader2 className="mb-3 h-5 w-5 animate-spin text-navy-300" />
          ) : mostrar ? (
            <img src={mostrar} alt="Assinatura" className="max-h-16 max-w-full object-contain" />
          ) : (
            <span className="mb-2 text-xs text-navy-300">sem assinatura</span>
          )}
        </div>
        <div className="mt-0.5 w-full max-w-xs border-t border-navy-400" />
        <p className="mt-1 text-xs font-bold text-navy-900">{responsavel || 'Diretoria da APHAM'}</p>
        {nova && <p className="mt-2 rounded-full bg-amber-100 px-3 py-0.5 text-[11px] font-bold text-amber-800">prévia: ainda não foi salva</p>}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <input ref={arquivo} type="file" accept="image/*" onChange={escolher} className="hidden" />
        <button type="button" onClick={() => arquivo.current?.click()} disabled={!!ocupado} className="inline-flex items-center gap-1.5 rounded-xl border border-navy-200 bg-white px-4 py-2.5 text-sm font-semibold text-navy-800 hover:bg-navy-50 disabled:opacity-60">
          {ocupado === 'limpando' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {mostrar ? 'Trocar a foto' : 'Enviar foto da assinatura'}
        </button>
        {nova && (
          <button type="button" onClick={() => gravar(nova)} disabled={!!ocupado} className="inline-flex items-center gap-1.5 rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-60">
            {ocupado === 'salvando' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            Salvar assinatura
          </button>
        )}
        {salva && !nova && (
          <button
            type="button"
            onClick={() => window.confirm('Remover a assinatura dos próximos recibos?') && gravar(null)}
            disabled={!!ocupado}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
          >
            <Trash2 className="h-4 w-4" />
            Remover
          </button>
        )}
        <button type="button" onClick={exemplo} disabled={!!ocupado} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-cyan-700 hover:bg-cyan-50 disabled:opacity-60">
          {ocupado === 'exemplo' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Baixar recibo de exemplo
        </button>
      </div>
      {msg && <p className={`mt-2 text-sm font-semibold ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.texto}</p>}
    </div>
  )
}
