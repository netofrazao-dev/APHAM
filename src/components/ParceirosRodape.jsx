import { useStore } from '../store/StoreContext'
import { foto, MINIATURA } from '../lib/foto'

// Logos das empresas Parceiras do Projeto no rodapé, logo abaixo dos Apoiadores.
// Cadastradas em Admin → Apadrinhamento → Parceiros do Projeto (settings.apoiadoresCampanha).
// As logos ficam num cartão branco para aparecerem bem sobre o azul do rodapé.

// Link da empresa: aceita site completo ou @instagram.
export const linkEmpresa = (l) => {
  const v = String(l || '').trim()
  if (!v) return ''
  if (/^https?:\/\//i.test(v)) return v
  if (v.startsWith('@')) return `https://instagram.com/${v.slice(1)}`
  return `https://${v}`
}

export default function ParceirosRodape() {
  const { settings } = useStore()
  const lista = (settings?.apoiadoresCampanha || []).filter((e) => e.nome?.trim() && e.logo)
  if (!lista.length) return null
  return (
    <div className="mt-12 border-t border-white/10 pt-10">
      <p className="eyebrow flex justify-center text-cyan-300">
        <span className="h-px w-6 bg-cyan-400" />
        Parceiros do Projeto
        <span className="h-px w-6 bg-cyan-400" />
      </p>
      <ul className="mx-auto mt-8 flex max-w-5xl flex-wrap justify-center gap-x-6 gap-y-6">
        {lista.map((e, i) => {
          const href = linkEmpresa(e.link)
          const logo = (
            <span className="flex h-24 w-full items-center justify-center rounded-2xl bg-white p-3 sm:h-28">
              <img {...foto(e.logo, MINIATURA)} alt={e.nome} title={e.nome} loading="lazy" className="max-h-full max-w-full object-contain" />
            </span>
          )
          return (
            <li key={`${e.nome}-${i}`} className="w-[calc(50%-0.75rem)] md:w-[calc(25%-1.125rem)]">
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" aria-label={e.nome} className="block transition-transform hover:-translate-y-0.5">
                  {logo}
                </a>
              ) : (
                logo
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
