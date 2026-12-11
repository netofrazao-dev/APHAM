import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Download, HandHeart, Loader2, Printer, ShoppingBag } from 'lucide-react'
import { useStore } from '../../store/StoreContext'
import { isSupabaseEnabled, supabase } from '../../lib/supabaseClient'
import {
  SERIES_DOACAO,
  SERIES_LOJA,
  TIPOS_PERIODO,
  csvDoacoes,
  csvLoja,
  dataBRdia,
  deslocar,
  formaPedido,
  hojeBelem,
  periodo,
  periodoDoDia,
  relatorioDoacoes,
  relatorioLoja,
} from '../../lib/relatorios'
import { PageTitle } from './ui'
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
    const { data, error } = await supabase.from('doacoes_online').select('data').neq('id', 'config-recibo').order('created_at', { ascending: true }).range(de, de + 999)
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
  const aba = params.get('aba') === 'loja' ? 'loja' : 'doacoes'
  const tipo = TIPOS_PERIODO.some((t) => t.id === params.get('tipo')) ? params.get('tipo') : 'mes'
  const ano = Number(params.get('ano'))
  const idx = Number(params.get('i'))
  const qtd = 12 / TIPOS_PERIODO.find((t) => t.id === tipo).meses
  let p = ano >= ANO_MINIMO && ano <= Number(hoje.slice(0, 4)) && idx >= 0 && idx < qtd ? periodo(tipo, ano, idx) : periodoDoDia(tipo, hoje)
  if (p.inicio > hoje) p = periodoDoDia(tipo, hoje)
  const ir = (mudar) => {
    const novo = { aba, tipo: p.tipo, ano: p.ano, i: p.idx, ...mudar }
    setParams({ aba: novo.aba, tipo: novo.tipo, ano: String(novo.ano), i: String(novo.i) }, { replace: true })
  }
  return {
    aba,
    p,
    hoje,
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
  const { aba, p, hoje, setAba, setTipo, andar } = usePeriodoNaUrl()
  const [online, setOnline] = useState(null)
  const [erro, setErro] = useState('')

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

  const rDoacoes = useMemo(() => (online ? relatorioDoacoes({ online, lei: doacoes, periodo: p, settings, hoje }) : null), [online, doacoes, p.tipo, p.ano, p.idx, settings, hoje]) // eslint-disable-line react-hooks/exhaustive-deps
  const rLoja = useMemo(() => relatorioLoja({ pedidos: orders, produtos, categorias, lojas, periodo: p, hoje }), [orders, produtos, categorias, lojas, p.tipo, p.ano, p.idx, hoje]) // eslint-disable-line react-hooks/exhaustive-deps

  const temProximo = deslocar(p, 1).inicio <= hoje
  const temAnterior = deslocar(p, -1).ano >= ANO_MINIMO
  const emAndamento = hoje >= p.inicio && hoje <= p.fim

  const planilha = () => {
    const sufixo = `${p.tipo}-${p.ano}${p.tipo === 'ano' ? '' : `-${p.idx + 1}`}`
    if (aba === 'loja') baixar(`relatorio-loja-${sufixo}.csv`, csvLoja(rLoja))
    else if (rDoacoes) baixar(`relatorio-doacoes-${sufixo}.csv`, csvDoacoes(rDoacoes))
  }

  return (
    <div>
      {/* Cabeçalho que só aparece no papel/PDF */}
      <div className="mb-6 hidden border-b border-navy-200 pb-4 print:block">
        <p className="text-xs font-semibold uppercase tracking-widest text-navy-500">APHAM · Associação Paraense de Handebol do Marajó</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-navy-900">
          {aba === 'loja' ? 'Relatório da loja' : 'Relatório de doações'} — {p.rotulo}
        </h1>
        <p className="mt-1 text-xs text-navy-500">
          Gerado em {dataBRdia(hoje)}
          {emAndamento ? ' · período em andamento (números até hoje)' : ''}
        </p>
      </div>

      <div className="print:hidden">
        <PageTitle title="Relatórios" subtitle="Doações e loja por mês, trimestre, semestre ou ano. Passe o mouse (ou toque) nos gráficos para ver os valores.">
          <div className="flex gap-2">
            <button type="button" onClick={planilha} disabled={aba === 'doacoes' && !rDoacoes} className="inline-flex items-center gap-1.5 rounded-xl border border-navy-200 bg-white px-3 py-2 text-sm font-semibold text-navy-700 hover:bg-navy-50 disabled:opacity-50" title="Baixar planilha (abre no Excel)">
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

        </div>
      </div>

      {emAndamento && (
        <p className="mb-4 rounded-xl bg-cyan-50 px-4 py-2 text-xs text-navy-700 print:hidden">
          Este {p.nomeTipo} ainda está em andamento: os números vão até hoje ({dataBRdia(hoje)}). Para a comparação ser justa, as porcentagens comparam com o {p.nomeTipo} anterior até o mesmo ponto ({dataBRdia(deslocar(p, -1).inicio)} a{' '}
          {dataBRdia(rLoja.comparacao.ate)}).
        </p>
      )}

      {aba === 'doacoes' ? (
        erro ? (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">Não consegui carregar as doações online: {erro}</p>
        ) : rDoacoes ? (
          <RelatorioDoacoes r={rDoacoes} />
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
function RelatorioDoacoes({ r }) {
  const { periodo: p, anterior: ant } = r
  const antCurto = rotuloComparacao(r)
  const totais = Object.fromEntries(SERIES_DOACAO.map((s) => [s.id, r.porFonte.find((f) => f.id === s.id)?.valor || 0]))
  const pctMeta = r.ativos.meta ? r.ativos.padrinhos / r.ativos.meta : 0

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 print:grid-cols-4">
        <div className="col-span-2 lg:row-span-2 print:row-span-2">
          <Destaque
            rotulo={`Arrecadado ${noPeriodo(p)}`}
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
        <Numero rotulo="Doadores" valor={fmt.int(r.doadores)} variacao={<Variacao atual={r.doadores} antes={r.doadoresAnt} rotuloAntes={antCurto} />} nota="Pessoas e empresas que doaram no período" />
        <Numero rotulo="Valor médio por pagamento" valor={fmt.brl(r.ticket)} variacao={<Variacao atual={r.ticket} antes={r.ticketAnt} rotuloAntes={antCurto} />} />
        <Numero
          rotulo="Novos padrinhos e parceiros"
          valor={fmt.int(r.novos)}
          variacao={<Variacao atual={r.novos} antes={r.novosAnt} rotuloAntes={antCurto} />}
          nota={r.saidas ? `${r.saidas} ${r.saidas === 1 ? 'cancelou' : 'cancelaram'} no período` : 'Ninguém cancelou no período'}
        />
      </div>

      <Cartao
        className="mb-4"
        titulo={`Arrecadação ${titDivisao(p)}`}
        subtitulo="Cada cor é uma origem do dinheiro. Passe o mouse para ver o detalhe."
        tabela={{
          colunas: [{ id: 'rotulo', nome: p.tipo === 'mes' ? 'Dia' : 'Mês' }, ...SERIES_DOACAO.map((s) => ({ id: s.id, nome: s.nome, formato: fmt.brl })), { id: 'total', nome: 'Total', formato: fmt.brl }],
          linhas: r.tabela,
          rodape: { rotulo: 'Total', ...totais, total: r.total },
        }}
      >
        <Colunas rotulos={r.evolucao.rotulos} titulos={r.evolucao.titulos} series={r.evolucao.series} altura={260} vazio="Nenhuma doação neste período." />
      </Cartao>

      <Grade>
        <Cartao titulo="Ritmo do período" subtitulo={`Quanto já tinha entrado a cada ${p.tipo === 'mes' ? 'dia' : 'mês'}, comparado com ${ant.rotulo}.`} tabela={tabelaAcumulado(r.acumulado, p.rotulo)}>
          <Linhas
            rotulos={r.acumulado.rotulos}
            titulos={r.acumulado.titulos}
            series={[
              { nome: p.rotulo, cor: '#257de0', valores: r.acumulado.atual },
              { nome: ant.rotulo, cor: COR_ANTERIOR, valores: r.acumulado.anterior },
            ]}
          />
        </Cartao>
        <Cartao titulo="De onde veio o dinheiro" subtitulo="Quanto cada origem somou no período.">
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
      </Grade>

      <Grade>
        <Cartao titulo={`Crescimento: ${titCrescimento(p).toLowerCase()}`} subtitulo={subCrescimento(p)} tabela={tabelaSerie(r.crescimento, 'Arrecadado')}>
          <Colunas rotulos={r.crescimento.rotulos} titulos={r.crescimento.titulos} series={[{ id: 'total', nome: 'Arrecadado', cor: '#257de0', valores: r.crescimento.valores }]} destaque={r.crescimento.destaque} legenda={false} vazio="Ainda sem doações registradas." />
        </Cartao>
        <Cartao titulo="Formas de pagamento" subtitulo="Padrinhos, parceiros e doações únicas (a Lei de Incentivo fica de fora).">
          <Ranking
            itens={r.porForma}
            detalhe={(it) => [
              { valor: fmt.brl(it.valor), nome: 'no período' },
              { valor: fmt.int(it.qtd), nome: it.qtd === 1 ? 'pagamento' : 'pagamentos' },
            ]}
            vazio="Nenhum pagamento online neste período."
          />
        </Cartao>
      </Grade>

      <Grade>
        <Cartao
          titulo="Quem entrou e quem saiu"
          subtitulo="Padrinhos e parceiros: entrada = 1º pagamento aprovado; saída = cancelou depois de ter pago."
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
        <Cartao titulo="Campanha Apadrinhe hoje" subtitulo={`Situação em ${dataBRdia(hojeBelem())}, não depende do período escolhido.`}>
          <div className="space-y-5">
            <Medidor rotulo="Kits garantidos (padrinhos)" valor={r.ativos.padrinhos} meta={r.ativos.meta} unidade="kits" />
            <Medidor rotulo="Empresas parceiras" valor={r.ativos.parceiros} meta={r.ativos.metaParceiros} unidade="empresas" />
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-navy-50 pt-4 text-sm">
            <div>
              <p className="text-xs text-navy-500">Faltam para a meta</p>
              <p className="font-bold text-navy-900">{fmt.int(Math.max(0, r.ativos.meta - r.ativos.padrinhos))} kits</p>
            </div>
            <div>
              <p className="text-xs text-navy-500">Com parcela em atraso</p>
              <p className={`font-bold ${r.ativos.emAtraso ? 'text-amber-700' : 'text-navy-900'}`}>{fmt.int(r.ativos.emAtraso)}</p>
            </div>
          </div>
          {pctMeta >= 1 && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">Meta de kits alcançada!</p>}
        </Cartao>
      </Grade>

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

      <ListaCompleta titulo="Todos os pagamentos do período" total={r.eventos.length}>
        <TabelaDados
          colunas={[
            { id: 'data', nome: 'Data' },
            { id: 'origem', nome: 'Origem', texto: true },
            { id: 'nome', nome: 'Doador(a)', texto: true },
            { id: 'forma', nome: 'Forma', texto: true },
            { id: 'valor', nome: 'Valor', formato: fmt.brl },
          ]}
          linhas={r.eventos.map((e) => ({ data: dataBRdia(e.dia), origem: nomeFonte[e.fonte], nome: e.nome, forma: e.forma || '—', valor: e.valor }))}
          rodape={{ data: 'Total', valor: r.total }}
        />
      </ListaCompleta>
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
