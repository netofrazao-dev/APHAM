import { useEffect, useRef, useState } from 'react'

// Revela o conteúdo ao entrar na tela. Também revela quando o elemento já está
// visível no carregamento (ex.: ao abrir o site direto numa seção pelo menu),
// evitando que o conteúdo fique invisível. Transição em CSS (sem biblioteca de
// animação); com "reduzir movimento" ligado no aparelho, só aparece.
const SUAVE = 'cubic-bezier(0.22, 1, 0.36, 1)'
const reduzirMovimento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
// as: a tag do elemento (ex.: 'li' dentro de uma lista).
export default function Reveal({ children, delay = 0, y = 28, className = '', as: Tag = 'div' }) {
  const ref = useRef(null)
  const [shown, setShown] = useState(false)
  const [reduce] = useState(reduzirMovimento)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    // Já está visível agora? Revela de imediato.
    const rect = el.getBoundingClientRect()
    if (rect.top < window.innerHeight && rect.bottom > 0) {
      setShown(true)
      return
    }

    if (typeof IntersectionObserver === 'undefined') {
      setShown(true)
      return
    }

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true)
          io.disconnect()
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.01 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <Tag
      ref={ref}
      className={className}
      style={{
        opacity: shown ? 1 : 0,
        transform: shown || reduce ? 'none' : `translateY(${y}px)`,
        transition: `opacity 0.6s ${SUAVE} ${delay}s, transform 0.6s ${SUAVE} ${delay}s`,
      }}
    >
      {children}
    </Tag>
  )
}
