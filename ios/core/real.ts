/**
 * Данные приложения без сервера. Места, отели, станции и прокат настоящие: база проекта (Overture, OpenStreetMap, Wikidata).
 * Цены: билеты на самолёт из ветки prices, всё остальное пока примеры с признаком demo (см. fares.ts).
 */
import raw from '../../client/preview/data.json'
import { FX, all, dests, placeOf, send as fake } from '../../client/preview/transport.ts'
import { stayLinks, carLinks } from '../../server/providers/links.ts'
import { autoPlan } from '../../server/planner.ts'
import { prefs } from './prefs.ts'
import { countryOf, fromWiki, popular, search, type Town } from './world.ts'
import { cardOf, stayShops } from './shops.ts'
import { calendar, cityOf, km, offers, stayPrice, type Ask } from './fares.ts'

type Row = { id: string; name: string; names?: { ru?: string; en?: string }; sort: string; lat: number; lon: number; km: number; address?: string; photo?: string; photoPage?: string; website?: string; phone?: string; cuisine?: string[]; wd?: string; fame: number; amenities?: string[]; stars?: number; hours?: string }
type City = Record<'sights' | 'nature' | 'food' | 'cafe' | 'bar' | 'shopping' | 'hotels' | 'rental' | 'stations', Row[]>
const cache = new Map<string, City | null>()
function city(id: string): City | null {
  if (!cache.has(id)) { const t = (globalThis as any).nativeFile?.(id); cache.set(id, t ? JSON.parse(t) : null) }
  return cache.get(id)!
}
/** Места города вне базы приложения: приходят из сети и дополняют друг друга. */
export const setPlaces = (id: string, json: string) => { const old = city(id) ?? ({} as City); cache.set(id, { ...old, ...JSON.parse(json) }) }
/** Википедия дополняет список: то, что уже есть в базе, не повторяется. */
export const setWiki = (id: string, lat: number, lon: number, json: string) => {
  const old = city(id), more = fromWiki(json, { lat, lon }, km), known = [...(old?.sights ?? []), ...(old?.nature ?? [])]
  const fresh = (list: any[]) => list.filter((x) => !known.some((k) => k.id === x.id || km(k, x) < 0.08))
  setPlaces(id, JSON.stringify({ sights: [...(old?.sights ?? []), ...fresh(more.sights)], nature: [...(old?.nature ?? []), ...fresh(more.nature)] }))
}
const poi = (r: Row, kind: string) => ({ ...r, names: undefined, name: r.names?.[prefs.lang] || r.names?.en || r.name, nameLocal: r.name, kind, address: r.address ?? '', amenities: r.amenities ?? [] })
const list = (id: string, kind: keyof City) => (city(id)?.[kind] ?? []).map((r) => poi(r, kind))
const pax = (q: URLSearchParams) => Number(q.get('adults') ?? 1) || 1
/** Партнёры понимают название города по-английски. */
const cityName = (id: string) => placeOf(id)?.name.en ?? id

function handle(method: string, path: string, body: any): unknown {
  const [p, qs = ''] = path.split('?'), q = new URLSearchParams(qs), [a, id] = p.split('/').filter(Boolean)
  if (a === 'search') return { hits: search(q.get('q') ?? '', all as unknown as Town[]) }
  if (a === 'destinations') return { destinations: [...dests, ...popular(all as unknown as Town[])] }
  if (a === 'places' && id && !p.endsWith('/weather')) { const place = placeOf(decodeURIComponent(id)), d = dests.find((x) => x.place.id === place.id); return { place, country: countryOf(place.cc), line: d?.line, highlights: d?.highlights ?? [] } }
  if (a === 'pois') return { items: list(q.get('place')!, q.get('kind') as keyof City), at: '2026-12-16', source: 'tripuxa' }
  if (a === 'stays') {
    const s = { checkin: q.get('checkin')!, checkout: q.get('checkout')!, adults: pax(q), children: [], rooms: 1 }, place = q.get('place')!, card = cardOf(q.get('card')), where = { id: place, cc: placeOf(place)?.cc ?? '', name: cityName(place) }, nights = Math.max(1, Math.round((Date.parse(s.checkout) - Date.parse(s.checkin)) / 864e5))
    return { configured: true, demo: true, source: 'osm', links: stayShops(stayLinks(cityName(place), s, prefs.lang), where, card), stays: list(place, 'hotels').map((h) => ({ ...h, type: h.sort, total: stayPrice(place, h, nights, s.adults), demo: true, currency: prefs.currency, links: stayShops(stayLinks(`${h.nameLocal}, ${cityName(place)}`, s, prefs.lang, true), where, card) })) }
  }
  if (a === 'flights') {
    if (id === 'cheapest') return { directions: [] }
    const ask: Ask = { from: q.get('from') ?? '', to: q.get('to') ?? '', a: cityOf(q.get('a')!, q, 'a'), b: cityOf(q.get('b')!, q, 'b'), depart: q.get('depart')!, ret: q.get('ret') ?? undefined, adults: pax(q), ride: (q.get('ride') ?? 'plane') as Ask['ride'], card: cardOf(q.get('card')) }
    return id === 'calendar' ? calendar(ask, q.get('start')!, Number(q.get('count') ?? 14)) : offers(ask)
  }
  if (a === 'transport' && id === 'local') return { lines: [], stations: list(q.get('place')!, 'stations'), offices: list(q.get('place')!, 'rental') }
  if (a === 'transport' && id === 'cars') return { links: carLinks(cityName(q.get('place')!), q.get('from')!, q.get('to')!, prefs.lang), offices: list(q.get('place')!, 'rental') }
  if (a === 'plan' && method === 'POST') {
    const place = placeOf(body.place), sights = list(body.place, 'sights'), nature = list(body.place, 'nature'), need = body.days * (body.pace + 2)
    // Сначала места с фотографией: про них точно известно, что это достопримечательность
    const good = [...sights, ...(sights.length < need ? nature : [])].sort((x, y) => Number(!!y.photo) - Number(!!x.photo) || y.fame - x.fame)
    const days = autoPlan({ sights: good, food: list(body.place, 'food') } as any, { days: body.days, pace: body.pace, lang: prefs.lang, place } as any)
    const tier = dests.find((d) => d.place.id === body.place)?.tier ?? 2, usd = (raw.daily as unknown as Record<string, number[]>)[tier][body.level], v = usd * (FX[prefs.currency] ?? 1), step = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1)
    const perDay = Math.round(v / step) * step, total = perDay * body.days * body.travelers
    return { limited: false, plan: { engine: 'auto', summary: '', days, estimate: { currency: prefs.currency, perDay, total, parts: [['stay', 0.45], ['food', 0.3], ['local', 0.25]].map(([key, s]) => ({ key, amount: Math.round(total * (s as number)) })) } } }
  }
  return undefined
}
export async function send(method: string, path: string, body?: unknown) {
  // В старых версиях была поездка-пример с выдуманными ценами
  if (method === 'GET' && path === '/trips' && ((await fake('GET', path)).data as any)?.trips?.some((t: any) => t.id === 'demo')) await fake('DELETE', '/trips/demo')
  const data = handle(method, path, body)
  return data === undefined ? fake(method, path, body) : { status: 200, data }
}
/** Настоящие курсы приходят из приложения и заменяют примерные. */
export const setRates = (json: string) => { const r = JSON.parse(json); if (r?.USD) Object.assign(FX, r) }
