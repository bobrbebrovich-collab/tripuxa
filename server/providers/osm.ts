import { existsSync, readFileSync } from 'node:fs'
import { config } from '../config.ts'
import { distanceKm, type Lang } from '../geo.ts'
import { DAY, HOUR, getJson, request, type Cache } from '../upstream.ts'
import { AppError } from '../errors.ts'

/** OpenStreetMap через Overpass: реальные места, адреса, часы работы. Лицензия ODbL, нужна подпись © OpenStreetMap. */
type Element = { type: 'node' | 'way' | 'relation'; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }
type Point = { lat: number; lon: number }

export type PlaceKind = 'sights' | 'nature' | 'food' | 'cafe' | 'bar' | 'shopping' | 'hotels' | 'rental' | 'stations'
export type Poi = {
  id: string
  name: string
  nameLocal?: string
  kind: PlaceKind
  /** Подтип: museum, viewpoint, cuisine… */
  sort: string
  lat: number
  lon: number
  km: number
  address: string
  hours?: string
  phone?: string
  website?: string
  cuisine?: string[]
  stars?: number
  amenities: string[]
  wd?: string
  photo?: string
  photoPage?: string
  fame: number
  rating?: number
  ratingSource?: string
  priceLevel?: number
}

const FILTERS: Record<PlaceKind, { radius: number; limit: number; q: string[] }> = {
  sights: { radius: 7000, limit: 260, q: ['nwr[tourism~"^(attraction|museum|gallery|viewpoint|zoo|theme_park|aquarium)$"][wikidata][name]', 'nwr[historic~"^(castle|monument|palace|fort|archaeological_site|ruins|city_gate|church|mosque|temple)$"][wikidata][name]'] },
  nature: { radius: 15000, limit: 160, q: ['nwr[natural~"^(beach|peak|waterfall|cave_entrance|bay)$"][name]', 'nwr[leisure~"^(park|nature_reserve|garden)$"][wikidata][name]', 'node[tourism=viewpoint][name]'] },
  food: { radius: 2500, limit: 220, q: ['nwr[amenity=restaurant][name][opening_hours]', 'nwr[amenity=restaurant][name][website]'] },
  cafe: { radius: 2500, limit: 160, q: ['nwr[amenity=cafe][name][opening_hours]'] },
  bar: { radius: 2500, limit: 140, q: ['nwr[amenity~"^(bar|pub|nightclub)$"][name]'] },
  shopping: { radius: 6000, limit: 120, q: ['nwr[shop~"^(mall|department_store)$"][name]', 'nwr[amenity=marketplace][name]'] },
  hotels: { radius: 6000, limit: 300, q: ['nwr[tourism~"^(hotel|hostel|guest_house|apartment|motel|chalet)$"][name]'] },
  rental: { radius: 25000, limit: 60, q: ['nwr[amenity=car_rental][name]'] },
  stations: { radius: 12000, limit: 80, q: ['nwr[railway=station][name][station!=subway]', 'nwr[amenity=bus_station][name]', 'nwr[amenity=ferry_terminal][name]'] },
}

