// ============================================================================
//  E-mails pelo Resend (doações e loja). Configure RESEND_API_KEY, NOTIFY_EMAIL
//  (caixa da APHAM) e NOTIFY_FROM (remetente) na Vercel.
// ============================================================================

// Para mandar e-mail aos doadores, o domínio do remetente (NOTIFY_FROM) precisa
// estar verificado no Resend. Sem isso, o envio falha (fica no log) e o admin usa
// os botões de WhatsApp do painel.
// Último erro do Resend (o painel mostra o motivo no botão "e-mails de exemplo").
let ultimoErro = null
export const ultimoErroEmail = () => ultimoErro
// Aceita o valor com aspas ou espaços em volta (erro comum ao colar na Vercel).
export const remetenteConfigurado = () => String(process.env.NOTIFY_FROM || '').trim().replace(/^(["'])(.*)\1$/, '$2').trim()
export const remetenteEmail = () => remetenteConfigurado() || 'APHAM <onboarding@resend.dev>'

// Cota do Resend esgotada (do dia ou do mês, no último erro): não adianta insistir agora.
export const cotaEmailEsgotada = () => Boolean(ultimoErro) && /quota/i.test(`${ultimoErro.nome || ''} ${ultimoErro.msg || ''}`)

// O Resend aceita cerca de 2 envios por segundo. Os e-mails de uma mesma execução
// saem em fila, um a cada INTERVALO_EMAIL; se mesmo assim vier o limite por
// segundo (outra parte do site enviando ao mesmo tempo), espera e tenta de novo.
const INTERVALO_EMAIL = 550
const TENTATIVAS_EMAIL = 3
let proximaVaga = 0
async function aguardarVaga() {
  const agora = Date.now()
  if (proximaVaga - agora > 60e3) proximaVaga = agora // relógio do servidor acertado para trás
  const vaga = Math.max(agora, proximaVaga)
  proximaVaga = vaga + INTERVALO_EMAIL
  if (vaga > agora) await new Promise((res) => setTimeout(res, vaga - agora))
}

// Devolve true só se o Resend aceitou o e-mail. `responderPara`: o "Responder"
// do e-mail vai para esse endereço (ex.: quem escreveu pelo site).
export async function enviarEmail({ para, assunto, texto, anexos, responderPara }) {
  const key = process.env.RESEND_API_KEY
  if (!key || !para) return false
  for (let tentativa = 1; ; tentativa++) {
    await aguardarVaga()
    let r
    try {
      r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: remetenteEmail(),
          to: para,
          subject: assunto,
          text: texto,
          ...(responderPara ? { reply_to: responderPara } : {}),
          ...(anexos?.length ? { attachments: anexos.map((a) => ({ filename: a.arquivo, content: a.base64 })) } : {}),
        }),
        signal: AbortSignal.timeout(anexos?.length ? 15000 : 8000),
      })
    } catch (e) {
      // Sem resposta (internet, tempo esgotado): não repete, porque o e-mail pode ter saído.
      ultimoErro = { status: 0, msg: String(e.message || e).slice(0, 200) }
      console.error('email', String(e))
      return false
    }
    if (r.ok) return true
    const corpo = (await r.text()).slice(0, 300)
    let msg = corpo
    let nome = ''
    try {
      const j = JSON.parse(corpo)
      msg = j.message || corpo
      nome = j.name || ''
    } catch {}
    ultimoErro = { status: r.status, msg: String(msg).slice(0, 200), nome: String(nome).slice(0, 60) }
    console.error('email', r.status, corpo)
    const limitePorSegundo = r.status === 429 && !cotaEmailEsgotada()
    if (!limitePorSegundo || tentativa >= TENTATIVAS_EMAIL) return false
    const segundos = Math.min(Math.max(Number(r.headers.get('retry-after')) || 1, 1), 5)
    await new Promise((res) => setTimeout(res, segundos * 1000))
  }
}
export const avisarApham = (assunto, texto, extra = {}) => enviarEmail({ para: process.env.NOTIFY_EMAIL, assunto, texto, ...extra })
