import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart, Users, TrendingUp, AlertTriangle, MessageCircle, Copy, Check, RefreshCw, XCircle, ExternalLink, Loader2, Gift } from 'lucide-react'
import { useStore } from '../../store/StoreContext'
import { supabase, isSupabaseEnabled } from '../../lib/supabaseClient'
import { acaoDoacaoAdmin, linkGestaoDoacao, STATUS_DOACAO } from '../../lib/doacao'
import { dataBR } from '../../lib/doacoes'
import { formatBRL } from '../../store/format'
import { PageTitle, Card, inputCls } from './ui'

// Admin → Apadrinhamento: padrinhos (doação mensal no cartão) e doações avulsas
// feitas pelo site (/doe). Métricas da campanha, quem está com o cartão recusado,
// lembretes pelo WhatsApp e as configurações (meta e lembretes por e-mail).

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
  const [meta, setMeta] = useState(String(settings.metaPadrinhos || 120))

  const carregar = useCallback(async () => {
    if (!isSupabaseEnabled) return setLista([])
    const { data, error } = await supabase.from('doacoes_online').select('data').order('created_at', { ascending: false })
    if (error) {
      setErro(/relation|does not exist|schema cache/i.test(error.message) ? 'Falta criar a tabela no Supabase: rode o arquivo supabase/apadrinhamento.sql (SQL Editor).' : error.message)
      setLista([])
      return
    }
    setLista((data || []).map((r) => r.data))
  }, [])
  useEffect(() => {
    carregar()
  }, [carregar])

  // Tentativas recusadas no cadastro (cartão não aceito) não viram padrinho.
  const padrinhos = useMemo(() => (lista || []).filter((d) => d.tipo === 'mensal' && d.status !== 'recusada'), [lista])
  // Doações únicas: as recebidas e as que ainda esperam o Pix há menos de 1 dia.
  const avulsas = useMemo(
    () => (lista || []).filter((d) => d.tipo === 'avulsa' && (['aprovada', 'estornada'].includes(d.status) || (['aguardando', 'em_analise'].includes(d.status) && Date.now() - Date.parse(d.criadoEm) < 86400e3))),
    [lista]
  )
  const ativos = padrinhos.filter((d) => ['ativa', 'atrasada'].includes(d.status))
  const atrasados = padrinhos.filter((d) => d.status === 'atrasada')
  const mes = mesAtual()
  const recorrente = ativos.reduce((s, d) => s + Number(d.valor || 0), 0)
  const arrecadadoMes =
    padrinhos.reduce((s, d) => s + (d.pagamentos || []).filter((p) => p.status === 'aprovado' && String(p.data).startsWith(mes)).reduce((t, p) => t + p.valor, 0), 0) +
    avulsas.filter((d) => d.status === 'aprovada' && String(d.pagoEm || d.criadoEm).startsWith(mes)).reduce((s, d) => s + Number(d.valor || 0), 0)
  const metaN = Number(settings.metaPadrinhos) || 120
  const pct = Math.min(100, Math.round((ativos.length / metaN) * 100))

  const visiveis = padrinhos.filter((d) => filtro === 'todos' || (filtro === 'ativos' ? ['ativa', 'atrasada'].includes(d.status) : d.status === filtro))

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

  const mensagemWpp = (d) => {
    const nome = String(d.nome).split(' ')[0]
    const link = linkGestaoDoacao(d)
    if (d.metodo === 'pix') {
      if (d.status === 'pendente') return `Oi, ${nome}! Aqui é da APHAM 💙 Vimos que você começou a apadrinhar um aluno-atleta, mas o primeiro Pix (${formatBRL(d.valor)}) ainda não foi pago. Se quiser concluir, é por este link: ${link}`
      if (d.status === 'atrasada') return `Oi, ${nome}! Aqui é da APHAM 💙 A sua doação de ${formatBRL(d.valor)} (vencimento ${dataBR(d.proximaCobranca)}) ainda está em aberto. Se puder, pague com Pix por este link: ${link}\nObrigado por apadrinhar um aluno-atleta!`
      return `Oi, ${nome}! Aqui é da APHAM 💙 Obrigado por apadrinhar um aluno-atleta! ${d.proximaCobranca ? `O próximo Pix (${formatBRL(d.valor)}) vence em ${dataBR(d.proximaCobranca)}. ` : ''}É só pagar por este link: ${link}`
    }
    return d.status === 'atrasada'
      ? `Oi, ${nome}! Aqui é da APHAM 💙 O cartão não aprovou a sua doação de ${formatBRL(d.valor)} deste mês. Se puder, troque o cartão por este link (leva 1 minuto): ${link}\nObrigado por apadrinhar um aluno-atleta!`
      : `Oi, ${nome}! Aqui é da APHAM 💙 Passando para agradecer por apadrinhar um aluno-atleta. ${d.proximaCobranca ? `Sua próxima doação de ${formatBRL(d.valor)} será no dia ${dataBR(d.proximaCobranca)}. ` : ''}Por este link você acompanha e altera a sua doação: ${link}`
  }

  return (
    <div>
      <PageTitle title="Apadrinhamento" subtitle="Padrinhos (doação mensal) e doações feitas pelo site">
        <Link to="/doe" target="_blank" className="inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 hover:underline">
          Ver a página de doação
          <ExternalLink className="h-4 w-4" />
        </Link>
      </PageTitle>

      {/* Interruptor geral das doações online no site. */}
      <Card className={`mb-4 ${settings.doacoesOnline === true ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-200 bg-amber-50/60'}`}>
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={settings.doacoesOnline === true} onChange={(e) => updateSettings({ doacoesOnline: e.target.checked })} className="mt-1 h-5 w-5 rounded border-navy-300 text-cyan-500" />
          <span>
            <span className="block font-display font-bold text-navy-900">
              Doações online no site: {settings.doacoesOnline === true ? 'LIGADAS' : 'desligadas'}
            </span>
            <span className="block text-sm text-navy-600">
              {settings.doacoesOnline === true
                ? 'O botão “Doe” aparece no menu e a página /doe aceita doações (todo mês e únicas).'
                : 'Ninguém consegue doar online ainda: a página /doe mostra só o Pix (comunicacao.apham@gmail.com) e o botão “Doe” fica escondido. Ligue quando a campanha começar (janeiro), depois de rodar o SQL e configurar o webhook.'}
            </span>
          </span>
        </label>
      </Card>

      {erro && <Card className="mb-4 border-amber-200 bg-amber-50 text-sm font-semibold text-amber-800">{erro}</Card>}

      {/* Métricas */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          [Users, 'Padrinhos ativos', `${ativos.length}`, `meta: ${metaN}`],
          [TrendingUp, 'Por mês (previsto)', formatBRL(recorrente), 'soma dos padrinhos ativos'],
          [Heart, 'Arrecadado este mês', formatBRL(arrecadadoMes), 'mensais + avulsas aprovadas'],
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
          <span>Campanha: {ativos.length} de {metaN} padrinhos</span>
          <span>{pct}%</span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-navy-100">
          <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500" style={{ width: `${Math.max(pct, 1)}%` }} />
        </div>
        <p className="mt-2 text-xs text-navy-400">O mesmo contador aparece na página de doação do site.</p>
      </Card>

      {/* Padrinhos */}
      <div className="mb-3 mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold text-navy-900">Padrinhos</h2>
        <div className="flex flex-wrap gap-1.5">
          {[
            ['todos', 'Todos'],
            ['ativos', 'Ativos'],
            ['atrasada', 'Em atraso'],
            ['pendente', 'Aguardando 1º pagamento'],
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
        <Card className="text-sm text-navy-500">{padrinhos.length ? 'Nenhum padrinho com esse filtro.' : 'Ainda não há padrinhos. Divulgue a página de doação (handebolmarajo.org/doe)!'}</Card>
      ) : (
        <div className="space-y-2">
          {visiveis.map((d) => (
            <Card key={d.id} className={`p-4 ${d.status === 'atrasada' ? 'border-red-200' : ''}`}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-900">
                    {d.nome} <Badge status={d.status} />
                    <span className="rounded-full bg-navy-50 px-2 py-0.5 text-[11px] font-semibold text-navy-500">{d.metodo === 'pix' ? 'Pix todo mês' : 'Cartão'}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-navy-500">
                    {formatBRL(d.valor)}/mês · desde {dataBR(d.criadoEm)} · {formatBRL(d.totalPago || 0)} doados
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
                  {d.metodo !== 'pix' && (
                  <button type="button" onClick={() => acao('admin-sincronizar', d)} title="Conferir no Mercado Pago" aria-label="Conferir no Mercado Pago" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-50">
                    {ocupado === `admin-sincronizar-${d.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  </button>
                  )}
                  {d.status !== 'cancelada' && (
                    <button
                      type="button"
                      onClick={() => acao('admin-cancelar', d, `Cancelar a doação mensal de ${d.nome}? O cartão não será mais cobrado.`)}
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
                  {d.pagamentos.slice(0, 6).map((p) => (
                    <span key={p.id} title={p.detalhe || ''} className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${p.status === 'aprovado' ? 'bg-emerald-50 text-emerald-700' : p.status === 'recusado' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>
                      {dataBR(p.data)} · {p.status === 'aprovado' ? '✓' : p.status === 'recusado' ? '✗' : '…'} {formatBRL(p.valor)}
                    </span>
                  ))}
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
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Configurações */}
      <Card className="mt-8">
        <h2 className="font-display font-bold text-navy-900">Configurações da campanha</h2>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-navy-800">Meta de padrinhos</span>
            <input type="number" min="1" value={meta} onChange={(e) => setMeta(e.target.value)} className={`${inputCls} w-32`} />
          </label>
          <button type="button" onClick={() => updateSettings({ metaPadrinhos: Math.max(1, Number(meta) || 120) })} className="rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900">
            Salvar meta
          </button>
        </div>
        <label className="mt-5 flex items-start gap-2 text-sm font-medium text-navy-800">
          <input type="checkbox" checked={settings.lembretesDoacao !== false} onChange={(e) => updateSettings({ lembretesDoacao: e.target.checked })} className="mt-0.5 h-4 w-4 rounded border-navy-300 text-cyan-500" />
          <span>
            Lembretes automáticos por e-mail
            <span className="block text-xs font-normal text-navy-400">
              Cartão: 3 dias antes de cada cobrança e, se for recusado, até 3 avisos para trocar o cartão. Pix todo mês: 3 dias antes, no dia do vencimento e, se atrasar, até 3
              avisos com o link do QR Code. Para os e-mails chegarem aos padrinhos, o domínio do site precisa estar verificado no Resend.
            </span>
          </span>
        </label>
      </Card>
    </div>
  )
}
