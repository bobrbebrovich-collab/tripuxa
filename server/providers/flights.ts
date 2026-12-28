import { config } from '../config.ts'
import { codeName, placeByIata, type Lang } from '../geo.ts'
import { DAY, HOUR, getJson, type Cache } from '../upstream.ts'
import { AppError } from '../errors.ts'
import { aviasalesOffer, flightLinks, type FlightQuery, type PartnerLink } from './links.ts'

/** Travelpayouts / Aviasales Data API: самые дешёвые билеты, которые пользователи Aviasales нашли за последние 48 часов. */
type Ticket = {
  origin: string; destination: string; origin_airport: string; destination_airport: string
  price: number; airline: string; flight_number: string | number; departure_at: string; return_at?: string
  transfers: number; return_transfers?: number; duration?: number; duration_to?: number; duration_back?: number; link: string
}
export type FlightOffer = {
  id: string; price: number; currency: string
  airline: { code: string; name: string }
  from: string; to: string; departAt: string; returnAt?: string
  /** Местное время прилёта, если известны длительность и часовые пояса. */
  arriveAt?: string; returnArriveAt?: string
  transfers: number; returnTransfers?: number; minutes?: number; returnMinutes?: number
  url: string
}
export type FlightResult = { configured: boolean; exact: boolean; offers: FlightOffer[]; at?: string; links: PartnerLink[] }

const api = <T>(path: string, params: Record<string, string>) =>
  getJson<T>(`https://api.travelpayouts.com${path}?${new URLSearchParams(params)}`, { headers: { 'x-access-token': config.travelpayoutsToken } })

export async function airlineNames(cache: Cache): Promise<Record<string, { ru?: string; en?: string }>> {
  try {
    const { value } = await cache.get('tp:airlines', 30 * DAY, async () => {
      const list = await getJson<{ code: string; name: string | null; name_translations?: { en?: string } }[]>('https://api.travelpayouts.com/data/ru/airlines.json')
      return Object.fromEntries(list.filter((a) => a.code).map((a) => [a.code, { ru: a.name ?? undefined, en: a.name_translations?.en }]))
    })
    return value
  } catch {
    return {}
  }
}

/** Смещение часового пояса в минутах на указанный момент. */
function offsetAt(tz: string, at: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((x) => [x.type, Number(x.value)]))
  return Math.round((Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute) - at) / 60_000)
}
/** Время в билете указано местное: переводим вылет в UTC, прибавляем путь и показываем в поясе города прилёта. */
export function arrival(from: string, to: string, local: string, minutes?: number): string | undefined {
  const a = placeByIata(from)?.tz, b = placeByIata(to)?.tz, wall = Date.parse(`${local.slice(0, 16)}:00Z`)
  if (!a || !b || !minutes || Number.isNaN(wall)) return undefined
  const end = wall - offsetAt(a, wall) * 60_000 + minutes * 60_000
  return new Date(end + offsetAt(b, end) * 60_000).toISOString().slice(0, 19)
}

