import PageShell from '../components/PageShell'
import DoacaoIncentivoPJ from '../components/DoacaoIncentivoPJ'

// Subpágina da Lei de Incentivo: doação ou patrocínio de empresas (pessoa jurídica)
// (aberta pelo botão "Doar como pessoa jurídica" no topo de /incentivo).
export default function IncentivoPJPage() {
  return (
    <PageShell
      eyebrow="Pessoa jurídica"
      titulo="Doe pela sua empresa"
      descricao="Empresas tributadas pelo Lucro Real podem destinar até 2% do IRPJ devido à Escola de Esportes — e ainda associar a marca a um projeto social do Marajó."
    >
      <DoacaoIncentivoPJ />
    </PageShell>
  )
}
