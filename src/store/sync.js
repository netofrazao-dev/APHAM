import { isSupabaseEnabled, supabase } from '../lib/supabaseClient'
import { temFotoDeCache } from './cacheLocal'

// ============================================================================
//  Sincronização com o Supabase.
//  Cada tabela guarda o objeto completo na coluna `data` (jsonb). Todas as
//  funções são "à prova de falha": se o Supabase não estiver ligado ou der
//  erro, elas não quebram o app (que segue funcionando com o localStorage).
// ============================================================================

const on = () => isSupabaseEnabled && supabase

// ----------------------------------------------------------------------------
//  Aviso de gravação que falhou. O painel mostra uma faixa vermelha (ver
//  AvisoFalhaGravacao.jsx) em vez de fingir que salvou: sem isso, a mudança
//  ficava só no navegador de quem mexeu e sumia ao recarregar.
// ----------------------------------------------------------------------------
const NOMES = {
  produtos: 'o produto',
  categorias: 'a categoria',
  cupons: 'o cupom',
  novidades: 'a novidade',
  stories: 'o story',
  lives: 'a live',
  pedidos: 'o pedido',
  mensagens: 'a mensagem',
  settings: 'as configurações',
  doacoes: 'a doação',
  doacoes_online: 'a doação',
}
let ouvinteFalha = null
export function quandoFalharGravacao(fn) {
  ouvinteFalha = fn
  return () => {
    if (ouvinteFalha === fn) ouvinteFalha = null
  }
}

// Explica em português o que deu errado, a partir da resposta do Supabase.
export function motivoDaFalha(resp) {
  const err = resp?.error || resp || {}
  const status = resp?.status
  const msg = String(err.message || '')
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Sem conexão com a internet.'
  if (status === 0 || /Failed to fetch|NetworkError|Load failed|FetchError/i.test(msg)) return 'Sem conexão com o banco (internet instável?).'
  if (status === 401 || err.code === 'PGRST301' || /JWT/i.test(msg)) return 'Seu login expirou. Clique em Sair e entre de novo.'
  if (status === 413 || /too large|payload/i.test(msg)) return 'A foto ou o texto ficou grande demais. Use uma foto menor.'
  if (status === 403 || err.code === '42501') return 'Esta conta não tem permissão para gravar isso.'
  return msg ? `O banco recusou: ${msg}` : 'O banco não confirmou a gravação.'
}

function avisarFalha(table, motivo, acao = 'salvar') {
  const texto = `Não deu para ${acao} ${NOMES[table] || table} no banco. ${motivo}`
  console.error(texto)
  try {
    ouvinteFalha?.({ texto, table, quando: Date.now() })
  } catch {
    /* o aviso nunca derruba a gravação */
  }
}

// Foto que não foi para o Storage e ficou dentro dos dados (ver images.js): a
// gravação funciona, mas o site fica mais pesado. Aviso amarelo, não vermelho.
export function avisarFotoNosDados(motivo) {
  const texto = `A foto foi guardada dentro dos dados, porque não deu para enviá-la ao armazenamento de fotos. ${motivo}`
  console.warn(texto)
  try {
    ouvinteFalha?.({ texto, table: 'fotos', leve: true, quando: Date.now() })
  } catch {
    /* o aviso nunca derruba a gravação */
  }
}

// A cópia local do catálogo não tem as fotos grandes (ver cacheLocal.js): o que
// saiu dela nunca vai para o banco, senão as fotos de verdade seriam apagadas.
function semFotoDeCache(item, onde) {
  if (!temFotoDeCache(item)) return true
  avisarFalha(onde, 'Os dados desta tela estavam sem as fotos (cópia guardada no navegador). Recarregue a página e faça a mudança de novo.')
  return false
}

