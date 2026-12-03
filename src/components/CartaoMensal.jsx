import { useEffect, useRef, useState } from 'react'
import { Loader2, AlertCircle, Lock } from 'lucide-react'
import { MP_PUBLIC_KEY, carregarMercadoPago } from '../lib/mercadopago'

// Formulário oficial de cartão do Mercado Pago (Card Payment Brick), para a
// doação mensal. Só gera o "token" do cartão: os números nunca passam pelo
// site da APHAM. onToken(cardFormData) cria a assinatura no servidor; se der
// erro, devolve a mensagem para mostrar aqui e o formulário volta a funcionar.
export default function CartaoMensal({ valor, email, onToken, textoBotao = 'Doar' }) {
  const id = useRef(`mp-cartao-${Math.random().toString(36).slice(2)}`).current
  const [carregado, setCarregado] = useState(false)
  const [erro, setErro] = useState('')
  const tokenRef = useRef(onToken)
  tokenRef.current = onToken

  useEffect(() => {
    let cancelado = false
    let controle = null
    const demora = setTimeout(() => !cancelado && setErro('O formulário do cartão está demorando. Atualize a página ou tente outro navegador.'), 20000)
    carregarMercadoPago()
      .then(async (MercadoPago) => {
        if (cancelado) return
        const mp = new MercadoPago(MP_PUBLIC_KEY, { locale: 'pt-BR' })
        controle = await mp.bricks().create('cardPayment', id, {
          initialization: { amount: Number(valor), payer: { email } },
          customization: {
            // Assinatura: só cartão de crédito, sem parcelas.
            paymentMethods: { maxInstallments: 1, types: { excluded: ['debit_card'] } },
            visual: { texts: { formSubmit: textoBotao } },
          },
          callbacks: {
            onReady: () => {
              if (cancelado) return
              clearTimeout(demora)
              setCarregado(true)
              setErro('')
            },
            onError: (e) => {
              console.warn('Mercado Pago', e)
              if (!cancelado && e?.type !== 'non_critical') setErro('O formulário do cartão não carregou. Atualize a página ou tente outro navegador.')
            },
            onSubmit: async (dados) => {
              setErro('')
              try {
                await tokenRef.current(dados)
              } catch (e) {
                setErro(e.message)
                throw e // o Brick libera o botão para tentar de novo
              }
            },
          },
        })
        if (cancelado) controle.unmount()
      })
      .catch((e) => !cancelado && setErro(e.message))
    return () => {
      cancelado = true
      clearTimeout(demora)
      controle?.unmount?.()
    }
  }, [id, valor, email, textoBotao])

  return (
    <div>
      {erro && (
        <div className="mb-4 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <p>{erro}</p>
        </div>
      )}
      {!carregado && !erro && (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-navy-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          Carregando o formulário seguro do Mercado Pago…
        </div>
      )}
      <div id={id} />
      <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-navy-500">
        <Lock className="h-3.5 w-3.5" />
        Pagamento processado pelo Mercado Pago. A APHAM não vê nem guarda os dados do seu cartão.
      </p>
    </div>
  )
}
