import { PostgrestClient } from '@supabase/postgrest-js'

// ============================================================================
//  Conexão com o Supabase
//  Lê as credenciais públicas das variáveis de ambiente (Vite). Sem elas, o
//  site continua usando o localStorage.
//
//  Dois clientes, para o visitante baixar menos:
//  - leve (já no carregamento): só o banco (PostgREST), sem login. É tudo o
//    que o visitante usa: ler produtos, novidades, configurações etc.
//  - completo (@supabase/supabase-js, ~80 KB a mais): login, Storage. Só é
//    baixado quando alguém entra no painel, na área do lojista ou no cadastro
//    de lojas, ou quando o navegador já tem um login salvo (carregarLogin).
//
//  `supabase` é exportado com `let`: quem importa sempre vê o cliente atual
//  (o leve no começo, o completo depois que ele carrega).
// ============================================================================
const url = import.meta.env.VITE_SUPABASE_URL
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseEnabled = Boolean(url && anon)

const semSessao = { data: { session: null }, error: null }
function clienteLeve() {
  const rest = new PostgrestClient(`${url}/rest/v1`, { headers: { apikey: anon, Authorization: `Bearer ${anon}` } })
  return {
    leve: true,
    from: (tabela) => rest.from(tabela),
    rpc: (fn, args, opcoes) => rest.rpc(fn, args, opcoes),
    // Sem login carregado, ninguém está logado. Quem precisa do login de
    // verdade chama carregarLogin() antes.
    auth: {
      getSession: async () => semSessao,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  }
}

export let supabase = isSupabaseEnabled ? clienteLeve() : null

// ----- cliente completo, sob demanda -----
let carregando = null
const avisos = new Set()

export function carregarLogin() {
  if (!isSupabaseEnabled) return Promise.resolve(null)
  if (!carregando) {
    carregando = import('@supabase/supabase-js')
      .then(({ createClient }) => {
        supabase = createClient(url, anon)
        for (const fn of avisos) fn(supabase)
        return supabase
      })
      .catch((e) => {
        carregando = null // sem internet: tenta de novo na próxima vez
        throw e
      })
  }
  return carregando
}

export const loginCarregado = () => Boolean(supabase && !supabase.leve)

// Avisa quando o cliente completo estiver pronto (na hora, se já estiver).
// Devolve a função que cancela o aviso.
export function quandoLoginCarregar(fn) {
  avisos.add(fn)
  if (loginCarregado()) fn(supabase)
  return () => avisos.delete(fn)
}

// O navegador tem um login do Supabase guardado (admin ou lojista que já
// entrou)? Aí o cliente completo carrega logo, para a sessão valer.
export function temLoginSalvo() {
  try {
    return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k))
  } catch {
    return false
  }
}
