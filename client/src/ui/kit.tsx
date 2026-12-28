import { createContext, use, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { ApiError, errorText } from '../api.ts'
import { t } from '../i18n.ts'
import { back } from '../router.ts'
import { Icon, type IconName } from './icons.tsx'

/** Фото появляется плавно и не двигает вёрстку. Для своих снимков есть лёгкая версия. */
export function Photo({ src, small, alt = '', icon = 'place', className = '', style, eager, onBad }: { src?: string | null; small?: boolean; alt?: string; icon?: IconName; className?: string; style?: CSSProperties; eager?: boolean; onBad?: () => void }) {
  const [state, setState] = useState<'wait' | 'on' | 'bad'>('wait')
  const url = src && !/[/.:]/.test(src) ? `${import.meta.env.BASE_URL}img/${src}${small ? '-s' : ''}.webp` : src
  useEffect(() => setState((s) => (s === 'bad' ? 'wait' : s)), [url])
  return (
    <div className={`photo ${className}`} style={style}>
      {url && state !== 'bad'
        ? <img key={url} ref={(el) => { if (el?.complete && el.naturalWidth) setState('on') }} className={state === 'on' ? 'on' : ''} src={url} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} onLoad={() => setState('on')} onError={() => { setState('bad'); onBad?.() }} />
        : <span className="none"><Icon name={icon} /></span>}
    </div>
  )
}

export function Nav({ title = '', right, over = 24, fallback, onBack }: { title?: ReactNode; right?: ReactNode; over?: number; fallback?: string; onBack?: () => void }) {
  const [solid, setSolid] = useState(false)
  useEffect(() => {
    const on = () => setSolid(scrollY > over)
    on()
    addEventListener('scroll', on, { passive: true })
    return () => removeEventListener('scroll', on)
  }, [over])
  const glass = over > 60 ? (solid ? 'icon-btn' : 'icon-btn glass') : 'back-btn'
  return (
    <div className={`nav ${solid ? 'solid' : ''} ${over > 60 ? 'over' : ''}`}>
      <div className="side"><button className={glass} onClick={onBack ?? (() => back(fallback))} aria-label={t('back')}><Icon name="back" />{over <= 60 && <span>{t('back')}</span>}</button></div>
      <div className="title clip" aria-hidden>{title}</div>
      <div className="side">{right}</div>
    </div>
  )
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  const i = Math.max(0, options.findIndex((o) => o.id === value))
  return (
    <div className="seg" role="group" aria-label={label} style={{ '--n': options.length, '--i': i } as CSSProperties}>
      <i aria-hidden />
      {options.map((o) => <button key={o.id} type="button" className="clip" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  )
}

export function Chips<T extends string>({ value, options, onChange, wrap }: { value: T | T[] | null; options: { id: T; label: string; icon?: IconName }[]; onChange: (v: T) => void; wrap?: boolean }) {
  const on = (id: T) => (Array.isArray(value) ? value.includes(id) : value === id)
  return (
    <div className={`chips ${wrap ? 'wrap' : ''}`}>
      {options.map((o) => <button key={o.id} type="button" className="chip" aria-pressed={on(o.id)} onClick={(e) => { if (!wrap) e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); onChange(o.id) }}>{o.icon && <Icon name={o.icon} size={18} />}{o.label}</button>)}
    </div>
  )
}

export function Stepper({ value, min = 0, max = 9, onChange, label, hint }: { value: number; min?: number; max?: number; onChange: (n: number) => void; label: string; hint?: string }) {
  return (
    <div className="cell">
      <div className="grow">{label}{hint && <div className="small">{hint}</div>}</div>
      <div className="stepper">
        <button type="button" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`${label} −1`}><Icon name="minus" size={20} /></button>
        <b className="num" aria-live="polite">{value}</b>
        <button type="button" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`${label} +1`}><Icon name="add" size={20} /></button>
      </div>
    </div>
  )
}

export function Cell({ icon, label, sub, value, onClick, href, chevron = true, bad, children }: { icon?: IconName; label: ReactNode; sub?: ReactNode; value?: ReactNode; onClick?: () => void; href?: string; chevron?: boolean; bad?: boolean; children?: ReactNode }) {
  const body = <>
    {icon && <Icon name={icon} />}
    <span className={value === undefined ? 'grow' : ''}>{label}{sub && <span className="small" style={{ display: 'block' }}>{sub}</span>}</span>
    {value !== undefined && <span className="value clip">{value}</span>}
    {children}
    {chevron && (onClick || href) && <Icon name="right" size={18} className="chev" />}
  </>
  const cls = `cell ${bad ? 'bad' : ''}`
  if (href) return <a className={cls} href={href} target="_blank" rel="noopener noreferrer" onClick={onClick}>{body}</a>
  return onClick ? <button type="button" className={cls} onClick={onClick}>{body}</button> : <div className={cls}>{body}</div>
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

export function Empty({ icon, title, line, children }: { icon: IconName; title: string; line?: string; children?: ReactNode }) {
  return <div className="empty"><Icon name={icon} size={40} /><h3>{title}</h3>{line && <p>{line}</p>}{children}</div>
}
export function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  const offline = error instanceof ApiError && error.code === 'offline'
  return <Empty icon={offline ? 'cloud' : 'warning'} title={offline ? t('offline') : t('failed')} line={errorText(error)}><button className="btn small soft" onClick={retry}>{t('retry')}</button></Empty>
}
export const Bones = ({ n = 4, h = 96 }: { n?: number; h?: number }) => <div className="places" aria-busy>{Array.from({ length: n }, (_, i) => <div key={i} className="sk" style={{ height: h }} />)}</div>

