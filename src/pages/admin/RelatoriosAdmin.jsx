import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, HandHeart, Loader2, Pencil, Plus, Printer, ShoppingBag, Trash2 } from 'lucide-react'
import { useStore } from '../../store/StoreContext'
import { isSupabaseEnabled, supabase } from '../../lib/supabaseClient'
import {
  DESTINOS,
  FILTROS_DESTINO,
  FORMAS_MANUAIS,
  SERIES_DOACAO,
  SERIES_LOJA,
  TIPOS_PERIODO,
  csvContador,
  csvDoacoes,
  csvLoja,
  dataBRdia,
  deslocar,
  extratoContador,
  filtroDestino,
  formaPedido,
  hojeBelem,
  periodo,
  periodoDoDia,
  relatorioDoacoes,
  relatorioLoja,
} from '../../lib/relatorios'
import { PageTitle } from './ui'
import RegistrarDoacao from './relatorios/RegistrarDoacao'
import { Cartao, Colunas, Destaque, EntradasSaidas, Linhas, Medidor, Numero, Partes, Ranking, TabelaDados, Tendencia, Variacao, fmt } from './relatorios/Graficos'

// ============================================================================
//  Relatórios: doações e loja, por mês, trimestre, semestre ou ano.
//  Os números saem de src/lib/relatorios.js; aqui é só a tela.
// ============================================================================

const ANO_MINIMO = 2024
const nomeFonte = Object.fromEntries(SERIES_DOACAO.map((s) => [s.id, s.nome]))
const COR_ANTERIOR = '#9aa3b2'

// Traz todas as linhas de doacoes_online (de 1000 em 1000).
async function carregarDoacoesOnline() {
  if (!isSupabaseEnabled) return []
  const lista = []
  for (let de = 0; de < 20000; de += 1000) {
    const { data, error } = await supabase.from('doacoes_online').select('data').neq('id', 'config-recibo').order('created_at', { ascending: true }).order('id').range(de, de + 999)
    if (error) throw new Error(/relation|does not exist|schema cache/i.test(error.message) ? 'A tabela de doações online ainda não existe no Supabase.' : error.message)
    lista.push(...(data || []).map((r) => r.data))
    if (!data || data.length < 1000) break
  }
  return lista
}

