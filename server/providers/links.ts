import { config } from '../config.ts'

export type PartnerLink = { partner: string; name: string; url: string }
export type FlightQuery = { from: string; to: string; depart: string; ret?: string; adults: number; children: number; infants: number; business: boolean }
export type StayQuery = { checkin: string; checkout: string; adults: number; children: number[]; rooms: number }

const ddmm = (d: string) => d.slice(8, 10) + d.slice(5, 7)
export const withMarker = (url: string) => (config.travelpayoutsMarker && !/[?&]marker=/.test(url) ? `${url}${url.includes('?') ? '&' : '?'}marker=${encodeURIComponent(config.travelpayoutsMarker)}` : url)
const query = (params: Record<string, string | number | undefined>) =>
  Object.entries(params).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')

const aviasalesHost = (lang: string) => (lang === 'ru' ? 'https://www.aviasales.ru' : 'https://www.aviasales.com')

/** Ссылка на конкретный билет: поле link из Data API — это путь на сайте Aviasales. */
export const aviasalesOffer = (path: string, lang: string) => withMarker(`${aviasalesHost(lang)}${path.startsWith('/') ? path : `/${path}`}`)

export function flightLinks(q: FlightQuery, lang: string): PartnerLink[] {
  const pax = `${q.adults}${q.children || q.infants ? q.children : ''}${q.infants || ''}`
  const search = `${q.from}${ddmm(q.depart)}${q.to}${q.ret ? ddmm(q.ret) : ''}${q.business ? 'c' : ''}${pax}`
  const people = `${q.adults}adults${q.children ? `/children-${Array(q.children).fill(11).join('-')}` : ''}`
  return [
    { partner: 'aviasales', name: 'Aviasales', url: withMarker(`${aviasalesHost(lang)}/search/${search}`) },
    {
      partner: 'google-flights', name: 'Google Flights',
      url: `https://www.google.com/travel/flights?${query({ q: `Flights from ${q.from} to ${q.to} on ${q.depart}${q.ret ? ` through ${q.ret}` : ' one way'}`, hl: lang })}`,
    },
    { partner: 'kayak', name: 'KAYAK', url: `https://www.kayak.com/flights/${q.from}-${q.to}/${q.depart}${q.ret ? `/${q.ret}` : ''}/${q.business ? 'business/' : ''}${people}?sort=price_a` },
  ]
}

/** Поиск на стороне партнёра. `what` — отель целиком («Hotel Name, City») или просто город. */
export function stayLinks(what: string, q: StayQuery, lang: string, hotel = false): PartnerLink[] {
  const links: PartnerLink[] = [
    {
      partner: 'booking', name: 'Booking.com',
      url: `https://www.booking.com/searchresults.html?${query({
        ss: what, checkin: q.checkin, checkout: q.checkout, group_adults: q.adults, no_rooms: q.rooms, group_children: q.children.length, lang: lang === 'ru' ? 'ru' : 'en-us', aid: config.bookingAid,
      })}${q.children.map((a) => `&age=${a}`).join('')}`,
    },
  ]
  if (!hotel) {
    links.push({
      partner: 'airbnb', name: 'Airbnb',
      url: `https://www.airbnb.com/s/${encodeURIComponent(what)}/homes?${query({ checkin: q.checkin, checkout: q.checkout, adults: q.adults, children: q.children.length || undefined })}`,
    })
  }
  links.push({ partner: 'google-hotels', name: 'Google Hotels', url: `https://www.google.com/travel/search?${query({ q: hotel ? what : `hotels in ${what}`, hl: lang })}` })
  return links
}

export function carLinks(city: string, from: string, to: string, lang: string): PartnerLink[] {
  return [
    { partner: 'kayak-cars', name: 'KAYAK', url: `https://www.kayak.com/cars/${encodeURIComponent(city)}/${from}/${to}` },
    { partner: 'google', name: 'Google', url: `https://www.google.com/search?${query({ q: lang === 'ru' ? `аренда авто ${city}` : `car rental ${city}`, hl: lang })}` },
  ]
}

export const transitLink = (from: { lat: number; lon: number }, to: { lat: number; lon: number }) =>
  `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lon}&destination=${to.lat},${to.lon}&travelmode=transit`