// O Supabase devolve no máximo 1000 linhas por consulta: passando disso, o
// resto sumia da lista sem aviso. Aqui lê de 1000 em 1000 até acabar.
// `montar()` cria a consulta (com uma ordem estável); devolve null em erro.
async function lerPaginas(montar, por = 1000) {
  const linhas = []
  for (let de = 0; de < 100000; de += por) {
    const { data, error } = await montar().range(de, de + por - 1)
    if (error) return null
    linhas.push(...(data || []))
    if (!data || data.length < por) break
  }
  return linhas
}

// Lê todos os registros de uma tabela (retorna array de objetos) ou null em erro.
// orderBy: coluna opcional para ordenar de forma estável (ex.: 'created_at').
export async function sbSelect(table, orderBy) {
  if (!on()) return null
  try {
    const linhas = await lerPaginas(() => {
      let q = supabase.from(table).select('data')
      if (orderBy) q = q.order(orderBy, { ascending: true })
      return q.order('id')
    })
    return linhas && linhas.map((r) => r.data)
  } catch {
    return null
  }
}

export async function sbSelectSettings() {
  if (!on()) return null
  try {
    const { data, error } = await supabase.from('settings').select('data').eq('id', 1).maybeSingle()
    if (error || !data) return null
    return data.data
  } catch {
    return null
  }
}

// Insere/atualiza um registro. Devolve true/false (ou undefined sem Supabase);
// a maioria das telas ignora o resultado (fire-and-forget).
export async function sbUpsert(table, item, extra = {}) {
  if (!on()) return
  if (!semFotoDeCache(item, table)) return false
  try {
    const resp = await supabase.from(table).upsert({ id: item.id, data: item, ...extra })
    if (resp.error) avisarFalha(table, motivoDaFalha(resp))
    return !resp.error
  } catch (e) {
    avisarFalha(table, motivoDaFalha(e))
    return false
  }
}

// Altera um registro com trava (igual a gravarComTrava, no servidor): lê a
// versão atual do banco, aplica `fn` e grava só se ninguém gravou no meio (o
// número `rev`, dentro de data, sobe a cada gravação); se alguém gravou, relê e
// refaz. Assim o painel muda só o que o admin mexeu, sem devolver dados velhos
// (um pagamento aprovado, o estoque que uma venda baixou) por cima dos novos.
//   fn(atual) → objeto novo, ou null (nada a mudar)
//   colunas(novo) → outras colunas da linha (ex.: { status } do pedido)
// Devolve o objeto gravado; null se o registro não existe no banco; false se
// não deu para gravar (sem permissão, sem conexão, fotos da cópia local).
export async function sbAlterar(table, id, fn, { colunas } = {}) {
  if (!on()) return undefined
  const falhou = (resp) => {
    avisarFalha(table, motivoDaFalha(resp))
    return false
  }
  try {
    for (let tentativa = 0; tentativa < 6; tentativa++) {
      const lido = await supabase.from(table).select('data').eq('id', id).maybeSingle()
      if (lido.error) return falhou(lido)
      const row = lido.data
      if (!row) return null
      const atual = row.data || {}
      const novo = fn(atual)
      if (!novo) return atual
      if (!semFotoDeCache(novo, table)) return false
      const rev = atual.rev
      const data = { ...novo, rev: (Number(rev) || 0) + 1 }
      let q = supabase
        .from(table)
        .update({ ...(colunas ? colunas(data) : {}), data })
        .eq('id', id)
      q = rev == null ? q.is('data->>rev', null) : q.eq('data->>rev', String(rev))
      const gravou = await q.select('id')
      if (gravou.error) return falhou(gravou)
      if (gravou.data?.length) return data
    }
    // Seis tentativas sem gravar: ou a linha muda o tempo todo, ou o banco
    // recusou em silêncio (conta sem permissão de alterar).
    avisarFalha(table, 'O banco não aceitou a mudança. Confira se você entrou com a conta de admin e tente de novo.')
    return false
  } catch (e) {
    return falhou(e)
  }
}

