import { supabaseOk, sb, usuarioAdmin } from './_lib/supabase.js'
import {
  mpOk,
  criarOrder,
  lerOrder,
  normalizarOrder,
  criarAssinatura,
  lerAssinatura,
  alterarAssinatura,
  normalizarAssinatura,
} from './_lib/mercadopago.js'
import {
  SITE,
  LIMITES,
  arred,
  brl,
  novoId,
  novoToken,
  tokenConfere,
  lerDoacao,
  criarDoacao,
  salvarDoacao,
  publicoDoacao,
  patchAssinatura,
  enviarEmail,
  avisarApham,
  emails,
  linkGestao,
  aplicarOrderDoacao,
} from './_lib/doacao.js'

// ============================================================================
//  /api/doacao — doações online da APHAM pelo Mercado Pago.
//  GET  → contador público (padrinhos ativos e meta da campanha).
//  POST { acao } →
//    avulsa       doação única (Pix ou cartão) com os dados do Payment Brick
//    mensal       "Apadrinhe um aluno-atleta": assinatura mensal no cartão
//    status       situação de uma doação avulsa (a tela do Pix consulta)
//    minha        o doador vê a própria doação (id + token do link)
//    trocarCartao / alterarValor / cancelar   gestão pelo próprio doador
//    admin-cancelar / admin-sincronizar       só o admin logado
//  O valor cobrado é sempre o validado aqui; os dados dos doadores ficam só no
//  banco (tabela doacoes_online, visível apenas ao admin).
// ============================================================================

const txt = (v, max = 120) => String(v ?? '').trim().slice(0, max)
const dig = (v) => String(v ?? '').replace(/\D/g, '')
const reais = (v) => Number(v).toFixed(2)
const RAZAO_MENSAL = 'Apadrinhe um aluno-atleta — APHAM'

function validarDoador(b, tipo) {
  const nome = txt(b.nome)
  const email = txt(b.email, 160).toLowerCase()
  const telefone = txt(b.telefone, 30)
  const valor = arred(b.valor)
  const { min, max } = LIMITES[tipo]
  if (nome.length < 2) return { erro: 'Informe o seu nome.' }
  if (!/^\S+@\S+\.\S+$/.test(email)) return { erro: 'Informe um e-mail válido (é para onde vai o recibo).' }
  if (tipo === 'mensal' && dig(telefone).length < 10) return { erro: 'Informe o WhatsApp com DDD.' }
  if (!(valor >= min && valor <= max)) return { erro: `O valor deve ser entre ${brl(min)} e ${brl(max)}.` }
  return { nome, email, telefone, valor, anonimo: b.anonimo === true }
}

async function settings() {
  const [row] = (await sb('settings?select=data&id=eq.1')) || []
  return row?.data || {}
}

// Contador da campanha (sem dados pessoais).
async function contador() {
  const rows = (await sb('doacoes_online?select=tipo:data->>tipo,status:data->>status,valor:data->>valor')) || []
  const ativos = rows.filter((r) => r.tipo === 'mensal' && ['ativa', 'atrasada'].includes(r.status))
  const s = await settings()
  return { padrinhos: ativos.length, meta: Number(s.metaPadrinhos) || 120 }
}

function erroMp(e, padrao) {
  console.error('doacao mp', e.status, JSON.stringify(e.detalhe || String(e)).slice(0, 500))
  if (e.status && e.status < 500) return { status: 400, erro: padrao }
  return { status: 502, erro: 'O Mercado Pago não respondeu agora. Tente de novo em instantes.' }
}

