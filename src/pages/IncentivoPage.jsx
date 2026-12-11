import { Link, Navigate, useLocation } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import FolderPage from '../components/FolderPage'
import PainelDoacoes from '../components/PainelDoacoes'
import { incentivoFolder } from '../data/folders'

export default function IncentivoPage() {
  const { hash } = useLocation()
  // Link antigo (/incentivo#pessoa-fisica): a doação de pessoa física agora tem página própria.
  if (hash === '#pessoa-fisica') return <Navigate to="/incentivo/pessoa-fisica" replace />

  return (
    <FolderPage
      dados={incentivoFolder}
      topo={
        <Link to="/incentivo/pessoa-fisica" className="btn-accent px-7 py-3.5 text-base">
          Doar como pessoa física
          <ArrowRight className="h-4 w-4" />
        </Link>
      }
      extra={<PainelDoacoes meta={incentivoFolder.metaCaptacao} />}
    />
  )
}
