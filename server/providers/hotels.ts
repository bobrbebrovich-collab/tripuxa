import { config } from '../config.ts'
import { distanceKm, type Lang } from '../geo.ts'
import { DAY, HOUR, getJson, type Cache } from '../upstream.ts'
import { searchOsm } from './osm.ts'
import { stayLinks, type PartnerLink, type StayQuery } from './links.ts'

export type Stay = {
  id: string; name: string; type: string; lat: number; lon: number; km: number
  address: string; stars?: number; rating?: number; reviews?: number; photo?: string
  amenities: string[]; website?: string; phone?: string
  /** Цена за весь период; null — провайдер цен не подключён или номеров нет */
  total: number | null; currency: string
  links: PartnerLink[]
}
export type StayResult = { configured: boolean; stays: Stay[]; links: PartnerLink[]; at: string; source: 'liteapi' | 'osm' }

const BASE = 'https://api.liteapi.travel/v3.0'
const headers = () => ({ 'x-api-key': config.liteapiKey })

type LiteHotel = { id: string; name: string; latitude: number; longitude: number; address?: string; stars?: number; rating?: number; reviewCount?: number; main_photo?: string; thumbnail?: string; facilityIds?: number[]; hotelTypeId?: number }
type LiteRates = { data?: { hotelId: string; roomTypes?: { offerRetailRate?: { amount: number }; rates?: { retailRate?: { total?: { amount: number }[] } }[] }[] }[] }

// Идентификаторы удобств LiteAPI, которые мы умеем фильтровать; сверяются со справочником /data/facilities.
async function facilityMap(cache: Cache): Promise<Record<number, string>> {
  const { value } = await cache.get('lite:facilities', 30 * DAY, async () => {
    const res = await getJson<{ data?: { facility_id: number; facility: string }[] }>(`${BASE}/data/facilities`, { headers: headers() })
    const rules: [string, RegExp][] = [['wifi', /wi-?fi|internet/i], ['pool', /\bpool\b/i], ['parking', /parking/i], ['breakfast', /breakfast/i], ['ac', /air.?condition/i], ['wheelchair', /wheelchair|disabled/i]]
    return Object.fromEntries((res.data ?? []).flatMap((f) => rules.filter(([, re]) => re.test(f.facility)).slice(0, 1).map(([n]) => [f.facility_id, n])))
  })
  return value
}

const ownSite = (id: string, q: StayQuery, lang: string, currency: string): PartnerLink[] =>
  config.liteapiSite
    ? [{ partner: 'liteapi', name: 'Tripuxa Hotels', url: `${config.liteapiSite}/hotels/${encodeURIComponent(id)}?${new URLSearchParams({ checkin: q.checkin, checkout: q.checkout, language: lang, currency })}` }]
    : []