export async function sbDelete(table, id) {
  if (!on()) return
  try {
    const resp = await supabase.from(table).delete().eq('id', id)
    if (resp.error) avisarFalha(table, motivoDaFalha(resp), 'apagar')
    return !resp.error
  } catch (e) {
    avisarFalha(table, motivoDaFalha(e), 'apagar')
    return false
  }
}

export async function sbUpsertSettings(settings) {
  if (!on()) return
  if (!semFotoDeCache(settings, 'settings')) return false
  try {
    const resp = await supabase.from('settings').upsert({ id: 1, data: settings })
    if (resp.error) avisarFalha('settings', motivoDaFalha(resp))
    return !resp.error
  } catch (e) {
    avisarFalha('settings', motivoDaFalha(e))
    return false
  }
}

// Envia TODO o conteúdo atual para o Supabase (primeira carga / migração).
// Só funciona logado como admin (as permissões exigem autenticação).
export async function sbSeedAll({ produtos, categorias, cupons, novidades, stories, lives, settings }) {
  if (!on()) return { ok: false }
  try {
    let falhas = 0
    const up = async (table, arr) => {
      const ok = (arr || []).filter((x) => semFotoDeCache(x, table))
      falhas += (arr || []).length - ok.length
      if (!ok.length) return
      const resp = await supabase.from(table).upsert(ok.map((x) => ({ id: x.id, data: x })))
      if (resp.error) {
        falhas++
        avisarFalha(table, motivoDaFalha(resp), 'enviar')
      }
    }
    await up('produtos', produtos)
    await up('categorias', categorias)
    await up('cupons', cupons)
    await up('novidades', novidades)
    await up('stories', stories)
    await up('lives', lives)
    if (settings && (await sbUpsertSettings(settings)) === false) falhas++
    return { ok: falhas === 0 }
  } catch (e) {
    avisarFalha('produtos', motivoDaFalha(e), 'enviar')
    return { ok: false, error: String(e) }
  }
}

// ----------------------------------------------------------------------------
//  Lojas parceiras (marketplace) — ver supabase/lojas-parceiras.sql
// ----------------------------------------------------------------------------

// Produtos com a loja dona (coluna loja_id é a fonte da verdade).
export async function sbSelectProdutos() {
  if (!on()) return null
  try {
    const data = await lerPaginas(() => supabase.from('produtos').select('data, loja_id').order('id'))
    const error = !data
    if (error) {
      // Banco ainda sem a coluna loja_id (script das lojas não rodado): lê do jeito antigo.
      return sbSelect('produtos')
    }
    return (data || []).map((r) => ({ ...r.data, lojaId: r.loja_id || null }))
  } catch {
    return null
  }
}

// É admin de verdade? null = não deu para saber (script das lojas não rodado).
export async function sbIsAdmin() {
  if (!on()) return null
  try {
    const { data, error } = await supabase.rpc('is_admin')
    if (error) return null
    return !!data
  } catch {
    return null
  }
}

const lojaDaLinha = (r) => ({ ...(r.data || {}), id: r.id, dono: r.dono, status: r.status, criadaEm: r.created_at })

// Lojas visíveis para quem está acessando (visitante: aprovadas; lojista: + a
// sua; admin: todas). null = tabela ainda não existe.
export async function sbSelectLojas() {
  if (!on()) return null
  try {
    const data = await lerPaginas(() => supabase.from('lojas').select('id, dono, status, data, created_at').order('created_at').order('id'))
    const error = !data
    if (error) return null
    return (data || []).map(lojaDaLinha)
  } catch {
    return null
  }
}

export async function sbInsertLoja(dono, dados) {
  const { data, error } = await supabase.from('lojas').insert({ dono, data: dados }).select('id, dono, status, data, created_at').single()
  if (error) throw error
  return lojaDaLinha(data)
}

