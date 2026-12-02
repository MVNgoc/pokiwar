import { useRef, useState } from 'react'

type ElKey = string

/** Lá bài holo: khung foil theo hệ (`el`), nghiêng và ánh màu chạy theo chuột; không có chuột thì ánh tự chạy. */
export function HoloCard({ el, className = '', innerClassName = '', tilt = true, children }: { el: ElKey; className?: string; innerClassName?: string; tilt?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState(false)
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const card = ref.current
    if (!card) return
    const r = card.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    card.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
    card.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
    // vị trí trên trục của dải màu chéo 115° (hướng sang phải, chếch xuống 25°) để dải đi qua đúng chỗ con trỏ
    const dx = Math.sin((115 * Math.PI) / 180)
    const dy = -Math.cos((115 * Math.PI) / 180)
    const len = r.width * dx + r.height * dy
    const gp = ((e.clientX - r.left - r.width / 2) * dx + (e.clientY - r.top - r.height / 2) * dy) / len + 0.5
    card.style.setProperty('--gp', `${(gp * 100).toFixed(1)}%`)
    if (tilt && !reduce) {
      card.style.setProperty('--rx', `${((0.5 - y) * 14).toFixed(1)}deg`)
      card.style.setProperty('--ry', `${((x - 0.5) * 18).toFixed(1)}deg`)
    }
    if (!hover) setHover(true)
  }
  const onLeave = () => {
    const card = ref.current
    if (!card) return
    card.style.removeProperty('--mx')
    card.style.removeProperty('--my')
    card.style.removeProperty('--gp')
    card.style.setProperty('--rx', '0deg')
    card.style.setProperty('--ry', '0deg')
    setHover(false)
  }
  return (
    <div ref={ref} data-el={el} onPointerMove={onMove} onPointerLeave={onLeave} className={`holo ${hover ? '' : 'idle'} ${className}`}>
      <div className={`holo-in ${innerClassName}`}>{children}</div>
      <div className="holo-shine" />
    </div>
  )
}

/** Lá bài lật: mặt sau hoa văn, lật ra mặt trước khi `open`. */
export function FlipCard({ open, el = 'gold', className = '', onClick, label, children }: { open: boolean; el?: ElKey; className?: string; onClick?: () => void; label: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={!open} aria-label={label} className={`flip ${open ? 'open' : ''} ${className}`}>
      <div className="flip-card">
        <div className="flip-face flip-back">
          <svg viewBox="0 0 24 24" className="relative w-9 text-foil-2" fill="currentColor" aria-hidden>
            <path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2l-6.1 3.4 1.4-6.8L2.2 9.1l6.9-.8z" />
          </svg>
        </div>
        <div data-el={el} className="flip-face flip-front p-[5px] [background:linear-gradient(135deg,var(--f1),var(--f2)_45%,var(--f3))]">
          <div className="flex h-full flex-col items-center gap-1.5 rounded-[6px] bg-[#16122a] px-2 py-3 text-center">{children}</div>
        </div>
      </div>
    </button>
  )
}
