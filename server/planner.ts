import type { Tag } from './data/destinations.ts'
import { DAILY_USD, tierOf } from './data/destinations.ts'
import { distanceKm, type Lang, type Place } from './geo.ts'
import { rates } from './providers/misc.ts'
import { searchPois } from './providers/places.ts'
import type { Poi } from './providers/osm.ts'
import type { Cache } from './upstream.ts'

export type PlanItem = { kind: 'sight' | 'food'; title: string; day: number; time: string; note: string; lat: number; lon: number; address: string; url: string; photo: string; ref: string }
export type PlanDay = { title: string; items: PlanItem[] }
export type Estimate = { currency: string; total: number; parts: { key: 'stay' | 'food' | 'local'; amount: number }[]; perDay: number }
export type Plan = { engine: 'ai' | 'auto'; days: PlanDay[]; estimate: Estimate; summary: string }
export type PlanRequest = { place: Place; days: number; travelers: number; interests: Tag[]; pace: number; level: number; currency: string; lang: Lang; budget?: number; wishes?: string }

const SPLIT = { stay: 0.45, food: 0.3, local: 0.25 }

/** Ориентир по уровню цен страны, без перелёта. Это не цены поставщиков, и в интерфейсе это подписано. */
export async function estimate(cache: Cache, r: Pick<PlanRequest, 'place' | 'days' | 'travelers' | 'level' | 'currency'>): Promise<Estimate> {
  const usd = DAILY_USD[tierOf(r.place.cc)][r.level as 0 | 1 | 2]
  const fx = await rates(cache).catch(() => null)
  const rate = fx?.[r.currency]
  const currency = rate ? r.currency : 'USD'
  const round = (n: number) => { const step = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1); return Math.round(n / step) * step }
  const perDay = round(usd * (rate ?? 1))
  const total = perDay * r.days * r.travelers
  return { currency, perDay, total, parts: (Object.keys(SPLIT) as (keyof typeof SPLIT)[]).map((key) => ({ key, amount: Math.round(total * SPLIT[key]) })) }
}

export type Candidates = { sights: Poi[]; food: Poi[] }
export async function candidates(cache: Cache, place: Place, lang: Lang, interests: Tag[]): Promise<Candidates> {
  const wantsNature = interests.some((t) => t === 'nature' || t === 'sea' || t === 'active')
  const [sights, nature, shops, food] = await Promise.all([
    searchPois(cache, 'sights', place, lang),
    wantsNature ? searchPois(cache, 'nature', place, lang).catch(() => null) : null,
    interests.includes('shopping') ? searchPois(cache, 'shopping', place, lang).catch(() => null) : null,
    searchPois(cache, 'food', place, lang).catch(() => null),
  ])
  const seen = new Set<string>()
  const unique = (p: Poi) => { const k = p.wd ?? p.name; return !seen.has(k) && !!seen.add(k) }
  const list = [...sights.items.slice(0, 60), ...(nature?.items.slice(0, 25) ?? []), ...(shops?.items.slice(0, 8) ?? [])].filter(unique)
  const wants = (p: Poi) =>
    (p.kind === 'nature' && wantsNature ? 60 : 0) + (p.kind === 'shopping' ? 80 : 0) + (interests.includes('culture') && /museum|gallery|castle|palace/.test(p.sort) ? 40 : 0)
  return { sights: list.sort((a, b) => b.fame + wants(b) - (a.fame + wants(a))), food: food?.items ?? [] }
}

export const toItem = (p: Poi, day: number, time: string, note = ''): PlanItem => ({
  kind: p.kind === 'food' || p.kind === 'cafe' || p.kind === 'bar' ? 'food' : 'sight', title: p.name, day, time, note,
  lat: p.lat, lon: p.lon, address: p.address, url: p.website ?? '', photo: p.photo ?? '', ref: p.wd ?? p.id,
})

/** Обход точек: ближайший сосед, затем улучшение 2-opt. */
function shortestPath<T extends { lat: number; lon: number }>(points: T[], start: { lat: number; lon: number }): T[] {
  const rest = [...points], path: T[] = []
  let here = start
  while (rest.length) {
    let best = 0
    for (let i = 1; i < rest.length; i++) if (distanceKm(here, rest[i]) < distanceKm(here, rest[best])) best = i
    here = rest[best]
    path.push(...rest.splice(best, 1))
  }
  for (let improved = true, round = 0; improved && round < 20; round++) {
    improved = false
    for (let i = 0; i < path.length - 2; i++) {
      for (let j = i + 2; j < path.length; j++) {
        const after = path[j + 1]
        const before = distanceKm(path[i], path[i + 1]) + (after ? distanceKm(path[j], after) : 0)
        const swapped = distanceKm(path[i], path[j]) + (after ? distanceKm(path[i + 1], after) : 0)
        if (swapped < before - 0.01) { path.splice(i + 1, j - i, ...path.slice(i + 1, j + 1).reverse()); improved = true }
      }
    }
  }
  return path
}

const SLOTS: Record<number, string[]> = { 1: ['11:00'], 2: ['10:00', '15:00'], 3: ['10:00', '12:00', '15:30'], 4: ['09:30', '11:30', '14:30', '17:00'] }
export const paceCount = (pace: number) => pace + 2

/** Маршрут без ИИ: самые известные места, сгруппированные так, чтобы за день не ездить через весь город. */
export function autoPlan(c: Candidates, r: Pick<PlanRequest, 'days' | 'pace' | 'lang' | 'place'>): PlanDay[] {
  const perDay = paceCount(r.pace)
  const path = shortestPath(c.sights.slice(0, perDay * r.days), r.place)
  const count = Math.min(r.days, Math.max(1, Math.ceil(path.length / Math.max(1, Math.min(perDay, Math.ceil(path.length / r.days))))))
  const usedFood = new Set<string>()
  return Array.from({ length: r.days }, (_, day) => {
    const from = Math.round((day * path.length) / count), to = Math.round(((day + 1) * path.length) / count)
    const stops = day < count ? path.slice(from, to) : []
    const times = SLOTS[Math.min(4, Math.max(1, stops.length))]
    const items = stops.map((p, i) => toItem(p, day, times[Math.min(i, times.length - 1)]))
    if (stops.length) {
      const mid = stops[Math.floor((stops.length - 1) / 2)]
      const lunch = c.food.filter((f) => !usedFood.has(f.id)).map((f) => ({ f, s: distanceKm(f, mid) - (f.rating ?? 0) / 20 - f.fame / 400 })).filter((x) => distanceKm(x.f, mid) < 1.5).sort((a, b) => a.s - b.s)[0]?.f
      if (lunch) {
        usedFood.add(lunch.id)
        items.splice(Math.ceil(items.length / 2), 0, toItem(lunch, day, '13:30'))
      }
    }
    items.sort((a, b) => a.time.localeCompare(b.time))
    return { title: '', items }
  })
}
