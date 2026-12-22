import crypto from 'node:crypto'

// Acesso ao Supabase pelo servidor (Vercel), com a chave service_role.
// A chave fica SÓ nas variáveis de ambiente do Vercel (nunca no navegador).
const base = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const chave = () => process.env.SUPABASE_SERVICE_ROLE_KEY

export const supabaseOk = () => Boolean(base() && chave())

export async function sb(caminho, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${base()}/rest/v1/${caminho}`, {
    method,
    headers: {
      apikey: chave(),
      // Chave antiga (JWT "eyJ...") vai também no Authorization; a nova
      // ("sb_secret_...") vale só no apikey.
      ...(chave().startsWith('sb_') ? {} : { Authorization: `Bearer ${chave()}` }),
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`)
  const txt = await r.text()
  return txt ? JSON.parse(txt) : null
}

// Lista para filtros "in.(...)" do PostgREST, com aspas e escape.
export const emLista = (valores) =>
  encodeURIComponent(`(${valores.map((v) => `"${String(v).replace(/["\\]/g, '\\$&')}"`).join(',')})`)

export async function lerPedido(id) {
  const [row] = await sb(`pedidos?select=id,numero,status,data&id=eq.${encodeURIComponent(id)}`)
  return row || null
}

// Confere se quem chamou é admin: o navegador manda o token de login do Supabase
// (Authorization: Bearer ...); o servidor pergunta ao Supabase de quem é e olha
// a tabela admins. Devolve o id do usuário ou null.
export async function usuarioAdmin(req) {
  const auth = String(req.headers?.authorization || '')
  const jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!jwt || !supabaseOk()) return null
  try {
    const apikey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || chave()
    const r = await fetch(`${base()}/auth/v1/user`, { headers: { apikey, Authorization: `Bearer ${jwt}` } })
    if (!r.ok) return null
    const u = await r.json()
    if (!u?.id) return null
    const rows = await sb(`admins?select=user_id&user_id=eq.${encodeURIComponent(u.id)}`)
    return rows?.length ? u.id : null
  } catch {
    return null
  }
}

// Grava com trava: `rev` (dentro de data) sobe a cada gravação, e o PATCH só
// passa se ninguém gravou no meio. Se alguém gravou, relê a linha e refaz a
// mudança em cima da versão nova. Assim o aviso do Mercado Pago, a tela do Pix
// e o painel não apagam a mudança um do outro, e o que depende de "foi a
// primeira vez" (baixar estoque, mandar e-mail) acontece uma vez só.
//   montar(row) → { data, colunas?: {status, ...}, ...extras } ou null (nada a mudar)
// Devolve { row, gravou, mudanca } (row null = a linha não existe mais).
export async function gravarComTrava(tabela, row, montar, { select = 'id,data', tentativas = 6 } = {}) {
  let atual = row
  const onde = (r) => `${tabela}?id=eq.${encodeURIComponent(r.id)}`
  for (let i = 0; i < tentativas; i++) {
    const mudanca = montar(atual)
    if (!mudanca) return { row: atual, gravou: false, mudanca: null }
    const rev = atual.data?.rev
    const trava = rev == null ? 'data->>rev=is.null' : `data->>rev=eq.${encodeURIComponent(rev)}`
    const data = { ...mudanca.data, rev: (Number(rev) || 0) + 1 }
    const [novo] =
      (await sb(`${onde(atual)}&${trava}&select=${select}`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { ...(mudanca.colunas || {}), data },
      })) || []
    if (novo) return { row: novo, gravou: true, mudanca }
    const [relida] = (await sb(`${onde(atual)}&select=${select}`)) || []
    if (!relida) return { row: null, gravou: false, mudanca: null }
    atual = relida
  }
  throw new Error(`${tabela} ${row.id}: muitas gravações ao mesmo tempo`)
}

// IP de quem chamou, com hash (para limitar tentativas sem guardar o IP).
export function hashIp(req, escopo) {
  const ip = String(req.headers?.['x-forwarded-for'] || req.headers?.['x-real-ip'] || '').split(',')[0].trim()
  if (!ip) return ''
  return crypto.createHash('sha256').update(`apham-${escopo}:${chave() || ''}:${ip}`).digest('hex').slice(0, 24)
}

// Todas as linhas de uma consulta, de 1000 em 1000 (o Supabase devolve no
// máximo 1000 por vez). `caminho` precisa de uma ordem estável (ex.: &order=id).
export async function lerTudo(caminho) {
  const linhas = []
  for (let de = 0; ; de += 1000) {
    const parte = (await sb(`${caminho}&limit=1000&offset=${de}`)) || []
    linhas.push(...parte)
    if (parte.length < 1000) return linhas
  }
}

// Quantas linhas da tabela foram criadas desde `ms` atrás (com filtro extra opcional).
export async function criadosDesde(tabela, ms, filtro = '') {
  const desde = new Date(Date.now() - ms).toISOString()
  const rows = (await sb(`${tabela}?select=id&created_at=gte.${encodeURIComponent(desde)}${filtro ? `&${filtro}` : ''}&limit=200`)) || []
  return rows.length
}