/** Одинаковое поведение загрузки и ошибки на всех экранах. */
export function Load<T>({ q, bones, children }: { q: UseQueryResult<T>; bones?: ReactNode; children: (data: T) => ReactNode }) {
  if (q.data !== undefined) return children(q.data)
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />
  return bones ?? <Bones />
}

const SheetClose = createContext<() => void>(() => {})
export const useSheetClose = () => use(SheetClose)

/** Шторка: тянется вниз пальцем, на широком экране превращается в окно. */
export function Sheet({ title, onClose, children, foot, full }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; full?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const drag = useRef<{ y: number; t: number } | null>(null)
  const closing = useRef(false)
  const done = useRef(onClose)
  done.current = onClose
  const close = useCallback(() => {
    if (closing.current) return
    closing.current = true
    ref.current?.classList.add('closing')
    setTimeout(() => done.current(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : matchMedia('(min-width: 860px)').matches ? 160 : 270)
  }, [])
  useEffect(() => {
    const el = ref.current!
    if (!el.open) el.showModal()
    closing.current = false
    el.classList.remove('closing')
    return () => el.close()
  }, [])
  return (
    <dialog ref={ref} className={`sheet ${full ? 'full' : ''}`} aria-label={title} onCancel={(e) => { e.preventDefault(); close() }} onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="head"
        onPointerDown={(e) => { if ((e.target as Element).closest('button') || innerWidth >= 860) return; drag.current = { y: e.clientY, t: e.timeStamp }; e.currentTarget.setPointerCapture(e.pointerId); ref.current!.classList.add('drag') }}
        onPointerMove={(e) => { if (drag.current) ref.current!.style.setProperty('--y', `${Math.max(0, e.clientY - drag.current.y)}px`) }}
        onPointerUp={(e) => {
          if (!drag.current) return
          const dy = e.clientY - drag.current.y, speed = dy / Math.max(1, e.timeStamp - drag.current.t)
          drag.current = null
          ref.current!.classList.remove('drag')
          if (dy > 130 || (dy > 24 && speed > 0.6)) close()
          else ref.current!.style.removeProperty('--y')
        }}
        onPointerCancel={() => { drag.current = null; ref.current!.classList.remove('drag'); ref.current!.style.removeProperty('--y') }}>
        <span /><h2 className="clip">{title}</h2>
        <button type="button" className="icon-btn" onClick={close} aria-label={t('close')}><Icon name="close" /></button>
      </div>
      <SheetClose value={close}><div className="body">{children}</div>{foot && <div className="foot">{foot}</div>}</SheetClose>
    </dialog>
  )
}
export function CloseButton({ children, onClick, className = 'btn wide', disabled }: { children: ReactNode; onClick?: () => void; className?: string; disabled?: boolean }) {
  const close = useSheetClose()
  return <button type="button" className={className} disabled={disabled} onClick={() => { onClick?.(); close() }}>{children}</button>
}
export function Confirm({ title, text, action, onYes, onClose }: { title: string; text: string; action: string; onYes: () => void | Promise<unknown>; onClose: () => void }) {
  return <Sheet title={title} onClose={onClose} foot={<CloseButton className="btn danger wide" onClick={() => void onYes()}>{action}</CloseButton>}><p style={{ textAlign: 'center', padding: '4px 8px 12px' }}>{text}</p></Sheet>
}

type ToastData = { id: number; text: string; action?: { label: string; run: () => void } }
let push: (t: ToastData) => void = () => {}
export const toast = (text: string, action?: ToastData['action']) => push({ id: Date.now(), text, action })
export const toastError = (e: unknown) => toast(errorText(e))
export function Toaster() {
  const [item, setItem] = useState<ToastData | null>(null)
  push = setItem
  useEffect(() => {
    if (!item) return
    const timer = setTimeout(() => setItem(null), item.action ? 5000 : 3000)
    return () => clearTimeout(timer)
  }, [item])
  return item && <div key={item.id} ref={(el) => { if (el && !el.matches(':popover-open')) el.showPopover() }} popover="manual" className="toast" role="status"><span>{item.text}</span>{item.action && <button onClick={() => { item.action!.run(); setItem(null) }}>{item.action.label}</button>}</div>
}

/** Кнопка с ожиданием: повторное нажатие во время запроса невозможно, ошибка видна сразу. */
export function ActionButton({ run, children, className = 'btn', disabled }: { run: () => Promise<unknown>; children: ReactNode; className?: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false)
  return <button type="button" className={className} disabled={disabled || busy} aria-busy={busy} onClick={async () => { setBusy(true); try { await run() } catch (e) { toastError(e) } finally { setBusy(false) } }}>{children}</button>
}
