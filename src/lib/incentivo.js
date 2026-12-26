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

// ---------------------------------------------------------------------------
// Imposto de Renda pelo salário (estimativa para quem tem carteira assinada).
// Tabelas de 2026 — ATUALIZAR a cada ano:
//   • INSS: Portaria Interministerial MPS/MF nº 13/2026 (teto R$ 8.475,55)
//   • IR mensal: Lei 15.191/2025 (isento até R$ 2.428,80) + redução da
//     Lei 15.270/2025 (imposto zero até R$ 5.000 por mês)
//   • Ajuste anual (declaração de 2027): tabela mensal × 12 e redução anual
//     (imposto zero até R$ 60.000 no ano, redução parcial até R$ 88.200)
// ---------------------------------------------------------------------------
export const ANO_TABELAS = 2026

const INSS = [
  [1621.0, 0.075],
  [2902.84, 0.09],
  [4354.27, 0.12],
  [8475.55, 0.14],
]
// [até, alíquota, parcela a deduzir] — valores mensais.
const IR = [
  [2428.8, 0, 0],
  [2826.65, 0.075, 182.16],
  [3751.05, 0.15, 394.16],
  [4664.68, 0.225, 675.49],
  [Infinity, 0.275, 908.73],
]
const DEPENDENTE_MES = 189.59
const SIMPLIFICADO_MES = 607.2
const SIMPLIFICADO_ANO_LIMITE = 16754.34

export function inssMensal(salario) {
  const s = Math.max(0, Number(salario) || 0)
  let antes = 0
  let total = 0
  for (const [teto, aliquota] of INSS) {
    if (s <= antes) break
    total += (Math.min(s, teto) - antes) * aliquota
    antes = teto
  }
  return centavos(total)
}

// meses = 1 → tabela mensal; meses = 12 → tabela anual.
function tabelaIR(base, meses) {
  for (const [ate, aliquota, deduzir] of IR) {
    if (base <= ate * meses) return Math.max(0, base * aliquota - deduzir * meses)
  }
  return 0
}

// Redução da Lei 15.270/2025 sobre os rendimentos tributáveis (salário bruto).
function reducaoMensal(rendimentos, imposto) {
  if (rendimentos <= 5000) return Math.min(imposto, 312.89)
  if (rendimentos <= 7350) return Math.max(0, 978.62 - 0.133145 * rendimentos)
  return 0
}
function reducaoAnual(rendimentos, imposto) {
  if (rendimentos <= 60000) return Math.min(imposto, 2694.15)
  if (rendimentos <= 88200) return Math.max(0, 8429.73 - 0.095575 * rendimentos)
  return 0
}

// salario: bruto mensal · dependentes · outras: outras deduções no ano
// (saúde, educação, previdência privada). Sem 13º, que tem tributação separada.
export function impostoPeloSalario({ salario, dependentes = 0, outras = 0 }) {
  const s = Math.max(0, Number(salario) || 0)
  const dep = Math.max(0, Math.floor(Number(dependentes) || 0))
  const inss = inssMensal(s)

  // Retido no contracheque: usa o que for maior entre as deduções e o desconto simplificado.
  const deducoesMes = Math.max(inss + dep * DEPENDENTE_MES, SIMPLIFICADO_MES)
  const brutoMes = tabelaIR(Math.max(0, s - deducoesMes), 1)
  const retidoMes = centavos(Math.max(0, brutoMes - reducaoMensal(s, brutoMes)))

  // Declaração anual.
  const rendimentos = centavos(s * 12)
  const anual = (deducoes) => {
    const bruto = tabelaIR(Math.max(0, rendimentos - deducoes), 12)
    return centavos(Math.max(0, bruto - reducaoAnual(rendimentos, bruto)))
  }
  const deducoesCompleta = centavos(inss * 12 + dep * DEPENDENTE_MES * 12 + Math.max(0, Number(outras) || 0))
  const devidoCompleta = anual(deducoesCompleta)
  const devidoSimplificada = anual(Math.min(rendimentos * 0.2, SIMPLIFICADO_ANO_LIMITE))

  return { inss, retidoMes, rendimentos, deducoesCompleta, devidoCompleta, devidoSimplificada }
}

// ---------------------------------------------------------------------------
// Imposto de Renda pelo informe de rendimentos (quadro 3 do comprovante que a
// empresa entrega): o mesmo ajuste anual da declaração completa, com as mesmas
// tabelas acima, e o resultado (imposto a pagar ou restituição).
//   • Previdência complementar (PGBL, fundo de pensão): até 12% dos rendimentos.
//   • Educação: até R$ 3.561,50 por pessoa (titular e cada dependente).
//   • Saúde (consultas, exames, plano de saúde) e pensão judicial: sem limite.
// ---------------------------------------------------------------------------
const DEPENDENTE_ANO = centavos(DEPENDENTE_MES * 12)
const EDUCACAO_ANO_LIMITE = 3561.5
const PREVIDENCIA_LIMITE = 0.12

// rendimentos: linha 1 · inss: linha 2 · previdencia: linha 3 · pensao: linha 4
// retido: linha 5 · dependentes · saude e educacao: gastos do ano.
// saldo: positivo = imposto a pagar, negativo = restituição.
export function impostoPeloInforme({ rendimentos, inss = 0, previdencia = 0, pensao = 0, retido = 0, dependentes = 0, saude = 0, educacao = 0 }) {
  const n = (v) => Math.max(0, Number(v) || 0)
  const rend = centavos(n(rendimentos))
  const dep = Math.max(0, Math.floor(n(dependentes)))
  const anual = (deducoes) => {
    const bruto = tabelaIR(Math.max(0, rend - deducoes), 12)
    return centavos(Math.max(0, bruto - reducaoAnual(rend, bruto)))
  }
  const deducoes = centavos(
    n(inss) +
      Math.min(n(previdencia), rend * PREVIDENCIA_LIMITE) +
      n(pensao) +
      dep * DEPENDENTE_ANO +
      n(saude) +
      Math.min(n(educacao), EDUCACAO_ANO_LIMITE * (1 + dep)),
  )
  const devidoCompleta = anual(deducoes)
  const devidoSimplificada = anual(Math.min(rend * 0.2, SIMPLIFICADO_ANO_LIMITE))
  const ret = centavos(n(retido))
  return { deducoes, base: centavos(Math.max(0, rend - deducoes)), devidoCompleta, devidoSimplificada, retido: ret, saldo: centavos(devidoCompleta - ret) }
}
