import { Link } from 'react-router-dom'
import { ArrowDown } from 'lucide-react'
import FolderPage from '../components/FolderPage'
import DoacaoIncentivoPF from '../components/DoacaoIncentivoPF'
import PainelDoacoes from '../components/PainelDoacoes'
import { incentivoFolder } from '../data/folders'

export default function IncentivoPage() {
  return (
    <FolderPage
      dados={incentivoFolder}
      topo={
        <Link to="#pessoa-fisica" className="btn-accent px-7 py-3.5 text-base">
          Doar como pessoa física
          <ArrowDown className="h-4 w-4" />
        </Link>
      }
      extra={
        <>
          <DoacaoIncentivoPF />
          <PainelDoacoes meta={incentivoFolder.metaCaptacao} />
        </>
      }
    />
  )
}
