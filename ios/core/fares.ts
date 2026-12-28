/**
 * Цены в приложении. Настоящие билеты на самолёт приходят из ветки prices (scripts/fares.ts, данные Aviasales).
 * Пока их нет, показываются примеры с признаком demo: экран обязан подписать их «Демо».
 */
import { FX, dests, placeOf } from '../../client/preview/transport.ts'
import { flightLinks, withMarker } from '../../server/providers/links.ts'
import { prefs } from './prefs.ts'
import { flightShops, type Card } from './shops.ts'

export type Fare = { p: number; c: string; n: { ru: string; en: string }; f: string; t: string; d: string; a?: string; r?: string; ra?: string; s: number; rs?: number; m?: number; rm?: number; u: string }
type Feed = { at: string; currency: string; fares: Fare[] }
const feeds = new Map<string, Feed>()
/** Swift скачал файл направления и отдал его сюда. */
export const setFares = (route: string, json: string) => { try { const f = JSON.parse(json) as Feed; if (Array.isArray(f.fares) && f.fares.length) feeds.set(route, f) } catch { /* испорченный файл: останутся примеры */ } }

const cut = (v: number) => { const step = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 2); return Math.round(v / step) * step }
const local = (usd: number) => cut(usd * (FX[prefs.currency] ?? 1))
const rnd = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return () => ((h = (h * 1103515245 + 12345) >>> 0) / 2 ** 32) }
const day = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const plus = (at: string, min: number) => new Date(Date.parse(`${at}Z`) + min * 6e4).toISOString().slice(0, 19)
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
type Spot = { lat: number; lon: number }
export const km = (a: Spot, b: Spot) => { const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)) }
export type Ask = { card?: Card; from: string; to: string; a: Spot & { cc: string }; b: Spot & { cc: string }; depart: string; ret?: string; adults: number; ride: 'plane' | 'train' | 'bus' }

