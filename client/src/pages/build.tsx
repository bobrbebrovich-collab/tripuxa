import { useState } from 'react'
import { placeRef, tripCall, type NewItem, type Place, type Poi, type TripFull } from '../api.ts'
import { addDays, fmtRange, t, tx } from '../i18n.ts'
import { getPrefs } from '../prefs.ts'
import { navigate } from '../router.ts'
import { draft, picks } from '../store.ts'
import { poiItem, PoiThumb, shortName } from '../ui/cards.tsx'
import { Icon } from '../ui/icons.tsx'
import { ActionButton, Cell, Sheet, toast } from '../ui/kit.tsx'
import { DateSheet } from '../ui/pickers.tsx'

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 111

/** Раскладывает выбранное по дням: соседние места в один день, еда рядом с прогулкой дня. */
export function arrange(items: Poi[], days: number, center: { lat: number; lon: number }): NewItem[] {
  const isFood = (p: Poi) => p.kind === 'food' || p.kind === 'cafe' || p.kind === 'bar'
  const rest = items.filter((p) => !isFood(p)), walk: Poi[] = []
  let at: { lat: number; lon: number } = center
  while (rest.length) { const i = rest.reduce((best, p, n) => (km(at, p) < km(at, rest[best]) ? n : best), 0); at = rest[i]; walk.push(...rest.splice(i, 1)) }
  const plan = Array.from({ length: days }, (_, d) => walk.slice(Math.round((walk.length * d) / days), Math.round((walk.length * (d + 1)) / days)))
  const food = items.filter(isFood), room = Math.ceil(food.length / days), meals: Poi[][] = plan.map(() => [])
  for (const p of food) {
    const free = meals.map((_, d) => d).filter((d) => meals[d].length < room)
    const far = (d: number) => Math.min(...(plan[d].length ? plan[d] : [center]).map((x) => km(x, p)))
    meals[free.reduce((a, b) => (far(b) < far(a) ? b : a))].push(p)
  }
  const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  return plan.flatMap((list, day) => {
    const step = Math.max(45, Math.min(120, Math.floor(540 / Math.max(1, list.length)) - (Math.floor(540 / Math.max(1, list.length)) % 15)))
    const stops = list.map((p, i) => ({ p, at: 600 + i * step + (600 + i * step >= 780 && meals[day].length ? 90 : 0) }))
    const eat = meals[day].map((p, i) => ({ p, at: [780, 1140, 1260, 990, 540][i % 5] }))
    return [...stops, ...eat].sort((a, b) => a.at - b.at).map(({ p, at: m }) => ({ ...poiItem(p), day, time: clock(Math.min(m, 1350)) }))
  })
}

/** Сборка поездки из отмеченных мест. */
export function BuildSheet({ place, items, tripId, onRemove, onClose }: { place: Place; items: Poi[]; tripId: string | null; onRemove: (p: Poi) => void; onClose: () => void }) {
  const d = draft.use(), eat = items.filter((p) => p.kind === 'food').length
  const [days, setDays] = useState(() => Math.max(1, Math.min(14, Math.max(Math.ceil((items.length - eat) / 4), Math.ceil(eat / 2)))))
  const [dates, setDates] = useState(false)
  const run = async () => {
    const trip: TripFull = tripId
      ? await tripCall('POST', `/trips/${tripId}/items`, { items: items.map((p) => ({ ...poiItem(p), day: null })) })
      : await tripCall('POST', '/trips', { title: tx(place.name), place: placeRef(place), start_date: d.start, end_date: d.start && addDays(d.start, days - 1), travelers: Math.max(1, d.adults + d.ages.length), budget: null, currency: getPrefs().currency, items: arrange(items, days, place) })
    picks.set({ place: '', items: [] })
    navigate(`/trips/${trip.id}${tripId ? '?day=ideas' : ''}`)
    toast(t(tripId ? 'added' : 'tripReady'))
  }
  return (
    <Sheet title={tx(place.name)} onClose={onClose} foot={<ActionButton className="btn wide" disabled={!items.length} run={run}>{t(tripId ? 'add' : 'assemble')}</ActionButton>}>
      {!tripId && <div className="big-days">
        <button type="button" className="icon-btn fill" disabled={days <= 1} onClick={() => setDays(days - 1)} aria-label={`${t('howLong')} −1`}><Icon name="minus" /></button>
        <div aria-live="polite"><b className="num">{days}</b><span>{t('days', { n: days }).replace(/^\d+\s*/, '')}</span></div>
        <button type="button" className="icon-btn fill" disabled={days >= 14} onClick={() => setDays(days + 1)} aria-label={`${t('howLong')} +1`}><Icon name="add" /></button>
      </div>}
      <div className="stack">
        {!tripId && <div className="group"><Cell icon="calendar" label={d.start ? fmtRange(d.start, addDays(d.start, days - 1)) : t('chooseDates')} onClick={() => setDates(true)} /></div>}
        <div className="group">{items.map((p) => <div key={p.id} className="cell"><PoiThumb poi={p} small /><span className="grow clip">{shortName(p.name)}</span><button className="icon-btn" style={{ margin: '-6px -10px' }} onClick={() => { onRemove(p); if (items.length === 1) onClose() }} aria-label={`${t('remove')}: ${p.name}`}><Icon name="close" size={20} /></button></div>)}</div>
      </div>
      {dates && <DateSheet start={d.start} end={d.start && addDays(d.start, days - 1)} onPick={(start, end) => { draft.set({ start, end }); if (end) setDays(Math.max(1, Math.min(14, Math.round((+new Date(end) - +new Date(start)) / 864e5) + 1))) }} onClose={() => setDates(false)} />}
    </Sheet>
  )
}
