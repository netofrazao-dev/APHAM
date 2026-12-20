import crypto from 'node:crypto'
import { supabaseOk, sb, hashIp, criadosDesde } from './_lib/supabase.js'
import { avisarApham } from './_lib/email.js'

// Mensagens por IP em uma hora e e-mails de mensagem por dia (a cota do Resend
// é a mesma dos lembretes e recibos dos padrinhos).
const LIMITE_HORA_POR_IP = 5
const LIMITE_EMAILS_DIA = 30

const texto = (v, max) => String(v ?? '').trim().slice(0, max)

// Formulário de contato do site. O servidor grava a mensagem na caixa de
// entrada do painel e avisa a APHAM por e-mail, montado aqui (o navegador não
// escolhe assunto nem conteúdo do e-mail). O visitante não grava direto no banco.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, erro: 'Método não permitido' })
  const b = req.body || {}
  if (b.website) return res.status(200).json({ ok: true }) // campo escondido anti-robô
  if (!supabaseOk()) return res.status(503).json({ ok: false, erro: 'Envio indisponível agora. Fale com a APHAM pelo WhatsApp.' })
  const nome = texto(b.nome, 120).replace(/[\r\n]+/g, ' ')
  const email = texto(b.email, 160)
  const mensagem = texto(b.mensagem, 4000)
  if (nome.length < 2) return res.status(400).json({ ok: false, erro: 'Informe o seu nome.' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, erro: 'Informe um e-mail válido.' })
  if (mensagem.length < 2) return res.status(400).json({ ok: false, erro: 'Escreva a sua mensagem.' })
  try {
    const ipHash = hashIp(req, 'mensagem')
    if (ipHash && (await criadosDesde('mensagens', 3600e3, `data->>ipHash=eq.${ipHash}`)) >= LIMITE_HORA_POR_IP) {
      return res.status(429).json({ ok: false, erro: 'Você já enviou várias mensagens agora há pouco. Tente de novo mais tarde.' })
    }
    const id = `msg-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`
    const data = { id, nome, email, mensagem, data: new Date().toISOString(), lida: false, ...(ipHash ? { ipHash } : {}) }
    await sb('mensagens', { method: 'POST', prefer: 'return=minimal', body: { id, lida: false, data } })
    try {
      if ((await criadosDesde('mensagens', 24 * 3600e3)) <= LIMITE_EMAILS_DIA) {
        await avisarApham(`Nova mensagem de ${nome} — site APHAM`, `${mensagem}\n\n— ${nome} (${email})\n\nResponda este e-mail para falar com ${nome}.`, { responderPara: email })
      } else console.error('mensagem: limite diário de e-mails atingido', id)
    } catch (e) {
      console.error('mensagem: aviso por e-mail', e)
    }
    return res.status(200).json({ ok: true })
  } catch (e) {
    console.error('mensagem', e)
    return res.status(500).json({ ok: false, erro: 'Não foi possível enviar agora. Tente de novo.' })
  }
}