export async function searchStays(cache: Cache, city: { nameEn: string; lat: number; lon: number; slug?: string }, q: StayQuery & { currency: string; nationality: string }, lang: Lang): Promise<StayResult> {
  const links = stayLinks(city.nameEn, q, lang)
  if (!config.liteapiKey) {
    const { items, at } = await searchOsm(cache, 'hotels', city, lang)
    return {
      configured: false, source: 'osm', at, links,
      stays: items.map((p) => ({
        id: p.id, name: p.name, type: p.sort, lat: p.lat, lon: p.lon, km: p.km, address: p.address, stars: p.stars, amenities: p.amenities,
        website: p.website, phone: p.phone, total: null, currency: q.currency, links: stayLinks(`${p.nameLocal ?? p.name}, ${city.nameEn}`, q, lang, true),
      })),
    }
  }
  const lat = city.lat.toFixed(4), lon = city.lon.toFixed(4)
  const [{ value: hotels }, facilities] = await Promise.all([
    cache.get(`lite:hotels:${lat},${lon}`, 3 * DAY, async () =>
      (await getJson<{ data?: LiteHotel[] }>(`${BASE}/data/hotels?${new URLSearchParams({ latitude: lat, longitude: lon, radius: '8000', limit: '200' })}`, { headers: headers(), timeout: 15_000 })).data ?? []),
    facilityMap(cache).catch(() => ({}) as Record<number, string>),
  ])
  const ids = hotels.map((h) => h.id).slice(0, 200)
  const { value: prices, at } = await cache.get(
    `lite:rates:${lat},${lon}:${q.checkin}:${q.checkout}:${q.adults}:${q.children.join('.')}:${q.rooms}:${q.currency}`, HOUR / 3, async () => {
      if (!ids.length) return {}
      const perRoom = Array.from({ length: q.rooms }, (_, i) => ({
        adults: Math.max(1, Math.floor(q.adults / q.rooms) + (i < q.adults % q.rooms ? 1 : 0)), children: i === 0 ? q.children : [],
      }))
      const res = await getJson<LiteRates>(`${BASE}/hotels/rates`, {
        method: 'POST', timeout: 20_000, headers: { ...headers(), 'content-type': 'application/json' },
        body: JSON.stringify({ hotelIds: ids, checkin: q.checkin, checkout: q.checkout, currency: q.currency, guestNationality: q.nationality, occupancies: perRoom, maxRatesPerHotel: 1, timeout: 8 }),
      })
      return Object.fromEntries((res.data ?? []).flatMap((h) => {
        const amounts = (h.roomTypes ?? []).map((r) => r.offerRetailRate?.amount ?? r.rates?.reduce((s, x) => s + (x.retailRate?.total?.[0]?.amount ?? 0), 0) ?? 0).filter((n) => n > 0)
        return amounts.length ? [[h.hotelId, Math.min(...amounts)]] : []
      })) as Record<string, number>
    })
  const stays = hotels.map((h): Stay => ({
    id: `lite:${h.id}`, name: h.name, type: 'hotel', lat: h.latitude, lon: h.longitude, km: +distanceKm(city, { lat: h.latitude, lon: h.longitude }).toFixed(2),
    address: h.address ?? '', stars: h.stars || undefined, rating: h.rating || undefined, reviews: h.reviewCount || undefined, photo: h.main_photo || h.thumbnail || undefined,
    amenities: [...new Set((h.facilityIds ?? []).map((f) => facilities[f]).filter(Boolean))],
    total: prices[h.id] ?? null, currency: q.currency, links: [...ownSite(h.id, q, lang, q.currency), ...stayLinks(`${h.name}, ${city.nameEn}`, q, lang, true)],
  }))
  stays.sort((a, b) => Number(b.total !== null) - Number(a.total !== null) || (b.rating ?? 0) - (a.rating ?? 0))
  return { configured: true, source: 'liteapi', at, links, stays }
}

export type StayDetails = { description: string; photos: string[]; checkin?: string; checkout?: string; facilities: string[] }
export async function stayDetails(cache: Cache, id: string, lang: Lang): Promise<StayDetails | null> {
  if (!config.liteapiKey || !id.startsWith('lite:')) return null
  const { value } = await cache.get(`lite:hotel:${id}:${lang}`, 3 * DAY, async () => {
    const { data } = await getJson<{ data: { hotelDescription?: string; hotelImages?: { url: string; urlHd?: string }[]; checkinCheckoutTimes?: { checkin?: string; checkinStart?: string; checkout?: string }; hotelFacilities?: string[] } }>(
      `${BASE}/data/hotel?${new URLSearchParams({ hotelId: id.slice(5), language: lang })}`, { headers: headers() })
    return {
      description: (data.hotelDescription ?? '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<\/(p|li|h\d)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\n{2,}/g, '\n').trim(),
      photos: (data.hotelImages ?? []).map((i) => i.urlHd ?? i.url).filter((u) => u?.startsWith('https://')).slice(0, 20),
      checkin: data.checkinCheckoutTimes?.checkinStart ?? data.checkinCheckoutTimes?.checkin, checkout: data.checkinCheckoutTimes?.checkout, facilities: (data.hotelFacilities ?? []).slice(0, 24),
    }
  })
  return value
}
