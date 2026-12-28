import { readFileSync } from 'node:fs'
import { destinations, type Destination, type Text } from './data/destinations.ts'

type CityRow = [number, string, string, string, number, number, number, string, string, string]
type AirportRow = [string, string, string, number, number, number, number]
const raw = JSON.parse(readFileSync(new URL('./data/geo.json', import.meta.url), 'utf8')) as { cities: CityRow[]; airports: AirportRow[] }

export type Lang = 'ru' | 'en'
export type Place = {
  /** id города из базы либо slug направления */
  id: string
  name: Text
  cc: string
  lat: number
  lon: number
  /** Код города или аэропорта для поиска билетов */
  iata: string
  /** Если у места нет своего аэропорта — город ближайшего */
  airport?: { code: string; name: Text; km: number }
  tz: string
  wd: string
  pop: number
  slug?: string
  photo?: string
}
export type Airport = { iata: string; name: string; cc: string; lat: number; lon: number; cityId: number; rank: number }

export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const regions = { ru: new Intl.DisplayNames('ru', { type: 'region' }), en: new Intl.DisplayNames('en', { type: 'region' }) }
export const countryName = (cc: string): Text => ({ ru: regions.ru.of(cc) ?? cc, en: regions.en.of(cc) ?? cc })

const cityById = new Map(raw.cities.map((c) => [c[0], c]))
const airports: Airport[] = raw.airports.map(([iata, name, cc, lat, lon, cityId, rank]) => ({ iata, name, cc, lat, lon, cityId, rank }))
const airportByCode = new Map(airports.map((a) => [a.iata, a]))
const cityByIata = new Map<string, CityRow>()
for (const c of raw.cities) if (c[7] && !cityByIata.has(c[7])) cityByIata.set(c[7], c)
const bySlug = new Map(destinations.map((d) => [d.slug, d]))
const slugByCity = new Map(destinations.filter((d) => d.cityId && !d.name).map((d) => [d.cityId, d]))

const cityName = (c: CityRow): Text => ({ ru: c[2] || c[1], en: c[1] })

function nearestAirport(p: { lat: number; lon: number }): Place['airport'] {
  let best: Airport | undefined, score = Infinity
  for (const a of airports) {
    if (Math.abs(a.lat - p.lat) > 4 || a.rank < 2) continue
    const s = distanceKm(a, p) * (a.rank === 3 ? 1 : 1.8)
    if (s < score) { best = a; score = s }
  }
  if (!best) return undefined
  const city = cityById.get(best.cityId)
  return { code: city?.[7] || best.iata, name: city ? cityName(city) : { ru: best.name, en: best.name }, km: Math.round(distanceKm(best, p)) }
}

/** В GeoNames точка этих городов стоит далеко от мест, куда едут туристы. */
const CENTER: Record<string, [number, number]> = { rome: [41.8986, 12.4769], dubai: [25.2048, 55.2708] }
function fromCity(c: CityRow, withAirport = true): Place {
  const d = slugByCity.get(c[0])
  const [lat, lon] = CENTER[d?.slug ?? ''] ?? [c[4], c[5]]
  return {
    id: d?.slug ?? String(c[0]), name: cityName(c), cc: c[3], lat, lon, pop: c[6], iata: c[7], tz: c[8], wd: c[9],
    slug: d?.slug, photo: d?.photo, airport: withAirport && !c[7] ? nearestAirport({ lat: c[4], lon: c[5] }) : undefined,
  }
}

const CURATED_META: Record<string, { cc: string; tz: string; wd: string }> = {
  braies: { cc: 'IT', tz: 'Europe/Rome', wd: '' },
  'cinque-terre': { cc: 'IT', tz: 'Europe/Rome', wd: '' },
  'melchsee-frutt': { cc: 'CH', tz: 'Europe/Zurich', wd: '' },
  bali: { cc: 'ID', tz: 'Asia/Makassar', wd: 'Q4648' },
}

function fromDestination(d: Destination): Place {
  const c = cityById.get(d.cityId)
  if (c && !d.name) return fromCity(c)
  const meta = CURATED_META[d.slug]
  const [lat, lon] = d.at ?? [c![4], c![5]]
  return { id: d.slug, name: d.name!, ...meta, lat, lon, pop: 0, iata: '', airport: nearestAirport({ lat, lon }), slug: d.slug, photo: d.photo }
}

export const curated = destinations.map((d) => ({ destination: d, place: fromDestination(d) }))
export const destinationOf = (id: string) => bySlug.get(id)

export function getPlace(id: string): Place | undefined {
  const d = bySlug.get(id)
  if (d) return fromDestination(d)
  const c = cityById.get(Number(id))
  return c && fromCity(c)
}

export function placeByIata(code: string): Place | undefined {
  const c = cityByIata.get(code) ?? cityById.get(airportByCode.get(code)?.cityId ?? 0)
  return c && fromCity(c, false)
}

