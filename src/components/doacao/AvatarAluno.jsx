// Foto do aluno atleta (só se o admin marcou que há autorização dos pais) ou as
// iniciais num círculo colorido.
const CORES = ['bg-cyan-500', 'bg-amber-500', 'bg-emerald-600', 'bg-rose-500', 'bg-indigo-500', 'bg-orange-500']

export default function AvatarAluno({ aluno, className = 'h-20 w-20 text-2xl' }) {
  const foto = aluno.foto && aluno.fotoAutorizada ? aluno.foto : ''
  if (foto) return <img src={foto} alt={`Foto de ${aluno.nome}`} loading="lazy" className={`${className} shrink-0 rounded-full object-cover`} />
  const iniciais = String(aluno.nome || '?')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  const cor = CORES[[...String(aluno.id || aluno.nome)].reduce((s, c) => s + c.charCodeAt(0), 0) % CORES.length]
  return (
    <span className={`${className} ${cor} inline-flex shrink-0 items-center justify-center rounded-full font-display font-extrabold text-white`} aria-hidden="true">
      {iniciais}
    </span>
  )
}
