import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus, Table2 } from 'lucide-react'
import { formatBRL } from '../../../store/format'

// ============================================================================
//  Gráficos dos relatórios (SVG próprio, sem biblioteca).
//  Regras: barras finas (até 24 px) com ponta arredondada e base reta, linhas de
//  2 px, grade em traço fino, 2 px de "respiro" branco entre segmentos, rótulos
//  só onde importam, texto sempre nas cores de texto (nunca na cor da série),
//  dica ao passar o mouse ou focar, e uma tabela com os mesmos números.
// ============================================================================

export const COR = {
  texto: '#101d39',
  texto2: '#5d6678',
  grade: '#e7eaf0',
  base: '#c2c8d2',
  apagado: '#c5ccd8',
  superficie: '#ffffff',
  azul: '#257de0',
  azulClaro: '#cce3fd',
  vermelho: '#ec4647',
  verdeTexto: '#047857',
  vermelhoTexto: '#b91c1c',
}
// Texto dentro de um bloco colorido: branco, menos no amarelo.
const textoSobre = (cor) => (cor === '#f2a600' ? '#0b0b0b' : '#ffffff')

// ----- Números -----
const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
export const fmt = {
  brl: (v) => formatBRL(Number(v) || 0),
  int: (v) => nf0.format(Number(v) || 0),
  dec1: (v) => nf1.format(Number(v) || 0),
  pct: (v) => `${nf1.format((Number(v) || 0) * 100)}%`,
}
// Eixo: por extenso abaixo de 10 mil (R$ 2.000), compacto acima (R$ 10 mil).
function rotuloEixo(v, tipo, compacto) {
  const pre = tipo === 'brl' ? 'R$ ' : ''
  if (!compacto || v === 0) return pre + nf0.format(v)
  if (v >= 1e6) return `${pre}${nf1.format(v / 1e6)} mi`
  return `${pre}${nf1.format(v / 1e3)} mil`
}
// Marcas "redondas" do eixo (passos de 1, 2, 2,5 e 5 × 10ⁿ).
function marcas(max, inteiro) {
  if (!(max > 0)) return { topo: inteiro ? 4 : 100, passos: inteiro ? [0, 1, 2, 3, 4] : [0, 25, 50, 75, 100] }
  const bruto = max / 4
  const p10 = 10 ** Math.floor(Math.log10(bruto))
  let passo = [1, 2, 2.5, 5, 10].map((m) => m * p10).find((s) => s >= bruto) || 10 * p10
  if (inteiro) passo = Math.max(1, Math.ceil(passo))
  const topo = Math.ceil(max / passo) * passo
  const passos = []
  for (let v = 0; v <= topo + 1e-9; v += passo) passos.push(Math.round(v * 100) / 100)
  return { topo, passos }
}

// ----- Largura do contêiner (o SVG é desenhado no tamanho real, texto nítido) -----
function useLargura() {
  const ref = useRef(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setW(el.getBoundingClientRect().width)
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

// ----- Dica (tooltip): valor em destaque, nome em segundo plano -----
function Dica({ dica, largura }) {
  const ref = useRef(null)
  const [w, setW] = useState(180)
  useLayoutEffect(() => {
    if (ref.current) setW(ref.current.offsetWidth)
  }, [dica])
  if (!dica) return null
  const x = Math.max(4, Math.min(dica.x - w / 2, largura - w - 4))
  return (
    <div
      ref={ref}
      role="status"
      className="pointer-events-none absolute z-10 min-w-[9rem] rounded-xl border border-navy-100 bg-white px-3 py-2 text-xs shadow-lg print:hidden"
      style={{ left: x, top: Math.max(0, dica.y - 8), transform: 'translateY(-100%)' }}
    >
      <p className="mb-1 font-semibold text-navy-900">{dica.titulo}</p>
      {dica.linhas.map((l, i) => (
        <p key={i} className="flex items-center gap-2 whitespace-nowrap">
          {l.cor && <span className="inline-block h-0.5 w-3 rounded-full" style={{ background: l.cor }} />}
          <span className="font-bold tabular-nums text-navy-900">{l.valor}</span>
          <span className="text-[11px]" style={{ color: COR.texto2 }}>
            {l.nome}
          </span>
        </p>
      ))}
    </div>
  )
}

// ----- Legenda (retângulo para barras, traço para linhas) -----
export function Legenda({ itens, linha = false }) {
  return (
    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: COR.texto2 }}>
      {itens.map((s) => (
        <span key={s.nome} className="inline-flex items-center gap-1.5">
          {linha ? (
            <span className="inline-block h-0.5 w-4 rounded-full" style={{ background: s.cor }} />
          ) : (
            <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: s.cor }} />
          )}
          {s.nome}
        </span>
      ))}
    </div>
  )
}

