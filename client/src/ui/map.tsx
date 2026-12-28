import { useEffect, useRef, useState } from 'react'
import { useConfig } from '../api.ts'
import { t } from '../i18n.ts'
import { isDark, usePrefs } from '../prefs.ts'
import { Icon } from './icons.tsx'

export type Pin = { id: string; lat: number; lon: number; label?: string }
type Lib = typeof import('./maplibre.ts')

/** Карта загружается отдельно и только там, где её открыли. */
export default function MapView({ pins, active, onPin, line, height = 280 }: { pins: Pin[]; active?: string | null; onPin?: (id: string) => void; line?: [number, number][]; height?: number | string }) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<import('maplibre-gl').Map | null>(null)
  const lib = useRef<Lib | null>(null)
  const marks = useRef<import('maplibre-gl').Marker[]>([])
  const pick = useRef(onPin)
  pick.current = onPin
  const styles = useConfig()?.map
  const theme = usePrefs().theme
  const dark = isDark()
  const [ready, setReady] = useState(0)
  const [bad, setBad] = useState(false)

  // Библиотека карты тяжёлая: ждём, пока блок покажется на экране и закончится переход между страницами.
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    let timer = 0
    const o = new IntersectionObserver(([e]) => { clearTimeout(timer); if (e.isIntersecting) timer = window.setTimeout(() => { setSeen(true); o.disconnect() }, 350) }, { rootMargin: '80px' })
    o.observe(el.current!)
    return () => { clearTimeout(timer); o.disconnect() }
  }, [])
  useEffect(() => {
    if (!styles || !seen) return
    let stop = false
    import('./maplibre.ts').then((m) => {
      if (stop || !el.current) return
      lib.current = m
      map.current = m.create(el.current, dark ? styles.dark : styles.light, dark, () => setReady((n) => n + 1))
    }).catch(() => setBad(true))
    return () => { stop = true; marks.current = []; map.current?.remove(); map.current = null }
  }, [styles, seen, theme, dark])

  const shape = pins.map((p) => `${p.id}${p.lat}${p.lon}`).join() + (line?.length ?? 0)
  useEffect(() => {
    if (!ready || !map.current || !lib.current) return
    marks.current.forEach((m) => m.remove())
    marks.current = lib.current.place(map.current, pins, line ?? null, (id) => pick.current?.(id))
  }, [ready, shape])
  useEffect(() => { marks.current.forEach((m, i) => m.getElement().classList.toggle('on', pins[i]?.id === active)) }, [active, ready, shape])

  return <div className="map" style={{ height }}><div ref={el} style={{ position: 'absolute', inset: 0 }} />{bad && <div className="empty"><Icon name="map" size={36} /><h3>{t('mapOff')}</h3></div>}</div>
}
