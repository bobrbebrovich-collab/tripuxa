import { config } from '../config.ts'
import { distanceKm, type Lang } from '../geo.ts'
import { DAY, HOUR, getJson, type Cache } from '../upstream.ts'
import type { Poi } from './osm.ts'

type Point = { lat: number; lon: number }

// ── Википедия ────────────────────────────────────────────────────────────────
export type WikiInfo = { title: string; extract: string; photo?: string; photoPage?: string; url: string }

export async function wikiInfo(cache: Cache, subject: { wd?: string; title?: string }, lang: Lang): Promise<WikiInfo | null> {
  const { value } = await cache.get(`wiki:${lang}:${subject.wd || subject.title}`, 14 * DAY, async () => {
    let title = subject.title ?? '', site: string = lang
    if (subject.wd) {
      const res = await getJson<{ entities?: Record<string, { sitelinks?: Record<string, { title: string }> }> }>(
        `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=sitelinks&sitefilter=${lang}wiki|enwiki&ids=${subject.wd}`).catch((e) => { if (title) return null; throw e })
      const links = res?.entities?.[subject.wd]?.sitelinks
      const link = links?.[`${lang}wiki`] ?? links?.enwiki
      if (link) { title = link.title; site = links?.[`${lang}wiki`] ? lang : 'en' }
    }
    if (!title) return null
    const page = await getJson<{ type: string; title: string; extract: string; thumbnail?: { source: string }; originalimage?: { source: string }; content_urls: { desktop: { page: string } } }>(
      `https://${site}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replaceAll(' ', '_'))}`)
    if (page.type === 'disambiguation') return null
    const file = page.originalimage?.source.split('/').pop()
    return {
      title: page.title, extract: page.extract, url: page.content_urls.desktop.page,
      photo: file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${file}?width=1280` : page.thumbnail?.source,
      photoPage: file ? `https://commons.wikimedia.org/wiki/File:${file}` : undefined,
    }
  })
  return value
}

// ── Погода: MET Norway (CC BY 4.0) ───────────────────────────────────────────
export type DayWeather = { date: string; min: number; max: number; rain: number; symbol: string }