export async function sbUpdateLoja(id, patch) {
  const { data, error } = await supabase.from('lojas').update(patch).eq('id', id).select('id, dono, status, data, created_at').single()
  if (error) throw error
  return lojaDaLinha(data)
}

export async function sbSelectRepasses() {
  if (!on()) return null
  try {
    const data = await lerPaginas(() => supabase.from('repasses').select('id, loja_id, valor, data, created_at').order('created_at', { ascending: false }).order('id'))
    const error = !data
    if (error) return null
    return (data || []).map((r) => ({ ...(r.data || {}), id: r.id, lojaId: r.loja_id, valor: Number(r.valor), criadoEm: r.created_at }))
  } catch {
    return null
  }
}

export async function sbInsertRepasse(r) {
  const { data, error } = await supabase
    .from('repasses')
    .insert({ loja_id: r.lojaId, valor: r.valor, data: { obs: r.obs || '', dataPagamento: r.dataPagamento || '' } })
    .select('id, loja_id, valor, data, created_at')
    .single()
  if (error) throw error
  return { ...(data.data || {}), id: data.id, lojaId: data.loja_id, valor: Number(data.valor), criadoEm: data.created_at }
}

// Pedidos da área do lojista: só os itens da loja dele (função do
// supabase/lojista-pedidos.sql). Antes do script, lê a tabela como antes.
export async function sbPedidosDaMinhaLoja() {
  if (!on()) return null
  try {
    const linhas = await lerPaginas(() => supabase.rpc('pedidos_da_minha_loja').select('id, data').order('id'))
    if (linhas) return linhas.map((r) => r.data)
  } catch {
    /* função ainda não criada: usa a leitura antiga */
  }
  return sbSelect('pedidos')
}

// Painel de doações: o que o site pode mostrar (função do supabase/doacoes.sql).
// null = Supabase desligado ou script ainda não rodado.
export async function sbDoacoesPublicas() {
  if (!on()) return null
  try {
    const { data, error } = await supabase.rpc('doacoes_publicas')
    if (error || !data) return null
    return { ...data, total: Number(data.total) || 0 }
  } catch {
    return null
  }
}

// ----------------------------------------------------------------------------
//  Backup completo (Configurações → Backup). Lê TODAS as tabelas do site direto
//  do banco, de 1000 em 1000 linhas, com todas as colunas — inclusive padrinhos
//  e doações (doacoes_online), lojas, repasses, alunos atletas e a assinatura do
//  recibo. Só o admin consegue ler tudo (as regras do banco garantem).
// ----------------------------------------------------------------------------
export const TABELAS_BACKUP = [
  'produtos',
  'categorias',
  'cupons',
  'novidades',
  'stories',
  'lives',
  'settings',
  'pedidos',
  'mensagens',
  'lojas',
  'repasses',
  'doacoes',
  'doacoes_online',
  'alunos_atletas',
]
const POR_PAGINA = 1000

async function lerTabelaInteira(table) {
  const linhas = []
  for (let de = 0; ; de += POR_PAGINA) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .order('id', { ascending: true })
      .range(de, de + POR_PAGINA - 1)
    if (error) throw error
    linhas.push(...(data || []))
    if (!data || data.length < POR_PAGINA) return linhas
  }
}

// { versao, tipo, geradoEm, tabelas: { nome: [linhas] }, faltaram: { nome: motivo } }
export async function sbBackupCompleto(aoAvancar) {
  if (!on()) return null
  const tabelas = {}
  const faltaram = {}
  for (const [i, t] of TABELAS_BACKUP.entries()) {
    aoAvancar?.(t, i, TABELAS_BACKUP.length)
    try {
      tabelas[t] = await lerTabelaInteira(t)
    } catch (e) {
      faltaram[t] = String(e?.message || e)
    }
  }
  return { versao: 3, tipo: 'backup-completo', geradoEm: new Date().toISOString(), tabelas, faltaram }
}
