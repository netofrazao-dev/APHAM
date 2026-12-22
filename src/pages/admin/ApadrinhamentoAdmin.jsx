import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart, Users, TrendingUp, AlertTriangle, MessageCircle, Copy, Check, RefreshCw, XCircle, ExternalLink, Loader2, Gift, Handshake, Download, FileText, Mail, FlaskConical } from 'lucide-react'
import { useStore } from '../../store/StoreContext'
import { supabase, isSupabaseEnabled } from '../../lib/supabaseClient'
import { acaoDoacaoAdmin, linkGestaoDoacao, STATUS_DOACAO, NOME_METODO, baixarRecibo, kitsDaCampanha, kitsTexto, valorPadrinho, VALOR_PADRAO_PADRINHO, PARCELAS_KIT } from '../../lib/doacao'
import { dataBR } from '../../lib/doacoes'
import { formatBRL } from '../../store/format'
import { PageTitle, Card, inputCls } from './ui'
import { ListaEditavel, BarraSalvar, useRascunho } from './ListaEditavel'
import AssinaturaRecibo from './AssinaturaRecibo'
import { useSalvarConferindo, BotaoSalvar, AvisoSalvo } from './SalvarConferindo'

// Admin → Apadrinhamento: padrinhos (pessoa física, /apadrinhe), Parceiros do Projeto
// (empresas, /parceiros) e doações avulsas feitas pelo site. Métricas, quem está
// em atraso, lembretes pelo WhatsApp, logos dos parceiros (rodapé) e configurações.

const mesAtual = () => new Date().toISOString().slice(0, 7)
const wpp = (tel, texto) => `https://wa.me/55${String(tel || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')}?text=${encodeURIComponent(texto)}`

