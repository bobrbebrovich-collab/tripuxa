/**
 * Билеты. Цены на самолёт приходят из ветки prices (scripts/fares.ts, данные Aviasales), рейсы поездов и автобусов
 * из ветки rides (scripts/build-rides.py, открытые расписания перевозчиков). Чего нет в данных, того нет и на экране.
 */
import { FX, dests, placeOf } from '../../client/preview/transport.ts'
import { flightLinks, withMarker } from '../../server/providers/links.ts'
import { prefs } from './prefs.ts'
import { flightShops, type Card } from './shops.ts'

export type Fare = { p: number; c: string; n: { ru: string; en: string }; f: string; t: string; d: string; a?: string; r?: string; ra?: string; s: number; rs?: number; m?: number; rm?: number; u: string }
type Feed = { at: string; currency: string; fares: Fare[] }
const feeds = new Map<string, Feed>()
/** Swift скачал файл направления и отдал его сюда. */
export const setFares = (route: string, json: string) => { try { const f = JSON.parse(json) as Feed; if (Array.isArray(f.fares) && f.fares.length) feeds.set(route, f) } catch { /* испорченный файл: остаётся прежний */ } }

const day = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const plus = (at: string, min: number) => new Date(Date.parse(`${at}Z`) + min * 6e4).toISOString().slice(0, 19)
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
type Spot = { lat: number; lon: number }
export const km = (a: Spot, b: Spot) => { const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)) }
export type Ask = { card?: Card; ida: string; idb: string; from: string; to: string; a: Spot & { cc: string }; b: Spot & { cc: string }; depart: string; ret?: string; adults: number; ride: 'plane' | 'train' | 'bus' }

type Rides = { start: string; days: number; who: [string, string][]; stops: string[]; masks: string[]; to: Record<string, number[][]> }
const rides = new Map<string, Rides>()
/** Расписание из одного города: Swift скачал файл и отдал его сюда. */
export const setRides = (city: string, json: string) => { try { const f = JSON.parse(json) as Rides; if (f.to && f.masks) rides.set(city, f) } catch { /* испорченный файл: остаётся прежний */ } }
const runs = (f: Rides, mask: string, n: number) => n >= 0 && n < f.days && !!(parseInt(mask[mask.length - 1 - (n >> 2)] ?? '0', 16) >> (n & 3) & 1)
/** Рейсы одного дня. Время местное для каждого вокзала, цену знает только перевозчик. */
function trips(from: string, to: string, date: string, ride: string) {
  const f = rides.get(from), n = f ? gap(f.start, date) : -1
  if (!f || n < 0) return []
  return (f.to[to] ?? []).filter((x) => (x[4] === 1) === (ride === 'train') && runs(f, f.masks[x[7]!]!, n)).map((x) => {
    const [at, minutes, land, who, , sa, sb] = x as [number, number, number, number, number, number, number], leave = plus(`${date}T00:00:00`, at), [name, url] = f.who[who]!
    return { id: `${date}${at}-${minutes}-${who}-${sa}`, price: null, currency: prefs.currency, airline: { code: '', name }, from: f.stops[sa]!, to: f.stops[sb]!, departAt: leave, arriveAt: plus(leave, minutes + land), transfers: 0, minutes, url }
  }).sort((x, y) => (x.departAt < y.departAt ? -1 : 1))
}

// Где по земле вообще ездят: в остальных местах сразу предлагаем самолёт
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
  if (q.ride !== 'plane') return { configured: true, demo: false, exact: true, reach: drives(q), links, offers: trips(q.ida, q.idb, q.depart, q.ride), back: q.ret ? trips(q.idb, q.ida, q.ret, q.ride) : [] }
  const live = real(q)
  const around = live ? live.list.filter((f) => Math.abs(gap(q.depart, f.d.slice(0, 10))) <= 10 && (!q.ret || Math.abs(gap(f.d.slice(0, 10), f.r!.slice(0, 10)) - gap(q.depart, q.ret)) <= 4)).sort((x, y) => away(q, x) - away(q, y)) : []
  if (live && around.length) {
    const same = live.list.filter((f) => f.d.startsWith(q.depart) && (!q.ret || f.r!.startsWith(q.ret)))
    // На эти даты искали мало или совсем не искали: рядом показываем соседние, на карточке видно, какие именно
    const rest = around.filter((f) => !same.includes(f)).slice(0, 12).map(live.offer).sort((x, y) => x.price - y.price)
    return { configured: true, demo: false, exact: same.length > 0, at: live.at, links, offers: same.length ? same.slice(0, 20).map(live.offer).sort((x, y) => x.price - y.price) : rest, near: same.length && same.length < 6 ? rest : [] }
  }
  return { configured: true, demo: false, exact: true, links, offers: [] }
}
/** Самая низкая цена на соседние дни, поездка той же длины. */
export function calendar(q: Ask, start: string, count: number) {
  const live = real(q), nights = q.ret ? gap(q.depart, q.ret) : 0, days: { date: string; price: number | null; trips?: number }[] = []
  for (let i = 0; i < count; i++) {
    const d = day(start, i), ret = q.ret && day(d, nights)
    if (q.ride !== 'plane') { days.push({ date: d, price: null, trips: trips(q.ida, q.idb, d, q.ride).length }); continue }
    const list = live ? live.list.filter((f) => f.d.startsWith(d) && (!ret || f.r!.startsWith(ret))).map((f) => live.offer(f, 0).price) : []
    days.push({ date: d, price: list.length ? Math.min(...list) : null })
  }
  return { demo: false, days }
}
export const cityOf = (id: string, q: URLSearchParams, side: 'a' | 'b') => placeOf(id) ?? { lat: Number(q.get(`${side}lat`)), lon: Number(q.get(`${side}lon`)), cc: q.get(`${side}cc`) ?? '' }
