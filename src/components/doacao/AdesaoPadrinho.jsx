import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { X, QrCode, FileText, CreditCard, Zap, CheckCircle2, ArrowLeft, Loader2, Handshake } from 'lucide-react'
import PixQr from '../PixQr'
import BoletoBox from './BoletoBox'
import PagamentoOnline from '../store/PagamentoOnline'
import { acaoDoacao, acaoDoacaoAdmin } from '../../lib/doacao'
import { buscarCep, formatarCep } from '../../store/entrega'
import { formatBRL } from '../../store/format'
import AvatarAluno from './AvatarAluno'

// Adesão à campanha "Apadrinhe um Aluno Atleta" (janela sobre a página /doe) ou
// ao programa "Parceiros do Projeto" (perfil="parceiro", página /parceiros):
// dados → forma de contribuição → pagamento → pronto.
// Padrinho: aluno escolhido, R$ 30 fixos. Parceiro: empresa, CNPJ e valor mensal
// escolhido pela empresa (mínimo R$ 50).
// Pix e boleto: 1ª parcela agora e as outras todo mês (com lembrete).
// Cartão: o total em até 10x. Pix Automático: em breve.

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const novaChave = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`)
const cpfMascaraLocal = (v) =>
  String(v || '')
    .replace(/\D/g, '')
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
const cnpjMascara = (v) =>
  String(v || '')
    .replace(/\D/g, '')
    .slice(0, 14)
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
export const MINIMO_PARCEIRO = 50
const SUGESTOES_PARCEIRO = [100, 250, 500]

const inputCls = 'w-full rounded-xl border border-navy-200 bg-paper px-4 py-2.5 outline-none focus:border-cyan-500 focus:bg-white'

function Campo({ rotulo, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-sm font-semibold text-navy-800">{rotulo}</span>
      {children}
    </label>
  )
}

export default function AdesaoPadrinho({ perfil = 'padrinho', aluno, campanha, teste = false, onFechar, onConcluido }) {
  // Modo de teste (admin antes da data): a adesão vai com o login do painel.
  const aderir = (dados) => (teste ? acaoDoacaoAdmin('mensal', dados) : acaoDoacao('mensal', dados))
  const parceiro = perfil === 'parceiro'
  const [valorEscolhido, setValorEscolhido] = useState(SUGESTOES_PARCEIRO[0])
  const [outroValor, setOutroValor] = useState('')
  const valorParceiro = outroValor ? Number(String(outroValor).replace(/\./g, '').replace(',', '.')) || 0 : valorEscolhido
  const valor = parceiro ? valorParceiro : campanha?.valor || 30
  const parcelas = campanha?.parcelas || 11
  const total = valor * parcelas
  const parcelaCartao = Math.ceil((total / 10) * 100) / 100
  const mesInicio = MESES[Math.max(0, 11 - parcelas)]
  const [etapa, setEtapa] = useState('dados') // dados | pagamento | pronto
  const [metodo, setMetodo] = useState('pix')
  const [form, setForm] = useState({ nome: '', email: '', telefone: '', empresa: '', cnpj: '', cpf: '' })
  const [pag, setPag] = useState({ cpf: '', cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' })
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [buscandoCep, setBuscandoCep] = useState(false)
  const [res, setRes] = useState(null) // { id, token, pix, boleto }
  const chaveRef = useRef(novaChave())
  const robo = useRef(null)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const setP = (k, v) => setPag((p) => ({ ...p, [k]: v }))
  const extras = () => ({
    chave: chaveRef.current,
    site: robo.current?.value || '',
    ...(parceiro ? { perfil: 'parceiro', valor: valorParceiro } : { alunoId: aluno.id, cpf: metodo === 'boleto' ? pag.cpf : form.cpf }),
  })

  const METODOS = [
    ['pix', QrCode, 'Pix mensal', `${parcelas} × ${formatBRL(valor)}, todo mês`],
    ['boleto', FileText, 'Boleto bancário mensal', `${parcelas} × ${formatBRL(valor)}, todo mês`],
    ['cartao_parcelado', CreditCard, 'Cartão de crédito', `${formatBRL(total)} em até 10x sem juros`],
    ['pix_automatico', Zap, 'Pix Automático', 'Em breve'],
  ]

  const mudarCep = async (v) => {
    const cep = formatarCep(v)
    setP('cep', cep)
    if (cep.replace(/\D/g, '').length !== 8) return
    setBuscandoCep(true)
    const r = await buscarCep(cep)
    setBuscandoCep(false)
    if (r) setPag((p) => ({ ...p, cep, rua: r.rua || p.rua, bairro: r.bairro || p.bairro, cidade: r.cidade || p.cidade, uf: r.uf || p.uf }))
  }

  const continuar = async (e) => {
    e.preventDefault()
    setErro('')
    if (parceiro && form.empresa.trim().length < 2) return setErro('Informe o nome da empresa.')
    if (parceiro && form.cnpj.replace(/\D/g, '').length !== 14) return setErro('Informe o CNPJ da empresa.')
    if (parceiro && !(valorParceiro >= MINIMO_PARCEIRO)) return setErro(`O valor mensal mínimo é ${formatBRL(MINIMO_PARCEIRO)}.`)
    if (!form.nome.trim().includes(' ')) return setErro(parceiro ? 'Informe o nome completo do responsável (nome e sobrenome).' : 'Informe o seu nome completo (nome e sobrenome).')
    if (form.telefone.replace(/\D/g, '').length < 10) return setErro('Informe o WhatsApp com DDD.')
    if (!parceiro && metodo === 'boleto' && pag.cpf.replace(/\D/g, '').length !== 11) return setErro('Para o boleto, informe o CPF.')
    if (!parceiro && metodo !== 'boleto' && form.cpf && form.cpf.replace(/\D/g, '').length !== 11) return setErro('Confira o CPF (ou deixe em branco).')
    chaveRef.current = novaChave()
    if (metodo === 'cartao_parcelado') return setEtapa('pagamento')
    setEnviando(true)
    try {
      const r = await aderir({ ...form, ...extras(), metodo, ...(metodo === 'boleto' ? { pagador: pag } : {}) })
      setRes(r)
      if (r.pagamento === 'aprovado') {
        setEtapa('pronto')
        onConcluido?.()
      } else setEtapa('pagamento')
    } catch (er) {
      setErro(er.message)
    } finally {
      setEnviando(false)
    }
  }

  const pedidoCartao = useMemo(() => ({ id: 'adesao', total, cliente: { email: form.email } }), [total, form.email])
  const pagarCartao = async (formData) => {
    const r = await aderir({ ...form, ...extras(), metodo: 'cartao_parcelado', formData })
    setRes(r)
    return r
  }
  const concluir = () => {
    setEtapa('pronto')
    onConcluido?.()
  }
  const primeiroNome = parceiro ? '' : String(aluno.nome || '').split(' ')[0]

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-navy-950/70 p-3 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-label={parceiro ? 'Seja Parceiro do Projeto' : `Apadrinhar ${aluno.nome}`}>
      <div className="my-4 w-full max-w-xl rounded-3xl bg-paper shadow-lift">
        <div className="flex items-center gap-3 border-b border-navy-100 p-5">
          {parceiro ? (
            <>
              <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-cyan-100 text-cyan-700">
                <Handshake className="h-7 w-7" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-cyan-700">Seja parceiro</p>
                <p className="truncate font-display text-xl font-extrabold text-navy-900">Parceiros do Projeto</p>
                <p className="text-xs text-navy-500">Merenda e materiais esportivos</p>
              </div>
            </>
          ) : (
            <>
              <AvatarAluno aluno={aluno} className="h-14 w-14 text-lg" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-cyan-700">Apadrinhar</p>
                <p className="truncate font-display text-xl font-extrabold text-navy-900">{aluno.nome}</p>
                <p className="text-xs text-navy-500">{[aluno.idade && `${aluno.idade} anos`, aluno.categoria].filter(Boolean).join(' · ')}</p>
              </div>
            </>
          )}
          <button type="button" onClick={onFechar} className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-navy-500 hover:bg-navy-100" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {teste && (
            <p className="mb-4 rounded-xl bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900">
              Modo de teste (admin): o pagamento é real. Depois, cancele esta adesão no painel.
            </p>
          )}
          {etapa === 'dados' && (
            <form onSubmit={continuar} className="space-y-5">
              <input ref={robo} type="text" name="site" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
              {parceiro && (
                <div>
                  <p className="mb-2 text-sm font-semibold text-navy-800">Valor mensal da empresa</p>
                  <div className="grid grid-cols-4 gap-2">
                    {SUGESTOES_PARCEIRO.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => {
                          setValorEscolhido(v)
                          setOutroValor('')
                        }}
                        aria-pressed={!outroValor && valorEscolhido === v}
                        className={`rounded-xl border-2 py-2.5 font-display text-lg font-extrabold ${!outroValor && valorEscolhido === v ? 'border-cyan-500 bg-cyan-50 text-cyan-800' : 'border-navy-100 bg-white text-navy-800'}`}
                      >
                        {v}
                      </button>
                    ))}
                    <input
                      inputMode="decimal"
                      value={outroValor}
                      onChange={(e) => setOutroValor(e.target.value.replace(/[^\d,.]/g, ''))}
                      placeholder="Outro"
                      aria-label="Outro valor mensal"
                      className={`rounded-xl border-2 px-2 text-center font-display text-lg font-extrabold outline-none ${outroValor ? 'border-cyan-500 bg-cyan-50' : 'border-navy-100'}`}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-navy-500">Valor mínimo: {formatBRL(MINIMO_PARCEIRO)} por mês.</p>
                </div>
              )}
              <div className="rounded-2xl bg-navy-950 p-4 text-sm text-white">
                <p className="font-semibold">
                  {formatBRL(valor)} por mês · {parcelas} {parcelas === 1 ? 'parcela' : 'parcelas'} ({mesInicio === 'janeiro' ? 'janeiro a novembro' : `${mesInicio} a novembro`})
                </p>
                <p className="mt-0.5 text-white/70">
                  {parceiro ? `Total: ${formatBRL(total)} para a merenda e os materiais esportivos do Projeto.` : `Total: ${formatBRL(total)} para o Kit do Aluno Atleta de ${primeiroNome}.`}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {parceiro && (
                  <>
                    <Campo rotulo="Nome da empresa" className="sm:col-span-2">
                      <input required value={form.empresa} onChange={set('empresa')} autoComplete="organization" className={inputCls} />
                    </Campo>
                    <Campo rotulo="CNPJ" className="sm:col-span-2">
                      <input required inputMode="numeric" value={form.cnpj} onChange={(e) => setForm((f) => ({ ...f, cnpj: cnpjMascara(e.target.value) }))} placeholder="00.000.000/0000-00" className={inputCls} />
                    </Campo>
                  </>
                )}
                <Campo rotulo={parceiro ? 'Nome completo do responsável' : 'Seu nome completo'} className="sm:col-span-2">
                  <input required value={form.nome} onChange={set('nome')} autoComplete="name" className={inputCls} />
                </Campo>
                <Campo rotulo="E-mail">
                  <input required type="email" value={form.email} onChange={set('email')} autoComplete="email" className={inputCls} />
                </Campo>
                <Campo rotulo="WhatsApp">
                  <input required inputMode="tel" value={form.telefone} onChange={set('telefone')} autoComplete="tel" placeholder="(91) 9…" className={inputCls} />
                </Campo>
                {!parceiro && metodo !== 'boleto' && (
                  <Campo rotulo="CPF (opcional, sai no recibo)" className="sm:col-span-2">
                    <input inputMode="numeric" value={form.cpf} onChange={(e) => setForm((f) => ({ ...f, cpf: cpfMascaraLocal(e.target.value) }))} placeholder="000.000.000-00" className={inputCls} />
                  </Campo>
                )}
              </div>

              <div>
                <p className="mb-2 text-sm font-semibold text-navy-800">Forma de contribuição</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {METODOS.map(([m, Ic, t, sub]) => {
                    const breve = m === 'pix_automatico'
                    return (
                      <button
                        key={m}
                        type="button"
                        disabled={breve}
                        onClick={() => setMetodo(m)}
                        aria-pressed={metodo === m}
                        className={`flex items-start gap-3 rounded-xl border-2 p-3 text-left transition-colors ${
                          breve ? 'cursor-not-allowed border-dashed border-navy-200 bg-navy-50/60 opacity-70' : metodo === m ? 'border-cyan-500 bg-cyan-50 ring-2 ring-cyan-100' : 'border-navy-100 bg-white hover:border-navy-300'
                        }`}
                      >
                        <Ic className={`mt-0.5 h-5 w-5 shrink-0 ${metodo === m ? 'text-cyan-700' : 'text-navy-400'}`} />
                        <span>
                          <span className="flex items-center gap-1.5 text-sm font-bold text-navy-900">
                            {t}
                            {breve && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">em breve</span>}
                          </span>
                          <span className="block text-xs text-navy-500">{sub}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
                {metodo === 'cartao_parcelado' && <p className="mt-2 text-xs text-navy-500">Em 10x: {formatBRL(parcelaCartao)} por parcela. O valor total é cobrado de uma vez no cartão, parcelado.</p>}
                {(metodo === 'pix' || metodo === 'boleto') && (
                  <p className="mt-2 text-xs text-navy-500">Você paga a 1ª parcela agora. Nas próximas, mandamos um lembrete perto do vencimento (dia {campanha?.dia || 10}) com o link para pagar.</p>
                )}
              </div>

              {metodo === 'boleto' && (
                <div className="rounded-2xl border border-navy-100 bg-white p-4">
                  <p className="mb-3 text-xs text-navy-500">
                    {parceiro ? 'O boleto sai no CNPJ da empresa. Informe o endereço da empresa.' : 'O boleto registrado exige CPF e endereço de quem paga.'}
                  </p>
                  <div className="grid grid-cols-6 gap-3">
                    {!parceiro && (
                      <Campo rotulo="CPF" className="col-span-6 sm:col-span-3">
                        <input inputMode="numeric" value={pag.cpf} onChange={(e) => setP('cpf', cpfMascaraLocal(e.target.value))} placeholder="000.000.000-00" className={inputCls} />
                      </Campo>
                    )}
                    <Campo rotulo={buscandoCep ? 'CEP (buscando…)' : 'CEP'} className={`col-span-6 ${parceiro ? '' : 'sm:col-span-3'}`}>
                      <input inputMode="numeric" value={pag.cep} onChange={(e) => mudarCep(e.target.value)} placeholder="00000-000" className={inputCls} />
                    </Campo>
                    <Campo rotulo="Rua" className="col-span-6 sm:col-span-4">
                      <input value={pag.rua} onChange={(e) => setP('rua', e.target.value)} className={inputCls} />
                    </Campo>
                    <Campo rotulo="Número" className="col-span-3 sm:col-span-2">
                      <input value={pag.numero} onChange={(e) => setP('numero', e.target.value)} className={inputCls} />
                    </Campo>
                    <Campo rotulo="Complemento" className="col-span-3 sm:col-span-6">
                      <input value={pag.complemento} onChange={(e) => setP('complemento', e.target.value)} className={inputCls} />
                    </Campo>
                    <Campo rotulo="Bairro" className="col-span-6 sm:col-span-3">
                      <input value={pag.bairro} onChange={(e) => setP('bairro', e.target.value)} className={inputCls} />
                    </Campo>
                    <Campo rotulo="Cidade" className="col-span-4 sm:col-span-2">
                      <input value={pag.cidade} onChange={(e) => setP('cidade', e.target.value)} className={inputCls} />
                    </Campo>
                    <Campo rotulo="UF" className="col-span-2 sm:col-span-1">
                      <input value={pag.uf} maxLength={2} onChange={(e) => setP('uf', e.target.value.toUpperCase())} className={inputCls} />
                    </Campo>
                  </div>
                </div>
              )}

              {erro && <p className="text-sm font-semibold text-red-600">{erro}</p>}
              <button type="submit" disabled={enviando} className="btn-accent w-full disabled:opacity-60">
                {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {metodo === 'pix' ? 'Gerar o Pix da 1ª parcela' : metodo === 'boleto' ? 'Gerar o boleto da 1ª parcela' : `Continuar · ${formatBRL(total)}`}
              </button>
              <p className="text-center text-xs text-navy-400">Pagamento pelo Mercado Pago, na conta oficial da APHAM para doações.</p>
            </form>
          )}

          {etapa === 'pagamento' && (
            <div>
              <button type="button" onClick={() => setEtapa('dados')} className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-cyan-700 hover:underline">
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </button>
              {metodo === 'pix' && res?.pix && (
                <PixQr
                  pix={res.pix}
                  valor={valor}
                  consultar={() => acaoDoacao('status', { id: res.id, token: res.token })}
                  onAprovado={concluir}
                  onExpirado={() => {
                    setEtapa('dados')
                    setErro('O Pix expirou. Gere um novo código.')
                  }}
                />
              )}
              {metodo === 'boleto' && res?.boleto && (
                <>
                  <BoletoBox boleto={res.boleto} valor={valor} parcela={1} />
                  <button type="button" onClick={concluir} className="btn-primary mt-4 w-full">
                    Pronto, já salvei o boleto
                  </button>
                </>
              )}
              {metodo === 'cartao_parcelado' && (
                <PagamentoOnline
                  pedido={pedidoCartao}
                  pagar={pagarCartao}
                  consultar={() => acaoDoacao('status', { id: res?.id, token: res?.token })}
                  metodos={{ creditCard: 'all', maxInstallments: 10 }}
                  onAprovado={concluir}
                />
              )}
            </div>
          )}

          {etapa === 'pronto' && (
            <div className="text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <h3 className="mt-3 font-display text-2xl font-extrabold text-navy-900">{parceiro ? 'Obrigado, parceiro! 🤝' : 'Obrigado, padrinho! 💛'}</h3>
              <p className="mt-2 text-ink/75">
                {parceiro
                  ? metodo === 'boleto'
                    ? 'A adesão da empresa foi registrada. Assim que o boleto compensar, vocês recebem a confirmação por e-mail.'
                    : `Agora a ${form.empresa.trim()} é Parceira do Projeto. Enviamos um e-mail para ${form.email} com o link para acompanhar a parceria${metodo === 'cartao_parcelado' ? '' : ' e pagar as próximas parcelas'}.`
                  : metodo === 'boleto'
                  ? `Sua adesão foi registrada e ${primeiroNome} fica reservado(a) para você. Assim que o boleto compensar, você recebe a confirmação por e-mail.`
                  : `Agora você é padrinho(a) de ${primeiroNome}. Enviamos um e-mail para ${form.email} com o link para acompanhar o apadrinhamento${metodo === 'cartao_parcelado' ? '' : ' e pagar as próximas parcelas'}.`}
              </p>
              {res?.id && res?.token && (
                <Link to={`/doe/minha-doacao?id=${encodeURIComponent(res.id)}&t=${res.token}`} className="btn-primary mt-5">
                  {parceiro ? 'Ver a parceria' : 'Ver meu apadrinhamento'}
                </Link>
              )}
              <button type="button" onClick={onFechar} className="mt-3 block w-full text-sm font-semibold text-navy-500 hover:underline">
                Fechar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