let busy = 0, preferred = 0
const queue: (() => void)[] = []
/** Публичные серверы Overpass общие и часто заняты: не больше двух запросов сразу, начинаем с того, который ответил последним. */
async function overpass(query: string): Promise<Element[]> {
  if (busy >= 2) await new Promise<void>((ok) => queue.push(ok))
  else busy++
  try {
    let last: unknown
    const { overpassUrls: urls } = config
    for (let n = 0; n < urls.length * 2; n++) {
      const i = (preferred + n) % urls.length
      if (n && n % urls.length === 0) await new Promise((ok) => setTimeout(ok, config.upstreamOverride ? 0 : 2500))
      try {
        const res = await request(urls[i], {
          method: 'POST', timeout: 25_000,
          headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(query)}`,
        })
        const data = (await res.json()) as { elements?: Element[]; remark?: string }
        if (!data.elements || (data.remark?.includes('error') && !data.elements.length)) throw new AppError('upstream', `overpass: ${data.remark ?? 'пустой ответ'}`)
        preferred = i
        return data.elements
      } catch (e) {
        last = e
      }
    }
    throw last instanceof AppError ? last : new AppError('upstream', 'overpass недоступен')
  } finally {
    const next = queue.shift()
    if (next) next()
    else busy--
  }
}

const safeUrl = (raw?: string) => {
  if (!raw) return undefined
  try {
    const u = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : undefined
  } catch {
    return undefined
  }
}

const AMENITIES: [string, (t: Record<string, string>) => boolean][] = [
  ['wifi', (t) => /^(wlan|yes|wifi)$/.test(t.internet_access ?? '')],
  ['pool', (t) => !!t.swimming_pool && t.swimming_pool !== 'no'],
  ['parking', (t) => !!(t.parking ?? t['parking:fee']) && t.parking !== 'no'],
  ['breakfast', (t) => t.breakfast === 'yes' || t['breakfast'] === 'included'],
  ['ac', (t) => t.air_conditioning === 'yes'],
  ['wheelchair', (t) => t.wheelchair === 'yes'],
  ['terrace', (t) => t.outdoor_seating === 'yes'],
  ['vegetarian', (t) => /^(yes|only)$/.test(t['diet:vegetarian'] ?? '') || /^(yes|only)$/.test(t['diet:vegan'] ?? '')],
  ['takeaway', (t) => t.takeaway === 'yes'],
]

function toPoi(e: Element, kind: PlaceKind, center: Point): (Poi & { names: Record<string, string> }) | null {
  const t = e.tags ?? {}
  const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon
  if (lat === undefined || lon === undefined || !t.name) return null
  const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', ')
  return {
    id: `osm:${e.type[0]}${e.id}`, name: t.name, kind,
    sort: t.tourism && t.tourism !== 'attraction' ? t.tourism : t.historic ?? t.natural ?? t.leisure ?? t.railway ?? t.amenity ?? t.shop ?? t.tourism ?? '',
    lat, lon, km: +distanceKm(center, { lat, lon }).toFixed(2),
    address: t['addr:full'] ?? street, hours: t.opening_hours, phone: t.phone ?? t['contact:phone'], website: safeUrl(t.website ?? t['contact:website']),
    cuisine: t.cuisine?.split(/[;,]/).map((s) => s.trim()).filter(Boolean).slice(0, 3), stars: Number.parseInt(t.stars ?? '') || undefined,
    amenities: AMENITIES.filter(([, test]) => test(t)).map(([n]) => n), wd: /^Q\d+$/.test(t.wikidata ?? '') ? t.wikidata : undefined,
    fame: Object.keys(t).length, names: { ru: t['name:ru'] ?? '', en: t['name:en'] ?? t.int_name ?? '' },
  }
}

type WikiEntity = { claims?: { P18?: { mainsnak: { datavalue?: { value: string } } }[] }; labels?: Record<string, { value: string }>; sitelinks?: Record<string, { title: string }> }

type Raw = Poi & { names: Record<string, string> }
const wikiEntities = async (ids: string[]) =>
  (await getJson<{ entities?: Record<string, WikiEntity> }>(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims|labels|sitelinks&languages=ru|en&ids=${ids.join('|')}`, { timeout: 15_000 })).entities ?? {}
/** Фото, русские названия и известность места (число языковых разделов Википедии). */
function applyWiki(list: Raw[], entities: Record<string, WikiEntity>) {
  for (const p of list) {
    const e = p.wd ? entities[p.wd] : undefined
    if (!e) continue
    const file = e.claims?.P18?.[0]?.mainsnak.datavalue?.value
    if (file) {
      const name = encodeURIComponent(file.replaceAll(' ', '_'))
      p.photo = `https://commons.wikimedia.org/wiki/Special:FilePath/${name}?width=640`
      p.photoPage = `https://commons.wikimedia.org/wiki/File:${name}`
    }
    p.names.ru ||= e.labels?.ru?.value ?? ''
    p.names.en ||= e.labels?.en?.value ?? ''
    p.fame = 100 + Object.keys(e.sitelinks ?? {}).length
  }
}
async function enrich(list: Raw[]): Promise<boolean> {
  const ids = [...new Set(list.map((p) => p.wd).filter((x): x is string => !!x))].slice(0, 200)
  const parts = await Promise.allSettled(Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => wikiEntities(ids.slice(i * 50, i * 50 + 50))))
  applyWiki(list, Object.assign({}, ...parts.map((p) => (p.status === 'fulfilled' ? p.value : {}))))
  return parts.every((p) => p.status === 'fulfilled')
}

const selector = (kind: PlaceKind, { lat, lon }: Point) => `(${FILTERS[kind].q.map((q) => `${q}(around:${FILTERS[kind].radius},${lat},${lon});`).join('')});out center tags ${FILTERS[kind].limit * 2};`
function toList(elements: Element[], kind: PlaceKind, center: Point): Raw[] {
  const seen = new Set<string>()
  return elements.map((e) => toPoi(e, kind, center)).filter((p): p is NonNullable<typeof p> => {
    if (!p) return false
    const key = p.wd ?? `${p.name}|${p.lat.toFixed(3)}|${p.lon.toFixed(3)}`
    return !seen.has(key) && !!seen.add(key)
  })
}

/** Готовая база популярных направлений (scripts/build-places.py): открывается сразу и не зависит от публичных серверов. */
type Snapshot = { at: string } & Partial<Record<PlaceKind, Raw[]>>
const snapshots = new Map<string, Snapshot | null>()
function snapshot(slug: string | undefined): Snapshot | null {
  if (!slug || !/^[a-z-]+$/.test(slug) || config.upstreamOverride) return null
  let data = snapshots.get(slug)
  if (data === undefined) {
    const file = new URL(`../data/places/${slug}.json`, import.meta.url)
    data = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Snapshot) : null
    snapshots.set(slug, data)
  }
  return data
}

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '')
/** В готовой базе нет часов работы: берём их из OpenStreetMap, когда он ответит. */
function withHours(list: Raw[], live: Raw[]): Raw[] {
  const known = new Map(live.map((p) => [plain(p.name), p]))
  return list.map((p) => {
    const o = known.get(plain(p.name))
    if (!o || distanceKm(o, p) > 0.2) return p
    return { ...p, hours: o.hours, website: p.website ?? o.website, phone: p.phone ?? o.phone, address: p.address || o.address, stars: o.stars, amenities: o.amenities, photo: p.photo ?? o.photo, photoPage: p.photoPage ?? o.photoPage }
  })
}

