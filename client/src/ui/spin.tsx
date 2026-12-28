import { useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { t } from '../i18n.ts'
import { Icon } from './icons.tsx'
import { buzz, obj } from './objects.ts'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
function spring(s: { x: number; v: number }, to: number, dt: number, k: number, c: number) {
  s.v += (-k * (s.x - to) - c * s.v) * dt
  s.x += s.v * dt
  if (Math.abs(s.x - to) > 0.05 || Math.abs(s.v) > 0.5) return true
  s.x = to
  s.v = 0
  return false
}

/**
 * Предмет, который можно крутить пальцем: блюдо или банковская карта. Меняются только transform-ы готовых слоёв,
 * во время вращения браузер ничего не перерисовывает.
 */
export function Turntable({ from, label, className = '', front, back, children }: { from: number; label: string; className?: string; front?: ReactNode; back: ReactNode; children?: ReactNode }) {
  const el = useRef<HTMLDivElement>(null), shine = useRef<HTMLSpanElement>(null)
  const s = useRef({ y: { x: calm() ? 0 : from, v: 0 }, x: { x: 0, v: 0 }, to: 0, free: false, raf: 0, last: 0 })
  const g = useRef<{ id: number; x: number; y: number; ry: number; rx: number; t: number; vx: number; moved: boolean } | null>(null)
  const paint = useCallback(() => {
    const { x, y } = s.current
    if (!el.current) return
    el.current.style.transform = `rotateX(${x.x.toFixed(2)}deg) rotateY(${y.x.toFixed(2)}deg)`
    if (shine.current) shine.current.style.transform = `translateX(${(Math.sin((y.x * Math.PI) / 180) * 120).toFixed(1)}%)`
  }, [])
  const run = useCallback(() => {
    const m = s.current
    if (m.raf) return
    m.last = performance.now()
    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - m.last) / 1000))
      m.last = now
      let more = false
      if (!g.current) {
        if (m.free) {
          // Свободное вращение с трением, затем мягкая остановка на ближайшей стороне.
          m.y.x += m.y.v * dt
          m.y.v *= Math.exp(-2.2 * dt)
          if (Math.abs(m.y.v) < 190) { m.free = false; m.to = Math.round((m.y.x + m.y.v * 0.2) / 180) * 180 }
          more = true
        } else more = spring(m.y, m.to, dt, 80, 13)
        more = spring(m.x, 0, dt, 90, 13) || more
      }
      paint()
      m.raf = more ? requestAnimationFrame(step) : 0
    }
    m.raf = requestAnimationFrame(step)
  }, [paint])
  useEffect(() => { paint(); run(); const m = s.current; return () => { cancelAnimationFrame(m.raf); m.raf = 0 } }, [paint, run])
  const flip = () => { const m = s.current; m.free = false; m.to = Math.round(m.to / 180) * 180 + 180; buzz(); if (calm()) { m.y = { x: m.to, v: 0 }; paint() } else run() }
  const release = (v: number) => { const m = s.current; g.current = null; m.y.v = v; m.free = true; run() }
  return (
    <div className={`spin ${className}`} role="button" tabIndex={0} aria-label={label} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip() } }}
      onPointerDown={(e) => {
        if (g.current || e.button) return
        const m = s.current
        e.currentTarget.setPointerCapture(e.pointerId)
        m.free = false
        m.y.v = m.x.v = 0
        g.current = { id: e.pointerId, x: e.clientX, y: e.clientY, ry: m.y.x, rx: m.x.x, t: e.timeStamp, vx: 0, moved: false }
      }}
      onPointerMove={(e) => {
        const d = g.current, m = s.current
        if (d?.id !== e.pointerId) return
        const dx = e.clientX - d.x, dy = e.clientY - d.y
        if (!d.moved && Math.hypot(dx, dy) < 6) return
        d.moved = true
        const y = d.ry + dx * 0.62, dt = Math.max(1, e.timeStamp - d.t)
        d.vx = d.vx * 0.6 + ((y - m.y.x) / dt) * 1000 * 0.4
        d.t = e.timeStamp
        m.y.x = y
        m.x.x = Math.max(-40, Math.min(40, d.rx - dy * 0.3))
        run()
      }}
      onPointerUp={(e) => {
        const d = g.current
        if (d?.id !== e.pointerId) return
        if (!d.moved) { g.current = null; return flip() }
        release(e.timeStamp - d.t > 80 ? 0 : Math.max(-1400, Math.min(1400, d.vx)))
      }}
      onPointerCancel={(e) => { if (g.current?.id === e.pointerId) release(0) }}>
      <div ref={el} className="body3">
        {[-2, 1].map((z) => <i key={z} style={{ transform: `translateZ(${z}px)` }} />)}
        <div className="side front">{front}<span className="shine" ref={shine} /></div>
        <div className="side rear">{back}</div>
        {children}
      </div>
    </div>
  )
}

/** Просмотр еды: сверху карточка в руках, под ней подробности. */
export function Viewer({ title, name, color, back, onClose, children, foot }: { title: string; name: string; color: string; back: ReactNode; onClose: () => void; children: ReactNode; foot: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), shut = useRef(false), done = useRef(onClose)
  done.current = onClose
  const close = useCallback(() => {
    if (shut.current) return
    shut.current = true
    ref.current?.classList.add('closing')
    setTimeout(() => done.current(), calm() ? 0 : 180)
  }, [])
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); shut.current = false; d.classList.remove('closing'); return () => d.close() }, [])
  return (
    <dialog ref={ref} className="viewer" aria-label={title} style={{ '--c': color } as CSSProperties} onCancel={(e) => { e.preventDefault(); close() }} onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <button type="button" className="icon-btn x" onClick={close} aria-label={t('close')}><Icon name="close" /></button>
      <div className="viewer-in"><Turntable from={-200} label={t('turnCard')} back={back}><img src={obj(name)} alt="" draggable={false} /></Turntable><div className="viewer-body">{children}</div></div>
      <div className="viewer-foot">{foot}</div>
    </dialog>
  )
}
