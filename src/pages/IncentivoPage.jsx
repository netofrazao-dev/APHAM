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
        <>
          {/* No celular os dois botões ficam um embaixo do outro, com a mesma largura. */}
          <Link to="/incentivo/pessoa-fisica" className="btn-accent w-full max-w-xs px-7 py-3.5 text-base sm:w-auto sm:max-w-none">
            Doar como pessoa física
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/incentivo/pessoa-juridica"
            className="btn w-full max-w-xs border border-white/30 bg-white/10 px-7 py-3.5 text-base text-white hover:bg-white/20 sm:w-auto sm:max-w-none"
          >
            Doar como pessoa jurídica
            <ArrowRight className="h-4 w-4" />
          </Link>
        </>
      }
      extra={<PainelDoacoes meta={incentivoFolder.metaCaptacao} />}
    />
  )
}