export default async function handler(req, res) {
  if (!supabaseOk()) return res.status(503).json({ ok: false, erro: 'Doações online ainda não configuradas.' })

  if (req.method === 'GET') {
    try {
      res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300')
      return res.status(200).json({ ok: true, ...(await contador()) })
    } catch (e) {
      console.error('doacao contador', e)
      return res.status(200).json({ ok: true, padrinhos: 0, meta: 120 })
    }
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false, erro: 'Método não permitido' })
  const b = req.body || {}
  const acao = String(b.acao || '')

  try {
    // ------------------------------------------------------------- avulsa
    if (acao === 'avulsa') {
      if (!mpOk()) return res.status(503).json({ ok: false, erro: 'Pagamento online ainda não configurado.' })
      const v = validarDoador(b, 'avulsa')
      if (v.erro) return res.status(400).json({ ok: false, erro: v.erro })
      const formData = b.formData || {}
      const pix = formData.payment_method_id === 'pix'
      const d = { id: novoId('avulsa'), tipo: 'avulsa', ...v, token: novoToken(), status: 'aguardando', criadoEm: new Date().toISOString() }
      let row = await criarDoacao(d)
      const [nome, ...sobrenome] = v.nome.split(' ')
      const ident = formData.payer?.identification
      let order
      try {
        order = await criarOrder({
          type: 'online',
          processing_mode: 'automatic',
          total_amount: reais(v.valor),
          external_reference: d.id,
          description: 'Doação para a APHAM',
          payer: {
            email: formData.payer?.email || v.email,
            first_name: nome,
            ...(sobrenome.length ? { last_name: sobrenome.join(' ') } : {}),
            ...(ident?.number ? { identification: { type: ident.type, number: String(ident.number) } } : {}),
          },
          items: [{ title: 'Doação — APHAM (handebol no Marajó)', unit_price: reais(v.valor), quantity: 1, external_code: 'doacao' }],
          transactions: {
            payments: [
              {
                amount: reais(v.valor),
                ...(pix ? { expiration_time: 'PT30M' } : {}),
                payment_method: pix
                  ? { id: 'pix', type: 'bank_transfer' }
                  : {
                      id: formData.payment_method_id,
                      type: b.tipoCartao === 'debit_card' ? 'debit_card' : 'credit_card',
                      token: formData.token,
                      installments: Number(formData.installments) || 1,
                      statement_descriptor: 'APHAM DOACAO',
                    },
              },
            ],
          },
        })
      } catch (e) {
        await salvarDoacao(row, { status: 'recusada' })
        const r = erroMp(e, 'O Mercado Pago não aceitou os dados do pagamento. Confira e tente de novo.')
        return res.status(r.status).json({ ok: false, erro: r.erro })
      }
      const mp = normalizarOrder(order)
      row = await aplicarOrderDoacao(row, mp)
      return res.status(200).json({ ok: true, id: d.id, token: d.token, pagamento: mp.status, statusDetalhe: mp.detalhe, pix: pix ? mp.pix : null })
    }

    // ------------------------------------------------------------- mensal
    if (acao === 'mensal') {
      if (!mpOk()) return res.status(503).json({ ok: false, erro: 'Pagamento online ainda não configurado.' })
      const v = validarDoador(b, 'mensal')
      if (v.erro) return res.status(400).json({ ok: false, erro: v.erro })
      if (!b.cardToken) return res.status(400).json({ ok: false, erro: 'Preencha os dados do cartão.' })
      const id = novoId('mensal')
      let a
      try {
        a = normalizarAssinatura(
          await criarAssinatura({
            reason: RAZAO_MENSAL,
            external_reference: id,
            payer_email: txt(b.emailCartao, 160) || v.email,
            card_token_id: String(b.cardToken),
            auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: v.valor, currency_id: 'BRL' },
            back_url: `${SITE()}/doe`,
            status: 'authorized',
          })
        )
      } catch (e) {
        const r = erroMp(e, 'O cartão não foi aceito para a doação mensal. Confira os dados ou use outro cartão de crédito.')
        return res.status(r.status).json({ ok: false, erro: r.erro })
      }
      const d = {
        id,
        tipo: 'mensal',
        ...v,
        token: novoToken(),
        mpId: a.mpId,
        status: a.status,
        proximaCobranca: a.proximaCobranca,
        pagamentos: [],
        totalPago: 0,
        criadoEm: new Date().toISOString(),
      }
      await criarDoacao(d)
      const e1 = emails.boasVindas(d)
      const enviado = await enviarEmail({ para: d.email, ...e1 })
      await avisarApham(
        `Novo padrinho: ${d.nome} — ${brl(d.valor)}/mês`,
        `${d.nome} apadrinhou um aluno-atleta com ${brl(d.valor)} por mês.\nE-mail: ${d.email}\nWhatsApp: ${d.telefone}\nVeja em Admin → Apadrinhamento.`
      )
      return res.status(200).json({ ok: true, id, token: d.token, status: d.status, emailEnviado: enviado, link: linkGestao(d) })
    }

    // ------------------------------------------------- consulta / gestão
    if (['status', 'minha', 'trocarCartao', 'alterarValor', 'cancelar'].includes(acao)) {
      let row = await lerDoacao(txt(b.id, 80))
      if (!row || !tokenConfere(row, b.token)) return res.status(404).json({ ok: false, erro: 'Doação não encontrada. Confira o link.' })
      const d = row.data

      if (acao === 'status') {
        if (d.tipo === 'avulsa' && d.pagamento?.id && ['aguardando', 'em_analise'].includes(d.status) && mpOk()) {
          row = await aplicarOrderDoacao(row, normalizarOrder(await lerOrder(d.pagamento.id)))
        }
        // Mesmo vocabulário da tela de pagamento (aprovado | aguardando | recusado…).
        return res.status(200).json({ ok: true, pagamento: row.data.pagamento?.status || 'aguardando' })
      }

      if (acao === 'minha') {
        if (d.tipo === 'mensal' && d.mpId && mpOk()) {
          try {
            row = await salvarDoacao(row, patchAssinatura(row, normalizarAssinatura(await lerAssinatura(d.mpId))))
          } catch (e) {
            console.error('doacao minha sync', e.status)
          }
        }
        return res.status(200).json({ ok: true, doacao: publicoDoacao(row) })
      }

      if (d.tipo !== 'mensal' || !d.mpId) return res.status(400).json({ ok: false, erro: 'Só a doação mensal pode ser alterada.' })
      if (d.status === 'cancelada') return res.status(400).json({ ok: false, erro: 'Esta doação já foi cancelada.' })

      if (acao === 'trocarCartao') {
        if (!b.cardToken) return res.status(400).json({ ok: false, erro: 'Preencha os dados do novo cartão.' })
        try {
          await alterarAssinatura(d.mpId, { card_token_id: String(b.cardToken) })
        } catch (e) {
          const r = erroMp(e, 'O novo cartão não foi aceito. Confira os dados ou use outro cartão de crédito.')
          return res.status(r.status).json({ ok: false, erro: r.erro })
        }
        row = await salvarDoacao(row, { cartaoTrocadoEm: new Date().toISOString() })
        return res.status(200).json({ ok: true, doacao: publicoDoacao(row) })
      }

      if (acao === 'alterarValor') {
        const valor = arred(b.valor)
        const { min, max } = LIMITES.mensal
        if (!(valor >= min && valor <= max)) return res.status(400).json({ ok: false, erro: `O valor deve ser entre ${brl(min)} e ${brl(max)}.` })
        try {
          await alterarAssinatura(d.mpId, { auto_recurring: { transaction_amount: valor, currency_id: 'BRL' } })
        } catch (e) {
          const r = erroMp(e, 'Não foi possível mudar o valor agora.')
          return res.status(r.status).json({ ok: false, erro: r.erro })
        }
        row = await salvarDoacao(row, { valor })
        await avisarApham(`Padrinho mudou o valor: ${d.nome}`, `${d.nome} mudou a doação mensal de ${brl(d.valor)} para ${brl(valor)}.`)
        return res.status(200).json({ ok: true, doacao: publicoDoacao(row) })
      }

      if (acao === 'cancelar') {
        try {
          await alterarAssinatura(d.mpId, { status: 'cancelled' })
        } catch (e) {
          const r = erroMp(e, 'Não foi possível cancelar agora. Tente de novo.')
          return res.status(r.status).json({ ok: false, erro: r.erro })
        }
        row = await salvarDoacao(row, { status: 'cancelada', canceladoEm: new Date().toISOString(), motivoCancelamento: txt(b.motivo, 300), canceladoPor: 'doador' })
        await enviarEmail({ para: d.email, ...emails.cancelada(row.data) })
        await avisarApham(
          `Padrinho cancelou: ${d.nome}`,
          `${d.nome} cancelou a doação mensal de ${brl(d.valor)}.${b.motivo ? `\nMotivo: ${txt(b.motivo, 300)}` : ''}\nWhatsApp: ${d.telefone}`
        )
        return res.status(200).json({ ok: true, doacao: publicoDoacao(row) })
      }
    }

    // ------------------------------------------------------------- admin
    if (acao === 'admin-cancelar' || acao === 'admin-sincronizar') {
      if (!(await usuarioAdmin(req))) return res.status(401).json({ ok: false, erro: 'Entre no painel como administrador.' })
      let row = await lerDoacao(txt(b.id, 80))
      if (!row) return res.status(404).json({ ok: false, erro: 'Doação não encontrada.' })
      const d = row.data
      if (d.tipo !== 'mensal' || !d.mpId) return res.status(400).json({ ok: false, erro: 'Só vale para doação mensal.' })
      if (acao === 'admin-cancelar') {
        if (d.status !== 'cancelada') await alterarAssinatura(d.mpId, { status: 'cancelled' })
        row = await salvarDoacao(row, { status: 'cancelada', canceladoEm: d.canceladoEm || new Date().toISOString(), canceladoPor: 'admin' })
      } else {
        row = await salvarDoacao(row, patchAssinatura(row, normalizarAssinatura(await lerAssinatura(d.mpId))))
      }
      return res.status(200).json({ ok: true, row })
    }

    return res.status(400).json({ ok: false, erro: 'Ação inválida.' })
  } catch (e) {
    console.error('doacao', acao, e)
    return res.status(500).json({ ok: false, erro: 'Não foi possível concluir agora. Tente de novo.' })
  }
}