export async function weather(cache: Cache, at: Point, tz: string): Promise<DayWeather[]> {
  const lat = at.lat.toFixed(2), lon = at.lon.toFixed(2)
  const { value } = await cache.get(`met:${lat},${lon}`, 2 * HOUR, async () => {
    type Slot = { time: string; data: { instant: { details: { air_temperature: number } }; next_1_hours?: { details?: { precipitation_amount?: number } }; next_6_hours?: { summary: { symbol_code: string }; details?: { precipitation_amount?: number } } } }
    const res = await getJson<{ properties: { timeseries: Slot[] } }>(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`)
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' })
    const hour = new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'UTC', hour: '2-digit', hourCycle: 'h23' })
    const days = new Map<string, DayWeather & { noon: number }>()
    for (const s of res.properties.timeseries) {
      const time = new Date(s.time), date = day.format(time), t = s.data.instant.details.air_temperature
      const d = days.get(date) ?? { date, min: t, max: t, rain: 0, symbol: '', noon: 99 }
      d.min = Math.min(d.min, t); d.max = Math.max(d.max, t)
      const away = Math.abs(Number(hour.format(time)) - 11)
      if (s.data.next_6_hours && away < d.noon) { d.noon = away; d.symbol = s.data.next_6_hours.summary.symbol_code.replace(/_(day|night|polartwilight)$/, '') }
      d.rain += s.data.next_1_hours?.details?.precipitation_amount ?? s.data.next_6_hours?.details?.precipitation_amount ?? 0
      days.set(date, d)
    }
    return [...days.values()].filter((d) => d.symbol).map(({ noon: _, ...d }) => ({ ...d, min: Math.round(d.min), max: Math.round(d.max), rain: +d.rain.toFixed(1) }))
  })
  return value
}

// ── Курсы валют: open.er-api.com ─────────────────────────────────────────────
export async function rates(cache: Cache): Promise<Record<string, number>> {
  const { value } = await cache.get('fx:usd', DAY, async () => (await getJson<{ rates: Record<string, number> }>('https://open.er-api.com/v6/latest/USD')).rates)
  return value
}

// ── События: Ticketmaster Discovery ──────────────────────────────────────────
export type EventItem = { id: string; name: string; date: string; time?: string; venue: string; lat?: number; lon?: number; photo?: string; url: string; category?: string; priceMin?: number; currency?: string }

export async function searchEvents(cache: Cache, at: Point, from: string, to: string): Promise<{ configured: boolean; items: EventItem[]; at?: string }> {
  if (!config.ticketmasterKey) return { configured: false, items: [] }
  const { value, at: stored } = await cache.get(`tm:${at.lat.toFixed(2)},${at.lon.toFixed(2)}:${from}:${to}`, 6 * HOUR, async () => {
    type Venue = { name?: string; location?: { latitude: string; longitude: string } }
    type Raw = { id: string; name: string; url: string; images?: { url: string; width: number; ratio?: string }[]; dates: { start: { localDate: string; localTime?: string } }; classifications?: { segment?: { name: string } }[]; priceRanges?: { min: number; currency: string }[]; _embedded?: { venues?: Venue[] } }
    const res = await getJson<{ _embedded?: { events: Raw[] } }>(`https://app.ticketmaster.com/discovery/v2/events.json?${new URLSearchParams({
      apikey: config.ticketmasterKey, latlong: `${at.lat.toFixed(4)},${at.lon.toFixed(4)}`, radius: '30', unit: 'km', locale: '*', size: '60', sort: 'date,asc',
      startDateTime: `${from}T00:00:00Z`, endDateTime: `${to}T23:59:59Z`,
    })}`)
    return (res._embedded?.events ?? []).map((e): EventItem => {
      const v = e._embedded?.venues?.[0]
      return {
        id: `tm:${e.id}`, name: e.name, url: e.url, date: e.dates.start.localDate, time: e.dates.start.localTime?.slice(0, 5), venue: v?.name ?? '',
        lat: v?.location ? +v.location.latitude : undefined, lon: v?.location ? +v.location.longitude : undefined,
        photo: e.images?.filter((i) => i.ratio === '16_9' && i.width >= 500).sort((a, b) => a.width - b.width)[0]?.url ?? e.images?.[0]?.url,
        category: e.classifications?.[0]?.segment?.name, priceMin: e.priceRanges?.[0]?.min, currency: e.priceRanges?.[0]?.currency,
      }
    })
  })
  return { configured: true, items: value, at: stored }
}

// ── Рейтинги и фото заведений: Foursquare Places ─────────────────────────────
const FSQ_QUERY: Partial<Record<Poi['kind'], string>> = { food: 'restaurant', cafe: 'coffee', bar: 'bar' }

export async function searchFoursquare(cache: Cache, kind: Poi['kind'], at: Point, lang: Lang): Promise<{ items: Poi[]; at: string } | null> {
  const term = FSQ_QUERY[kind]
  if (!config.foursquareKey || !term) return null
  const ll = `${at.lat.toFixed(3)},${at.lon.toFixed(3)}`
  const { value, at: stored } = await cache.get(`fsq:${kind}:${ll}:${lang}`, DAY, async () => {
    type Raw = { fsq_place_id: string; name: string; latitude: number; longitude: number; categories?: { name: string }[]; location?: { formatted_address?: string }; hours?: { display?: string }; rating?: number; price?: number; photos?: { prefix: string; suffix: string }[]; website?: string; tel?: string }
    const res = await getJson<{ results: Raw[] }>(`https://places-api.foursquare.com/places/search?${new URLSearchParams({
      query: term, ll, radius: '3000', limit: '50', sort: 'RATING', fields: 'fsq_place_id,name,latitude,longitude,categories,location,hours,rating,price,photos,website,tel',
    })}`, { headers: { authorization: `Bearer ${config.foursquareKey}`, 'x-places-api-version': '2025-06-17', 'accept-language': lang } })
    return res.results.map((r): Poi => ({
      id: `fsq:${r.fsq_place_id}`, name: r.name, kind, sort: kind, lat: r.latitude, lon: r.longitude, km: +distanceKm(at, { lat: r.latitude, lon: r.longitude }).toFixed(2),
      address: r.location?.formatted_address ?? '', hours: r.hours?.display, phone: r.tel, website: r.website?.startsWith('http') ? r.website : undefined,
      cuisine: r.categories?.slice(0, 2).map((c) => c.name), amenities: [], fame: (r.rating ?? 0) * 10, rating: r.rating, ratingSource: 'Foursquare', priceLevel: r.price,
      photo: r.photos?.[0] ? `${r.photos[0].prefix}640x480${r.photos[0].suffix}` : undefined,
    }))
  })
  return { items: value, at: stored }
}

// ── Маршруты: OSRM ───────────────────────────────────────────────────────────
export type Mode = 'car' | 'bike' | 'foot'
export type Route = { mode: Mode; km: number; minutes: number; line: [number, number][] }

export async function route(cache: Cache, points: Point[], mode: Mode): Promise<Route | null> {
  const path = points.map((p) => `${p.lon.toFixed(4)},${p.lat.toFixed(4)}`).join(';')
  const { value } = await cache.get(`osrm:${mode}:${path}`, 30 * DAY, async () => {
    const res = await getJson<{ code: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] }>(
      `${config.routingUrl}/routed-${mode}/route/v1/driving/${path}?overview=simplified&geometries=geojson`, { timeout: 10_000 })
    const r = res.routes?.[0]
    return r ? { mode, km: +(r.distance / 1000).toFixed(1), minutes: Math.max(1, Math.round(r.duration / 60)), line: r.geometry.coordinates } : null
  })
  return value
}

export async function compareRoutes(cache: Cache, from: Point, to: Point): Promise<{ routes: Route[]; straightKm: number }> {
  const straightKm = distanceKm(from, to)
  const modes: Mode[] = straightKm < 25 ? ['foot', 'bike', 'car'] : straightKm < 80 ? ['bike', 'car'] : ['car']
  const settled = await Promise.allSettled(modes.map((m) => route(cache, [from, to], m)))
  if (settled.every((s) => s.status === 'rejected')) throw (settled[0] as PromiseRejectedResult).reason
  return { straightKm: +straightKm.toFixed(1), routes: settled.flatMap((s) => (s.status === 'fulfilled' && s.value ? [s.value] : [])) }
}