function baixar(nome, texto) {
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Período na URL (?aba=loja&tipo=trimestre&ano=2026&i=3), para o link e o F5 manterem a tela.
function usePeriodoNaUrl() {
  const [params, setParams] = useSearchParams()
  const hoje = hojeBelem()
  const aba = ['loja', 'contador'].includes(params.get('aba')) ? params.get('aba') : 'doacoes'
  const destino = filtroDestino(params.get('destino')).id
  const tipo = TIPOS_PERIODO.some((t) => t.id === params.get('tipo')) ? params.get('tipo') : 'mes'
  const ano = Number(params.get('ano'))
  const idx = Number(params.get('i'))
  const qtd = 12 / TIPOS_PERIODO.find((t) => t.id === tipo).meses
  let p = ano >= ANO_MINIMO && ano <= Number(hoje.slice(0, 4)) && idx >= 0 && idx < qtd ? periodo(tipo, ano, idx) : periodoDoDia(tipo, hoje)
  if (p.inicio > hoje) p = periodoDoDia(tipo, hoje)
  const ir = (mudar) => {
    const novo = { aba, tipo: p.tipo, ano: p.ano, i: p.idx, destino, ...mudar }
    setParams({ aba: novo.aba, tipo: novo.tipo, ano: String(novo.ano), i: String(novo.i), ...(novo.destino !== 'todos' ? { destino: novo.destino } : {}) }, { replace: true })
  }
  return {
    aba,
    p,
    hoje,
    destino,
    setDestino: (d) => ir({ destino: d }),
    setAba: (a) => ir({ aba: a }),
    // Ao trocar o tipo, fica no período que contém o último dia já visto.
    setTipo: (t) => {
      const q = periodoDoDia(t, p.fim < hoje ? p.fim : hoje)
      ir({ tipo: t, ano: q.ano, i: q.idx })
    },
    andar: (n) => {
      const q = deslocar(p, n)
      if (q.inicio > hoje || q.ano < ANO_MINIMO) return
      ir({ ano: q.ano, i: q.idx })
    },
  }
}

export default function RelatoriosAdmin() {
  const { orders, doacoes, produtos, categorias, lojas, settings } = useStore()
  const { aba, p, hoje, destino, setDestino, setAba, setTipo, andar } = usePeriodoNaUrl()
  const nomeDestino = destino === 'todos' ? '' : filtroDestino(destino).nome
  const [online, setOnline] = useState(null)
  const [erro, setErro] = useState('')
  const [lancando, setLancando] = useState(null) // null | {} (nova) | doação lançada (editar)
  const [aviso, setAviso] = useState('')
  const [incluirLoja, setIncluirLoja] = useState(() => {
    try {
      return localStorage.getItem('apham:contador-loja') === '1'
    } catch {
      return false
    }
  })
  const mudarIncluirLoja = (v) => {
    setIncluirLoja(v)
    try {
      localStorage.setItem('apham:contador-loja', v ? '1' : '0')
    } catch {
      /* sem armazenamento: só não lembra a escolha */
    }
  }
  const manuais = useMemo(() => (online || []).filter((d) => d.tipo === 'manual'), [online])
  const lancada = (d) => {
    setOnline((l) => [...(l || []).filter((x) => x.id !== d.id), d])
    setLancando(null)
    setAviso(`Doação de ${fmt.brl(d.valor)} (${dataBRdia(d.dia)}) salva. Ela já aparece nos relatórios.`)
    setTimeout(() => setAviso(''), 6000)
  }
  const excluir = async (d) => {
    if (!window.confirm(`Excluir a doação de ${fmt.brl(d.valor)} de ${d.nome || 'Anônimo'} (${dataBRdia(d.dia)})?`)) return
    const { error } = await supabase.from('doacoes_online').delete().eq('id', d.id)
    if (error) return window.alert(`Não consegui excluir: ${error.message}`)
    setOnline((l) => (l || []).filter((x) => x.id !== d.id))
  }

  useEffect(() => {
    let vivo = true
    carregarDoacoesOnline()
      .then((l) => vivo && setOnline(l))
      .catch((e) => {
        if (!vivo) return
        setErro(e.message)
        setOnline([])
      })
    return () => {
      vivo = false
    }
  }, [])

  const rDoacoes = useMemo(() => (online ? relatorioDoacoes({ online, lei: doacoes, periodo: p, settings, hoje, destino }) : null), [online, doacoes, p.tipo, p.ano, p.idx, settings, hoje, destino]) // eslint-disable-line react-hooks/exhaustive-deps
  const rContador = useMemo(() => (online ? extratoContador({ online, lei: doacoes, pedidos: orders, periodo: p, incluirLoja, destino }) : null), [online, doacoes, orders, p.tipo, p.ano, p.idx, incluirLoja, destino]) // eslint-disable-line react-hooks/exhaustive-deps
  const rLoja = useMemo(() => relatorioLoja({ pedidos: orders, produtos, categorias, lojas, periodo: p, hoje }), [orders, produtos, categorias, lojas, p.tipo, p.ano, p.idx, hoje]) // eslint-disable-line react-hooks/exhaustive-deps

  const temProximo = deslocar(p, 1).inicio <= hoje
  const temAnterior = deslocar(p, -1).ano >= ANO_MINIMO
  const emAndamento = hoje >= p.inicio && hoje <= p.fim

  const planilha = () => {
    const sufixo = `${p.tipo}-${p.ano}${p.tipo === 'ano' ? '' : `-${p.idx + 1}`}${aba !== 'loja' && destino !== 'todos' ? `-${destino === 'unica' ? 'livres' : destino === 'lei' ? 'lei-de-incentivo' : `${destino}s`}` : ''}`
    if (aba === 'loja') baixar(`relatorio-loja-${sufixo}.csv`, csvLoja(rLoja))
    else if (aba === 'contador') rContador && baixar(`contador-recebimentos-${sufixo}.csv`, csvContador(rContador.linhas))
    else if (rDoacoes) baixar(`relatorio-doacoes-${sufixo}.csv`, csvDoacoes(rDoacoes))
  }

  return (
    <div>
      {/* Cabeçalho que só aparece no papel/PDF */}
      <div className="mb-6 hidden border-b border-navy-200 pb-4 print:block">
        <p className="text-xs font-semibold uppercase tracking-widest text-navy-500">APHAM · Associação Paraense de Handebol do Marajó</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-navy-900">
          {aba === 'loja' ? 'Relatório da loja' : aba === 'contador' ? 'Recebimentos para a contabilidade' : 'Relatório de doações'} — {aba !== 'loja' && nomeDestino ? `${nomeDestino} — ` : ''}
          {p.rotulo}
        </h1>
        <p className="mt-1 text-xs text-navy-500">
          Gerado em {dataBRdia(hoje)}
          {emAndamento ? ' · período em andamento (números até hoje)' : ''}
        </p>
      </div>

      <div className="print:hidden">
        <PageTitle title="Relatórios" subtitle="Doações e loja por mês, trimestre, semestre ou ano. Passe o mouse (ou toque) nos gráficos para ver os valores.">
          <div className="flex flex-wrap gap-2">
            {aba !== 'loja' && (
              <button type="button" onClick={() => setLancando({})} className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3 py-2 text-sm font-semibold text-white hover:bg-cyan-600" title="Lançar uma doação recebida por fora do site">
                <Plus className="h-4 w-4" />
                <span>Registrar doação</span>
              </button>
            )}
            <button type="button" onClick={planilha} disabled={aba !== 'loja' && !online} className="inline-flex items-center gap-1.5 rounded-xl border border-navy-200 bg-white px-3 py-2 text-sm font-semibold text-navy-700 hover:bg-navy-50 disabled:opacity-50" title="Baixar planilha (abre no Excel)">
              <Download className="h-4 w-4" />
              <span>Planilha</span>
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-xl bg-navy-800 px-3 py-2 text-sm font-semibold text-white hover:bg-navy-900" title="Imprimir ou salvar em PDF">
              <Printer className="h-4 w-4" />
              <span>Imprimir / PDF</span>
            </button>
          </div>
        </PageTitle>
      </div>

      {/* Filtros: tudo numa linha acima dos gráficos */}
      <div className="z-20 -mx-5 mb-6 border-b border-navy-100 bg-paper/95 px-5 py-3 backdrop-blur sm:-mx-8 sm:px-8 lg:sticky lg:top-0 lg:-mx-10 lg:px-10 print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Relatório" className="inline-flex rounded-xl border border-navy-200 bg-white p-1">
            {[
              { id: 'doacoes', nome: 'Doações', Icone: HandHeart },
              { id: 'loja', nome: 'Loja', Icone: ShoppingBag },
              { id: 'contador', nome: 'Contador', Icone: FileSpreadsheet },
            ].map(({ id, nome, Icone }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={aba === id}
                onClick={() => setAba(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${aba === id ? 'bg-navy-800 text-white' : 'text-navy-600 hover:bg-navy-50'}`}
              >
                <Icone className="h-4 w-4" />
                {nome}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl border border-navy-200 bg-white p-1" role="group" aria-label="Tipo de período">
            {TIPOS_PERIODO.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={p.tipo === t.id}
                onClick={() => setTipo(t.id)}
                className={`rounded-lg px-2.5 py-1.5 text-sm font-semibold transition-colors ${p.tipo === t.id ? 'bg-cyan-500 text-white' : 'text-navy-600 hover:bg-navy-50'}`}
              >
                {t.nome}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-xl border border-navy-200 bg-white p-1">
            <button type="button" onClick={() => andar(-1)} disabled={!temAnterior} aria-label="Período anterior" className="rounded-lg p-1.5 text-navy-600 hover:bg-navy-50 disabled:opacity-30">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[10.5rem] px-1 text-center text-sm font-bold text-navy-900" aria-live="polite">
              {p.rotulo}
            </span>
            <button type="button" onClick={() => andar(1)} disabled={!temProximo} aria-label="Próximo período" className="rounded-lg p-1.5 text-navy-600 hover:bg-navy-50 disabled:opacity-30">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {aba !== 'loja' && (
            <div className="inline-flex flex-wrap items-center rounded-xl border border-navy-200 bg-white p-1" role="group" aria-label="Destino das doações">
              <span className="px-2 text-xs font-semibold text-navy-400">Destino</span>
              {FILTROS_DESTINO.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={destino === f.id}
                  onClick={() => setDestino(f.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-sm font-semibold transition-colors ${destino === f.id ? 'bg-navy-800 text-white' : 'text-navy-600 hover:bg-navy-50'}`}
                >
                  {f.nome}
                </button>
              ))}
            </div>
          )}

        </div>
      </div>

      {emAndamento && aba !== 'contador' && (
        <p className="mb-4 rounded-xl bg-cyan-50 px-4 py-2 text-xs text-navy-700 print:hidden">
          Este {p.nomeTipo} ainda está em andamento: os números vão até hoje ({dataBRdia(hoje)}). Para a comparação ser justa, as porcentagens comparam com o {p.nomeTipo} anterior até o mesmo ponto ({dataBRdia(deslocar(p, -1).inicio)} a{' '}
          {dataBRdia(rLoja.comparacao.ate)}).
        </p>
      )}

      {aviso && (
        <p role="status" className="mb-4 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 print:hidden">
          ✓ {aviso}
        </p>
      )}
      {lancando && <RegistrarDoacao inicial={lancando.id ? lancando : null} existentes={manuais} destinoPadrao={destino} onSalvo={lancada} onFechar={() => setLancando(null)} />}

      {aba === 'contador' ? (
        erro ? (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">Não consegui carregar as doações online: {erro}</p>
        ) : rContador ? (
          <RelatorioContador r={rContador} p={p} destino={destino} incluirLoja={incluirLoja} setIncluirLoja={mudarIncluirLoja} baixar={planilha} />
        ) : (
          <p className="flex items-center gap-2 py-16 text-sm text-navy-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
          </p>
        )
      ) : aba === 'doacoes' ? (
        erro ? (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">Não consegui carregar as doações online: {erro}</p>
        ) : rDoacoes ? (
          <RelatorioDoacoes r={rDoacoes} editar={setLancando} excluir={excluir} manuais={manuais} />
        ) : (
          <p className="flex items-center gap-2 py-16 text-sm text-navy-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando as doações…
          </p>
        )
      ) : (
        <RelatorioLoja r={rLoja} />
      )}
    </div>
  )
}