/** Примеры: число вариантов, время в пути и цена зависят только от направления и даты, поэтому не прыгают. */
function demo(q: Ask) {
  const far = km(q.a, q.b), r = rnd(`${q.ride}${q.from}${q.to}${q.depart}`), ru = prefs.lang === 'ru', plane = q.ride === 'plane'
  const weekday = new Date(`${q.depart}T00:00:00Z`).getUTCDay(), busy = [1.12, 0.94, 0.9, 0.93, 1.08, 1.16, 1.02][weekday]!
  const way = plane ? far / 13 + 45 : q.ride === 'train' ? far / 1.45 + 20 : far / 1.12 + 30
  const usd = plane ? far * 0.042 + 38 : q.ride === 'train' ? far * 0.045 + 7 : far * 0.03 + 5
  const who = plane ? (ru ? 'Самолёт' : 'Plane') : q.ride === 'train' ? (ru ? 'Поезд' : 'Train') : ru ? 'Автобус' : 'Bus'
  const time = (d: string, i: number, n: number) => { const m = Math.round((330 + ((i + r() * 0.8) * 1050) / n) / 5) * 5; return `${d}T${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00` }
  const n = plane ? 8 : 5
  return Array.from({ length: n }, (_, i) => {
    const stops = plane && far > 1200 ? [0, 1, 0, 1, 0, 2, 1, 0][i]! : 0, m = Math.round((way * (1 + (plane ? 0 : r() * 0.25)) + stops * (95 + r() * 130)) / 5) * 5, back = Math.round((m + 10) / 5) * 5
    const departAt = time(q.depart, i, n), returnAt = q.ret && time(q.ret, (i + 3) % n, n), one = usd * busy * (stops ? 0.84 - stops * 0.03 : 1) * (0.9 + r() * 0.5)
    return { id: `demo${i}`, price: cut(local(one * (q.ret ? 1.85 : 1)) * q.adults), currency: prefs.currency, airline: { code: '', name: plane ? who : `${who} ${100 + Math.floor(r() * 800)}` }, from: q.from, to: q.to, departAt, arriveAt: plus(departAt, m), returnAt, returnArriveAt: returnAt && plus(returnAt, back), transfers: stops, returnTransfers: q.ret ? stops : undefined, minutes: m, returnMinutes: q.ret ? back : undefined, url: '' }
  }).sort((x, y) => x.price - y.price)
}
// По земле примеры есть только там, где между странами вообще ездят, а поезда только там, где есть железная дорога
const EU = ['FR', 'DE', 'IT', 'ES', 'PT', 'CH', 'AT', 'CZ', 'BE', 'NL', 'LU', 'PL', 'HU', 'SK', 'DK', 'SE', 'NO', 'SI', 'HR', 'RO', 'BG', 'GB', 'RS', 'GR', 'LT', 'LV', 'EE', 'UA', 'MD']
const LAND = {
  train: [['RU', 'BY', 'KZ', 'UZ', 'KG', 'TJ'], EU, ['BG', 'RO', 'TR'], ['TH', 'MY', 'SG', 'LA'], ['CN', 'HK', 'LA', 'VN'], ['US', 'CA'], ['GE', 'AM'], ['MA'], ['TN']],
  bus: [['RU', 'BY', 'KZ', 'UZ', 'KG', 'TJ', 'GE', 'AM', 'AZ'], ['TR', 'GE', 'AM', 'AZ', 'BG', 'GR', 'RO'], [...EU, 'ME', 'BA', 'AL', 'MK', 'FI', 'IE'], ['TH', 'MY', 'SG', 'KH', 'LA', 'VN', 'MM'], ['CN', 'HK', 'MO', 'VN', 'LA'], ['IN', 'NP', 'BD', 'BT'], ['AE', 'OM', 'SA', 'QA', 'KW', 'BH', 'JO'], ['AR', 'CL', 'PE', 'BO', 'BR', 'PY', 'UY', 'EC', 'CO'], ['US', 'CA', 'MX', 'GT'], ['GT', 'SV', 'HN', 'NI', 'CR', 'PA'], ['ZA', 'NA', 'BW', 'ZW', 'MZ', 'ZM', 'SZ', 'LS'], ['KE', 'TZ', 'UG', 'RW', 'BI']],
}
const NO_RAIL = new Set(['IS', 'CY', 'MT', 'AE', 'OM', 'QA', 'KW', 'BH', 'YE', 'LB', 'AF', 'LY', 'MV', 'NP', 'BT', 'LA', 'PG', 'MU', 'SC', 'RE', 'JM', 'DO', 'HT', 'BS', 'BB', 'TT', 'GT', 'SV', 'HN', 'NI', 'CR', 'PA', 'CO', 'VE', 'GY', 'SR', 'PY', 'UY', 'EC', 'RW', 'BI', 'SO', 'TD', 'NE', 'CF', 'LR', 'SL', 'GM', 'GW', 'MO', 'BN', 'TL', 'FJ', 'KH', 'PH', 'AL', 'ME'])
const drives = (q: Ask) => {
  if (q.ride === 'plane') return !!q.from && !!q.to
  const far = km(q.a, q.b), train = q.ride === 'train'
  // Бали и другие острова: по рельсам туда не доехать
  if (train && (NO_RAIL.has(q.a.cc) || NO_RAIL.has(q.b.cc) || [q.a, q.b].some((p) => p.cc === 'ID' && p.lon > 114.45))) return false
  return far > 15 && far < (train ? 4200 : 2600) && (q.a.cc === q.b.cc || LAND[q.ride as 'train' | 'bus'].some((g) => g.includes(q.a.cc) && g.includes(q.b.cc)))
}

