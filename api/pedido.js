import { supabaseOk, hashIp, criadosDesde } from './_lib/supabase.js'
import { mpOk } from './_lib/mercadopago.js'
import { montarPedido, salvarPedido, textoPedido, lerCupons, aplicarCupom } from './_lib/pedido.js'
import { avisarApham } from './_lib/email.js'

// Pedidos por IP em uma hora (online e WhatsApp juntos). Folgado, porque em
// Breves muita gente sai pelo mesmo IP da operadora.
const LIMITE_HORA_POR_IP = 15
// E-mails de "novo pedido pelo WhatsApp" por dia (protege a cota do Resend,
// que é a mesma dos lembretes e recibos dos padrinhos).
const LIMITE_EMAILS_DIA = 40

// Cria o pedido da loja. Os valores são recalculados aqui, a partir do banco; o
// navegador manda só os itens e os dados.
//   modo "online" (padrão): o cliente paga em seguida pelo site (Mercado Pago).
//   modo "whatsapp": Pix com comprovante pelo WhatsApp. A APHAM recebe um e-mail.
// O visitante não grava pedidos direto no banco: só este endpoint grava.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, erro: 'Método não permitido' })
  if (req.body?.acao === 'cupom') return conferirCupom(req, res)
  const modo = req.body?.modo === 'whatsapp' ? 'whatsapp' : 'online'
  if (!supabaseOk() || (modo === 'online' && !mpOk())) {
    return res.status(503).json({ ok: false, erro: modo === 'online' ? 'Pagamento online ainda não configurado.' : 'Loja indisponível agora.' })
  }
  try {
    const ipHash = hashIp(req, 'pedido')
    if (ipHash && (await criadosDesde('pedidos', 3600e3, `data->>ipHash=eq.${ipHash}`)) >= LIMITE_HORA_POR_IP) {
      return res.status(429).json({ ok: false, erro: 'Muitos pedidos em pouco tempo. Tente de novo mais tarde ou fale com a APHAM pelo WhatsApp.' })
    }
    const r = await montarPedido(req.body || {}, { modo })
    if (r.erro) return res.status(400).json({ ok: false, erro: r.erro })
    const esperado = Number(req.body?.totalEsperado)
    if (Number.isFinite(esperado) && Math.abs(esperado - r.pedido.total) > 0.01) {
      return res.status(409).json({ ok: false, erro: 'Os valores do carrinho mudaram. Confira o total e tente de novo.', total: r.pedido.total })
    }
    const pedido = { ...r.pedido, ...(ipHash ? { ipHash } : {}) }
    await salvarPedido(pedido, r.lojaIds)
    if (modo === 'whatsapp') {
      try {
        if ((await criadosDesde('pedidos', 24 * 3600e3, 'data->>pagamento=eq.pix')) <= LIMITE_EMAILS_DIA) {
          await avisarApham(`Novo pedido ${pedido.numero} — ${brl(pedido.total)} (Pix pelo WhatsApp)`, `Pedido pelo site, com pagamento por Pix e comprovante pelo WhatsApp.\n${textoPedido(pedido)}`)
        } else console.error('pedido: limite diário de e-mails de pedidos atingido', pedido.numero)
      } catch (e) {
        console.error('pedido: aviso por e-mail', e)
      }
    }
    const { ipHash: _, ...publico } = pedido
    return res.status(200).json({ ok: true, pedido: publico })
  } catch (e) {
    console.error('pedido', e)
    return res.status(500).json({ ok: false, erro: 'Não foi possível registrar o pedido. Tente de novo.' })
  }
}

// Confere um cupom no checkout: { codigo, subtotal } → { cupom, desconto }. O
// pedido confere de novo ao ser criado. Tentativas por IP limitadas (na memória
// da função: segura quem tenta adivinhar códigos em sequência).
const TENTATIVAS_CUPOM = 20
const JANELA_CUPOM = 10 * 60e3
const tentativasCupom = new Map()
async function conferirCupom(req, res) {
  if (!supabaseOk()) return res.status(503).json({ ok: false, erro: 'Cupons indisponíveis agora.' })
  const ip = hashIp(req, 'cupom') || 'sem-ip'
  const agora = Date.now()
  const t = tentativasCupom.get(ip)
  const atual = t && agora - t.desde < JANELA_CUPOM ? t : { desde: agora, n: 0 }
  if (atual.n >= TENTATIVAS_CUPOM) return res.status(429).json({ ok: false, erro: 'Muitas tentativas de cupom. Espere alguns minutos.' })
  tentativasCupom.set(ip, { ...atual, n: atual.n + 1 })
  if (tentativasCupom.size > 5000) tentativasCupom.clear()
  try {
    const subtotal = Number(req.body?.subtotal)
    const r = aplicarCupom(await lerCupons(), req.body?.codigo, Number.isFinite(subtotal) ? subtotal : 0)
    if (r.erro) return res.status(400).json({ ok: false, erro: r.erro })
    return res.status(200).json({ ok: true, ...r })
  } catch (e) {
    console.error('cupom', e)
    return res.status(500).json({ ok: false, erro: 'Não consegui conferir o cupom agora. Tente de novo.' })
  }
}

const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