/** Название для кода города или аэропорта. */
export function codeName(code: string): Text {
  const city = cityByIata.get(code)
  if (city) return cityName(city)
  const a = airportByCode.get(code)
  const c = a && cityById.get(a.cityId)
  return c ? cityName(c) : { ru: a?.name ?? code, en: a?.name ?? code }
}

type Entry = { keys: string[]; weight: number; make: () => SearchHit }
export type SearchHit =
  | { type: 'place'; place: Place; country: Text }
  | { type: 'country'; cc: string; name: Text }
  | { type: 'airport'; code: string; title: string; city: Text; country: Text }

const index: Entry[] = []
for (const c of raw.cities) {
  if (slugByCity.has(c[0])) continue
  index.push({ keys: [normalize(c[1]), normalize(c[2])].filter(Boolean), weight: Math.log10(c[6] + 10) + (c[7] ? 1.2 : 0), make: () => ({ type: 'place', place: fromCity(c), country: countryName(c[3]) }) })
}
for (const { destination, place } of curated) {
  index.push({ keys: [normalize(place.name.ru), normalize(place.name.en)], weight: 9, make: () => ({ type: 'place', place: getPlace(destination.slug)!, country: countryName(place.cc) }) })
}
const countryCodes = [...new Set(raw.cities.map((c) => c[3]))]
for (const cc of countryCodes) {
  const name = countryName(cc)
  index.push({ keys: [normalize(name.ru), normalize(name.en)], weight: 9.5, make: () => ({ type: 'country', cc, name }) })
}
const airportIndex: Entry[] = airports.map((a) => ({
  keys: [a.iata.toLowerCase(), normalize(a.name)], weight: a.rank,
  make: () => ({ type: 'airport', code: a.iata, title: a.name, city: codeName(a.iata), country: countryName(a.cc) }),
}))

const LAYOUT_EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.", LAYOUT_RU = 'йцукенгшщзхъфывапролджэячсмитьбю'
const swapLayout = (s: string) => [...s].map((ch) => { const i = LAYOUT_EN.indexOf(ch); return i < 0 ? ch : LAYOUT_RU[i] }).join('')

function scan(list: Entry[], q: string, limit: number): Entry[] {
  const found: { e: Entry; s: number }[] = []
  for (const e of list) {
    let s = 0
    for (const k of e.keys) {
      if (k === q) s = Math.max(s, 75)
      else if (k.startsWith(q)) s = Math.max(s, 60)
      else if (q.length > 2 && k.includes(` ${q}`)) s = Math.max(s, 30)
    }
    if (s) found.push({ e, s: s + e.weight * 6 })
  }
  return found.sort((a, b) => b.s - a.s).slice(0, limit).map((f) => f.e)
}

export function searchPlaces(query: string, options: { airports?: boolean; countries?: boolean; limit?: number } = {}): SearchHit[] {
  const { limit = 12 } = options
  const run = (text: string): SearchHit[] => {
    const q = normalize(text)
    if (!q) return []
    let hits = scan(index, q, limit * 2).map((e) => e.make())
    if (options.countries === false) hits = hits.filter((x) => x.type !== 'country')
    if (options.airports) {
      const codes = /^[a-z]{3}$/.test(q) ? scan(airportIndex, q, 3) : q.length > 3 ? scan(airportIndex, q, 4) : []
      const cityHit = placeByIata(q.toUpperCase())
      const cityRow: SearchHit[] = /^[a-z]{3}$/.test(q) && cityHit ? [{ type: 'place', place: cityHit, country: countryName(cityHit.cc) }] : []
      const codeRows = codes.map((e) => e.make())
      hits = cityHit?.iata === q.toUpperCase() ? [...cityRow, ...codeRows, ...hits] : [...codeRows, ...cityRow, ...hits]
      // Рядом с крупным городом показываем его аэропорты по отдельности.
      const first = hits.find((x) => x.type === 'place')
      if (first?.type === 'place') {
        const own = airports.filter((a) => a.cityId && String(cityById.get(a.cityId)?.[7]) === first.place.iata && a.rank > 1)
        if (own.length > 1) {
          const extra: SearchHit[] = own.map((a) => ({ type: 'airport', code: a.iata, title: a.name, city: codeName(a.iata), country: countryName(a.cc) }))
          hits.splice(hits.indexOf(first) + 1, 0, ...extra)
        }
      }
    }
    const seen = new Set<string>()
    return hits.filter((x) => {
      const key = x.type === 'place' ? `p${x.place.id}` : x.type === 'country' ? `c${x.cc}` : `a${x.code}`
      return !seen.has(key) && seen.add(key)
    }).slice(0, limit)
  }
  const hits = run(query)
  return hits.length || !/^[a-z[\];',. ]+$/i.test(query) ? hits : run(swapLayout(query.toLowerCase()))
}

export function countryPlaces(cc: string, limit = 24): Place[] {
  const own = curated.filter((c) => c.place.cc === cc).map((c) => c.place)
  const rest = raw.cities.filter((c) => c[3] === cc && !slugByCity.has(c[0])).slice(0, limit - own.length).map((c) => fromCity(c, false))
  return [...own, ...rest]
}