// ----- Cartão de gráfico, com a tabela equivalente -----
export function Cartao({ titulo, subtitulo, tabela, children, className = '' }) {
  const [verTabela, setVerTabela] = useState(false)
  return (
    <section className={`break-inside-avoid rounded-2xl border border-navy-100 bg-white p-5 ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold text-navy-900">{titulo}</h3>
          {subtitulo && <p className="mt-0.5 text-xs text-navy-500">{subtitulo}</p>}
        </div>
        {tabela && (
          <button
            type="button"
            onClick={() => setVerTabela((v) => !v)}
            aria-pressed={verTabela}
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold print:hidden ${verTabela ? 'bg-navy-800 text-white' : 'text-navy-500 hover:bg-navy-50'}`}
          >
            <Table2 className="h-3.5 w-3.5" />
            {verTabela ? 'Ver gráfico' : 'Ver tabela'}
          </button>
        )}
      </div>
      {verTabela && tabela ? <TabelaDados {...tabela} /> : children}
    </section>
  )
}

export function TabelaDados({ colunas, linhas, rodape, inteira = false }) {
  return (
    <div className={`overflow-auto rounded-xl border border-navy-100 ${inteira ? '' : 'max-h-80 print:max-h-none'}`}>
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-paper text-left text-xs text-navy-500">
          <tr>
            {colunas.map((c, i) => (
              <th key={c.id} className={`whitespace-nowrap px-3 py-2 font-semibold ${i > 0 && !c.texto ? 'text-right' : ''}`}>
                {c.nome}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i} className="border-t border-navy-50">
              {colunas.map((c, j) => (
                <td key={c.id} className={`px-3 py-1.5 ${j > 0 && !c.texto ? 'whitespace-nowrap text-right tabular-nums' : 'text-navy-800'}`}>
                  {c.formato ? c.formato(l[c.id]) : l[c.id]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {rodape && (
          <tfoot className="border-t border-navy-200 bg-paper font-semibold">
            <tr>
              {colunas.map((c, j) => (
                <td key={c.id} className={`whitespace-nowrap px-3 py-2 ${j > 0 && !c.texto ? 'text-right tabular-nums' : ''}`}>
                  {c.formato && rodape[c.id] != null ? c.formato(rodape[c.id]) : rodape[c.id]}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

// Caminho de uma barra vertical com os cantos de cima arredondados (base reta).
function barraTopo(x, y, w, h, r) {
  if (h <= 0) return ''
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}
function barraBase(x, y, w, h, r) {
  // Barra para baixo (saídas): arredonda embaixo.
  if (h <= 0) return ''
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y}V${y + h - rr}Q${x},${y + h} ${x + rr},${y + h}H${x + w - rr}Q${x + w},${y + h} ${x + w},${y + h - rr}V${y}Z`
}

// ============================================================================
//  Colunas (empilhadas por série, ou uma série com destaque)
// ============================================================================
export function Colunas({ rotulos, titulos = rotulos, series, tipo = 'brl', destaque, altura = 220, legenda = true, vazio = 'Nada neste período.' }) {
  const [ref, largura] = useLargura()
  const [ativo, setAtivo] = useState(null)
  const n = rotulos.length
  const totais = rotulos.map((_, i) => series.reduce((t, s) => t + (s.valores[i] || 0), 0))
  const max = Math.max(0, ...totais)
  const { topo, passos } = marcas(max, tipo === 'int')
  const compacto = topo >= 10000
  const fmtV = tipo === 'brl' ? fmt.brl : fmt.int
  const esq = tipo === 'brl' ? (compacto ? 58 : 64) : 34
  const dir = 8
  const cima = 18
  const baixo = 24
  const pw = Math.max(0, largura - esq - dir)
  const ph = altura - cima - baixo
  const banda = n ? pw / n : 0
  const bw = Math.max(2, Math.min(24, banda * 0.62))
  const y = (v) => cima + ph - (v / topo) * ph
  const passoRotulo = Math.max(1, Math.ceil(30 / Math.max(1, banda)))
  const iMax = max > 0 ? totais.indexOf(max) : -1
  const corDe = (s, i) => (destaque && !destaque[i] ? COR.apagado : s.cor)

  const mostrar = (i) => {
    if (i == null) return setAtivo(null)
    setAtivo(i)
  }
  const dica =
    ativo != null
      ? {
          x: esq + banda * ativo + banda / 2,
          y: y(totais[ativo]),
          titulo: titulos[ativo],
          linhas: [
            ...series.filter((s) => series.length === 1 || s.valores[ativo]).map((s) => ({ cor: s.cor, valor: fmtV(s.valores[ativo] || 0), nome: s.nome })),
            ...(series.length > 1 ? [{ valor: fmtV(totais[ativo]), nome: 'no total' }] : []),
          ],
        }
      : null

  return (
    <div>
      {legenda && series.length > 1 && <Legenda itens={series} />}
      <div ref={ref} className="relative" onPointerLeave={() => mostrar(null)}>
        {largura > 0 && (
          <svg width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label={`Gráfico de colunas: ${series.map((s) => s.nome).join(', ')}`} className="block h-auto max-w-full select-none">
            {passos.map((v) => (
              <g key={v}>
                <line x1={esq} x2={largura - dir} y1={y(v)} y2={y(v)} stroke={v === 0 ? COR.base : COR.grade} strokeWidth="1" shapeRendering="crispEdges" />
                <text x={esq - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize="11" fill={COR.texto2} className="tabular-nums">
                  {rotuloEixo(v, tipo, compacto)}
                </text>
              </g>
            ))}
            {rotulos.map((r, i) => {
              const cx = esq + banda * i + banda / 2
              let base = 0
              const visiveis = series.filter((s) => (s.valores[i] || 0) > 0)
              return (
                <g key={i}>
                  {ativo === i && <rect x={esq + banda * i} y={cima} width={banda} height={ph} fill="#f1f4f9" />}
                  {visiveis.map((s, k) => {
                    const v = s.valores[i]
                    const y0 = y(base)
                    base += v
                    const y1 = y(base)
                    const ultimo = k === visiveis.length - 1
                    // 2 px de respiro entre um segmento e o de cima.
                    const h = Math.max(0, y0 - y1 - (ultimo ? 0 : 2))
                    const d = ultimo ? barraTopo(cx - bw / 2, y1, bw, h, 4) : `M${cx - bw / 2},${y1 + 2}h${bw}v${h}h${-bw}Z`
                    return <path key={s.id || s.nome} d={d} fill={corDe(s, i)} />
                  })}
                  {i % passoRotulo === 0 && (
                    <text x={cx} y={altura - 7} textAnchor="middle" fontSize="11" fill={COR.texto2}>
                      {r}
                    </text>
                  )}
                </g>
              )
            })}
            {iMax >= 0 && (
              <text x={esq + banda * iMax + banda / 2} y={y(max) - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill={COR.texto} className="tabular-nums">
                {tipo === 'brl' ? rotuloEixo(Math.round(max), 'brl', max >= 10000) : fmt.int(max)}
              </text>
            )}
            {/* Áreas de toque: a coluna inteira, maior que a barra. */}
            {rotulos.map((_, i) => (
              <rect
                key={`h${i}`}
                x={esq + banda * i}
                y={cima}
                width={banda}
                height={ph + baixo}
                fill="transparent"
                tabIndex={0}
                role="img"
                aria-label={`${titulos[i]}: ${fmtV(totais[i])}`}
                onPointerEnter={() => mostrar(i)}
                onFocus={() => mostrar(i)}
                onBlur={() => mostrar(null)}
                className="outline-none"
              />
            ))}
            {max === 0 && (
              <text x={esq + pw / 2} y={cima + ph / 2} textAnchor="middle" fontSize="13" fill={COR.texto2}>
                {vazio}
              </text>
            )}
          </svg>
        )}
        {!largura && <div style={{ height: altura }} />}
        <Dica dica={dica} largura={largura} />
      </div>
    </div>
  )
}

// ============================================================================
//  Linhas (acumulado do período x período anterior), com mira e dica
// ============================================================================
export function Linhas({ rotulos, titulos = rotulos, series, tipo = 'brl', altura = 220 }) {
  const [ref, largura] = useLargura()
  const [ativo, setAtivo] = useState(null)
  const gid = useId().replace(/:/g, '')
  const n = rotulos.length
  const todos = series.flatMap((s) => s.valores.filter((v) => v != null))
  const max = Math.max(0, ...todos)
  const { topo, passos } = marcas(max, tipo === 'int')
  const compacto = topo >= 10000
  const fmtV = tipo === 'brl' ? fmt.brl : fmt.int
  const esq = tipo === 'brl' ? (compacto ? 58 : 64) : 34
  const dir = 16
  const cima = 22
  const baixo = 24
  const pw = Math.max(0, largura - esq - dir)
  const ph = altura - cima - baixo
  const x = (i) => esq + (n <= 1 ? pw / 2 : (i / (n - 1)) * pw)
  const y = (v) => cima + ph - (v / topo) * ph
  const passoRotulo = Math.max(1, Math.ceil(34 / Math.max(1, n > 1 ? pw / (n - 1) : pw)))
  const caminho = (vals) => {
    let d = ''
    vals.forEach((v, i) => {
      if (v == null) return
      d += `${d && vals[i - 1] != null ? 'L' : 'M'}${x(i)},${y(v)}`
    })
    return d
  }
  const ultimoIdx = (vals) => {
    for (let i = vals.length - 1; i >= 0; i--) if (vals[i] != null) return i
    return -1
  }
  const principal = series[0]
  const iFim = ultimoIdx(principal.valores)
  const area = iFim >= 0 ? `${caminho(principal.valores.slice(0, iFim + 1))}L${x(iFim)},${y(0)}L${x(0)},${y(0)}Z` : ''

  const mover = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left - esq
    setAtivo(Math.max(0, Math.min(n - 1, Math.round(n <= 1 ? 0 : (px / pw) * (n - 1)))))
  }
  const teclas = (e) => {
    if (e.key === 'ArrowRight') setAtivo((a) => Math.min(n - 1, (a ?? -1) + 1))
    else if (e.key === 'ArrowLeft') setAtivo((a) => Math.max(0, (a ?? n) - 1))
    else return
    e.preventDefault()
  }
  const dica =
    ativo != null
      ? {
          x: x(ativo),
          y: cima + 4,
          titulo: titulos[ativo],
          linhas: series.map((s) => ({ cor: s.cor, valor: s.valores[ativo] == null ? '—' : fmtV(s.valores[ativo]), nome: s.nome })),
        }
      : null

  return (
    <div>
      <Legenda itens={series} linha />
      <div ref={ref} className="relative">
        {largura > 0 && (
          <svg width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label={`Gráfico de linhas: ${series.map((s) => s.nome).join(' e ')}`} className="block h-auto max-w-full select-none">
            <defs>
              <linearGradient id={`g${gid}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={principal.cor} stopOpacity="0.14" />
                <stop offset="1" stopColor={principal.cor} stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {passos.map((v) => (
              <g key={v}>
                <line x1={esq} x2={largura - dir} y1={y(v)} y2={y(v)} stroke={v === 0 ? COR.base : COR.grade} strokeWidth="1" shapeRendering="crispEdges" />
                <text x={esq - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize="11" fill={COR.texto2} className="tabular-nums">
                  {rotuloEixo(v, tipo, compacto)}
                </text>
              </g>
            ))}
            {rotulos.map((r, i) =>
              i % passoRotulo === 0 ? (
                <text key={i} x={x(i)} y={altura - 7} textAnchor="middle" fontSize="11" fill={COR.texto2}>
                  {r}
                </text>
              ) : null
            )}
            {area && <path d={area} fill={`url(#g${gid})`} />}
            {[...series].reverse().map((s) => (
              <path key={s.nome} d={caminho(s.valores)} fill="none" stroke={s.cor} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {ativo != null && <line x1={x(ativo)} x2={x(ativo)} y1={cima} y2={cima + ph} stroke={COR.base} strokeWidth="1" />}
            {series.map((s) => {
              const i = ativo != null && s.valores[ativo] != null ? ativo : ultimoIdx(s.valores)
              if (i < 0) return null
              return <circle key={s.nome} cx={x(i)} cy={y(s.valores[i])} r="4.5" fill={s.cor} stroke={COR.superficie} strokeWidth="2" />
            })}
            {iFim >= 0 && ativo == null && (
              <text x={Math.min(x(iFim), largura - dir)} y={y(principal.valores[iFim]) - 10} textAnchor={x(iFim) > largura - 70 ? 'end' : 'middle'} fontSize="12" fontWeight="700" fill={COR.texto} className="tabular-nums">
                {fmtV(principal.valores[iFim])}
              </text>
            )}
            <rect
              x={esq - 8}
              y={cima}
              width={pw + 16}
              height={ph}
              fill="transparent"
              tabIndex={0}
              role="img"
              aria-label={`Use as setas para ver os valores. ${principal.nome}: ${iFim >= 0 ? fmtV(principal.valores[iFim]) : 'sem valores'}`}
              onPointerMove={mover}
              onPointerLeave={() => setAtivo(null)}
              onFocus={() => setAtivo(iFim >= 0 ? iFim : 0)}
              onBlur={() => setAtivo(null)}
              onKeyDown={teclas}
              className="outline-none"
            />
          </svg>
        )}
        {!largura && <div style={{ height: altura }} />}
        <Dica dica={dica} largura={largura} />
      </div>
    </div>
  )
}

// ============================================================================
//  Barras horizontais em ranking (uma cor), valor na ponta
// ============================================================================
export function Ranking({ itens, tipo = 'brl', valor = (i) => i.valor, detalhe, cor = COR.azul, vazio = 'Nada neste período.' }) {
  const [dica, setDica] = useState(null)
  const ref = useRef(null)
  const max = Math.max(0, ...itens.map(valor))
  const fmtV = tipo === 'brl' ? fmt.brl : fmt.int
  if (!itens.length || max === 0) return <p className="py-6 text-center text-sm" style={{ color: COR.texto2 }}>{vazio}</p>
  const mostrar = (e, it) => {
    if (!detalhe || !ref.current) return
    const r = ref.current.getBoundingClientRect()
    const alvo = e.currentTarget.getBoundingClientRect()
    setDica({ x: alvo.left - r.left + alvo.width / 2, y: alvo.top - r.top, titulo: it.nome, linhas: detalhe(it) })
  }
  return (
    // Três colunas: nome | trilho da barra (proporcional) | valor.
    <div ref={ref} className="relative grid grid-cols-[minmax(5.5rem,34%)_1fr_auto] items-center gap-x-3 gap-y-2.5" onPointerLeave={() => setDica(null)}>
      {itens.map((it, i) => {
        const v = valor(it)
        const pct = max ? (v / max) * 100 : 0
        return (
          <div
            key={it.id ?? `${it.nome}-${i}`}
            tabIndex={detalhe ? 0 : undefined}
            onPointerEnter={(e) => mostrar(e, it)}
            onFocus={(e) => mostrar(e, it)}
            onBlur={() => setDica(null)}
            className="col-span-3 grid grid-cols-subgrid items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-cyan-200"
          >
            <span className="truncate text-sm text-navy-800" title={it.nome}>
              {it.nome}
            </span>
            <span className="block h-3">
              <span className="block h-full rounded-r-[4px]" style={{ width: `${pct}%`, minWidth: v > 0 ? 3 : 0, background: cor }} />
            </span>
            <span className="text-right text-xs font-semibold tabular-nums text-navy-900">{fmtV(v)}</span>
          </div>
        )
      })}
      <Dica dica={dica} largura={ref.current?.offsetWidth || 300} />
    </div>
  )
}

// ============================================================================
//  Partes de um todo: barra segmentada fina + lista com os números
// ============================================================================
export function Partes({ partes, tipo = 'brl', vazio = 'Nada neste período.' }) {
  const total = partes.reduce((t, p) => t + (p.valor || 0), 0)
  const fmtV = tipo === 'brl' ? fmt.brl : fmt.int
  if (!total) return <p className="py-6 text-center text-sm" style={{ color: COR.texto2 }}>{vazio}</p>
  const visiveis = partes.filter((p) => p.valor > 0)
  return (
    <div>
      <div className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={visiveis.map((p) => `${p.nome}: ${fmt.pct(p.valor / total)}`).join(', ')}>
        {visiveis.map((p) => (
          <span key={p.nome} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(p.valor / total) * 100}%`, background: p.cor }} title={`${p.nome}: ${fmtV(p.valor)}`} />
        ))}
      </div>
      <ul className="mt-4 space-y-2">
        {partes.map((p) => (
          <li key={p.nome} className="flex items-center gap-2 text-sm">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: p.cor }} />
            <span className="min-w-0 flex-1 truncate text-navy-800">{p.nome}</span>
            <span className="font-semibold tabular-nums text-navy-900">{fmtV(p.valor)}</span>
            <span className="w-12 text-right text-xs tabular-nums" style={{ color: COR.texto2 }}>
              {fmt.pct(p.valor / total)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Barra segmentada alta (um todo em poucas partes, com a % escrita em cada bloco).
export function BarraAlta({ partes, tipo = 'int' }) {
  const ref = useRef(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  const total = partes.reduce((t, p) => t + (p.valor || 0), 0)
  const fmtV = tipo === 'brl' ? fmt.brl : fmt.int
  if (!total) return <p className="py-6 text-center text-sm" style={{ color: COR.texto2 }}>Nada neste período.</p>
  const visiveis = partes.filter((p) => p.valor > 0)
  return (
    <div>
      <div ref={ref} className="flex h-7 w-full gap-[2px]" role="img" aria-label={visiveis.map((p) => `${p.nome}: ${fmtV(p.valor)}`).join(', ')}>
        {visiveis.map((p) => {
          const largura = (p.valor / total) * w
          const texto = fmt.pct(p.valor / total)
          return (
            <span
              key={p.nome}
              title={`${p.nome}: ${fmtV(p.valor)} (${texto})`}
              className="flex h-full items-center rounded-[4px] px-2 text-xs font-semibold"
              style={{ width: `${(p.valor / total) * 100}%`, background: p.cor, color: textoSobre(p.cor) }}
            >
              {largura >= texto.length * 7 + 16 ? texto : ''}
            </span>
          )
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: COR.texto2 }}>
        {visiveis.map((p) => (
          <span key={p.nome} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: p.cor }} />
            {p.nome} · {fmtV(p.valor)}
          </span>
        ))}
      </div>
    </div>
  )
}

// ============================================================================
//  Entradas (para cima) e saídas (para baixo) em torno da linha do zero
// ============================================================================
export function EntradasSaidas({ rotulos, titulos = rotulos, entradas, saidas, destaque, altura = 200, nomes = ['Entraram', 'Saíram'] }) {
  const [ref, largura] = useLargura()
  const [ativo, setAtivo] = useState(null)
  const n = rotulos.length
  const maxE = Math.max(1, ...entradas)
  const maxS = Math.max(1, ...saidas)
  const { topo: topoE } = marcas(maxE, true)
  const { topo: topoS } = marcas(maxS, true)
  const esq = 34
  const dir = 8
  const cima = 18
  const baixo = 24
  const pw = Math.max(0, largura - esq - dir)
  const ph = altura - cima - baixo
  // Mesma escala para cima e para baixo; o zero fica onde a proporção pede.
  const escala = ph / (topoE + topoS)
  const zero = cima + topoE * escala
  const banda = n ? pw / n : 0
  const bw = Math.max(2, Math.min(24, banda * 0.62))
  const passoRotulo = Math.max(1, Math.ceil(30 / Math.max(1, banda)))
  const corE = (i) => (destaque && !destaque[i] ? COR.apagado : COR.azul)
  const corS = (i) => (destaque && !destaque[i] ? '#e3c5c5' : COR.vermelho)
  const dica =
    ativo != null
      ? {
          x: esq + banda * ativo + banda / 2,
          y: zero - entradas[ativo] * escala,
          titulo: titulos[ativo],
          linhas: [
            { cor: COR.azul, valor: fmt.int(entradas[ativo]), nome: nomes[0] },
            { cor: COR.vermelho, valor: fmt.int(saidas[ativo]), nome: nomes[1] },
            { valor: `${entradas[ativo] - saidas[ativo] >= 0 ? '+' : ''}${entradas[ativo] - saidas[ativo]}`, nome: 'saldo' },
          ],
        }
      : null
  return (
    <div>
      <Legenda
        itens={[
          { nome: nomes[0], cor: COR.azul },
          { nome: nomes[1], cor: COR.vermelho },
        ]}
      />
      <div ref={ref} className="relative" onPointerLeave={() => setAtivo(null)}>
        {largura > 0 && (
          <svg width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label={`${nomes[0]} e ${nomes[1].toLowerCase()} por mês`} className="block h-auto max-w-full select-none">
            {[topoE, topoE / 2].map((v) => (
              <g key={`e${v}`}>
                <line x1={esq} x2={largura - dir} y1={zero - v * escala} y2={zero - v * escala} stroke={COR.grade} shapeRendering="crispEdges" />
                <text x={esq - 6} y={zero - v * escala} dy="0.32em" textAnchor="end" fontSize="11" fill={COR.texto2}>
                  {fmt.int(v)}
                </text>
              </g>
            ))}
            {topoS > 0 && (
              <g>
                <line x1={esq} x2={largura - dir} y1={zero + topoS * escala} y2={zero + topoS * escala} stroke={COR.grade} shapeRendering="crispEdges" />
                <text x={esq - 6} y={zero + topoS * escala} dy="0.32em" textAnchor="end" fontSize="11" fill={COR.texto2}>
                  −{fmt.int(topoS)}
                </text>
              </g>
            )}
            {rotulos.map((r, i) => {
              const cx = esq + banda * i + banda / 2
              const he = entradas[i] * escala
              const hs = saidas[i] * escala
              return (
                <g key={i}>
                  {ativo === i && <rect x={esq + banda * i} y={cima} width={banda} height={ph} fill="#f1f4f9" />}
                  <path d={barraTopo(cx - bw / 2, zero - he, bw, Math.max(0, he - 1), 4)} fill={corE(i)} />
                  <path d={barraBase(cx - bw / 2, zero + 1, bw, Math.max(0, hs - 1), 4)} fill={corS(i)} />
                  {i % passoRotulo === 0 && (
                    <text x={cx} y={altura - 7} textAnchor="middle" fontSize="11" fill={COR.texto2}>
                      {r}
                    </text>
                  )}
                </g>
              )
            })}
            <line x1={esq} x2={largura - dir} y1={zero} y2={zero} stroke={COR.base} shapeRendering="crispEdges" />
            {rotulos.map((_, i) => (
              <rect
                key={`h${i}`}
                x={esq + banda * i}
                y={cima}
                width={banda}
                height={ph + baixo}
                fill="transparent"
                tabIndex={0}
                role="img"
                aria-label={`${titulos[i]}: ${nomes[0].toLowerCase()} ${entradas[i]}, ${nomes[1].toLowerCase()} ${saidas[i]}`}
                onPointerEnter={() => setAtivo(i)}
                onFocus={() => setAtivo(i)}
                onBlur={() => setAtivo(null)}
                className="outline-none"
              />
            ))}
          </svg>
        )}
        {!largura && <div style={{ height: altura }} />}
        <Dica dica={dica} largura={largura} />
      </div>
    </div>
  )
}

// ============================================================================
//  Medidor (valor contra uma meta) — trilho no tom claro da mesma cor
// ============================================================================
export function Medidor({ rotulo, valor, meta, unidade, formato = fmt.int }) {
  const pct = meta > 0 ? Math.min(1, valor / meta) : 0
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
        <span className="text-navy-800">{rotulo}</span>
        <span className="tabular-nums text-navy-900">
          <strong>{formato(valor)}</strong>
          <span style={{ color: COR.texto2 }}>
            {' '}
            de {fmt.int(meta)} {unidade} · {fmt.pct(meta > 0 ? valor / meta : 0)}
          </span>
        </span>
      </div>
      <div className="h-2.5 w-full rounded-full" style={{ background: COR.azulClaro }} role="meter" aria-valuemin={0} aria-valuemax={meta} aria-valuenow={valor} aria-label={rotulo}>
        <div className="h-full rounded-full" style={{ width: `${pct * 100}%`, background: COR.azul, minWidth: valor > 0 ? 6 : 0 }} />
      </div>
    </div>
  )
}

// ============================================================================
//  Números do topo: destaque principal e cartões com a variação
// ============================================================================
export function Variacao({ atual, antes, rotuloAntes, bomSeSobe = true }) {
  if (!(antes > 0)) {
    if (atual > 0) return <span className="text-xs" style={{ color: COR.texto2 }}>sem valores no {rotuloAntes} para comparar</span>
    return null
  }
  const v = (atual - antes) / antes
  const igual = Math.abs(v) < 0.005
  const sobe = v > 0
  const bom = igual ? null : sobe === bomSeSobe
  const Icone = igual ? Minus : sobe ? ArrowUpRight : ArrowDownRight
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-xs">
      <span className="inline-flex items-center gap-0.5 font-bold" style={{ color: bom == null ? COR.texto2 : bom ? COR.verdeTexto : COR.vermelhoTexto }}>
        <Icone className="h-3.5 w-3.5" />
        {igual ? 'igual' : `${sobe ? '+' : '−'}${fmt.pct(Math.abs(v))}`}
      </span>
      <span style={{ color: COR.texto2 }}>vs {rotuloAntes}</span>
    </span>
  )
}

// Mini colunas da tendência (últimos 12 meses ou 5 anos): cinza, com o período escolhido em azul.
export function Tendencia({ valores, destaque, rotulos }) {
  const [ref, w] = useLargura()
  const h = 52
  const max = Math.max(1, ...valores)
  const n = valores.length
  const banda = n ? w / n : 0
  const bw = Math.max(2, Math.min(18, banda * 0.6))
  return (
    <div ref={ref} aria-hidden="true">
      {w > 0 && (
        <svg width={w} height={h + 14} viewBox={`0 0 ${w} ${h + 14}`} className="block h-auto max-w-full">
          <line x1="0" x2={w} y1={h} y2={h} stroke={COR.base} shapeRendering="crispEdges" />
          {valores.map((v, i) => {
            const bh = Math.max(v > 0 ? 2 : 0, (v / max) * (h - 4))
            const x = (i + 0.5) * banda - bw / 2
            return (
              <g key={i}>
                <path d={barraTopo(x, h - bh, bw, bh, 2)} fill={destaque?.[i] ? COR.azul : COR.apagado} />
                {rotulos && (destaque?.[i] || i === 0 || i === n - 1) && (
                  <text x={i === 0 ? x : i === n - 1 ? x + bw : (i + 0.5) * banda} y={h + 12} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize="10" fill={COR.texto2}>
                    {rotulos[i]}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}

export function Destaque({ rotulo, valor, detalhe, variacao, tendencia }) {
  return (
    <section className="flex h-full break-inside-avoid flex-col rounded-2xl border border-navy-100 bg-white p-5">
      <p className="text-sm font-semibold text-navy-600">{rotulo}</p>
      <p className="mt-1 font-sans text-4xl font-bold tracking-tight text-navy-900 sm:text-5xl">{valor}</p>
      <div className="mt-2 space-y-1">
        {variacao}
        {detalhe && <p className="text-xs text-navy-500">{detalhe}</p>}
      </div>
      {tendencia && <div className="mt-auto pt-5">{tendencia}</div>}
    </section>
  )
}

export function Numero({ rotulo, valor, variacao, nota }) {
  return (
    <section className="h-full break-inside-avoid rounded-2xl border border-navy-100 bg-white p-4">
      <p className="text-xs font-semibold text-navy-500">{rotulo}</p>
      <p className="mt-1 text-2xl font-bold text-navy-900">{valor}</p>
      <div className="mt-1 min-h-[1rem]">{variacao}</div>
      {nota && <p className="mt-1 text-[11px] text-navy-400">{nota}</p>}
    </section>
  )
}

