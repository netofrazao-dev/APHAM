import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  produtosSeed,
  categoriasSeed,
  settingsSeed,
  storiesSeed,
  novidadesSeed,
  livesSeed,
  cuponsSeed,
} from './seed'
import { livesNovas } from '../data/content'
import { isSupabaseEnabled, carregarLogin, quandoLoginCarregar, temLoginSalvo } from '../lib/supabaseClient'
import * as sb from './sync'
import { tituloYoutube } from '../lib/youtube'
import { conferirCupom } from '../lib/mercadopago'
import { limparNovidade, limparSettings } from './limpeza'
import { enxugar } from './cacheLocal'
import { mudancaNoPedido, produtoComEstoque, qtdPorProduto } from './estoque'
import { pagamentoNaoConcluido } from './constants'
import { arred, comissaoPct, descontoPixPct, fatorCartao, precoVitrine, slugLoja } from './lojas'
import { precoFinal } from './format'
import { resumoPublico, hojeISO } from '../lib/doacoes'
import { dividirNovidades, qtdNews, comFotosDaLoja } from '../lib/novidades'

// ============================================================================
//  CONTEXTO DA LOJA
//  Guarda produtos, categorias, cupons, novidades, pedidos, mensagens, etc.
//  - Sem Supabase: tudo no navegador (localStorage).
//  - Com Supabase (variáveis de ambiente configuradas): o banco é a fonte da
//    verdade — lê do banco ao abrir e grava no banco a cada alteração; o
//    localStorage continua como cache/reserva.
//  Login: Supabase Auth (e-mail+senha). Quem está na lista de admins do banco
//  é admin; quem tem uma loja parceira é lojista (ver supabase/lojas-parceiras.sql).
// ============================================================================

const PREFIX = 'apham:'

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}
// Com o banco ligado, o catálogo vem dele a cada visita: a cópia local fica sem
// as fotos grandes (cacheLocal.js) para não encher a memória do navegador.
// Os pedidos também (as fotos dos itens não aparecem em lugar nenhum), mas
// esses não são apagados quando a memória enche: são o histórico do cliente.
const CATALOGO = ['produtos', 'categorias', 'settings', 'novidades', 'stories', 'lives', 'cupons', 'lojas']
const SEM_FOTOS = [...CATALOGO, 'orders']
function save(key, value) {
  const guardar = () => localStorage.setItem(PREFIX + key, JSON.stringify(isSupabaseEnabled && SEM_FOTOS.includes(key) ? enxugar(value) : value))
  try {
    guardar()
  } catch {
    // Memória cheia (cópia antiga do catálogo, com fotos): libera o catálogo,
    // que volta do banco, para o carrinho e os pedidos do cliente caberem.
    try {
      if (isSupabaseEnabled) CATALOGO.filter((k) => k !== key).forEach((k) => localStorage.removeItem(PREFIX + k))
      guardar()
    } catch {
      /* modo privado / cheio mesmo assim */
    }
  }
}
function usePersistent(key, seed) {
  const [state, setState] = useState(() => load(key, seed))
  useEffect(() => {
    save(key, state)
  }, [key, state])
  return [state, setState]
}
const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
// Pedidos e mensagens: mais novos primeiro (o banco devolve em qualquer ordem).
const quando = (x) => Date.parse(x?.data) || 0
const maisNovosPrimeiro = (lista) => [...lista].sort((a, b) => quando(b) - quando(a))

// Migração de seed: ao atualizar o conteúdo base do código (novidades, stories,
// lives), limpamos o cache antigo dessas coleções no navegador para o site
// voltar a mostrar o conteúdo novo. O banco (Supabase), quando tem dados,
// continua com prioridade na hidratação. Roda uma vez por navegador.
const SEED_VERSION = '2026-11-20a'
try {
  if (localStorage.getItem(PREFIX + 'seedVersion') !== SEED_VERSION) {
    ;['novidades', 'stories', 'lives'].forEach((k) => localStorage.removeItem(PREFIX + k))
    localStorage.setItem(PREFIX + 'seedVersion', SEED_VERSION)
  }
} catch {
  /* ignora (modo privado / indisponível) */
}

function upsert(list, item) {
  const i = list.findIndex((x) => x.id === item.id)
  if (i >= 0) {
    const n = [...list]
    n[i] = item
    return n
  }
  return [...list, item]
}