export async function searchFlights(cache: Cache, q: FlightQuery & { currency: string; direct: boolean }, lang: Lang): Promise<FlightResult> {
  const links = flightLinks(q, lang)
  if (!config.travelpayoutsToken) return { configured: false, exact: true, offers: [], links }

  const load = (depart: string, ret?: string) =>
    cache.get(`tp:prices:${q.from}:${q.to}:${depart}:${ret ?? ''}:${q.currency}:${q.direct}:${q.business}`, HOUR, async () => {
      const res = await api<{ success: boolean; data: Ticket[]; error?: string }>('/aviasales/v3/prices_for_dates', {
        origin: q.from, destination: q.to, departure_at: depart, ...(ret ? { return_at: ret } : {}), one_way: ret ? 'false' : 'true',
        currency: q.currency.toLowerCase(), sorting: 'price', direct: String(q.direct), trip_class: q.business ? '1' : '0', limit: '30', page: '1',
      })
      if (!res.success) throw new AppError('upstream', `travelpayouts: ${res.error ?? 'ошибка'}`)
      return res.data ?? []
    })

  let result = await load(q.depart, q.ret)
  let exact = true
  if (!result.value.length) {
    // На точные даты никто не искал — показываем ближайшие в том же месяце, честно помечая это.
    result = await load(q.depart.slice(0, 7), q.ret?.slice(0, 7))
    exact = false
  }
  const names = await airlineNames(cache)
  return {
    configured: true, exact, at: result.at, links,
    offers: result.value.map((t) => ({
      arriveAt: arrival(t.origin, t.destination, t.departure_at, t.duration_to || (t.return_at ? undefined : t.duration)),
      returnArriveAt: t.return_at ? arrival(t.destination, t.origin, t.return_at, t.duration_back) : undefined,
      id: `${t.airline}${t.flight_number}-${t.departure_at}-${t.return_at ?? ''}-${t.price}`,
      price: t.price, currency: q.currency,
      airline: { code: t.airline, name: names[t.airline]?.[lang] || names[t.airline]?.en || t.airline },
      from: t.origin_airport || t.origin, to: t.destination_airport || t.destination,
      departAt: t.departure_at, returnAt: t.return_at || undefined,
      transfers: t.transfers ?? 0, returnTransfers: t.return_transfers, minutes: t.duration_to || (t.return_at ? undefined : t.duration), returnMinutes: t.duration_back || undefined,
      url: aviasalesOffer(t.link, lang),
    })),
  }
}

/** Самая низкая цена на каждый день вылета рядом с выбранной датой. Туда-обратно сравниваются поездки той же длины. */
export async function priceCalendar(cache: Cache, q: { from: string; to: string; start: string; end: string; nights?: number; currency: string; direct: boolean; business: boolean }): Promise<Record<string, number>> {
  if (!config.travelpayoutsToken) return {}
  const months = [...new Set([q.start.slice(0, 7), q.end.slice(0, 7)])]
  const lists = await Promise.all(months.map((month) => cache.get(`tp:month:${q.from}:${q.to}:${month}:${q.nights === undefined}:${q.currency}:${q.direct}:${q.business}`, 3 * HOUR, async () => {
    const res = await api<{ success: boolean; data: Ticket[]; error?: string }>('/aviasales/v3/prices_for_dates', {
      origin: q.from, destination: q.to, departure_at: month, one_way: String(q.nights === undefined), currency: q.currency.toLowerCase(), sorting: 'price', direct: String(q.direct), trip_class: q.business ? '1' : '0', limit: '1000', page: '1',
    })
    if (!res.success) throw new AppError('upstream', `travelpayouts: ${res.error ?? 'ошибка'}`)
    return (res.data ?? []).map((t) => ({ day: t.departure_at.slice(0, 10), back: t.return_at?.slice(0, 10), price: t.price }))
  })))
  const days: Record<string, number> = {}
  for (const t of lists.flatMap((l) => l.value)) {
    if (t.day < q.start || t.day > q.end) continue
    if (q.nights !== undefined && (!t.back || Math.round((Date.parse(t.back) - Date.parse(t.day)) / DAY) !== q.nights)) continue
    if (!(days[t.day]! <= t.price)) days[t.day] = t.price
  }
  return days
}

export type CheapDirection = { to: string; name: { ru: string; en: string }; price: number; departAt: string; returnAt?: string; transfers: number }

/** Куда дешевле всего улететь из города. */
export async function cheapestFrom(cache: Cache, from: string, currency: string): Promise<{ directions: CheapDirection[]; at: string } | null> {
  if (!config.travelpayoutsToken) return null
  const { value, at } = await cache.get(`tp:directions:${from}:${currency}`, 6 * HOUR, async () => {
    const res = await api<{ success: boolean; data: Record<string, { price: number; departure_at: string; return_at?: string; transfers: number }> }>('/v1/city-directions', { origin: from, currency: currency.toLowerCase() })
    if (!res.success) throw new AppError('upstream', 'travelpayouts: ошибка направлений')
    return Object.entries(res.data).map(([to, d]) => ({ to, price: d.price, departAt: d.departure_at, returnAt: d.return_at, transfers: d.transfers }))
  })
  return { at, directions: value.map((d) => ({ ...d, name: codeName(d.to) })).sort((a, b) => a.price - b.price) }
}