const LANDMARK = /museum|gallery|church|cathedral|basilica|mosque|temple|shrine|synagogue|monaster|palace|castle|fortress|square|monument|memorial|tower|bridge|\bzoo\b|aquarium|ruin|opera house|theat|market|bazaar|statue|fountain|landmark|attraction|archaeolog|\bpark\b|garden|beach|waterfall|viewpoint|mountain|\blake\b/i
const NOT_LANDMARK = /former|demolish|station|school|university|company|hotel|hospital|embassy|stadium|event|battle|attack|district|neighbo|municipality|village|planned|proposed/i
/** Запасной путь для любого города: известные места из Википедии рядом с точкой. */
async function wikiSights({ lat, lon }: Point): Promise<Raw[]> {
  type Page = { title: string; description?: string; langlinkscount?: number; coordinates?: { lat: number; lon: number }[]; pageprops?: { wikibase_item?: string } }
  const params = new URLSearchParams({ action: 'query', format: 'json', generator: 'geosearch', ggscoord: `${lat}|${lon}`, ggsradius: '8000', ggslimit: '500', prop: 'pageprops|coordinates|langlinkscount|description', ppprop: 'wikibase_item', colimit: '500' })
  const pages = new Map<string, Page>()
  let more: Record<string, string> | undefined
  for (let i = 0; i < 4 && (i === 0 || more); i++) {
    const res = await getJson<{ query?: { pages?: Record<string, Page> }; continue?: Record<string, string> }>(`https://en.wikipedia.org/w/api.php?${params}&${new URLSearchParams(more)}`, { timeout: 15_000 })
    for (const [id, p] of Object.entries(res.query?.pages ?? {})) pages.set(id, { ...pages.get(id), ...p })
    more = res.continue
  }
  const list = [...pages.values()].filter((p) => p.coordinates?.[0] && p.pageprops?.wikibase_item && LANDMARK.test(p.description ?? '') && !NOT_LANDMARK.test(p.description ?? ''))
    .sort((a, b) => (b.langlinkscount ?? 0) - (a.langlinkscount ?? 0)).slice(0, 50).map((p): Raw => {
      const at = p.coordinates![0]
      return { id: `wd:${p.pageprops!.wikibase_item}`, name: p.title, kind: 'sights', sort: '', lat: at.lat, lon: at.lon, km: +distanceKm({ lat, lon }, at).toFixed(2), address: '', amenities: [], wd: p.pageprops!.wikibase_item, fame: 100 + (p.langlinkscount ?? 0), names: { ru: '', en: p.title } }
    })
  await enrich(list)
  return list
}