export function slugify(s) {
  return (s || '')
    .toString()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

export function novoId(prefixo = 'id') {
  return `${prefixo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

// Valores do contexto que dependem de uma parte do banco (grupo). Quem lê um
// deles faz o grupo ser buscado; o resto do site não baixa o que não mostra.
// O carrinho (cart, cartTotal) pede a loja para acompanhar os preços atuais.
const SOB_DEMANDA = [
  ...['produtos', 'categorias', 'produtosVitrine', 'lojas', 'lojasAprovadas', 'lojasPorId', 'minhaLoja', 'marketplaceOk', 'cart', 'cartTotal'].map((k) => [k, ['loja']]),
  ...['novidades', 'stories', 'lives'].map((k) => [k, ['conteudo']]),
  // A novidade da loja mostra as fotos dos produtos à venda: com 'news', a loja
  // só é buscada se houver uma novidade assim (ver o efeito junto de newsAtuais).
  ...['newsAtuais', 'newsAntigas'].map((k) => [k, ['conteudo', 'news']]),
  ['painelDoacoes', ['doacoes']],
]

const StoreCtx = createContext(null)
export function useStore() {
  const ctx = useContext(StoreCtx)
  if (!ctx) throw new Error('useStore precisa estar dentro de <StoreProvider>')
  return ctx
}

export function StoreProvider({ children }) {
  const [produtos, setProdutos] = usePersistent('produtos', produtosSeed)
  const [categorias, setCategorias] = usePersistent('categorias', categoriasSeed)
  const [settings, setSettings] = usePersistent('settings', settingsSeed)
  const [novidades, setNovidades] = usePersistent('novidades', novidadesSeed)
  const [stories, setStories] = usePersistent('stories', storiesSeed)
  const [lives, setLives] = usePersistent('lives', [...livesNovas, ...livesSeed])
  const [orders, setOrders] = usePersistent('orders', [])
  const [cart, setCart] = usePersistent('cart', [])
  // Com o banco, os cupons vêm só para o admin; o visitante não recebe a lista.
  const [cupons, setCupons] = usePersistent('cupons', isSupabaseEnabled ? [] : cuponsSeed)
  const [favoritos, setFavoritos] = usePersistent('favoritos', [])
  const [mensagens, setMensagens] = usePersistent('mensagens', [])
  const [recentes, setRecentes] = usePersistent('recentes', [])
  // Endereço de entrega que o cliente informou (só neste aparelho), como a faixa
  // "Enviar para" de outras lojas. Usado na loja e já preenchido no checkout.
  const [enderecoEntrega, salvarEnderecoEntrega] = usePersistent('enderecoEntrega', null)
  // Lojas parceiras (marketplace) e repasses da APHAM para os lojistas.
  const [lojas, setLojas] = usePersistent('lojas', [])
  const [repasses, setRepasses] = usePersistent('repasses', [])
  // Doações da Lei de Incentivo: a lista completa é só do admin; o painel público
  // usa o resumo do Supabase, que esconde o nome de quem pediu anonimato.
  const [doacoes, setDoacoes] = usePersistent('doacoes', [])
  const [doacoesRemoto, setDoacoesRemoto] = useState(null)
  const [doacoesOk, setDoacoesOk] = useState(!isSupabaseEnabled) // false = falta rodar supabase/doacoes.sql
  const [usuario, setUsuario] = useState(null) // { id, email, meta } de quem está logado
  // Sem Supabase (testes locais) as lojas funcionam no navegador; com Supabase,
  // só depois de rodar o script supabase/lojas-parceiras.sql.
  const [marketplaceOk, setMarketplaceOk] = useState(!isSupabaseEnabled)
  const [pedidosLoja, setPedidosLoja] = useState([]) // pedidos que o lojista logado pode ver
  const [lojistaLocalId, setLojistaLocalId] = useState(() => {
    try {
      return sessionStorage.getItem(PREFIX + 'lojista') || null
    } catch {
      return null
    }
  })

  // Situação da conferência "é admin?" depois do login: null (nada a dizer),
  // 'verificando', 'erro' (não deu para saber) ou 'nao' (conta sem acesso).
  const [checagemAdmin, setChecagemAdmin] = useState(null)
  // Login salvo no navegador ainda abrindo (o cliente de login está baixando):
  // o painel mostra "Abrindo…" em vez do formulário de entrar.
  const [abrindoLogin, setAbrindoLogin] = useState(() => isSupabaseEnabled && temLoginSalvo())
  const aplicarSessaoRef = useRef(null)
  const [isAdmin, setIsAdmin] = useState(() => {
    if (isSupabaseEnabled) return false
    try {
      return sessionStorage.getItem(PREFIX + 'admin') === '1'
    } catch {
      return false
    }
  })

  // Última gravação no banco que falhou (o painel mostra uma faixa vermelha).
  const [falhaGravacao, setFalhaGravacao] = useState(null)
  useEffect(() => sb.quandoFalharGravacao(setFalhaGravacao), [])
  const limparFalhaGravacao = useCallback(() => setFalhaGravacao(null), [])

  // ----- Supabase: conteúdo público, só o que a página usa -----
  // Cada parte vem do banco quando alguma tela lê (ver SOB_DEMANDA, no fim):
  // a página de doação não baixa a loja nem as novidades. As configurações
  // vêm sempre (todas as páginas usam).
  const gruposPedidos = useRef(new Set())
  const [grupos, setGrupos] = useState(() => new Set())
  const pedirGrupo = useCallback((g) => {
    if (!isSupabaseEnabled || gruposPedidos.current.has(g)) return
    gruposPedidos.current.add(g)
    // Fora da renderização de quem pediu (o pedido nasce lendo o valor).
    queueMicrotask(() => setGrupos(new Set(gruposPedidos.current)))
  }, [])
  const settingsDoBanco = useRef(null)
  const lerSettingsDoBanco = useCallback(() => (settingsDoBanco.current ||= sb.sbSelectSettings()), [])
  const usuarioIdRef = useRef(null)
  usuarioIdRef.current = usuario?.id || null
  const querLoja = grupos.has('loja')
  const querConteudo = grupos.has('conteudo')
  const querDoacoes = grupos.has('doacoes')

  useEffect(() => {
    if (!isSupabaseEnabled) return
    let alive = true
    lerSettingsDoBanco().then((setg) => alive && setg && setSettings((s) => limparSettings({ ...s, ...setg })))
    return () => {
      alive = false
    }
  }, [lerSettingsDoBanco, setSettings])

  // Loja: produtos, categorias e lojas parceiras.
  useEffect(() => {
    if (!isSupabaseEnabled || !querLoja) return
    let alive = true
    ;(async () => {
      const [lj, prod, cat] = await Promise.all([sb.sbSelectLojas(), sb.sbSelectProdutos(), sb.sbSelect('categorias')])
      if (!alive) return
      setMarketplaceOk(!!lj)
      // Lido antes do login terminar, só vem as lojas aprovadas: não apaga a
      // loja em análise que a leitura do lojista logado já trouxe.
      if (lj)
        setLojas((atual) => {
          if (!usuarioIdRef.current) return lj
          const ids = new Set(lj.map((l) => l.id))
          return [...lj, ...atual.filter((l) => !ids.has(l.id) && l.status !== 'aprovada')]
        })
      // Banco ainda vazio: mantém o conteúdo de exemplo do site.
      if (prod && prod.length) setProdutos(prod)
      if (cat && cat.length) setCategorias(cat)
    })()
    return () => {
      alive = false
    }
  }, [querLoja, setLojas, setProdutos, setCategorias])

  // Novidades, stories e jogos (lives).
  useEffect(() => {
    if (!isSupabaseEnabled || !querConteudo) return
    let alive = true
    ;(async () => {
      const [nov, sto, liv, setg] = await Promise.all([sb.sbSelect('novidades', 'created_at'), sb.sbSelect('stories'), sb.sbSelect('lives'), lerSettingsDoBanco()])
      if (!alive) return
      // Só troca pelo banco se houver conteúdo lá (senão mantém o seed do site).
      if (nov && nov.length) setNovidades(nov.map(limparNovidade))
      if (sto && sto.length) setStories(sto)
      if (liv && liv.length) {
        // Junta os jogos novos do código que ainda não estão no banco.
        const removidas = setg?.livesRemovidas || []
        const extras = livesNovas.filter((n) => !liv.some((l) => l.id === n.id) && !removidas.includes(n.id))
        setLives([...extras, ...liv])
      }
    })()
    return () => {
      alive = false
    }
  }, [querConteudo, lerSettingsDoBanco, setNovidades, setStories, setLives])

  // Painel público da Lei de Incentivo.
  useEffect(() => {
    if (!isSupabaseEnabled || !querDoacoes) return
    let alive = true
    sb.sbDoacoesPublicas().then((r) => alive && r && setDoacoesRemoto(r))
    return () => {
      alive = false
    }
  }, [querDoacoes])

  // ----- Supabase: sessão (admin ou lojista) -----
  useEffect(() => {
    if (!isSupabaseEnabled) return
    let alive = true
    const aplicar = async (session) => {
      const u = session?.user || null
      setUsuario(u ? { id: u.id, email: u.email, meta: u.user_metadata || {} } : null)
      if (!u) {
        setIsAdmin(false)
        setChecagemAdmin(null)
        return
      }
      setChecagemAdmin('verificando')
      // Tenta algumas vezes (internet instável); na dúvida, não abre o painel.
      let r = null
      for (let i = 0; i < 3 && r === null; i++) {
        if (i) await new Promise((ok) => setTimeout(ok, 800 * i))
        if (!alive) return
        r = await sb.sbIsAdmin()
      }
      if (!alive) return
      setIsAdmin(r === true)
      setChecagemAdmin(r === null ? 'erro' : r ? null : 'nao')
    }
    aplicarSessaoRef.current = aplicar
    // O login (cliente completo do Supabase) só é baixado no painel, na área do
    // lojista e no cadastro de lojas, ou se o navegador já tem um login salvo.
    // Até lá ninguém está logado. Quando ele carregar, a sessão passa a valer.
    let sub = null
    const ligar = (cliente) => {
      if (!alive || sub) return
      cliente.auth
        .getSession()
        .then(({ data }) => {
          if (alive) setAbrindoLogin(false)
          return aplicar(data.session)
        })
        .catch(() => alive && setAbrindoLogin(false))
      // setTimeout: não chamar o Supabase de dentro do próprio aviso de login.
      sub = cliente.auth.onAuthStateChange((_e, session) => setTimeout(() => aplicar(session), 0)).data
    }
    const cancelar = quandoLoginCarregar(ligar)
    if (temLoginSalvo()) carregarLogin().catch(() => alive && setAbrindoLogin(false))
    return () => {
      alive = false
      cancelar()
      sub?.subscription?.unsubscribe?.()
    }
  }, [])

  // ----- Supabase: ao logar, traz as lojas que a pessoa pode ver, repasses e,
  // para o lojista, os pedidos com produtos dele. Cria a loja pedida no cadastro
  // quando o e-mail precisou ser confirmado antes. -----
  useEffect(() => {
    if (!isSupabaseEnabled || !usuario) return
    let alive = true
    ;(async () => {
      let lj = await sb.sbSelectLojas()
      if (!alive || !lj) return
      let minha = lj.find((l) => l.dono === usuario.id)
      if (!minha && usuario.meta?.lojaPendente) {
        try {
          minha = await sb.sbInsertLoja(usuario.id, usuario.meta.lojaPendente)
          lj = [...lj, minha]
        } catch {
          /* ignora: fica sem loja */
        }
      }
      setLojas(lj)
      const rep = await sb.sbSelectRepasses()
      if (alive && rep) setRepasses(rep)
      if (minha) {
        const ped = await sb.sbPedidosDaMinhaLoja()
        if (alive && ped) setPedidosLoja(ped)
      }
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario?.id])

  // ----- Supabase: ao logar como admin, traz pedidos/mensagens e migra se vazio -----
  useEffect(() => {
    if (!isSupabaseEnabled || !isAdmin) return
    let alive = true
    ;(async () => {
      const [ped, msg, prod, cup] = await Promise.all([
        sb.sbSelect('pedidos'),
        sb.sbSelect('mensagens'),
        sb.sbSelectProdutos(),
        sb.sbSelect('cupons'), // só o admin lê os cupons (o site confere no servidor)
      ])
      if (!alive) return
      if (ped) setOrders(ped)
      if (msg) setMensagens(msg)
      if (cup) setCupons(cup)
      if (!prod) return // o banco não respondeu: não mexe em nada
      if (prod.length === 0) {
        // Primeira vez (banco vazio): envia os dados atuais para o banco.
        await sb.sbSeedAll({ produtos, categorias, cupons, novidades, stories, settings })
        return
      }
      // Corrige no banco os avisos de "conteúdo provisório" que ficaram salvos lá.
      const [nov, setg] = await Promise.all([sb.sbSelect('novidades', 'created_at'), sb.sbSelectSettings()])
      if (!alive) return
      for (const n of nov || []) {
        const limpa = limparNovidade(n)
        if (limpa !== n) await sb.sbUpsert('novidades', limpa)
      }
      if (setg && limparSettings(setg) !== setg) {
        await sb.sbAlterar('settings', 1, (atual) => {
          const limpo = limparSettings(atual)
          return limpo !== atual ? limpo : null
        })
      }
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin])

  // ----- Carrinho (sempre local) -----
  const cartKey = (x) => `${x.id}|${x.tamanho || ''}|${x.cor || ''}|${x.modelo || ''}|${JSON.stringify(x.extras || {})}`
  const addToCart = useCallback(
    (item) =>
      setCart((c) => {
        const i = c.findIndex((x) => cartKey(x) === cartKey(item))
        if (i >= 0) {
          const n = [...c]
          n[i] = { ...n[i], qtd: n[i].qtd + item.qtd }
          return n
        }
        return [...c, item]
      }),
    [setCart]
  )
  const updateQtd = useCallback(
    (idx, qtd) => setCart((c) => c.map((x, i) => (i === idx ? { ...x, qtd: Math.max(1, qtd) } : x))),
    [setCart]
  )
  const removeFromCart = useCallback((idx) => setCart((c) => c.filter((_, i) => i !== idx)), [setCart])
  const clearCart = useCallback(() => setCart([]), [setCart])

  // ----- Produtos -----
  // `original`: o produto como estava quando o formulário abriu. Só o que o
  // admin mudou vai por cima da versão do banco: o estoque que uma venda baixou
  // nesse meio-tempo (e o resto que ele não mexeu) continua certo.
  const saveProduto = useCallback(
    async (produto, original = null) => {
      const { lojaNome, ...p } = produto // lojaNome é só para a vitrine
      if (!isSupabaseEnabled) {
        setProdutos((l) => upsert(l, p))
        return
      }
      // loja_id só vai junto em produto de loja parceira (o banco usa para as permissões).
      const extra = p.lojaId ? { loja_id: p.lojaId } : {}
      const mudou = original ? Object.fromEntries(Object.entries(p).filter(([k, v]) => !igual(v, original[k]))) : p
      let gravado = await sb.sbAlterar('produtos', p.id, (atual) => ({ ...atual, ...mudou }), { colunas: () => extra })
      if (gravado === null) gravado = (await sb.sbUpsert('produtos', p, extra)) ? p : false // produto novo
      if (!gravado) return false
      setProdutos((l) => upsert(l, { ...gravado, lojaId: gravado.lojaId || p.lojaId || null }))
      return true
    },
    [setProdutos]
  )
  const deleteProduto = useCallback(
    (id) => {
      setProdutos((l) => l.filter((x) => x.id !== id))
      sb.sbDelete('produtos', id)
    },
    [setProdutos]
  )

  // ----- Categorias -----
  const saveCategoria = useCallback(
    (c) => {
      setCategorias((l) => upsert(l, c))
      sb.sbUpsert('categorias', c)
    },
    [setCategorias]
  )
  const deleteCategoria = useCallback(
    (id) => {
      setCategorias((l) => l.filter((x) => x.id !== id))
      sb.sbDelete('categorias', id)
    },
    [setCategorias]
  )

  // ----- Cupons -----
  const saveCupom = useCallback(
    (c) => {
      setCupons((l) => upsert(l, c))
      sb.sbUpsert('cupons', c)
    },
    [setCupons]
  )
  const deleteCupom = useCallback(
    (id) => {
      setCupons((l) => l.filter((x) => x.id !== id))
      sb.sbDelete('cupons', id)
    },
    [setCupons]
  )
  // Confere o cupom no checkout. Com o banco ligado, quem confere é o servidor
  // (a lista de cupons não é pública); sem banco, a lista deste navegador.
  const aplicarCupom = useCallback(
    async (codigo, subtotal) => {
      if (isSupabaseEnabled) {
        try {
          const r = await conferirCupom((codigo || '').trim(), subtotal)
          return { ok: true, desconto: r.desconto, cupom: r.cupom }
        } catch (e) {
          return { ok: false, motivo: e.status ? e.message : 'Não consegui conferir o cupom agora. Tente de novo.', desconto: 0 }
        }
      }
      const c = cupons.find(
        (x) => x.ativo && (x.codigo || '').toLowerCase() === (codigo || '').trim().toLowerCase()
      )
      if (!c) return { ok: false, motivo: 'Cupom inválido ou inativo.', desconto: 0 }
      if (subtotal < (Number(c.minimo) || 0))
        return { ok: false, motivo: 'Pedido mínimo não atingido para este cupom.', desconto: 0 }
      const desconto = arred(c.tipo === 'percent' ? (subtotal * Number(c.valor)) / 100 : Math.min(Number(c.valor), subtotal))
      return { ok: true, desconto, cupom: c }
    },
    [cupons]
  )

  // ----- Favoritos / recentes (sempre local) -----
  const toggleFavorito = useCallback(
    (id) => setFavoritos((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])),
    [setFavoritos]
  )
  const isFavorito = useCallback((id) => favoritos.includes(id), [favoritos])
  const addRecente = useCallback(
    (id) => setRecentes((l) => [id, ...l.filter((x) => x !== id)].slice(0, 8)),
    [setRecentes]
  )

  // ----- Novidades / Stories -----
  const saveNovidade = useCallback(
    (n) => {
      setNovidades((l) => upsert(l, n))
      sb.sbUpsert('novidades', n)
    },
    [setNovidades]
  )
  const deleteNovidade = useCallback(
    (id) => {
      setNovidades((l) => l.filter((x) => x.id !== id))
      sb.sbDelete('novidades', id)
    },
    [setNovidades]
  )
  // Reordena as novidades (mover um card para cima/baixo). dir: -1 sobe, +1 desce.
  // Reatribui `ordem` por posição e salva os itens no banco.
  const moveNovidade = useCallback(
    (id, dir) => {
      const ordenadas = [...novidades].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
      const idx = ordenadas.findIndex((x) => x.id === id)
      const j = idx + dir
      if (idx < 0 || j < 0 || j >= ordenadas.length) return
      ;[ordenadas[idx], ordenadas[j]] = [ordenadas[j], ordenadas[idx]]
      const next = ordenadas.map((item, pos) => ({ ...item, ordem: pos }))
      setNovidades(next)
      next.forEach((item) => sb.sbUpsert('novidades', item))
    },
    [novidades, setNovidades]
  )
  // Liga/desliga a sombra de TODOS os cards de novidades de uma vez.
  const setSombraTodos = useCallback(
    (valor) => {
      const next = novidades.map((n) => ({ ...n, sombra: valor }))
      setNovidades(next)
      next.forEach((n) => sb.sbUpsert('novidades', n))
    },
    [novidades, setNovidades]
  )
  const saveStory = useCallback(
    (s) => {
      setStories((l) => upsert(l, s))
      sb.sbUpsert('stories', s)
    },
    [setStories]
  )
  const deleteStory = useCallback(
    (id) => {
      setStories((l) => l.filter((x) => x.id !== id))
      sb.sbDelete('stories', id)
    },
    [setStories]
  )

  // ----- Lives APHAM (jogos transmitidos) -----
  const saveLive = useCallback(
    (j) => {
      setLives((l) => upsert(l, j))
      sb.sbUpsert('lives', j)
    },
    [setLives]
  )
  const deleteLive = useCallback(
    (id) => {
      setLives((l) => l.filter((x) => x.id !== id))
      sb.sbDelete('lives', id)
      // Jogo novo do código: lembra que foi removido para não voltar.
      if (livesNovas.some((n) => n.id === id)) {
        const marcar = (s) => ({ ...s, livesRemovidas: [...new Set([...(s.livesRemovidas || []), id])] })
        setSettings(marcar)
        sb.sbAlterar('settings', 1, marcar)
      }
    },
    [setLives, setSettings]
  )

  // Jogos sem título (cadastrados só com o link): busca o título no YouTube.
  // Com o admin logado, já salva no banco.
  useEffect(() => {
    const sem = lives.filter((j) => j.id && !String(j.titulo || '').trim())
    if (!sem.length) return
    let vivo = true
    sem.forEach(async (j) => {
      const titulo = await tituloYoutube(j.id)
      if (!vivo || !titulo) return
      setLives((l) => l.map((x) => (x.id === j.id && !x.titulo ? { ...x, titulo } : x)))
      if (isAdmin) sb.sbUpsert('lives', { ...j, titulo })
    })
    return () => {
      vivo = false
    }
  }, [lives, isAdmin, setLives])

  // ----- Doações (Lei de Incentivo) -----
  useEffect(() => {
    if (!isSupabaseEnabled || !isAdmin) return
    let alive = true
    sb.sbSelect('doacoes', 'created_at').then((l) => {
      if (!alive) return
      setDoacoesOk(!!l)
      if (l) setDoacoes(l)
    })
    return () => {
      alive = false
    }
  }, [isAdmin, setDoacoes])
  const atualizarPainelDoacoes = useCallback(() => {
    sb.sbDoacoesPublicas().then((r) => r && setDoacoesRemoto(r))
  }, [])
  const saveDoacao = useCallback(
    async (d) => {
      const item = { ...d, atualizadoEm: hojeISO() }
      if (isSupabaseEnabled) {
        if (!(await sb.sbUpsert('doacoes', item))) return false
        atualizarPainelDoacoes()
      }
      setDoacoes((l) => upsert(l, item))
      return true
    },
    [setDoacoes, atualizarPainelDoacoes]
  )
  const deleteDoacao = useCallback(
    async (id) => {
      setDoacoes((l) => l.filter((x) => x.id !== id))
      await sb.sbDelete('doacoes', id)
      if (isSupabaseEnabled) atualizarPainelDoacoes()
    },
    [setDoacoes, atualizarPainelDoacoes]
  )
  const painelDoacoes = useMemo(
    () => (isSupabaseEnabled ? doacoesRemoto : resumoPublico(doacoes)),
    [doacoesRemoto, doacoes]
  )

  // ----- Pedidos -----
  // Os pedidos são gravados no banco pelo servidor (/api/pedido), que refaz os
  // valores; aqui o pedido só fica salvo no navegador para o cliente acompanhar.
  const registrarPedidoLocal = useCallback(
    (o) => setOrders((l) => [o, ...l.filter((x) => x.id !== o.id)]),
    [setOrders]
  )
  const atualizarPedidoLocal = useCallback(
    (id, patch) => setOrders((l) => l.map((o) => (o.id === id ? { ...o, ...patch } : o))),
    [setOrders]
  )
  // Baixa (sinal -1) ou devolve (+1) ao estoque os itens de um pedido, produto
  // por produto e com trava (uma venda online aprovada no meio não se perde).
  const moverEstoque = useCallback(
    async (itens, sinal) => {
      const qtd = qtdPorProduto(itens)
      const ids = Object.keys(qtd)
      if (!ids.length) return true
      setProdutos((list) => list.map((p) => produtoComEstoque(p, qtd, sinal) || p))
      if (!isSupabaseEnabled) return true
      const feitos = await Promise.all(ids.map((pid) => sb.sbAlterar('produtos', pid, (atual) => produtoComEstoque({ ...atual, id: pid }, qtd, sinal))))
      // Acerta a tela com o estoque que ficou no banco.
      const doBanco = Object.fromEntries(ids.map((pid, i) => [pid, feitos[i]]).filter(([, r]) => r && typeof r === 'object'))
      setProdutos((list) => list.map((p) => (doBanco[p.id] && doBanco[p.id].estoque !== p.estoque ? { ...p, estoque: doBanco[p.id].estoque } : p)))
      return feitos.every((r) => r !== false)
    },
    [setProdutos]
  )

  // Muda só os campos do patch, em cima da versão do banco (o pagamento pode ter
  // sido aprovado, ou a etiqueta gerada, depois que o painel abriu). Ao confirmar
  // um pedido fechado pelo WhatsApp, baixa o estoque; ao cancelar, devolve se o
  // admin pediu (opcoes.devolverEstoque). Ver estoque.js.
  const updateOrder = useCallback(
    async (id, patch, opcoes = {}) => {
      if (!isSupabaseEnabled) {
        const local = orders.find((o) => o.id === id)
        if (!local) return false
        const { pedido, sinal } = mudancaNoPedido(local, patch, opcoes)
        setOrders((l) => l.map((o) => (o.id === id ? pedido : o)))
        if (sinal) await moverEstoque(pedido.itens, sinal)
        return true
      }
      setOrders((l) => l.map((o) => (o.id === id ? { ...o, ...patch } : o)))
      let sinal = 0
      const gravado = await sb.sbAlterar(
        'pedidos',
        id,
        (atual) => {
          const r = mudancaNoPedido(atual, patch, opcoes)
          sinal = r.sinal // vale o da tentativa que gravou (a última)
          return r.pedido
        },
        { colunas: (n) => ({ status: n.status, numero: n.numero }) }
      )
      if (!gravado) {
        console.error('Não foi possível salvar o pedido', id)
        return false
      }
      setOrders((l) => l.map((o) => (o.id === id ? gravado : o)))
      if (sinal) return moverEstoque(gravado.itens, sinal)
      return true
    },
    [orders, setOrders, moverEstoque]
  )
  const deleteOrder = useCallback(
    (id) => {
      setOrders((l) => l.filter((o) => o.id !== id))
      sb.sbDelete('pedidos', id)
    },
    [setOrders]
  )

  // ----- Mensagens -----
  const addMensagem = useCallback(
    (m) => {
      const full = { ...m, id: novoId('msg'), data: new Date().toISOString(), lida: false }
      setMensagens((l) => [full, ...l])
      sb.sbUpsert('mensagens', full, { lida: false })
    },
    [setMensagens]
  )
  const markMensagem = useCallback(
    (id, lida) =>
      setMensagens((l) =>
        l.map((m) => {
          if (m.id !== id) return m
          const n = { ...m, lida }
          sb.sbUpsert('mensagens', n, { lida })
          return n
        })
      ),
    [setMensagens]
  )
  const deleteMensagem = useCallback(
    (id) => {
      setMensagens((l) => l.filter((m) => m.id !== id))
      sb.sbDelete('mensagens', id)
    },
    [setMensagens]
  )

  // ----- Configurações -----
  // `patch`: só os campos que mudaram (ou uma função das configurações atuais
  // que devolve esses campos). Vai por cima da versão do banco, então o que
  // outra tela, aba ou aparelho mudou nesse meio-tempo não se perde.
  const updateSettings = useCallback(
    async (patch) => {
      const aplicar = (s) => {
        const n = { ...s, ...(typeof patch === 'function' ? patch(s) : patch) }
        delete n.senhaAdmin // a antiga senha local não fica mais salva (segurança)
        return n
      }
      setSettings(aplicar)
      if (!isSupabaseEnabled) return true
      let gravado = await sb.sbAlterar('settings', 1, aplicar)
      // Banco ainda sem a linha de configurações: grava a primeira.
      if (gravado === null) gravado = await sb.sbUpsertSettings(aplicar(settings))
      return Boolean(gravado)
    },
    [setSettings, settings]
  )

  // ----- Admin -----
  // Login do painel é sempre pelo Supabase Auth (e-mail + senha do usuário).
  // Não há mais senha local no site (ela ficava legível e baixava a segurança).
  const login = useCallback(async (email, password) => {
    if (!isSupabaseEnabled) return false
    try {
      const cliente = await carregarLogin()
      const { error } = await cliente.auth.signInWithPassword({ email, password })
      return !error
    } catch {
      return false
    }
  }, [])
  const conferirAdminDeNovo = useCallback(async () => {
    if (!isSupabaseEnabled) return
    const cliente = await carregarLogin()
    const { data } = await cliente.auth.getSession()
    await aplicarSessaoRef.current?.(data.session)
  }, [])
  const logout = useCallback(async () => {
    if (isSupabaseEnabled) {
      try {
        await (await carregarLogin()).auth.signOut()
      } catch {
        /* ignore */
      }
      return
    }
    setIsAdmin(false)
    try {
      sessionStorage.removeItem(PREFIX + 'admin')
    } catch {
      /* ignore */
    }
  }, [])

  // ----- Lojas parceiras -----
  const pct = comissaoPct(settings)
  const lojasPorId = useMemo(() => Object.fromEntries(lojas.map((l) => [l.id, l])), [lojas])
  const lojasAprovadas = useMemo(() => lojas.filter((l) => l.status === 'aprovada'), [lojas])
  const minhaLoja = useMemo(() => {
    if (isSupabaseEnabled) return (usuario && lojas.find((l) => l.dono === usuario.id)) || null
    return lojas.find((l) => l.id === lojistaLocalId) || null
  }, [lojas, usuario, lojistaLocalId])
  // Produtos à venda: ativos e, se de loja parceira, só de loja aprovada.
  const produtosVitrine = useMemo(
    () =>
      produtos
        .filter((p) => p.ativo !== false && (!p.lojaId || lojasPorId[p.lojaId]?.status === 'aprovada'))
        .map((p) => (p.lojaId ? { ...p, lojaNome: lojasPorId[p.lojaId]?.nome || '' } : p)),
    [produtos, lojasPorId]
  )
  // Acréscimo do cartão quando o preço cadastrado é o do Pix (chave no painel de Produtos).
  const fator = fatorCartao(settings)
  // O carrinho guarda o preço de quando o item entrou: acompanha mudanças de preço,
  // de comissão e da chave do Pix (o servidor recalcula tudo de qualquer jeito).
  useEffect(() => {
    if (!produtos.length) return
    const porId = Object.fromEntries(produtos.map((p) => [p.id, p]))
    setCart((c) => {
      let mudou = false
      const n = c.map((i) => {
        const p = porId[i.id]
        if (!p) return i
        const preco = precoVitrine(p, pct, fator)
        const precoPix = !p.lojaId && fator !== 1 ? arred(precoFinal(p)) : undefined
        if (preco === i.preco && precoPix === i.precoPix) return i
        mudou = true
        const { precoPix: _velho, ...resto } = i
        return { ...resto, preco, ...(precoPix != null ? { precoPix } : {}), ...(i.lojaId ? { comissaoPct: pct } : {}) }
      })
      return mudou ? n : c
    })
  }, [produtos, pct, fator, setCart])
  // APHAM News (as mais recentes) e Mais Antigas (o resto + as arquivadas).
  // A novidade da loja ganha as fotos dos produtos à venda.
  const querNews = grupos.has('news')
  const temVitrineLoja = novidades.some((n) => n.vitrineLoja)
  useEffect(() => {
    if (querNews && temVitrineLoja) pedirGrupo('loja')
  }, [querNews, temVitrineLoja, pedirGrupo])
  const { noNews: newsAtuais, antigas: newsAntigas } = useMemo(() => {
    const { noNews, antigas } = dividirNovidades(novidades, qtdNews(settings))
    const fotos = (n) => comFotosDaLoja(n, produtosVitrine)
    return { noNews: noNews.map(fotos), antigas: antigas.map(fotos) }
  }, [novidades, settings, produtosVitrine])
  // Pedidos que o lojista logado enxerga (no navegador, filtra os pedidos locais).
  const pedidosDaMinhaLoja = useMemo(() => {
    if (!minhaLoja) return []
    const base = isSupabaseEnabled ? pedidosLoja : orders
    // Sem os pedidos online abandonados (o cliente não pagou).
    return maisNovosPrimeiro(base.filter((o) => !pagamentoNaoConcluido(o) && (o.itens || []).some((i) => i.lojaId === minhaLoja.id)))
  }, [minhaLoja, pedidosLoja, orders])
  const pedidosEmOrdem = useMemo(() => maisNovosPrimeiro(orders), [orders])
  const mensagensEmOrdem = useMemo(() => maisNovosPrimeiro(mensagens), [mensagens])

  const dadosLoja = ({ id, dono, status, criadaEm, ...resto }) => resto

  // Pedido de cadastro de um lojista (cria o login e a loja "em análise").
  const solicitarLoja = useCallback(
    async ({ dados, email, senha }) => {
      const loja = { ...dados, email, slug: slugLoja(dados.nome) }
      if (!isSupabaseEnabled) {
        const nova = { ...loja, id: novoId('loja'), dono: 'local', status: 'pendente', criadaEm: new Date().toISOString() }
        setLojas((l) => [...l, nova])
        setLojistaLocalId(nova.id)
        try {
          sessionStorage.setItem(PREFIX + 'lojista', nova.id)
        } catch {
          /* ignora */
        }
        return { ok: true, confirmarEmail: false }
      }
      if (!marketplaceOk) return { ok: false, erro: 'O cadastro de lojas ainda não está disponível.' }
      let resp
      try {
        const cliente = await carregarLogin()
        resp = await cliente.auth.signUp({ email, password: senha, options: { data: { lojaPendente: loja } } })
      } catch {
        return { ok: false, erro: 'Sem conexão. Confira a internet e tente de novo.' }
      }
      const { data, error } = resp
      if (error) {
        const msg = /registered|already/i.test(error.message) ? 'Este e-mail já tem cadastro. Entre pela área do lojista.' : 'Não foi possível criar o cadastro. Confira os dados e tente de novo.'
        return { ok: false, erro: msg }
      }
      if (data.session && data.user) {
        try {
          const nova = await sb.sbInsertLoja(data.user.id, loja)
          setLojas((l) => [...l.filter((x) => x.id !== nova.id), nova])
        } catch {
          /* a loja é criada no próximo login (ver efeito acima) */
        }
        return { ok: true, confirmarEmail: false }
      }
      return { ok: true, confirmarEmail: true }
    },
    [marketplaceOk, setLojas]
  )

  // Login do lojista (no navegador, sem Supabase, entra pelo e-mail da loja).
  const entrarLojista = useCallback(
    async (email, senha) => {
      if (isSupabaseEnabled) return login(email, senha)
      const l = lojas.find((x) => (x.email || '').toLowerCase() === (email || '').trim().toLowerCase())
      if (!l) return false
      setLojistaLocalId(l.id)
      try {
        sessionStorage.setItem(PREFIX + 'lojista', l.id)
      } catch {
        /* ignora */
      }
      return true
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lojas]
  )
  const sairLojista = useCallback(async () => {
    if (isSupabaseEnabled) {
      try {
        await (await carregarLogin()).auth.signOut()
      } catch {
        /* ignora */
      }
      return
    }
    setLojistaLocalId(null)
    try {
      sessionStorage.removeItem(PREFIX + 'lojista')
    } catch {
      /* ignora */
    }
  }, [])

  const atualizarLojaLocal = (nova) => setLojas((l) => l.map((x) => (x.id === nova.id ? nova : x)))

  // O lojista edita os dados da própria loja.
  const salvarMinhaLoja = useCallback(
    async (patch) => {
      if (!minhaLoja) return false
      const nova = { ...minhaLoja, ...patch }
      if (!isSupabaseEnabled) {
        atualizarLojaLocal(nova)
        return true
      }
      try {
        atualizarLojaLocal(await sb.sbUpdateLoja(minhaLoja.id, { data: dadosLoja(nova) }))
        return true
      } catch {
        return false
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [minhaLoja]
  )

  // Admin: aprovar, recusar, suspender ou reativar uma loja.
  const definirStatusLoja = useCallback(
    async (id, status) => {
      const atual = lojas.find((l) => l.id === id)
      if (!atual) return false
      // Na aprovação garante um endereço único para a página da loja.
      let slug = atual.slug || slugLoja(atual.nome)
      if (lojas.some((l) => l.id !== id && l.slug === slug)) slug = `${slug}-${String(id).slice(-4)}`
      const nova = { ...atual, status, slug }
      if (!isSupabaseEnabled) {
        atualizarLojaLocal(nova)
        return true
      }
      try {
        atualizarLojaLocal(await sb.sbUpdateLoja(id, { status, data: dadosLoja(nova) }))
        return true
      } catch {
        return false
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lojas]
  )

  // Admin: registra um pagamento feito a um lojista.
  const registrarRepasse = useCallback(
    async (r) => {
      if (!isSupabaseEnabled) {
        setRepasses((l) => [{ ...r, id: novoId('rep'), criadoEm: new Date().toISOString() }, ...l])
        return true
      }
      try {
        const novo = await sb.sbInsertRepasse(r)
        setRepasses((l) => [novo, ...l])
        return true
      } catch {
        return false
      }
    },
    [setRepasses]
  )

  // ----- Export / Import / Reset -----
  const exportData = useCallback(
    () => ({ versao: 2, produtos, categorias, settings, novidades, stories, lives, orders, cupons, mensagens, doacoes }),
    [produtos, categorias, settings, novidades, stories, lives, orders, cupons, mensagens, doacoes]
  )
  const importData = useCallback(
    (data) => {
      if (!data || typeof data !== 'object') return false
      if (data.produtos) setProdutos(data.produtos)
      if (data.categorias) setCategorias(data.categorias)
      if (data.settings) setSettings(data.settings)
      if (data.novidades) setNovidades(data.novidades)
      if (data.stories) setStories(data.stories)
      if (data.lives) setLives(data.lives)
      if (data.orders) setOrders(data.orders)
      if (data.cupons) setCupons(data.cupons)
      if (data.mensagens) setMensagens(data.mensagens)
      if (data.doacoes) setDoacoes(data.doacoes)
      return true
    },
    [setProdutos, setCategorias, setSettings, setNovidades, setStories, setLives, setOrders, setCupons, setMensagens, setDoacoes]
  )
  const resetData = useCallback(() => {
    setProdutos(produtosSeed)
    setCategorias(categoriasSeed)
    setSettings(settingsSeed)
    setNovidades(novidadesSeed)
    setStories(storiesSeed)
    setLives(livesSeed)
    setOrders([])
    setCupons(cuponsSeed)
    setMensagens([])
    setFavoritos([])
    setRecentes([])
    setCart([])
    setDoacoes([])
  }, [setProdutos, setCategorias, setSettings, setNovidades, setStories, setLives, setOrders, setCupons, setMensagens, setFavoritos, setRecentes, setCart, setDoacoes])

  const cartCount = useMemo(() => cart.reduce((s, i) => s + i.qtd, 0), [cart])
  const cartTotal = useMemo(() => cart.reduce((s, i) => s + i.preco * i.qtd, 0), [cart])

  const value = {
    produtos,
    categorias,
    settings,
    novidades,
    stories,
    lives,
    orders: pedidosEmOrdem,
    cart,
    cupons,
    favoritos,
    mensagens: mensagensEmOrdem,
    recentes,
    enderecoEntrega,
    salvarEnderecoEntrega,
    cartCount,
    cartTotal,
    isAdmin,
    checagemAdmin,
    abrindoLogin,
    falhaGravacao,
    limparFalhaGravacao,
    conferirAdminDeNovo,
    supabaseAtivo: isSupabaseEnabled,
    // Lojas parceiras
    comissao: pct,
    descontoPix: descontoPixPct(settings),
    fatorCartao: fator,
    lojas,
    lojasAprovadas,
    lojasPorId,
    minhaLoja,
    usuario,
    marketplaceOk,
    produtosVitrine,
    pedidosDaMinhaLoja,
    repasses,
    solicitarLoja,
    entrarLojista,
    sairLojista,
    salvarMinhaLoja,
    definirStatusLoja,
    registrarRepasse,
    // Doações (Lei de Incentivo)
    doacoes,
    doacoesOk,
    painelDoacoes,
    saveDoacao,
    deleteDoacao,
    addToCart,
    updateQtd,
    removeFromCart,
    clearCart,
    saveProduto,
    deleteProduto,
    saveCategoria,
    deleteCategoria,
    saveNovidade,
    newsAtuais,
    newsAntigas,
    deleteNovidade,
    moveNovidade,
    setSombraTodos,
    saveStory,
    deleteStory,
    saveLive,
    deleteLive,
    registrarPedidoLocal,
    atualizarPedidoLocal,
    updateOrder,
    deleteOrder,
    updateSettings,
    saveCupom,
    deleteCupom,
    aplicarCupom,
    toggleFavorito,
    isFavorito,
    addMensagem,
    markMensagem,
    deleteMensagem,
    addRecente,
    login,
    logout,
    exportData,
    importData,
    resetData,
  }

  // Partes que só vêm do banco quando alguma tela lê: ler o valor pede o grupo.
  for (const [chave, gs] of SOB_DEMANDA) {
    const v = value[chave]
    Object.defineProperty(value, chave, {
      enumerable: true,
      configurable: true,
      get() {
        gs.forEach(pedirGrupo)
        return v
      },
    })
  }

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>
}