// ----------------------------------------------------------------------------
// "em novembro de 2026", "no 1º trimestre de 2026", "em 2026"
const noPeriodo = (p) => (p.tipo === 'mes' ? `em ${p.rotulo.charAt(0).toLowerCase()}${p.rotulo.slice(1)}` : p.tipo === 'ano' ? `em ${p.ano}` : `no ${p.rotulo}`)
// "mês anterior" ou, com o período em andamento, "mês anterior até 11/11".
const rotuloComparacao = (r) => `${r.anterior.nomeTipo} anterior${r.comparacao.parcial ? ` até ${dataBRdia(r.comparacao.ate).slice(0, 5)}` : ''}`
const titDivisao = (p) => (p.tipo === 'mes' ? 'por dia' : 'por mês')
const titCrescimento = (p) => (p.tipo === 'ano' ? 'Ano a ano' : 'Últimos 12 meses')
const subCrescimento = (p) => (p.tipo === 'ano' ? `Os últimos 5 anos, com ${p.ano} em destaque.` : `Os 12 meses até o fim do período, com ${p.tipo === 'mes' ? 'o mês escolhido' : `o ${p.nomeTipo} escolhido`} em destaque.`)

function Grade({ children, className = '' }) {
  return <div className={`mb-4 grid gap-4 lg:grid-cols-2 print:grid-cols-2 ${className}`}>{children}</div>
}

function tabelaAcumulado(a, nome) {
  return {
    colunas: [
      { id: 'rotulo', nome: '' },
      { id: 'atual', nome, formato: (v) => (v == null ? '—' : fmt.brl(v)) },
      { id: 'anterior', nome: a.rotuloAnterior, formato: (v) => (v == null ? '—' : fmt.brl(v)) },
    ],
    linhas: a.titulos.map((t, i) => ({ rotulo: t, atual: a.atual[i], anterior: a.anterior[i] })),
  }
}
function tabelaSerie(c, nome, formato = fmt.brl) {
  return {
    colunas: [
      { id: 'rotulo', nome: '' },
      { id: 'valor', nome, formato },
    ],
    linhas: c.titulos.map((t, i) => ({ rotulo: `${t}${c.destaque?.[i] ? ' ●' : ''}`, valor: c.valores[i] })),
  }
}