export async function searchOsm(cache: Cache, kind: PlaceKind, at: Point & { slug?: string }, lang: Lang): Promise<{ items: Poi[]; at: string }> {
  const lat = +at.lat.toFixed(3), lon = +at.lon.toFixed(3), key = `osm:${kind}:${lat},${lon}`, sights = kind === 'sights'
  type Found = { full: boolean; list: Raw[] }
  const ttl = (v: Found) => (!v.full ? HOUR : (sights || kind === 'nature' ? 21 : 7) * DAY)
  const load = async (): Promise<Found> => {
    let list: Raw[]
    try {
      list = toList(await overpass(`[out:json][timeout:20];${selector(kind, { lat, lon })}`), kind, { lat, lon })
    } catch (e) {
      if (!sights) throw e
      const known = await wikiSights({ lat, lon }).catch(() => [])
      if (!known.length) throw e
      return { full: false, list: known }
    }
    const full = sights || kind === 'nature' ? await enrich(list) : true
    return { full, list: list.sort((a, b) => b.fame - a.fame).slice(0, FILTERS[kind].limit) }
  }
  const saved = snapshot(at.slug), own = saved?.[kind]
  let list: Raw[], stored: string
  if (own?.length) {
    const live = kind === 'stations' || kind === 'rental' || kind === 'nature' ? undefined : await cache.peek<Found>(key, ttl, load)
    list = live ? withHours(own, live.list) : own
    stored = saved!.at
  } else {
    const got = await cache.get<Found>(key, ttl, load)
    list = got.value.list
    stored = got.at
  }
  return {
    at: stored,
    items: list.map(({ names, ...p }) => {
      const name = names[lang] || names.en || p.name
      return { ...p, name, nameLocal: name !== p.name ? p.name : undefined }
    }),
  }
}

export type TransitLine = { mode: string; ref: string; name: string; color?: string }
/** Какой городской транспорт есть рядом: линии метро, трамвая, поездов и паромов. */
export async function transitLines(cache: Cache, at: Point): Promise<{ lines: TransitLine[]; at: string }> {
  const lat = +at.lat.toFixed(2), lon = +at.lon.toFixed(2)
  const { value, at: stored } = await cache.get(`osm:lines:${lat},${lon}`, 21 * DAY, async () => {
    const elements = await overpass(`[out:json][timeout:20];relation[type=route][route~"^(subway|light_rail|tram|monorail|ferry|funicular)$"](around:6000,${lat},${lon});out tags 240;`)
    const lines = new Map<string, TransitLine>()
    for (const e of elements) {
      const t = e.tags ?? {}
      const ref = t.ref ?? t.name ?? ''
      if (!ref || lines.has(`${t.route}:${ref}`)) continue
      lines.set(`${t.route}:${ref}`, { mode: t.route, ref, name: t.name ?? ref, color: /^#[0-9a-f]{3,8}$/i.test(t.colour ?? '') ? t.colour : undefined })
    }
    return [...lines.values()].sort((a, b) => a.mode.localeCompare(b.mode) || a.ref.localeCompare(b.ref, undefined, { numeric: true }))
  })
  return { lines: value, at: stored }
}
