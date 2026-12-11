import PageShell from '../components/PageShell'
import DoacaoIncentivoPF from '../components/DoacaoIncentivoPF'

// Subpágina da Lei de Incentivo: doação de pessoa física pelo Imposto de Renda
// (aberta pelo botão "Doar como pessoa física" no topo de /incentivo).
export default function IncentivoPFPage() {
  return (
    <PageShell
      eyebrow="Pessoa física"
      titulo="Doe pelo Imposto de Renda"
      descricao="Seu Imposto de Renda pode levar mais jovens de nossa comunidade a participar do maior empreendimento social do Marajó!"
    >
      <DoacaoIncentivoPF />
    </PageShell>
  )
}
