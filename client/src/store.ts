import { useSyncExternalStore } from 'react'
import type { Place, Poi, SearchHit, Text } from './api.ts'
import { addDays, todayIso } from './i18n.ts'

/** Черновик поиска общий для билетов, жилья и планировщика: даты и состав вводятся один раз. */
export type Point = { code: string; name: Text; cc: string }
export type Draft = { place: Place | null; from: Point | null; to: Point | null; start: string | null; end: string | null; adults: number; ages: number[]; infants: number; rooms: number; business: boolean; oneWay: boolean }
const empty: Draft = { place: null, from: null, to: null, start: null, end: null, adults: 2, ages: [], infants: 0, rooms: 1, business: false, oneWay: false }

function box<T extends object>(key: string, start: T, fix: (v: T) => T = (v) => v) {
  let value = start
  try { value = fix({ ...start, ...JSON.parse(localStorage.getItem(key) ?? '{}') }) } catch { /* хранилище недоступно */ }
  const listeners = new Set<() => void>()
  const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
  return {
    get: () => value,
    set(patch: Partial<T>) {
      value = { ...value, ...patch }
      try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* хранилище недоступно */ }
      listeners.forEach((l) => l())
    },
    use: () => useSyncExternalStore(subscribe, () => value),
  }
}
export const draft = box('tripuxa.draft', empty, (d) => (d.start && d.start < todayIso() ? { ...d, start: null, end: null } : d))
export const recent = box<{ hits: SearchHit[] }>('tripuxa.recent', { hits: [] })
/** Последние поиски билетов: повторить одним нажатием. */
export type Search = Pick<Draft, 'from' | 'to' | 'start' | 'end' | 'adults' | 'ages' | 'infants' | 'business' | 'oneWay'>
export const searches = box<{ list: Search[] }>('tripuxa.searches', { list: [] }, (v) => ({ list: v.list.filter((s) => s.from && s.to && s.start! >= todayIso()) }))
export const rememberSearch = (s: Search) => searches.set({ list: [s, ...searches.get().list.filter((x) => x.from!.code !== s.from!.code || x.to!.code !== s.to!.code)].slice(0, 4) })
/** Отмеченные места, пока поездка не собрана. */
export const picks = box<{ place: string; items: Poi[] }>('tripuxa.picks', { place: '', items: [] })
const hitKey = (h: SearchHit) => (h.type === 'place' ? h.place.id : h.type === 'country' ? `c:${h.cc}` : h.code)
export const remember = (hit: SearchHit) => recent.set({ hits: [hit, ...recent.get().hits.filter((h) => hitKey(h) !== hitKey(hit))].slice(0, 6) })
export const forgetLocal = () => { draft.set(empty); recent.set({ hits: [] }); searches.set({ list: [] }); picks.set({ place: '', items: [] }) }
export { hitKey }

export const pointOf = (hit: SearchHit): Point | null =>
  hit.type === 'airport' ? { code: hit.code, name: hit.city, cc: '' } : hit.type === 'place' ? placePoint(hit.place) : null
export const placePoint = (p: Place): Point | null => {
  const code = p.iata || p.airport?.code
  return code ? { code, name: p.iata ? p.name : p.airport!.name, cc: p.cc } : null
}
/** Ближайшие разумные даты, если пользователь ещё ничего не выбрал. */
export const defaultDates = () => ({ start: addDays(todayIso(), 21), end: addDays(todayIso(), 26) })
