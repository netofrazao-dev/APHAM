import { FlaskConical } from 'lucide-react'

// Faixa do modo de teste: antes da data de início, o admin logado no painel já
// consegue aderir (só ele). O público continua vendo a contagem regressiva.
export default function AvisoTeste({ inicio }) {
  return (
    <div className="border-y border-amber-300 bg-amber-50">
      <div className="container-x section-pad flex items-start gap-3 py-3 text-sm text-amber-900">
        <FlaskConical className="mt-0.5 h-5 w-5 shrink-0" />
        <p>
          <strong>Modo de teste (só o admin vê).</strong> As adesões abrem para o público em {inicio.split('-').reverse().join('/')}. Logado no painel, você já pode
          aderir para testar. <strong>O pagamento é real</strong>; depois cancele a adesão de teste no painel (Apadrinhamento) e, se quiser, devolva o valor no
          Mercado Pago.
        </p>
      </div>
    </div>
  )
}
