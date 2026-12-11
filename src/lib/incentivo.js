// Contas da doação de pessoa física pela Lei de Incentivo ao Esporte
// (seção "Doar como pessoa física" da página /incentivo).

// Quem faz a declaração completa pode destinar até 7% do imposto devido,
// somado às outras doações incentivadas (Rouanet, Fundos da Criança, do Idoso…).
export const LIMITE_PF = 0.07

const centavos = (v) => Math.round(v * 100) / 100

// "5.000", "5000,50", "R$ 1.234,56", "1234.56" → número (ou null se vazio).
export function lerReais(texto) {
  let s = String(texto ?? '').replace(/[^\d.,]/g, '')
  if (!s) return null
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (/\.\d{3}$/.test(s) || (s.match(/\./g) || []).length > 1) {
    // Ponto só como separador de milhar: "5.000" ou "1.234.567".
    s = s.replace(/\./g, '')
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

// Número → "5.000,00" (para preencher os campos).
export const campoReais = (v) =>
  v == null ? '' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// devido: imposto devido no ano · outras: outras doações incentivadas no ano
// doacao: quanto a pessoa quer doar · saldo: resultado da declaração sem a doação
// (positivo = imposto a pagar, negativo = restituição).
export function calcularIncentivo({ devido, outras = 0, doacao, saldo = null }) {
  const d = Math.max(0, Number(devido) || 0)
  const o = Math.max(0, Number(outras) || 0)
  const teto = centavos(d * LIMITE_PF)
  const limite = Math.max(0, centavos(teto - o))
  const valor = Math.max(0, Number(doacao) || 0)
  const abatido = Math.min(valor, limite)
  const excedente = centavos(valor - abatido)
  const resultado = saldo == null ? null : centavos(saldo - abatido)
  return { teto, limite, valor, abatido, excedente, resultado }
}

// Hoje no fuso de Belém, como { ano, mes, dia }.
export function hojeBelem(agora = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(agora)
      .map((x) => [x.type, x.value]),
  )
  return { ano: Number(p.year), mes: Number(p.month), dia: Number(p.day) }
}

// A doação precisa cair na conta até 31/12 para entrar na declaração do ano seguinte.
export function prazoIncentivo(agora = new Date()) {
  const { ano, mes, dia } = hojeBelem(agora)
  const hoje = Date.UTC(ano, mes - 1, dia)
  const fim = Date.UTC(ano, 11, 31)
  const faltam = Math.round((fim - hoje) / 86400000)
  return { ano, declaracao: ano + 1, faltam, ultimoMes: mes === 12 }
}
