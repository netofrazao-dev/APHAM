
// ----- Doações online (Apadrinhe o Kit do Aluno Atleta / parceiros / doação avulsa) -----
// Fala com /api/doacao. O admin manda o login do Supabase nas ações dele.
async function chamarDoacao(corpo, token) {
  let r
  try {
    r = await fetch('/api/doacao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(corpo),
    })
  } catch {
    throw new Error('Sem conexão. Confira a internet e tente de novo.')
  }
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.ok) throw Object.assign(new Error(j.erro || `Erro ${r.status}. Tente de novo.`), { data: j })
  return j
}
export const acaoDoacao = (acao, dados = {}) => chamarDoacao({ acao, ...dados })
export async function acaoDoacaoAdmin(acao, dados = {}) {
  const { carregarLogin } = await import('./supabaseClient')
  const supabase = await carregarLogin()
  const { data } = (await supabase?.auth.getSession()) || {}
  if (!data?.session?.access_token) throw new Error('Entre no painel de novo (login expirado).')
  return chamarDoacao({ acao, ...dados }, data.session.access_token)
}
// ----- Campanha "Apadrinhe o Kit": valor e contador de kits -----
// Valor mensal do padrinho (Admin → Apadrinhamento). Padrão: R$ 30,00.
export const VALOR_PADRAO_PADRINHO = 30
export const valorPadrinho = (settings) => (Number(settings?.valorPadrinho) > 0 ? Number(settings.valorPadrinho) : VALOR_PADRAO_PADRINHO)
// Quanto dá por dia (mês de 30 dias): R$ 30 → R$ 1,00.
export const valorPorDia = (valorMensal) => Math.round((Number(valorMensal) / 30) * 100) / 100

// Kits garantidos, proporcionais às parcelas (igual a api/_lib/doacao.js →
// kitsDaCampanha). Um kit = 11 parcelas (janeiro a novembro):
//  - padrinho do site em dia (ativa, atrasada ou concluída): parcelasTotal ÷ 11
//    (quem entra em janeiro conta 1 kit; em julho, 5 parcelas = 5/11 de kit);
//  - doação de padrinho lançada à mão (Pix direto, dinheiro…): valor ÷ (11 ×
//    valor mensal) — com R$ 30, cada R$ 330 é 1 kit.
// Adesões de teste do admin não contam.
export const PARCELAS_KIT = 11
export const PADRINHO_CONTA = ['ativa', 'atrasada', 'concluida']
export function kitsDaCampanha(doacoes, valorMensal = VALOR_PADRAO_PADRINHO) {
  const v = Number(valorMensal) > 0 ? Number(valorMensal) : VALOR_PADRAO_PADRINHO
  let parcelas = 0
  for (const d of doacoes || []) {
    if (!d || d.teste === true || d.teste === 'true') continue
    if (d.tipo === 'mensal' && d.perfil !== 'parceiro' && PADRINHO_CONTA.includes(d.status)) {
      parcelas += Math.min(PARCELAS_KIT, Math.max(0, Number(d.parcelasTotal) || PARCELAS_KIT))
    } else if (d.tipo === 'manual' && d.destino === 'padrinho') {
      parcelas += Math.max(0, Number(d.valor) || 0) / v
    }
  }
  return Math.round((parcelas / PARCELAS_KIT) * 100) / 100
}
// No site: só kits completos ("12 kits"); o painel mostra com uma casa decimal.
export const kitsInteiros = (k) => Math.floor((Number(k) || 0) + 1e-9)
export const kitsTexto = (k) => (Number(k) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })

export async function contadorPadrinhos() {
  try {
    const r = await fetch('/api/doacao')
    const j = await r.json()
    return j.ok ? { padrinhos: j.padrinhos || 0, meta: j.meta || 150, configurado: j.configurado !== false } : null
  } catch {
    return null
  }
}
export const linkGestaoDoacao = (d) => `${window.location.origin}/doe/minha-doacao?id=${encodeURIComponent(d.id)}&t=${d.token}`
export const STATUS_DOACAO = {
  ativa: ['Em dia', 'bg-emerald-100 text-emerald-700'],
  concluida: ['Concluída 💛', 'bg-amber-100 text-amber-800'],
  atrasada: ['Em atraso', 'bg-red-100 text-red-700'],
  pendente: ['Aguardando 1º pagamento', 'bg-amber-100 text-amber-800'],
  pausada: ['Pausada', 'bg-navy-100 text-navy-600'],
  cancelada: ['Cancelada', 'bg-navy-100 text-navy-500'],
  aprovada: ['Recebida', 'bg-emerald-100 text-emerald-700'],
  aguardando: ['Aguardando Pix', 'bg-amber-100 text-amber-800'],
  em_analise: ['Em análise', 'bg-amber-100 text-amber-800'],
  recusada: ['Recusada', 'bg-red-100 text-red-700'],
  estornada: ['Estornada', 'bg-navy-100 text-navy-500'],
}

export const NOME_METODO = {
  pix: 'Pix mensal',
  boleto: 'Boleto mensal',
  cartao_parcelado: 'Cartão de crédito (parcelado)',
  cartao: 'Cartão de crédito (mensal)',
}

// Dados públicos da campanha (contadores, metas, ano, valor, parcelas).
export async function dadosCampanha() {
  try {
    const r = await fetch('/api/doacao')
    const j = await r.json()
    if (!j.ok) return null
    return {
      configurado: j.configurado !== false,
      padrinhos: j.padrinhos || 0,
      kits: j.kits ?? j.padrinhos ?? 0,
      meta: j.meta || 150,
      parceiros: j.parceiros || 0,
      metaParceiros: j.metaParceiros || 30,
      campanha: j.campanha || null,
    }
  } catch {
    return null
  }
}

// Início das adesões: o do servidor, o das Configurações ou 4 de janeiro (Belém).
export function inicioPadrao(settings) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(settings?.campanhaInicio || ''))) return settings.campanhaInicio
  const d = new Date()
  return `${d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear()}-01-04`
}
export const dataLonga = (iso) => {
  const [a, m, d] = iso.split('-').map(Number)
  return `${d} de ${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][m - 1]} de ${a}`
}


// Baixa o recibo em PDF que o servidor devolve em base64 ({ arquivo, pdf }).
export function baixarRecibo(recibo) {
  const bin = atob(recibo.pdf)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = recibo.arquivo || 'recibo-apham.pdf'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
// Máscara de CPF (000.000.000-00).
export const cpfMascara = (v) =>
  String(v || '')
    .replace(/\D/g, '')
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