function Badge({ status }) {
  const [rotulo, cor] = STATUS_DOACAO[status] || [status, 'bg-navy-100 text-navy-600']
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${cor}`}>{rotulo}</span>
}

function CopiarLink({ d }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      title="Copiar o link de gestão do padrinho"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(linkGestaoDoacao(d))
          setOk(true)
          setTimeout(() => setOk(false), 1600)
        } catch {
          window.prompt('Copie o link:', linkGestaoDoacao(d))
        }
      }}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-50"
      aria-label="Copiar link de gestão"
    >
      {ok ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
    </button>
  )
}

export default function ApadrinhamentoAdmin() {
  const { settings, updateSettings } = useStore()
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [ocupado, setOcupado] = useState('')
  const [meta, setMeta] = useState(String(settings.metaPadrinhos || 150))
  const [metaPar, setMetaPar] = useState(String(settings.metaParceiros || 30))
  const [salvoMetas, salvarMetasConferindo, setSalvoMetas] = useSalvarConferindo()
  // Valor mensal do padrinho: só grava no botão (digitar "35" não pode deixar
  // a campanha valendo R$ 3 no meio do caminho).
  const valorAtual = valorPadrinho(settings)
  const [valorMensal, setValorMensal] = useState(String(valorAtual))
  const [salvoValor, salvarValorConferindo, setSalvoValor] = useSalvarConferindo()
  useEffect(() => setValorMensal(String(valorPadrinho(settings))), [settings.valorPadrinho]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setMeta(String(settings.metaPadrinhos || 150))
    setMetaPar(String(settings.metaParceiros || 30))
  }, [settings.metaPadrinhos, settings.metaParceiros])
  const [aba, setAba] = useState('padrinhos') // padrinhos | parceiros
  // E-mails de exemplo: um de cada tipo, para conferir sem pagar.
  const [paraTeste, setParaTeste] = useState('')
  const [testeEmail, setTesteEmail] = useState(null) // { enviando } | { ok, texto }
  useEffect(() => {
    supabase?.auth.getSession().then(({ data }) => setParaTeste((v) => v || data?.session?.user?.email || ''))
  }, [])
  const enviarExemplos = async () => {
    setTesteEmail({ enviando: true })
    try {
      const r = await acaoDoacaoAdmin('admin-emails-teste', { para: paraTeste })
      setTesteEmail({
        ok: true,
        texto: `${r.enviados} de ${r.total} e-mails enviados para ${paraTeste}.${r.falhas?.length ? ` Não saíram: ${r.falhas.join(', ')}.` : ''} Confira a caixa de entrada (e o spam).`,
      })
    } catch (e) {
      setTesteEmail({ ok: false, texto: e.message })
    }
  }
  // Logos das empresas Parceiras do Projeto (aparecem no rodapé do site).
  const empresas = useRascunho({ lista: settings.apoiadoresCampanha || [] }, ({ lista }) => updateSettings({ apoiadoresCampanha: lista.filter((e) => e.nome?.trim()) }))

  const carregar = useCallback(async () => {
    if (!isSupabaseEnabled) return setLista([])
    // De 1000 em 1000 (o Supabase devolve no máximo 1000 linhas por vez).
    const todas = []
    for (let de = 0; de < 20000; de += 1000) {
      const { data, error } = await supabase.from('doacoes_online').select('data').neq('id', 'config-recibo').order('created_at', { ascending: false }).order('id').range(de, de + 999)
      if (error) {
        setErro(/relation|does not exist|schema cache/i.test(error.message) ? 'Falta criar a tabela no Supabase: rode o arquivo supabase/apadrinhamento.sql (SQL Editor).' : error.message)
        setLista([])
        return
      }
      todas.push(...(data || []).map((r) => r.data))
      if (!data || data.length < 1000) break
    }
    setLista(todas)
  }, [])
  useEffect(() => {
    carregar()
  }, [carregar])

  // Tentativas recusadas no cadastro (cartão não aceito) não contam. As adesões
  // de teste do admin (antes da data) aparecem na lista, mas não nas métricas.
  const mensaisTodos = useMemo(() => (lista || []).filter((d) => d.tipo === 'mensal' && d.status !== 'recusada'), [lista])
  const mensais = mensaisTodos.filter((d) => !d.teste)
  const padrinhos = mensais.filter((d) => d.perfil !== 'parceiro')
  const parceiros = mensais.filter((d) => d.perfil === 'parceiro')
  const ATIVOS = ['ativa', 'atrasada', 'concluida']
  const parceirosAtivos = parceiros.filter((d) => ATIVOS.includes(d.status))
  const metaParN = Number(settings.metaParceiros) || 30
  // Doações únicas: as recebidas e as que ainda esperam o Pix há menos de 1 dia.
  const avulsas = useMemo(
    () => (lista || []).filter((d) => d.tipo === 'avulsa' && (['aprovada', 'estornada'].includes(d.status) || (['aguardando', 'em_analise'].includes(d.status) && Date.now() - Date.parse(d.criadoEm) < 86400e3))),
    [lista]
  )
  const ativos = padrinhos.filter((d) => ATIVOS.includes(d.status))
  const todosAtivos = mensais.filter((d) => ATIVOS.includes(d.status))
  const atrasados = mensais.filter((d) => d.status === 'atrasada')
  const mes = mesAtual()
  // Previsto na campanha: R$ 30 × parcelas de cada padrinho; arrecadado: o que já caiu.
  const recorrente = todosAtivos.reduce((s, d) => s + Number(d.valor || 0) * (Number(d.parcelasTotal) || 1), 0)
  const arrecadadoTotal = todosAtivos.reduce((s, d) => s + Number(d.totalPago || 0), 0)
  const arrecadadoMes =
    mensais.reduce((s, d) => s + (d.pagamentos || []).filter((p) => p.status === 'aprovado' && String(p.data).startsWith(mes)).reduce((t, p) => t + p.valor, 0), 0) +
    avulsas.filter((d) => d.status === 'aprovada' && String(d.pagoEm || d.criadoEm).startsWith(mes)).reduce((s, d) => s + Number(d.valor || 0), 0)
  const metaN = Number(settings.metaPadrinhos) || 150
  // Kits proporcionais às parcelas, com as doações de padrinho lançadas à mão
  // (a mesma conta do contador do site).
  const kits = kitsDaCampanha(lista || [], valorAtual)
  const manuaisPadrinho = (lista || []).filter((d) => d.tipo === 'manual' && d.destino === 'padrinho')
  const pctExato = Math.min(100, (kits / metaN) * 100)
  const pct = Math.round(pctExato)

  const daAba = mensaisTodos.filter((d) => (aba === 'parceiros') === (d.perfil === 'parceiro'))
  const visiveis = daAba.filter((d) => filtro === 'todos' || (filtro === 'ativos' ? ['ativa', 'atrasada', 'concluida'].includes(d.status) : d.status === filtro))

  const acao = async (nome, d, confirmar) => {
    if (confirmar && !window.confirm(confirmar)) return
    setOcupado(`${nome}-${d.id}`)
    try {
      await acaoDoacaoAdmin(nome, { id: d.id })
      await carregar()
    } catch (e) {
      alert(e.message)
    } finally {
      setOcupado('')
    }
  }

  const recibo = async (d, pagamentoId) => {
    setOcupado(`recibo-${d.id}-${pagamentoId || ''}`)
    try {
      const r = await acaoDoacaoAdmin('admin-recibo', { id: d.id, pagamentoId })
      baixarRecibo(r.recibo)
    } catch (e) {
      alert(e.message)
    } finally {
      setOcupado('')
    }
  }
  const [responsavel, setResponsavel] = useState(settings.reciboResponsavel || '')
  const [salvoResp, salvarRespConferindo, setSalvoResp] = useSalvarConferindo()
  // As configurações podem chegar do banco depois de a página abrir (outro aparelho).
  useEffect(() => {
    setResponsavel(settings.reciboResponsavel || '')
  }, [settings.reciboResponsavel])
  const salvarResponsavel = () => {
    const nome = responsavel.trim()
    setResponsavel(nome)
    salvarRespConferindo({ reciboResponsavel: nome })
  }
  const novoValor = Math.round(Number(String(valorMensal).replace(',', '.')) * 100) / 100
  const salvarValor = () => {
    if (!(novoValor >= 10 && novoValor <= 1000)) return alert('Informe um valor mensal entre R$ 10,00 e R$ 1.000,00.')
    if (novoValor === valorAtual) return setSalvoValor('ok')
    const ok = window.confirm(
      `Mudar o valor mensal do padrinho de ${formatBRL(valorAtual)} para ${formatBRL(novoValor)}?\n\n` +
        `Vale para quem aderir a partir de agora (${PARCELAS_KIT} parcelas = ${formatBRL(novoValor * PARCELAS_KIT)} por kit). ` +
        'Quem já é padrinho continua pagando o valor da adesão.'
    )
    if (ok) salvarValorConferindo({ valorPadrinho: novoValor })
  }
  const salvarMetas = () => salvarMetasConferindo({ metaPadrinhos: Math.max(1, Number(meta) || 150), metaParceiros: Math.max(1, Number(metaPar) || 30) })

  const mensagemWpp = (d) => {
    const nome = String(d.nome).split(' ')[0]
    const link = linkGestaoDoacao(d)
    if (d.perfil === 'parceiro') {
      const como = d.metodo === 'boleto' ? 'gerar o boleto' : 'pagar com Pix'
      if (d.metodo === 'cartao_parcelado') return `Oi, ${nome}! Aqui é da APHAM 🤝 Muito obrigado pela parceria da ${d.empresa}! A parceria está paga. Acompanhe por aqui: ${link}`
      if (d.status === 'pendente') return `Oi, ${nome}! Aqui é da APHAM 🤝 Vimos que a ${d.empresa} começou a adesão como Parceira do Projeto, mas a 1ª parcela (${formatBRL(d.valor)}) ainda não foi paga. Para concluir, é por este link: ${link}`
      if (d.status === 'atrasada') return `Oi, ${nome}! Aqui é da APHAM 🤝 A parcela ${(d.parcelasPagas || 0) + 1} de ${d.parcelasTotal} da parceria da ${d.empresa} (${formatBRL(d.valor)}, vencimento ${dataBR(d.proximaCobranca)}) está em aberto. Para ${como}, use este link: ${link}\nObrigado!`
      if (d.status === 'concluida') return `Oi, ${nome}! Aqui é da APHAM 🤝 Muito obrigado à ${d.empresa} por completar a parceria deste ano! Vocês fizeram parte dessa história.`
      return `Oi, ${nome}! Aqui é da APHAM 🤝 Obrigado pela parceria da ${d.empresa}! ${d.proximaCobranca ? `A parcela ${(d.parcelasPagas || 0) + 1} de ${d.parcelasTotal} (${formatBRL(d.valor)}) vence em ${dataBR(d.proximaCobranca)}. ` : ''}Para ${como}, use este link: ${link}`
    }
    if (d.metodo === 'pix' || d.metodo === 'boleto') {
      const como = d.metodo === 'boleto' ? 'gerar o boleto' : 'pagar com Pix'
      if (d.status === 'pendente') return `Oi, ${nome}! Aqui é da APHAM 💛 Vimos que você começou a apadrinhar o Kit do Aluno Atleta, mas a 1ª parcela (${formatBRL(d.valor)}) ainda não foi paga. Para concluir, é por este link: ${link}`
      if (d.status === 'atrasada') return `Oi, ${nome}! Aqui é da APHAM 💛 A parcela ${(d.parcelasPagas || 0) + 1} de ${d.parcelasTotal} do apadrinhamento do Kit do Aluno Atleta (${formatBRL(d.valor)}, vencimento ${dataBR(d.proximaCobranca)}) está em aberto. Para ${como}, use este link: ${link}\nObrigado!`
      if (d.status === 'concluida') return `Oi, ${nome}! Aqui é da APHAM 💛 Muito obrigado por completar o apadrinhamento do Kit do Aluno Atleta! Você fez parte dessa história.`
      return `Oi, ${nome}! Aqui é da APHAM 💛 Obrigado por apadrinhar o Kit do Aluno Atleta! ${d.proximaCobranca ? `A parcela ${(d.parcelasPagas || 0) + 1} de ${d.parcelasTotal} (${formatBRL(d.valor)}) vence em ${dataBR(d.proximaCobranca)}. ` : ''}Para ${como}, use este link: ${link}`
    }
    if (d.metodo === 'cartao_parcelado') return `Oi, ${nome}! Aqui é da APHAM 💛 Muito obrigado por apadrinhar o Kit do Aluno Atleta! Seu apadrinhamento está pago. Acompanhe por aqui: ${link}`
    return d.status === 'atrasada'
      ? `Oi, ${nome}! Aqui é da APHAM 💙 O cartão não aprovou a sua doação de ${formatBRL(d.valor)} deste mês. Se puder, troque o cartão por este link (leva 1 minuto): ${link}\nObrigado por apadrinhar o Kit do Aluno Atleta!`
      : `Oi, ${nome}! Aqui é da APHAM 💙 Passando para agradecer por apadrinhar o Kit do Aluno Atleta. ${d.proximaCobranca ? `Sua próxima doação de ${formatBRL(d.valor)} será no dia ${dataBR(d.proximaCobranca)}. ` : ''}Por este link você acompanha e altera a sua doação: ${link}`
  }

  return (
    <div>
      <PageTitle title="Apadrinhamento" subtitle="Padrinhos, Parceiros do Projeto e doações feitas pelo site">
        <Link to="/doe" target="_blank" className="inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 hover:underline">
          Ver a página de doação
          <ExternalLink className="h-4 w-4" />
        </Link>
      </PageTitle>

      {/* Início das adesões e pausa de emergência. */}
      <Card className={`mb-4 ${settings.doacoesPausadas ? 'border-red-200 bg-red-50/60' : 'border-cyan-200 bg-cyan-50/50'}`}>
        <div className="flex flex-wrap items-end gap-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-navy-800">Início das adesões (padrinhos e parceiros)</span>
            <input
              type="date"
              value={settings.campanhaInicio || ''}
              onChange={(e) => updateSettings({ campanhaInicio: e.target.value })}
              className={`${inputCls} w-48`}
            />
          </label>
          <p className="flex-1 text-sm text-navy-600">
            Até essa data (padrão: <strong>4 de janeiro</strong>), as páginas /doe, /apadrinhe e /parceiros mostram a <strong>contagem regressiva</strong> e a adesão fica travada. O Pix e a
            doação única continuam liberados. No dia, abre sozinho.
          </p>
        </div>
        <label className="mt-4 flex items-start gap-2 text-sm">
          <input type="checkbox" checked={settings.doacoesPausadas === true} onChange={(e) => updateSettings({ doacoesPausadas: e.target.checked })} className="mt-0.5 h-4 w-4" />
          <span>
            <strong className="text-navy-900">Pausar todas as doações online (emergência)</strong>
            <span className="block text-xs text-navy-500">Esconde o botão “Doe”, trava adesões e doações únicas pelo site. A chave Pix continua aparecendo.</span>
          </span>
        </label>
      </Card>

      {/* Testes: e-mails de exemplo e adesão antes da data. */}
      <Card className="mb-4">
        <h2 className="flex items-center gap-2 font-display font-bold text-navy-900">
          <Mail className="h-5 w-5 text-cyan-600" />
          Testar os e-mails e as adesões
        </h2>
        <p className="mt-1 text-sm text-navy-600">
          Manda um exemplo de cada e-mail que o doador recebe (agradecimento, boas-vindas, lembretes, parcela recebida, cancelamento e parceiro), com o recibo em PDF,
          para o e-mail abaixo. Nada é cobrado.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input type="email" value={paraTeste} onChange={(e) => setParaTeste(e.target.value)} placeholder="seu@email.com" className={`${inputCls} w-72 max-w-full`} />
          <button type="button" onClick={enviarExemplos} disabled={testeEmail?.enviando || !paraTeste} className="btn-primary disabled:opacity-60">
            {testeEmail?.enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
            {testeEmail?.enviando ? 'Enviando (uns 10 s)…' : 'Enviar e-mails de exemplo'}
          </button>
        </div>
        {testeEmail?.texto && <p className={`mt-2 text-sm font-semibold ${testeEmail.ok ? 'text-emerald-700' : 'text-red-600'}`}>{testeEmail.texto}</p>}
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>Adesão de teste antes da data:</strong> logado neste painel, abra{' '}
            <Link to="/apadrinhe" className="font-semibold underline">/apadrinhe</Link> ou{' '}
            <Link to="/parceiros" className="font-semibold underline">/parceiros</Link>: só você consegue aderir. O pagamento é real; a adesão aparece aqui com a etiqueta
            TESTE (fora das métricas e do contador do site). Depois, cancele-a e, se quiser, devolva o valor no Mercado Pago.
          </span>
        </p>
      </Card>

      {erro && <Card className="mb-4 border-amber-200 bg-amber-50 text-sm font-semibold text-amber-800">{erro}</Card>}

      {/* Métricas */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          [Users, 'Kits garantidos', kitsTexto(kits), `${ativos.length} padrinhos${manuaisPadrinho.length ? ` + ${manuaisPadrinho.length} lançadas à mão` : ''} · meta ${metaN}`],
          [Handshake, 'Parceiros', `${parceirosAtivos.length}`, `meta: ${metaParN}`],
          [TrendingUp, 'Previsto na campanha', formatBRL(recorrente), `já arrecadado: ${formatBRL(arrecadadoTotal)}`],
          [Heart, 'Arrecadado este mês', formatBRL(arrecadadoMes), 'parcelas + doações únicas'],
          [AlertTriangle, 'Em atraso', `${atrasados.length}`, atrasados.length ? 'mande um lembrete' : 'tudo em dia'],
        ].map(([Ic, rotulo, valor, sub]) => (
          <Card key={rotulo}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-navy-500">{rotulo}</span>
              <Ic className={`h-5 w-5 ${rotulo === 'Em atraso' && atrasados.length ? 'text-red-500' : 'text-cyan-500'}`} />
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-navy-900">{lista ? valor : '…'}</p>
            <p className="text-xs text-navy-400">{sub}</p>
          </Card>
        ))}
      </div>
      <Card className="mt-4">
        <div className="flex items-center justify-between text-sm font-semibold text-navy-700">
          <span>Campanha: {kitsTexto(kits)} de {metaN} kits</span>
          <span>{pct}%</span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-navy-100">
          <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500" style={{ width: `${Math.max(pctExato, 1)}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-navy-400">
          Proporcional às parcelas: quem entra em janeiro conta 1 kit; quem entra no meio do ano, só os meses que paga (em julho, 5 de {PARCELAS_KIT}). Doações de padrinho
          lançadas à mão em Relatórios contam pelo valor ({formatBRL(valorAtual * PARCELAS_KIT)} = 1 kit). No site aparece só o número de kits completos.
        </p>
        <div className="mt-4 flex items-center justify-between text-sm font-semibold text-navy-700">
          <span>Parceiros do Projeto: {parceirosAtivos.length} de {metaParN} empresas</span>
          <span>{Math.min(100, Math.round((parceirosAtivos.length / metaParN) * 100))}%</span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-navy-100">
          <div className="h-full rounded-full bg-gradient-to-r from-cyan-300 to-cyan-500" style={{ width: `${Math.max(Math.min(100, Math.round((parceirosAtivos.length / metaParN) * 100)), 1)}%` }} />
        </div>
        <p className="mt-2 text-xs text-navy-400">Os mesmos contadores aparecem nas páginas /doe, /apadrinhe e /parceiros.</p>
      </Card>

      {/* Padrinhos */}
      <div className="mb-3 mt-8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-xl bg-navy-100 p-1">
          {[
            ['padrinhos', `💛 Padrinhos (${padrinhos.length})`],
            ['parceiros', `🤝 Parceiros (${parceiros.length})`],
          ].map(([k, r]) => (
            <button key={k} type="button" onClick={() => setAba(k)} className={`rounded-lg px-3 py-1.5 font-display text-sm font-bold ${aba === k ? 'bg-white text-navy-900 shadow-sm' : 'text-navy-500'}`}>
              {r}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            ['todos', 'Todos'],
            ['ativos', 'Ativos'],
            ['atrasada', 'Em atraso'],
            ['pendente', 'Aguardando 1º pagamento'],
            ['concluida', 'Concluídos'],
            ['cancelada', 'Cancelados'],
          ].map(([f, r]) => (
            <button key={f} type="button" onClick={() => setFiltro(f)} className={`rounded-full px-3 py-1 text-sm font-semibold ${filtro === f ? 'bg-navy-800 text-white' : 'bg-white text-navy-600 ring-1 ring-navy-200'}`}>
              {r}
            </button>
          ))}
          <button type="button" onClick={carregar} className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-sm font-semibold text-navy-600 ring-1 ring-navy-200" aria-label="Atualizar">
            <RefreshCw className="h-3.5 w-3.5" />
            Atualizar
          </button>
        </div>
      </div>
      {lista === null ? (
        <Card className="flex items-center gap-2 text-sm text-navy-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando…
        </Card>
      ) : visiveis.length === 0 ? (
        <Card className="text-sm text-navy-500">
          {aba === 'parceiros'
            ? parceiros.length
              ? 'Nenhum parceiro com esse filtro.'
              : 'Ainda não há empresas parceiras. Divulgue a página handebolmarajo.org/parceiros!'
            : padrinhos.length
              ? 'Nenhum padrinho com esse filtro.'
              : 'Ainda não há padrinhos. Divulgue a página handebolmarajo.org/apadrinhe!'}
        </Card>
      ) : (
        <div className="space-y-2">
          {visiveis.map((d) => (
            <Card key={d.id} className={`p-4 ${d.status === 'atrasada' ? 'border-red-200' : ''}`}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-900">
                    {d.perfil === 'parceiro' ? `🏢 ${d.empresa}` : d.nome} <Badge status={d.status} />
                    {d.teste && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase text-amber-800">teste</span>}
                    <span className="rounded-full bg-navy-50 px-2 py-0.5 text-[11px] font-semibold text-navy-500">{NOME_METODO[d.metodo] || d.metodo}</span>
                  </p>
                  {d.perfil === 'parceiro' && (
                    <p className="mt-0.5 text-sm font-semibold text-cyan-700">
                      Responsável: {d.nome} · CNPJ {String(d.cnpj || '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-navy-500">
                    {formatBRL(d.valor)}/mês{d.parcelasTotal ? ` · ${d.parcelasPagas || 0} de ${d.parcelasTotal} parcelas` : ''} · desde {dataBR(d.criadoEm)} · {formatBRL(d.totalPago || 0)} doados
                    {d.proximaCobranca && d.status !== 'cancelada' ? ` · ${d.metodo === 'pix' ? 'vence' : 'próxima'}: ${dataBR(d.proximaCobranca)}` : ''}
                  </p>
                  <p className="text-xs text-navy-400">
                    {d.email} · {d.telefone}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {d.telefone && d.status !== 'cancelada' && (
                    <a
                      href={wpp(d.telefone, mensagemWpp(d))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold text-white ${d.status === 'atrasada' ? 'bg-red-600 hover:bg-red-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}
                    >
                      <MessageCircle className="h-4 w-4" />
                      {d.status === 'atrasada' ? 'Cobrar no WhatsApp' : d.status === 'pendente' ? 'Lembrar no WhatsApp' : 'WhatsApp'}
                    </a>
                  )}
                  <CopiarLink d={d} />
                  {d.metodo === 'cartao' && (
                  <button type="button" onClick={() => acao('admin-sincronizar', d)} title="Conferir no Mercado Pago" aria-label="Conferir no Mercado Pago" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-50">
                    {ocupado === `admin-sincronizar-${d.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  </button>
                  )}
                  {!['cancelada', 'concluida'].includes(d.status) && d.metodo !== 'cartao_parcelado' && (
                    <button
                      type="button"
                      onClick={() =>
                        acao(
                          'admin-cancelar',
                          d,
                          d.perfil === 'parceiro'
                            ? `Cancelar a parceria da ${d.empresa}? As próximas parcelas não serão cobradas.`
                            : `Cancelar o apadrinhamento de ${d.nome}? As próximas parcelas não serão cobradas.`
                        )
                      }
                      title="Cancelar"
                      aria-label="Cancelar doação"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                    >
                      {ocupado === `admin-cancelar-${d.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                    </button>
                  )}
                </div>
              </div>
              {(d.pagamentos || []).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {d.pagamentos.slice(0, 12).map((p) =>
                    p.status === 'aprovado' ? (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => recibo(d, p.id)}
                        title="Baixar o recibo deste pagamento"
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        {ocupado === `recibo-${d.id}-${p.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <FileText className="h-3 w-3" />}
                        {dataBR(p.data)} · ✓ {formatBRL(p.valor)}
                      </button>
                    ) : (
                      <span key={p.id} title={p.detalhe || ''} className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${p.status === 'recusado' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>
                        {dataBR(p.data)} · {p.status === 'recusado' ? '✗' : '…'} {formatBRL(p.valor)}
                      </span>
                    )
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Avulsas */}
      <h2 className="mb-3 mt-8 flex items-center gap-2 font-display text-lg font-bold text-navy-900">
        <Gift className="h-5 w-5 text-cyan-600" />
        Doações únicas
      </h2>
      {avulsas.length === 0 ? (
        <Card className="text-sm text-navy-500">Nenhuma doação única pelo site ainda.</Card>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-navy-100">
            {avulsas.slice(0, 50).map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <strong className="text-navy-900">{d.nome}</strong> <span className="text-navy-400">· {d.email}</span>
                </span>
                <span className="text-navy-500">{dataBR(d.pagoEm || d.criadoEm)}</span>
                <span className="font-semibold text-navy-900">{formatBRL(d.valor)}</span>
                <Badge status={d.status} />
                {d.status === 'aprovada' && (
                  <button type="button" onClick={() => recibo(d)} title="Baixar o recibo" aria-label="Baixar o recibo" className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-50">
                    {ocupado === `recibo-${d.id}-` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Empresas apoiadoras */}
      <Card className="mt-8">
        <h2 className="font-display font-bold text-navy-900">Parceiros do Projeto: logos no rodapé</h2>
        <p className="mb-4 mt-0.5 text-sm text-navy-500">
          As logos aparecem no rodapé de todas as páginas do site, embaixo dos Apoiadores. Adicione a empresa depois que ela virar parceira (e com a autorização dela). Use a logo com
          fundo branco ou transparente.
        </p>
        <ListaEditavel
          itens={empresas.form.lista}
          onChange={(v) => empresas.setForm({ lista: v })}
          titulo={(e, i) => e.nome || `Empresa ${i + 1}`}
          novo={{ nome: '', logo: '', link: '', apoio: '' }}
          rotuloNovo="Adicionar empresa"
          vazio="Nenhuma empresa ainda. O rodapé só mostra a faixa “Parceiros do Projeto” quando houver pelo menos uma logo."
          campos={[
            { k: 'logo', rotulo: 'Logo', tipo: 'foto', largura: 500, ajuste: 'contain', col: 'sm:col-span-2' },
            { k: 'nome', rotulo: 'Nome da empresa', dica: 'Ex.: Supermercado Breves', col: 'sm:col-span-4' },
            { k: 'link', rotulo: 'Site ou Instagram (opcional)', dica: 'https://… ou @empresa (a logo vira link)', col: 'sm:col-span-6' },
          ]}
        />
        <BarraSalvar alterado={empresas.alterado} salvo={empresas.salvo} onSalvar={empresas.salvar} onDescartar={empresas.descartar} />
      </Card>

      {/* Configurações */}
      <Card className="mt-8">
        <h2 className="font-display font-bold text-navy-900">Configurações da campanha</h2>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-navy-800">Meta de kits (padrinhos)</span>
            <input
              type="number"
              min="1"
              value={meta}
              onChange={(e) => {
                setMeta(e.target.value)
                setSalvoMetas('')
              }}
              className={`${inputCls} w-32`}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-navy-800">Meta de parceiros</span>
            <input
              type="number"
              min="1"
              value={metaPar}
              onChange={(e) => {
                setMetaPar(e.target.value)
                setSalvoMetas('')
              }}
              className={`${inputCls} w-32`}
            />
          </label>
          <BotaoSalvar estado={salvoMetas} onClick={salvarMetas}>
            Salvar metas
          </BotaoSalvar>
        </div>
        <AvisoSalvo estado={salvoMetas}>✓ Metas salvas! Os contadores do site já usam os novos números.</AvisoSalvo>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-navy-800">Ano da campanha</span>
            <input type="number" min="2026" max="2100" value={settings.campanhaAno || ''} placeholder={String(new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear())} onChange={(e) => updateSettings({ campanhaAno: e.target.value ? Number(e.target.value) : '' })} className={inputCls} />
            <span className="mt-1 block text-xs text-navy-400">Doações de janeiro a novembro deste ano.</span>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-navy-800">Dia do vencimento</span>
            <input type="number" min="1" max="28" value={settings.diaVencimento || ''} placeholder="10" onChange={(e) => updateSettings({ diaVencimento: e.target.value ? Number(e.target.value) : '' })} className={inputCls} />
            <span className="mt-1 block text-xs text-navy-400">Das parcelas por Pix e boleto.</span>
          </label>
          <div>
            <span className="mb-1.5 block text-sm font-semibold text-navy-800">Valor mensal do padrinho (R$)</span>
            <div className="flex gap-2">
              <input
                type="number"
                min="10"
                max="1000"
                step="0.01"
                value={valorMensal}
                placeholder={String(VALOR_PADRAO_PADRINHO)}
                onChange={(e) => {
                  setValorMensal(e.target.value)
                  setSalvoValor('')
                }}
                className={`${inputCls} w-28`}
              />
              <BotaoSalvar estado={salvoValor} onClick={salvarValor}>
                Salvar
              </BotaoSalvar>
            </div>
            <span className="mt-1 block text-xs text-navy-400">
              Padrão {formatBRL(VALOR_PADRAO_PADRINHO)}. {PARCELAS_KIT} parcelas = {formatBRL((novoValor > 0 ? novoValor : valorAtual) * PARCELAS_KIT)} por padrinho. Vale para as
              novas adesões; parceiros escolhem o valor (mínimo R$ 50,00).
            </span>
            <AvisoSalvo estado={salvoValor}>✓ Valor salvo! As novas adesões já usam {formatBRL(valorAtual)}. As páginas do site podem levar uns 2 minutos para mostrar o valor novo.</AvisoSalvo>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-end gap-3">
          <label className="block min-w-[16rem] flex-1">
            <span className="mb-1.5 block text-sm font-semibold text-navy-800">Responsável pelos recibos (nome e cargo)</span>
            <input
              value={responsavel}
              onChange={(e) => {
                setResponsavel(e.target.value)
                setSalvoResp('')
              }}
              placeholder="Ex.: Maria da Silva – Presidente"
              maxLength={80}
              className={inputCls}
            />
            <span className="mt-1 block text-xs text-navy-400">
              Aparece na linha de assinatura do recibo em PDF que vai para cada doador a cada pagamento aprovado. Em branco, sai “Diretoria da APHAM”.
            </span>
          </label>
          <BotaoSalvar estado={salvoResp} onClick={salvarResponsavel} className="mb-6">
            Salvar
          </BotaoSalvar>
        </div>
        <AvisoSalvo estado={salvoResp}>✓ Salvo! Os próximos recibos já saem com {responsavel ? 'esse nome' : '“Diretoria da APHAM”'}.</AvisoSalvo>
        <AssinaturaRecibo responsavel={responsavel.trim()} />
        <label className="mt-5 flex items-start gap-2 text-sm font-medium text-navy-800">
          <input type="checkbox" checked={settings.lembretesDoacao !== false} onChange={(e) => updateSettings({ lembretesDoacao: e.target.checked })} className="mt-0.5 h-4 w-4 rounded border-navy-300 text-cyan-500" />
          <span>
            Lembretes automáticos por e-mail
            <span className="block text-xs font-normal text-navy-400">
              Pix e boleto mensais: 3 dias antes, no dia do vencimento e, se atrasar, até 3 avisos com o link para pagar. Adesão que não paga a 1ª parcela em 7 dias é cancelada. Para os e-mails chegarem aos padrinhos, o domínio do site precisa estar verificado no Resend.
            </span>
          </span>
        </label>
      </Card>
    </div>
  )
}