function ListaCompleta({ titulo, total, children }) {
  const [aberta, setAberta] = useState(false)
  if (!total) return null
  return (
    <section className={`mb-4 rounded-2xl border border-navy-100 bg-white p-5 ${aberta ? '' : 'print:hidden'}`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-base font-bold text-navy-900">
          {titulo} <span className="text-sm font-semibold text-navy-400">({total})</span>
        </h3>
        <button type="button" onClick={() => setAberta((v) => !v)} className="rounded-lg px-2 py-1 text-xs font-semibold text-cyan-700 hover:bg-cyan-50 print:hidden">
          {aberta ? 'Esconder' : 'Ver lista completa'}
        </button>
      </div>
      {aberta && <div className="mt-3">{children}</div>}
    </section>
  )
}

// ============================================================================
//  DOAÇÕES
// ============================================================================
function RelatorioDoacoes({ r, editar, excluir, manuais }) {
  const { periodo: p, anterior: ant } = r
  const antCurto = rotuloComparacao(r)
  const d = r.destino // 'todos' | 'padrinho' | 'parceiro' | 'unica' | 'lei'
  const juntos = d === 'todos'
  const campanha = ['todos', 'padrinho', 'parceiro'].includes(d)
  const totais = Object.fromEntries(r.porFonte.map((f) => [f.id, f.valor]))
  const pctMeta = r.ativos.meta ? r.ativos.kits / r.ativos.meta : 0
  const prefixo = juntos ? '' : `${filtroDestino(d).nome} · `
  const quem = d === 'padrinho' ? 'Padrinhos' : d === 'parceiro' ? 'Empresas parceiras' : 'Padrinhos e parceiros'

  // Cartões de meia largura: entram conforme o destino escolhido. Se sobrar um
  // sozinho no fim, ele ocupa a linha inteira.
  const meia = [
    <Cartao key="ritmo" titulo="Ritmo do período" subtitulo={`Quanto já tinha entrado a cada ${p.tipo === 'mes' ? 'dia' : 'mês'}, comparado com ${ant.rotulo}.`} tabela={tabelaAcumulado(r.acumulado, p.rotulo)}>
      <Linhas
        rotulos={r.acumulado.rotulos}
        titulos={r.acumulado.titulos}
        series={[
          { nome: p.rotulo, cor: '#257de0', valores: r.acumulado.atual },
          { nome: ant.rotulo, cor: COR_ANTERIOR, valores: r.acumulado.anterior },
        ]}
      />
    </Cartao>,
    juntos && (
      <Cartao key="origem" titulo="De onde veio o dinheiro" subtitulo="Quanto cada destino somou no período.">
        <Partes partes={r.porFonte} vazio="Nenhuma doação neste período." />
        {r.total > 0 && (
          <p className="mt-4 border-t border-navy-50 pt-3 text-xs text-navy-500">
            {r.porFonte
              .filter((f) => f.qtd)
              .map((f) => `${f.nome}: ${f.qtd} ${f.qtd === 1 ? 'pagamento' : 'pagamentos'}`)
              .join(' · ')}
          </p>
        )}
      </Cartao>
    ),
    <Cartao key="cresc" titulo={`Crescimento: ${titCrescimento(p).toLowerCase()}`} subtitulo={subCrescimento(p)} tabela={tabelaSerie(r.crescimento, 'Arrecadado')}>
      <Colunas rotulos={r.crescimento.rotulos} titulos={r.crescimento.titulos} series={[{ id: 'total', nome: 'Arrecadado', cor: '#257de0', valores: r.crescimento.valores }]} destaque={r.crescimento.destaque} legenda={false} vazio="Ainda sem doações registradas." />
    </Cartao>,
    d !== 'lei' && (
      <Cartao key="formas" titulo="Formas de pagamento" subtitulo={juntos ? 'Padrinhos, parceiros e doações livres (a Lei de Incentivo fica de fora).' : 'Como o dinheiro chegou.'}>
        <Ranking
          itens={r.porForma}
          detalhe={(it) => [
            { valor: fmt.brl(it.valor), nome: 'no período' },
            { valor: fmt.int(it.qtd), nome: it.qtd === 1 ? 'pagamento' : 'pagamentos' },
          ]}
          vazio="Nenhum pagamento neste período."
        />
      </Cartao>
    ),
    campanha && (
      <Cartao
        key="adesoes"
        titulo="Quem entrou e quem saiu"
        subtitulo={`${quem}: entrada = 1º pagamento aprovado; saída = cancelou depois de ter pago.`}
        tabela={{
          colunas: [
            { id: 'rotulo', nome: '' },
            { id: 'e', nome: 'Entraram' },
            { id: 's', nome: 'Saíram' },
            { id: 'saldo', nome: 'Saldo' },
          ],
          linhas: r.adesoes.titulos.map((t, i) => ({ rotulo: t, e: r.adesoes.entradas[i], s: r.adesoes.saidas[i], saldo: r.adesoes.entradas[i] - r.adesoes.saidas[i] })),
        }}
      >
        <EntradasSaidas rotulos={r.adesoes.rotulos} titulos={r.adesoes.titulos} entradas={r.adesoes.entradas} saidas={r.adesoes.saidas} destaque={r.adesoes.destaque} />
      </Cartao>
    ),
    campanha && (
      <Cartao key="campanha" titulo={d === 'parceiro' ? 'Parceiros do Projeto hoje' : 'Campanha Apadrinhe hoje'} subtitulo={`Situação em ${dataBRdia(hojeBelem())}, não depende do período escolhido.`}>
        <div className="space-y-5">
          {d !== 'parceiro' && <Medidor rotulo="Kits garantidos (padrinhos)" valor={r.ativos.kits} meta={r.ativos.meta} unidade="kits" formato={fmt.dec1} />}
          {d !== 'padrinho' && <Medidor rotulo="Empresas parceiras" valor={r.ativos.parceiros} meta={r.ativos.metaParceiros} unidade="empresas" />}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-navy-50 pt-4 text-sm">
          <div>
            <p className="text-xs text-navy-500">Faltam para a meta</p>
            <p className="font-bold text-navy-900">
              {d === 'parceiro' ? `${fmt.int(Math.max(0, r.ativos.metaParceiros - r.ativos.parceiros))} empresas` : `${fmt.dec1(Math.max(0, r.ativos.meta - r.ativos.kits))} kits`}
            </p>
          </div>
          <div>
            <p className="text-xs text-navy-500">Com parcela em atraso</p>
            {(() => {
              const n = d === 'padrinho' ? r.ativos.emAtrasoPadrinhos : d === 'parceiro' ? r.ativos.emAtrasoParceiros : r.ativos.emAtraso
              return <p className={`font-bold ${n ? 'text-amber-700' : 'text-navy-900'}`}>{fmt.int(n)}</p>
            })()}
          </div>
        </div>
        {d !== 'parceiro' && pctMeta >= 1 && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">Meta de kits alcançada!</p>}
      </Cartao>
    ),
  ].filter(Boolean)

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 print:grid-cols-4">
        <div className="col-span-2 lg:row-span-2 print:row-span-2">
          <Destaque
            rotulo={`${prefixo}Arrecadado ${noPeriodo(p)}`}
            valor={fmt.brl(r.total)}
            variacao={<Variacao atual={r.total} antes={r.totalAnt} rotuloAntes={antCurto} />}
            detalhe={`${ant.rotulo}${r.comparacao.parcial ? ' inteiro' : ''}: ${fmt.brl(r.totalAntCheio)}`}
            tendencia={
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-navy-400">{p.tipo === 'ano' ? 'Últimos 5 anos' : 'Últimos 12 meses'}</p>
                <Tendencia valores={r.crescimento.valores} destaque={r.crescimento.destaque} rotulos={r.crescimento.rotulos} />
              </div>
            }
          />
        </div>
        <Numero rotulo="Pagamentos recebidos" valor={fmt.int(r.qtd)} variacao={<Variacao atual={r.qtd} antes={r.qtdAnt} rotuloAntes={antCurto} />} />
        <Numero rotulo={d === 'parceiro' ? 'Empresas que doaram' : 'Doadores'} valor={fmt.int(r.doadores)} variacao={<Variacao atual={r.doadores} antes={r.doadoresAnt} rotuloAntes={antCurto} />} nota={d === 'parceiro' ? 'Empresas que pagaram no período' : 'Pessoas e empresas que doaram no período'} />
        <Numero rotulo="Valor médio por pagamento" valor={fmt.brl(r.ticket)} variacao={<Variacao atual={r.ticket} antes={r.ticketAnt} rotuloAntes={antCurto} />} />
        {campanha ? (
          <Numero
            rotulo={d === 'padrinho' ? 'Novos padrinhos' : d === 'parceiro' ? 'Novas empresas parceiras' : 'Novos padrinhos e parceiros'}
            valor={fmt.int(r.novos)}
            variacao={<Variacao atual={r.novos} antes={r.novosAnt} rotuloAntes={antCurto} />}
            nota={r.saidas ? `${r.saidas} ${r.saidas === 1 ? 'cancelou' : 'cancelaram'} no período` : 'Ninguém cancelou no período'}
          />
        ) : (
          <Numero rotulo="Maior doação do período" valor={fmt.brl(r.maior?.valor || 0)} nota={r.maior ? `${r.maior.nome} · ${dataBRdia(r.maior.dia)}` : 'Nenhuma doação no período'} />
        )}
      </div>

      <Cartao
        className="mb-4"
        titulo={`Arrecadação ${titDivisao(p)}`}
        subtitulo={juntos ? 'Cada cor é um destino do dinheiro. Passe o mouse para ver o detalhe.' : `Somente ${DESTINOS[d]}. Passe o mouse para ver o detalhe.`}
        tabela={{
          colunas: [{ id: 'rotulo', nome: p.tipo === 'mes' ? 'Dia' : 'Mês' }, ...r.evolucao.series.map((s) => ({ id: s.id, nome: s.nome, formato: fmt.brl })), ...(juntos ? [{ id: 'total', nome: 'Total', formato: fmt.brl }] : [])],
          linhas: r.tabela,
          rodape: { rotulo: 'Total', ...totais, total: r.total },
        }}
      >
        <Colunas rotulos={r.evolucao.rotulos} titulos={r.evolucao.titulos} series={r.evolucao.series} altura={260} vazio="Nenhuma doação neste período." />
      </Cartao>

      <div className="mb-4 grid gap-4 lg:grid-cols-2 print:grid-cols-2">
        {meia.map((c, i) =>
          i === meia.length - 1 && meia.length % 2 ? (
            <div key={c.key} className="lg:col-span-2 print:col-span-2">
              {c}
            </div>
          ) : (
            c
          )
        )}
      </div>

      <Cartao className="mb-4" titulo="Maiores doadores do período" subtitulo="Somando todos os pagamentos de cada pessoa ou empresa.">
        <Ranking
          itens={r.maiores}
          detalhe={(it) => [
            { valor: fmt.brl(it.valor), nome: 'no período' },
            { valor: fmt.int(it.qtd), nome: it.qtd === 1 ? 'pagamento' : 'pagamentos' },
            { valor: nomeFonte[it.fonte] || '', nome: '' },
          ]}
          vazio="Nenhuma doação neste período."
        />
      </Cartao>

      {d !== 'lei' && <LancadasAMao r={r} manuais={manuais} editar={editar} excluir={excluir} />}

      <ListaCompleta titulo="Todos os pagamentos do período" total={r.eventos.length}>
        <TabelaDados
          colunas={[
            { id: 'data', nome: 'Data' },
            { id: 'destino', nome: 'Destino', texto: true },
            { id: 'nome', nome: 'Doador(a)', texto: true },
            { id: 'forma', nome: 'Forma', texto: true },
            { id: 'valor', nome: 'Valor', formato: fmt.brl },
          ]}
          linhas={r.eventos.map((e) => ({ data: dataBRdia(e.dia), destino: e.destino, nome: e.manual ? `${e.nome} (lançada à mão)` : e.nome, forma: e.forma || '—', valor: e.valor }))}
          rodape={{ data: 'Total', valor: r.total }}
        />
      </ListaCompleta>
    </div>
  )
}

// Doações recebidas por fora do site e lançadas no painel (editar/excluir).
function LancadasAMao({ r, manuais, editar, excluir }) {
  const doPeriodo = r.eventos.filter((e) => e.manual)
  const porId = Object.fromEntries(manuais.map((d) => [d.id, d]))
  const total = doPeriodo.reduce((t, e) => t + e.valor, 0)
  return (
    <section className="mb-4 break-inside-avoid rounded-2xl border border-navy-100 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold text-navy-900">
            Recebidas por fora do site <span className="text-sm font-semibold text-navy-400">({doPeriodo.length})</span>
          </h3>
          <p className="mt-0.5 text-xs text-navy-500">Pix direto na chave da APHAM, transferência, depósito ou dinheiro, lançados à mão.</p>
        </div>
        {doPeriodo.length > 0 && <p className="text-sm font-bold tabular-nums text-navy-900">{fmt.brl(total)}</p>}
      </div>
      {doPeriodo.length === 0 ? (
        <p className="rounded-xl bg-paper px-4 py-3 text-sm text-navy-500">
          Nenhuma neste período. Recebeu um Pix direto na chave, uma transferência ou dinheiro? Clique em <strong className="text-navy-800">Registrar doação</strong>, lá em cima.
        </p>
      ) : (
        <ul className="divide-y divide-navy-50">
          {doPeriodo.map((e) => {
            const d = porId[e.id]
            return (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                <span className="w-20 shrink-0 tabular-nums text-navy-500">{dataBRdia(e.dia)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-navy-900">{e.nome}</span>
                  <span className="block truncate text-xs text-navy-500">
                    {e.destino} · {e.forma}
                    {e.obs ? ` · ${e.obs}` : ''}
                  </span>
                </span>
                <span className="font-bold tabular-nums text-navy-900">{fmt.brl(e.valor)}</span>
                {d && (
                  <span className="flex gap-1 print:hidden">
                    <button type="button" onClick={() => editar(d)} aria-label={`Editar a doação de ${e.nome}`} className="rounded-lg p-1.5 text-navy-500 hover:bg-navy-50 hover:text-navy-800">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => excluir(d)} aria-label={`Excluir a doação de ${e.nome}`} className="rounded-lg p-1.5 text-navy-500 hover:bg-red-50 hover:text-red-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// ============================================================================
//  CONTADOR: espelho do extrato (recebimentos), para o sistema contábil
// ============================================================================
function RelatorioContador({ r, p, destino, incluirLoja, setIncluirLoja, baixar }) {
  const qtdManuais = r.linhas.filter((l) => l.manual).length
  return (
    <div>
      <section className="mb-4 break-inside-avoid rounded-2xl border border-navy-100 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <h3 className="font-display text-base font-bold text-navy-900">
              Recebimentos de {p.tipo === 'ano' ? p.ano : p.rotulo.charAt(0).toLowerCase() + p.rotulo.slice(1)}
              {destino !== 'todos' && <span className="text-navy-500"> · só {DESTINOS[destino]}</span>}
            </h3>
            <p className="mt-1 text-sm text-navy-600">
              Uma linha por valor recebido, como no extrato: <strong>data, valor, nome e destino</strong>. O arquivo vem limpo (sem título nem total) para importar direto no sistema contábil. Valores brutos, antes da tarifa do Mercado Pago.
            </p>
            {destino === 'todos' ? (
              <label className="mt-3 inline-flex items-center gap-2 text-sm text-navy-800 print:hidden">
                <input type="checkbox" checked={incluirLoja} onChange={(e) => setIncluirLoja(e.target.checked)} className="h-4 w-4" />
                Incluir também as vendas da loja
              </label>
            ) : (
              <p className="mt-3 text-xs text-navy-500 print:hidden">Para ver todos os destinos no mesmo arquivo, escolha “Todos juntos” em Destino.</p>
            )}
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold text-navy-500">Total recebido</p>
            <p className="text-3xl font-bold tabular-nums text-navy-900">{fmt.brl(r.total)}</p>
            <p className="text-xs text-navy-500">
              {fmt.int(r.linhas.length)} {r.linhas.length === 1 ? 'lançamento' : 'lançamentos'}
              {qtdManuais ? ` · ${qtdManuais} lançado${qtdManuais === 1 ? '' : 's'} à mão` : ''}
            </p>
            <button type="button" onClick={baixar} disabled={!r.linhas.length} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-navy-800 px-3 py-2 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-50 print:hidden">
              <Download className="h-4 w-4" />
              Baixar para o sistema contábil
            </button>
          </div>
        </div>
        {r.porDestino.length > 0 && (
          <div className="mt-4 grid gap-2 border-t border-navy-50 pt-4 sm:grid-cols-2">
            {r.porDestino.map((d) => (
              <div key={d.nome} className="flex items-baseline justify-between gap-3 rounded-xl bg-paper px-3 py-2 text-sm">
                <span className="text-navy-700">
                  {d.nome} <span className="text-xs text-navy-400">({d.qtd})</span>
                </span>
                <span className="font-semibold tabular-nums text-navy-900">{fmt.brl(d.valor)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-navy-100 bg-white p-5">
        {r.linhas.length === 0 ? (
          <p className="py-6 text-center text-sm text-navy-500">Nenhum recebimento neste período.</p>
        ) : (
          <TabelaDados
            inteira
            colunas={[
              { id: 'data', nome: 'Data' },
              { id: 'valor', nome: 'Valor', formato: fmt.brl },
              { id: 'nome', nome: 'Nome', texto: true },
              { id: 'destino', nome: 'Destino', texto: true },
            ]}
            linhas={r.linhas.map((l) => ({ data: dataBRdia(l.dia), valor: l.valor, nome: l.nome, destino: l.destino }))}
            rodape={{ data: 'Total', valor: r.total }}
          />
        )}
      </section>
      <p className="mt-3 text-xs text-navy-500 print:hidden">
        Destinos: {Object.values(DESTINOS).join(' · ')}. Formas aceitas no lançamento à mão: {Object.values(FORMAS_MANUAIS).join(', ')}.
      </p>
    </div>
  )
}

// ============================================================================
//  LOJA
// ============================================================================
function RelatorioLoja({ r }) {
  const { periodo: p, anterior: ant } = r
  const antCurto = rotuloComparacao(r)
  const totApham = r.evolucao.series[0].valores.reduce((t, v) => t + v, 0)
  const totParc = r.evolucao.series[1].valores.reduce((t, v) => t + v, 0)

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 print:grid-cols-4">
        <div className="col-span-2 lg:row-span-2 print:row-span-2">
          <Destaque
            rotulo={`Vendido ${noPeriodo(p)}`}
            valor={fmt.brl(r.faturamento)}
            variacao={<Variacao atual={r.faturamento} antes={r.faturamentoAnt} rotuloAntes={antCurto} />}
            detalhe={`${ant.rotulo}${r.comparacao.parcial ? ' inteiro' : ''}: ${fmt.brl(r.faturamentoAntCheio)} · só pedidos pagos, com frete`}
            tendencia={
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-navy-400">{p.tipo === 'ano' ? 'Últimos 5 anos' : 'Últimos 12 meses'}</p>
                <Tendencia valores={r.crescimento.valores} destaque={r.crescimento.destaque} rotulos={r.crescimento.rotulos} />
              </div>
            }
          />
        </div>
        <Numero rotulo="Pedidos pagos" valor={fmt.int(r.pedidos)} variacao={<Variacao atual={r.pedidos} antes={r.pedidosAnt} rotuloAntes={antCurto} />} />
        <Numero rotulo="Valor médio por pedido" valor={fmt.brl(r.ticket)} variacao={<Variacao atual={r.ticket} antes={r.ticketAnt} rotuloAntes={antCurto} />} />
        <Numero rotulo="Peças vendidas" valor={fmt.int(r.itens)} variacao={<Variacao atual={r.itens} antes={r.itensAnt} rotuloAntes={antCurto} />} />
        <Numero
          rotulo="Pedidos em aberto"
          valor={fmt.int(r.abertos.qtd)}
          variacao={r.abertos.qtd ? <span className="text-xs text-navy-500">{fmt.brl(r.abertos.valor)} esperando pagamento ou confirmação</span> : null}
          nota={r.cancelados ? `${r.cancelados} ${r.cancelados === 1 ? 'cancelado' : 'cancelados'} no período (fora da conta)` : 'Nenhum cancelado no período'}
        />
      </div>

      <Cartao
        className="mb-4"
        titulo={`Vendas ${titDivisao(p)}`}
        subtitulo="Produtos da APHAM e das lojas parceiras (valor pago pelo cliente)."
        tabela={{
          colunas: [
            { id: 'rotulo', nome: p.tipo === 'mes' ? 'Dia' : 'Mês' },
            { id: 'pedidos', nome: 'Pedidos' },
            { id: 'apham', nome: SERIES_LOJA[0].nome, formato: fmt.brl },
            { id: 'parceiras', nome: SERIES_LOJA[1].nome, formato: fmt.brl },
            { id: 'total', nome: 'Total', formato: fmt.brl },
          ],
          linhas: r.tabela,
          rodape: { rotulo: 'Total', pedidos: r.pedidos, apham: totApham, parceiras: totParc, total: r.faturamento },
        }}
      >
        <Colunas rotulos={r.evolucao.rotulos} titulos={r.evolucao.titulos} series={r.evolucao.series} altura={260} vazio="Nenhuma venda neste período." />
      </Cartao>

      <Grade>
        <Cartao titulo={`Pedidos ${titDivisao(p)}`} subtitulo="Quantidade de pedidos pagos." tabela={tabelaSerie(r.pedidosPorDivisao, 'Pedidos', fmt.int)}>
          <Colunas rotulos={r.pedidosPorDivisao.rotulos} titulos={r.pedidosPorDivisao.titulos} series={[{ id: 'pedidos', nome: 'Pedidos', cor: '#257de0', valores: r.pedidosPorDivisao.valores }]} tipo="int" legenda={false} vazio="Nenhum pedido pago neste período." />
        </Cartao>
        <Cartao titulo="Ritmo do período" subtitulo={`Quanto já tinha sido vendido a cada ${p.tipo === 'mes' ? 'dia' : 'mês'}, comparado com ${ant.rotulo}.`} tabela={tabelaAcumulado(r.acumulado, p.rotulo)}>
          <Linhas
            rotulos={r.acumulado.rotulos}
            titulos={r.acumulado.titulos}
            series={[
              { nome: p.rotulo, cor: '#257de0', valores: r.acumulado.atual },
              { nome: ant.rotulo, cor: COR_ANTERIOR, valores: r.acumulado.anterior },
            ]}
          />
        </Cartao>
      </Grade>

      <Grade>
        <Cartao titulo={`Crescimento: ${titCrescimento(p).toLowerCase()}`} subtitulo={subCrescimento(p)} tabela={tabelaSerie(r.crescimento, 'Vendido')}>
          <Colunas rotulos={r.crescimento.rotulos} titulos={r.crescimento.titulos} series={[{ id: 'total', nome: 'Vendido', cor: '#257de0', valores: r.crescimento.valores }]} destaque={r.crescimento.destaque} legenda={false} vazio="Ainda sem vendas registradas." />
        </Cartao>
        <Cartao titulo="APHAM e lojas parceiras" subtitulo="Valor dos produtos vendidos (sem frete e antes dos descontos).">
          <Partes partes={r.origem} vazio="Nenhuma venda neste período." />
          {r.lojasParceiras.length > 0 && (
            <div className="mt-4 border-t border-navy-50 pt-3">
              <p className="mb-2 text-xs font-semibold text-navy-500">Por loja parceira</p>
              <ul className="space-y-1.5 text-sm">
                {r.lojasParceiras.map((l) => (
                  <li key={l.nome} className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-navy-800">{l.nome}</span>
                    <span className="font-semibold tabular-nums text-navy-900">{fmt.brl(l.valor)}</span>
                    <span className="text-xs tabular-nums text-navy-500">comissão {fmt.brl(l.comissao)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-navy-500">
                Comissão da APHAM nas parceiras: <strong className="text-navy-800">{fmt.brl(r.comissaoParceiras)}</strong>
              </p>
            </div>
          )}
        </Cartao>
      </Grade>

      <Grade>
        <Cartao titulo="Produtos mais vendidos" subtitulo="Pela quantidade de peças.">
          <Ranking
            itens={r.topProdutos}
            tipo="int"
            valor={(i) => i.qtd}
            detalhe={(it) => [
              { valor: `${fmt.int(it.qtd)} ${it.qtd === 1 ? 'peça' : 'peças'}`, nome: '' },
              { valor: fmt.brl(it.valor), nome: 'em vendas' },
            ]}
            vazio="Nenhuma venda neste período."
          />
        </Cartao>
        <Cartao titulo="Vendas por categoria" subtitulo="Valor dos produtos vendidos em cada categoria.">
          <Ranking itens={r.porCategoria} detalhe={(it) => [{ valor: fmt.brl(it.valor), nome: 'em vendas' }]} vazio="Nenhuma venda neste período." />
        </Cartao>
      </Grade>

      <Grade>
        <Cartao titulo="Formas de pagamento" subtitulo="Valor dos pedidos pagos.">
          <Ranking
            itens={r.porForma}
            detalhe={(it) => [
              { valor: fmt.brl(it.valor), nome: '' },
              { valor: fmt.int(it.qtd), nome: it.qtd === 1 ? 'pedido' : 'pedidos' },
            ]}
            vazio="Nenhum pedido pago neste período."
          />
        </Cartao>
        <Cartao titulo="Como foi a entrega" subtitulo="Valor dos pedidos pagos.">
          <Ranking
            itens={r.porEntrega}
            detalhe={(it) => [
              { valor: fmt.brl(it.valor), nome: '' },
              { valor: fmt.int(it.qtd), nome: it.qtd === 1 ? 'pedido' : 'pedidos' },
            ]}
            vazio="Nenhum pedido pago neste período."
          />
        </Cartao>
      </Grade>

      <Grade>
        <Cartao titulo="Situação dos pedidos" subtitulo="Todos os pedidos feitos no período, pagos ou não.">
          <Ranking itens={r.porStatus.map((s) => ({ ...s, valor: s.qtd }))} tipo="int" cor="#5d7fb0" vazio="Nenhum pedido neste período." />
        </Cartao>
        <Cartao titulo="Descontos e frete" subtitulo="Somando os pedidos pagos do período.">
          <dl className="divide-y divide-navy-50 text-sm">
            {[
              ['Descontos de cupom', r.descontos.cupons],
              ['Desconto no Pix', r.descontos.pix],
              ['Frete cobrado dos clientes', r.descontos.frete],
            ].map(([nome, v]) => (
              <div key={nome} className="flex items-baseline justify-between gap-3 py-2.5">
                <dt className="text-navy-700">{nome}</dt>
                <dd className="font-semibold tabular-nums text-navy-900">{fmt.brl(v)}</dd>
              </div>
            ))}
          </dl>
        </Cartao>
      </Grade>

      <ListaCompleta titulo="Todos os pedidos pagos do período" total={r.lista.length}>
        <TabelaDados
          colunas={[
            { id: 'data', nome: 'Data' },
            { id: 'numero', nome: 'Pedido', texto: true },
            { id: 'cliente', nome: 'Cliente', texto: true },
            { id: 'forma', nome: 'Pagamento', texto: true },
            { id: 'total', nome: 'Total', formato: fmt.brl },
          ]}
          linhas={r.lista.map((o) => ({ data: dataBRdia(o.dia), numero: o.numero || '—', cliente: o.cliente?.nome || '—', forma: formaPedido(o), total: Number(o.total) || 0 }))}
          rodape={{ data: 'Total', total: r.faturamento }}
        />
      </ListaCompleta>
    </div>
  )
}