// Ссылка из ленты открывает билет на одного. На нескольких ведём в тот же поиск с нужным числом мест
const seats = (u: string, n: number) => withMarker(n < 2 ? u : u.replace(/(\/search\/[A-Z]{3}\d{4}[A-Z]{3}(?:\d{4})?)1(?:\?.*)?$/, `$1${n}`))
const real = (q: Ask) => {
  const feed = q.ride === 'plane' ? feeds.get(`${q.from}-${q.to}`) : undefined
  if (!feed) return null
  const rate = (FX[prefs.currency] ?? 0) / (FX[feed.currency] ?? 1), list = feed.fares.filter((f) => !!f.r === !!q.ret)
  if (!rate) return null
  const offer = (f: Fare, i: number) => ({ id: `${f.c}${f.d}${f.r ?? ''}${i}`, price: Math.round(f.p * rate) * q.adults, currency: prefs.currency, airline: { code: f.c, name: f.n[prefs.lang] || f.c }, from: f.f, to: f.t, departAt: f.d, arriveAt: f.a, returnAt: f.r, returnArriveAt: f.ra, transfers: f.s, returnTransfers: f.rs, minutes: f.m, returnMinutes: f.rm, url: seats(f.u, q.adults) })
  return { feed, at: feed.at, list, offer }
}
const away = (q: Ask, f: Fare) => Math.abs(gap(q.depart, f.d.slice(0, 10))) + (q.ret ? Math.abs(gap(q.ret, f.r!.slice(0, 10))) : 0)
export function offers(q: Ask) {
  const links = q.ride === 'plane' ? flightShops(flightLinks({ from: q.from, to: q.to, depart: q.depart, ret: q.ret, adults: q.adults, children: 0, infants: 0, business: false }, prefs.lang), q, q.card ?? 'intl') : []
  const live = real(q)
  // Дальше четырёх месяцев настоящих цен нет: там снова примеры
  const around = live ? live.list.filter((f) => Math.abs(gap(q.depart, f.d.slice(0, 10))) <= 10 && (!q.ret || Math.abs(gap(f.d.slice(0, 10), f.r!.slice(0, 10)) - gap(q.depart, q.ret)) <= 4)).sort((x, y) => away(q, x) - away(q, y)) : []
  if (live && around.length) {
    const same = live.list.filter((f) => f.d.startsWith(q.depart) && (!q.ret || f.r!.startsWith(q.ret)))
    // На эти даты искали мало или совсем не искали: рядом показываем соседние, на карточке видно, какие именно
    const rest = around.filter((f) => !same.includes(f)).slice(0, 12).map(live.offer).sort((x, y) => x.price - y.price)
    return { configured: true, demo: false, exact: same.length > 0, at: live.at, links, offers: same.length ? same.slice(0, 20).map(live.offer).sort((x, y) => x.price - y.price) : rest, near: same.length && same.length < 6 ? rest : [] }
  }
  const list = drives(q) ? demo(q) : []
  return { configured: true, demo: list.length > 0, exact: true, links, offers: list.map((o) => ({ ...o, url: links[0]?.url ?? '' })) }
}
/** Самая низкая цена на соседние дни, поездка той же длины. */
export function calendar(q: Ask, start: string, count: number) {
  const live = real(q), nights = q.ret ? gap(q.depart, q.ret) : 0, days: { date: string; price: number | null }[] = []
  for (let i = 0; i < count; i++) {
    const d = day(start, i), ret = q.ret && day(d, nights)
    const list = live ? live.list.filter((f) => f.d.startsWith(d) && (!ret || f.r!.startsWith(ret))).map((f) => live.offer(f, 0).price) : drives(q) ? demo({ ...q, depart: d, ret }).map((o) => o.price) : []
    days.push({ date: d, price: list.length ? Math.min(...list) : null })
  }
  // Ни одной настоящей цены на эти даты: полоска остаётся с примерами, как и список билетов
  if (live && !days.some((x) => x.price)) { feeds.delete(`${q.from}-${q.to}`); const sample = calendar(q, start, count); feeds.set(`${q.from}-${q.to}`, live.feed); return sample }
  return { demo: !live, days }
}
// У сетевых отелей часто не указаны звёзды, но дешёвыми они не бывают
const CHAIN = /hilton|marriott|hyatt|sheraton|radisson|novotel|pullman|sofitel|crowne plaza|renaissance|westin|m[öo]venpick|intercontinental|swiss[oô]tel|wyndham grand/i
const LUXURY = /ritz|four seasons|st\.? regis|mandarin oriental|peninsula|shangri|waldorf|conrad|kempinski|raffles|fairmont|bulgari|park hyatt|grand hyatt/i
/** Пример цены жилья: зависит от города, типа и звёзд. */
export function stayPrice(place: string, h: { id: string; sort: string; stars?: number; km: number; nameLocal?: string }, nights: number, adults: number) {
  const tier = Number(dests.find((d) => d.place.id === place)?.tier ?? 2), base = [55, 55, 78, 115][Math.min(3, Math.max(0, tier))]!, kind = h.sort === 'hostel' ? 0.45 : h.sort === 'guest_house' ? 0.75 : h.sort === 'apartment' ? 1.05 : [0, 0.6, 0.75, 1, 1.6, 2.8][Math.round(h.stars ?? (LUXURY.test(h.nameLocal ?? '') ? 5 : CHAIN.test(h.nameLocal ?? '') ? 4 : 3))] ?? 1
  return cut(local(base * kind * (h.km < 1.5 ? 1.15 : 0.95) * (0.85 + rnd(h.id)() * 0.45)) * nights * Math.ceil(adults / 2))
}
export const cityOf = (id: string, q: URLSearchParams, side: 'a' | 'b') => placeOf(id) ?? { lat: Number(q.get(`${side}lat`)), lon: Number(q.get(`${side}lon`)), cc: q.get(`${side}cc`) ?? '' }
