/**
 * Какие сервисы показывать человеку: зависит от того, где выпущена его карта и куда он едет.
 * Обхода ограничений здесь нет: просто не ведём туда, где оплату заведомо не примут.
 */
import type { PartnerLink } from '../../server/providers/links.ts'
import { prefs } from './prefs.ts'

export type Card = 'ru' | 'by' | 'intl'
export const cardOf = (s: string | null): Card => (s === 'ru' || s === 'by' ? s : 'intl')
/** Booking.com и Airbnb не работают в России и Беларуси и не принимают карты этих стран. */
const shut = (cc: string, card: Card) => card !== 'intl' || cc === 'RU' || cc === 'BY'

// Адреса страниц Островка. Если города здесь нет, открывается страница страны, а без неё главная
const CITY: Record<string, string> = { istanbul: 'turkey/istanbul', 'saint-petersburg': 'russia/st._petersburg', dubai: 'united_arab_emirates/dubai', phuket: 'thailand/phuket', samarkand: 'uzbekistan/samarkand', yerevan: 'armenia/yerevan', tbilisi: 'georgia/tbilisi' }
const LAND: Record<string, string> = { TR: 'turkey', RU: 'russia', AE: 'united_arab_emirates', TH: 'thailand', UZ: 'uzbekistan', AM: 'armenia', GE: 'georgia', BY: 'belarus' }
const ostrovok = (id: string, cc: string, name: string): PartnerLink => {
  const page = CITY[id] ?? (name === 'Minsk' ? 'belarus/minsk' : LAND[cc])
  return { partner: 'ostrovok', name: prefs.lang === 'ru' ? 'Островок' : 'Ostrovok', url: page ? `https://ostrovok.ru/hotel/${page}/` : 'https://ostrovok.ru/' }
}
/** Партнёр сразу показывает цены в валюте человека. */
const priced = (l: PartnerLink): PartnerLink => {
  const key = { booking: 'selected_currency', airbnb: 'currency', 'google-flights': 'curr', skyscanner: 'currency' }[l.partner]
  return key ? { ...l, url: `${l.url}${l.url.includes('?') ? '&' : '?'}${key}=${prefs.currency}` } : l
}
export function stayShops(links: PartnerLink[], place: { id: string; cc: string; name: string }, card: Card): PartnerLink[] {
  const own = ostrovok(place.id, place.cc, place.name), google = links.filter((l) => l.partner === 'google-hotels')
  if (shut(place.cc, card)) return [own, ...(card === 'ru' ? [{ partner: 'yandex', name: prefs.lang === 'ru' ? 'Яндекс Путешествия' : 'Yandex Travel', url: 'https://travel.yandex.ru/hotels/' }] : []), ...google]
  return [...links.map(priced), ...(prefs.lang === 'ru' ? [own] : [])]
}
const short = (d: string) => d.slice(2).replaceAll('-', '')
export function flightShops(links: PartnerLink[], q: { from: string; to: string; depart: string; ret?: string; adults: number; a: { cc: string }; b: { cc: string } }, card: Card): PartnerLink[] {
  // Skyscanner сам пишет, что не показывает рейсы в Россию, из неё и внутри неё
  if (!links.length || card !== 'intl') return links.filter((l) => l.partner !== 'kayak').map(priced)
  if (q.a.cc === 'RU' || q.b.cc === 'RU') return links.map(priced)
  return [...links, { partner: 'skyscanner', name: 'Skyscanner', url: `https://www.skyscanner.net/transport/flights/${q.from.toLowerCase()}/${q.to.toLowerCase()}/${short(q.depart)}/${q.ret ? `${short(q.ret)}/` : ''}?adultsv2=${q.adults}` }].map(priced)
}
