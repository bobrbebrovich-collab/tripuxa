/**
 * Данные для демонстрации дизайна без сервера. В рабочую сборку не попадают (подключаются только при VITE_PREVIEW=1).
 * Цены, рейсы и отели здесь вымышлены, и превью говорит об этом на экране.
 */
import raw from './data.json'
import found from './places.json'
import type { Category, Item, Me, Place, Poi, TripFull, WalletOp, WalletState } from '../src/api.ts'
import { addDays, lang, parseDay, todayIso, tx } from '../src/i18n.ts'
import { getPrefs } from '../src/prefs.ts'

type Dest = { place: Place; country: { ru: string; en: string }; tags: string[]; months: number[]; line: { ru: string; en: string }; tier: number; highlights: { name: { ru: string; en: string }; lat: number; lon: number; kind: string }[] }
export const dests = raw.destinations as unknown as Dest[], countries = raw.countries as Record<string, { ru: string; en: string }>
const cities = (raw.cities as [string, string, string, string, number, number, string][]).map(([id, ru, en, cc, lat, lon, iata]): Place => ({ id, name: { ru, en }, cc, lat, lon, iata, tz: '', wd: '', pop: 0 }))
export let all = [...dests.map((d) => d.place), ...cities]
let byId = new Map(all.map((p) => [p.id, p]))
/** Приложение приносит свой список городов, намного больше этого. */
export const setCities = (list: Place[]) => { all = [...dests.map((d) => d.place), ...list]; byId = new Map([...cities, ...all].map((p) => [p.id, p])) }
// Прежние названия, по которым город ещё ищут
const OLD: Record<string, string> = { ALA: 'алма-ата', NQZ: 'нур-султан', LED: 'спб', DEL: 'дели', MRV: 'минеральные воды' }
export const placeOf = (id: string) => byId.get(id)!
const destOf = (id: string) => dests.find((d) => d.place.id === id)
export const FX: Record<string, number> = { USD: 1, EUR: 0.9, RUB: 90, KZT: 500, UZS: 12600, BYN: 3.2, GEL: 2.7, AMD: 390, TRY: 40, AED: 3.67, GBP: 0.78, UAH: 42, PLN: 3.7, CZK: 21, CHF: 0.8, ILS: 3.4, KGS: 87, AZN: 1.7, MDL: 17, CNY: 7.1, JPY: 150, KRW: 1400, THB: 33, INR: 88, CAD: 1.38, AUD: 1.5, SEK: 9.5, NOK: 10 }
const cur = () => getPrefs().currency
const price = (usd: number) => { const v = usd * (FX[cur()] ?? 1), step = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 2); return Math.round(v / step) * step }
const uid = () => crypto.randomUUID()
const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => { const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)) }
const seed = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return () => ((h = (h * 1103515245 + 12345) >>> 0) / 2 ** 32) }

const KEY = 'tripuxa.preview.v2'
type Store = { me: Me | null; trips: TripFull[]; favs: { key: string; data: unknown }[]; wallet: Fake }
let db: Store
// Кошелёк макета: тот же расчёт, что на сервере, но в памяти браузера
type Fake = { main: string; frozen: boolean; dayLimit: number | null; ops: WalletOp[] }
const OFFERS: Partial<Record<Category, number>> = { stay: 5, food: 3, transport: 2 }
const r2 = (n: number) => Math.round(n * 100) / 100
function fakeWallet(): Fake {
  const main = cur(), at = (d: number, h: number) => { const x = new Date(); x.setDate(x.getDate() - d); x.setHours(h, 20, 0, 0); return x.toISOString() }
  const op = (o: Partial<WalletOp> & Pick<WalletOp, 'kind' | 'amount' | 'at'>): WalletOp => ({ id: uid(), key: '', currency: main, discount: 0, title: '', category: null, local: null, trip: null, ...o })
  const buy = (usd: number, local: string, title: string, category: Category, d: number, h: number) => { const full = r2(usd * FX[main]), off = r2((full * (OFFERS[category] ?? 0)) / 100); return op({ kind: 'pay', amount: r2(off - full), discount: off, title, category, local: local === main ? null : { amount: r2(usd * FX[local]), currency: local }, at: at(d, h) }) }
  return { main, frozen: false, dayLimit: null, ops: [buy(14, 'TRY', 'Karaköy Lokantası', 'food', 1, 20), buy(6, 'TRY', 'Istanbulkart', 'transport', 1, 11), buy(75, 'EUR', 'Booking', 'stay', 3, 15), op({ kind: 'topup', amount: price(600), at: at(4, 10) })] }
}
function walletApi(method: string, path: string | undefined, b: any): WalletState {
  const w = db.wallet, sums = () => { const m: Record<string, number> = { [w.main]: 0 }; for (const o of w.ops) m[o.currency] = r2((m[o.currency] ?? 0) + o.amount); return m }
  const add = (o: Partial<WalletOp>) => w.ops.unshift({ id: uid(), key: b.key, kind: 'pay', currency: w.main, amount: 0, discount: 0, title: '', category: null, local: null, trip: null, at: new Date().toISOString(), ...o })
  const main = (o: WalletOp) => (-o.amount / FX[o.currency]) * FX[w.main], day = new Date().toISOString().slice(0, 10)
  const today = () => w.ops.filter((o) => o.kind === 'pay' && o.at.startsWith(day)).reduce((s, o) => s + main(o), 0)
  if (method === 'PATCH') Object.assign(w, b)
  if (method === 'POST' && !w.ops.some((o) => o.key && o.key === b.key)) {
    if (path === 'topup') add({ kind: 'topup', amount: b.amount })
    if (path === 'swap') {
      const get = r2((b.amount / FX[b.from]) * FX[b.to])
      if ((sums()[b.from] ?? 0) < b.amount) throw 'low_balance'
      add({ kind: 'swap', currency: b.from, amount: -b.amount, local: { amount: get, currency: b.to } }); add({ kind: 'swap', currency: b.to, amount: get, local: { amount: b.amount, currency: b.from } })
    }
    if (path === 'pay') {
      const have = sums(), quote = (c: string) => { const full = r2((b.amount / FX[b.currency]) * FX[c]), off = r2((full * (OFFERS[b.category as Category] ?? 0)) / 100); return { currency: c, discount: off, sum: r2(full - off) } }
      const own = b.currency in have ? quote(b.currency) : null, q = own && own.sum <= have[b.currency] ? own : quote(w.main), trip = db.trips.find((x) => x.id === b.tripId)
      if (w.frozen) throw 'card_frozen'
      if (q.sum > have[q.currency]) throw 'low_balance'
      if (w.dayLimit !== null && today() + quote(w.main).sum > w.dayLimit) throw 'card_limit'
      add({ currency: q.currency, amount: -q.sum, discount: q.discount, title: b.title, category: b.category, local: q.currency === b.currency ? null : { amount: b.amount, currency: b.currency }, trip: trip ? { id: trip.id, title: trip.title } : null })
      if (trip) trip.items.push(item({ kind: b.category === 'shopping' ? 'other' : b.category, title: b.title, cost: r2((q.sum / FX[q.currency]) * FX[trip.currency]) }))
    }
  }
  const have = sums(), month = w.ops.filter((o) => o.kind === 'pay' && o.at.slice(0, 7) === day.slice(0, 7)), by = new Map<Category, number>()
  for (const o of month) by.set(o.category!, r2((by.get(o.category!) ?? 0) + main(o)))
  return {
    mode: 'demo', waiting: false, offers: Object.entries(OFFERS).map(([category, percent]) => ({ category: category as Category, percent })), ops: w.ops,
    wallet: {
      main: w.main, frozen: w.frozen, dayLimit: w.dayLimit, tail: '0042', spentToday: r2(today()), total: r2(Object.entries(have).reduce((s, [c, v]) => s + (v / FX[c]) * FX[w.main], 0)),
      pockets: Object.entries(have).filter(([c, v]) => v > 0 || c === w.main).map(([currency, balance]) => ({ currency, balance })),
      month: { spent: r2([...by.values()].reduce((s, v) => s + v, 0)), saved: r2(month.reduce((s, o) => s + (o.discount / FX[o.currency]) * FX[w.main], 0)), by: [...by].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount) },
    },
  }
}
const item = (o: Partial<Item> & Pick<Item, 'kind' | 'title'>): Item => ({ id: uid(), trip_id: '', day: null, pos: 0, time: null, note: '', lat: null, lon: null, address: '', url: '', photo: '', ref: null, cost: null, booked: false, booking_code: '', ...o })
function first(): Store {
  const ist = destOf('istanbul')!, start = addDays(todayIso(), 12), hl = ist.highlights
  const at = (i: number, day: number, time: string, cost?: number) => item({ kind: hl[i].kind === 'food' ? 'food' : 'sight', title: hl[i].name.ru, lat: hl[i].lat, lon: hl[i].lon, day, time, cost: cost ?? null })
  const p = ist.place
  return { me: null, favs: [], wallet: fakeWallet(), trips: (globalThis as { nativeFile?: unknown }).nativeFile ? [] : [{
    id: 'demo', title: 'Стамбул', place: { id: p.id, name: p.name, cc: p.cc, lat: p.lat, lon: p.lon, iata: p.iata, photo: p.photo }, origin: null, start_date: start, end_date: addDays(start, 4), travelers: 2, budget: price(1600), currency: cur(), notes: '', share_token: null,
    items: [item({ kind: 'flight', title: 'Москва – Стамбул', day: 0, time: '07:25', cost: price(420), booked: true, booking_code: 'DEMO42' }), item({ kind: 'stay', title: 'Отель у Галаты (пример)', day: 0, time: '14:00', cost: price(380), booked: true, booking_code: 'DEMO7' }), at(5, 0, '17:00', price(30)), at(0, 1, '10:00', price(25)), at(2, 1, '12:00', price(20)), at(8, 1, '14:00'), at(4, 1, '16:00'), at(1, 2, '10:00', price(35)), at(3, 2, '14:30'), at(6, 3, '11:00', price(30)), at(7, 3, '15:30')],
  }] }
}
try { db = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? first() } catch { db = first() }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* хранилище недоступно */ } }
const sorted = (t: TripFull): TripFull => ({ ...t, items: [...t.items].sort((a, b) => (a.day ?? 999) - (b.day ?? 999) || (a.time ?? '99').localeCompare(b.time ?? '99')) })

const pois = (place: Place, kinds: string[]): Poi[] => (destOf(place.id)?.highlights ?? []).filter((h) => kinds.includes(h.kind)).map((h) => ({ id: `tx:${h.name.en}`, name: tx(h.name), nameLocal: lang() === 'ru' ? h.name.en : undefined, kind: (h.kind === 'sight' ? 'sights' : h.kind) as Poi['kind'], sort: '', lat: h.lat, lon: h.lon, km: km(place, h), address: '', amenities: [], fame: 1 }))
// Настоящие места из той же базы, что и на сервере; фотографии уменьшены и лежат рядом.
const shots = import.meta.glob<string>('./photos/*.webp', { eager: true, query: '?url', import: 'default' })
type Row = Omit<Poi, 'kind' | 'amenities'> & { names?: { ru?: string; en?: string } }
const real = (place: Place, kind: string): Poi[] => ((found as unknown as Record<string, Record<string, Row[]>>)[place.id]?.[kind] ?? []).map(({ names, ...p }) => ({ ...p, sort: p.sort ?? '', address: p.address ?? '', name: names?.[lang()] || names?.en || p.name, nameLocal: p.name, kind: kind as Poi['kind'], amenities: [], photo: p.photo && shots[`./photos/${p.photo}.webp`] })).sort((a, b) => Number(!!b.photo) - Number(!!a.photo))
const samples = (place: Place, kind: string): Poi[] => {
  const r = seed(place.id + kind), ru = lang() === 'ru', word = ({ food: ru ? 'Ресторан' : 'Restaurant', cafe: ru ? 'Кофейня' : 'Café', bar: ru ? 'Бар' : 'Bar', shopping: ru ? 'Торговый центр' : 'Shopping centre', nature: ru ? 'Парк' : 'Park', sights: ru ? 'Место' : 'Sight' } as Record<string, string>)[kind]
  return Array.from({ length: 8 }, (_, i) => { const lat = place.lat + (r() - 0.5) * 0.03, lon = place.lon + (r() - 0.5) * 0.04; return { id: `s:${kind}${i}`, name: `${word} ${i + 1}`, kind: kind as Poi['kind'], sort: '', lat, lon, km: km(place, { lat, lon }), address: ru ? 'Адрес появится из OpenStreetMap' : 'Address comes from OpenStreetMap', hours: '10:00–22:00', amenities: kind === 'food' ? ['wifi', 'terrace'] : [], fame: 0, rating: kind === 'nature' || kind === 'sights' ? undefined : +(8 + r() * 1.6).toFixed(1) } })
}
const partner = (list: [string, string][]) => list.map(([name, url]) => ({ partner: name.toLowerCase().replace(/[^a-z]+/g, '-'), name, url }))

const plus = (at: string, min: number) => new Date(Date.parse(`${at}Z`) + min * 60e3).toISOString().slice(0, 19)
const calendar = (q: URLSearchParams) => { const days: Record<string, number> = {}; for (let d = q.get('start')!; d <= q.get('end')!; d = addDays(d, 1)) { const p = new URLSearchParams(q); p.set('depart', d); if (q.get('nights')) p.set('ret', addDays(d, Number(q.get('nights')))); const o = flights(p).offers.filter((x) => !q.get('direct') || !x.transfers); if (o.length) days[d] = Math.min(...o.map((x) => x.price)) } return { days } }
const cheapest = (from: string) => ({ directions: dests.filter((d) => d.place.iata && d.place.photo && d.place.iata !== from).slice(0, 6).map((d, i) => { const depart = addDays(todayIso(), 18 + i * 5), ret = addDays(depart, 5), o = flights(new URLSearchParams({ from, to: d.place.iata, depart, ret })).offers[0]; return { to: d.place.iata, name: d.place.name, price: o.price, departAt: o.departAt, returnAt: o.returnAt, transfers: o.transfers } }) })
function flights(q: URLSearchParams) {
  const from = q.get('from')!, to = q.get('to')!, depart = q.get('depart')!, ret = q.get('ret'), nameOf = (c: string) => all.find((p) => p.iata === c)?.name ?? { ru: c, en: c }
  const a = all.find((p) => p.iata === from), b = all.find((p) => p.iata === to), dist = a && b ? km(a, b) : 2500, r = seed(from + to + depart), base = Math.round(dist / 13 + 45)
  const p2 = (n: number) => String(n).padStart(2, '0')
  const offers = Array.from({ length: 9 }, (_, i) => { const tr = i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : i > 6 ? 2 : 0, m = base + tr * (90 + Math.round(r() * 120)), time = () => `T${p2(5 + Math.floor(r() * 17))}:${p2(Math.floor(r() * 12) * 5)}:00`; return { id: String(i), price: price((dist * 0.045 + 45 + r() * 130) * (ret ? 1.8 : 1) * (tr ? 0.85 : 1)), currency: cur(), airline: { code: lang() === 'ru' ? 'АБВ'[i % 3] : 'ABC'[i % 3], name: lang() === 'ru' ? `Авиакомпания ${'АБВ'[i % 3]}` : `Airline ${'ABC'[i % 3]}` }, from, to, ...((at, back) => ({ departAt: at, arriveAt: plus(at, m), returnAt: back, returnArriveAt: back && plus(back, m + 15) }))(depart + time(), ret ? ret + time() : undefined), transfers: tr, returnTransfers: tr, minutes: m, returnMinutes: m + 15, url: 'https://www.aviasales.ru' } }).sort((x, y) => x.price - y.price)
  return { configured: true, exact: true, offers, from: { code: from, name: nameOf(from) }, to: { code: to, name: nameOf(to) }, place: b ?? null, links: partner([['Aviasales', 'https://www.aviasales.ru'], ['Google Flights', 'https://www.google.com/travel/flights'], ['KAYAK', 'https://www.kayak.com/flights']]) }
}
function stays(q: URLSearchParams) {
  const p = placeOf(q.get('place')!), nights = Math.round((parseDay(q.get('checkout')!).getTime() - parseDay(q.get('checkin')!).getTime()) / 864e5), r = seed(p.id), ru = lang() === 'ru'
  const names = ru ? ['Отель у старого рынка', 'Апартаменты с террасой', 'Гостевой дом во дворе', 'Отель на набережной', 'Хостел в центре', 'Бутик-отель «Маяк»', 'Квартира у парка', 'Отель у вокзала', 'Дом с видом', 'Городской отель'] : ['Old Market Hotel', 'Terrace Apartments', 'Courtyard Guest House', 'Waterfront Hotel', 'Central Hostel', 'Lighthouse Boutique', 'Park Flat', 'Station Hotel', 'House with a View', 'City Hotel']
  const types = ['hotel', 'apartment', 'guest_house', 'hotel', 'hostel', 'hotel', 'apartment', 'hotel', 'guest_house', 'hotel'], am = ['wifi', 'pool', 'parking', 'breakfast', 'ac']
  const list = names.map((name, i) => { const lat = p.lat + (r() - 0.5) * 0.04, lon = p.lon + (r() - 0.5) * 0.05, stars = types[i] === 'hotel' ? 3 + Math.floor(r() * 3) : undefined; return { id: `s${i}`, name, type: types[i], lat, lon, km: km(p, { lat, lon }), address: '', stars, rating: +(7.6 + r() * 2).toFixed(1), reviews: 40 + Math.floor(r() * 900), amenities: am.filter(() => r() > 0.4), total: price((types[i] === 'hostel' ? 18 : 45 + (stars ?? 3) * 14 + r() * 40) * nights), currency: cur(), links: partner([['Booking.com', 'https://www.booking.com'], ['Google Hotels', 'https://www.google.com/travel/search']]) } })
  return { configured: true, stays: list, at: '', source: 'liteapi', links: partner([['Booking.com', 'https://www.booking.com'], ['Airbnb', 'https://www.airbnb.com'], ['Google Hotels', 'https://www.google.com/travel/search']]) }
}
function plan(b: { place: string; days: number; travelers: number; pace: number; level: number }) {
  const p = placeOf(b.place), list = pois(p, ['sight', 'nature', 'food']), src = list.length ? list : samples(p, 'sights'), per = b.pace + 2, times = ['10:00', '12:30', '15:30', '18:00']
  const near = [...src].sort((x, y) => x.km - y.km)
  const days = Array.from({ length: b.days }, (_, d) => ({ title: '', items: near.slice(d * per, d * per + per).map((x, i) => ({ kind: x.kind === 'food' ? 'food' : 'sight', title: x.name, day: d, time: times[i], note: '', lat: x.lat, lon: x.lon, address: '', url: '', photo: '', ref: x.id })) }))
  const tiers = raw.daily as unknown as Record<string, number[]>, perDay = price(tiers[destOf(p.id)?.tier ?? 2]?.[b.level] ?? 90), total = perDay * b.days * b.travelers
  return { limited: false, plan: { engine: 'auto', summary: '', days, estimate: { currency: cur(), perDay, total, parts: [['stay', 0.45], ['food', 0.3], ['local', 0.25]].map(([key, s]) => ({ key, amount: Math.round(total * (s as number)) })) } } }
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е')
function handle(method: string, path: string, body: any): unknown {
  const [p, qs = ''] = path.split('?'), q = new URLSearchParams(qs), seg = p.split('/').filter(Boolean).map(decodeURIComponent), [a, id, sub, sid] = seg
  switch (a) {
    case 'config': return { ai: true, flights: true, hotels: true, events: false, ratings: true, email: true, map: { light: MAP(false), dark: MAP(true) } }
    case 'me':
      if (id === 'export') return db
      if (method === 'DELETE') { db = { ...first(), trips: [] }; return { user: null } }
      if (method === 'PATCH' && db.me) Object.assign(db.me, body)
      return { user: db.me }
    case 'auth':
      if (id === 'logout') { db.me = null; return { user: null } }
      if (id === 'login' || id === 'register') { const { theme: _t, ...prefs } = getPrefs(); db.me = { id: 'me', email: body.email, name: body.name ?? '', ...prefs }; return { user: db.me } }
      return { ok: true }
    case 'favorites':
      if (method === 'PUT') db.favs = [{ key: id, data: body }, ...db.favs.filter((f) => f.key !== id)]
      if (method === 'DELETE') db.favs = db.favs.filter((f) => f.key !== id)
      return { favorites: db.favs }
    case 'destinations': return { destinations: dests, routes: raw.routes.map((r) => ({ ...r, days: r.days.length })) }
    case 'search': {
      const s = norm(q.get('q')!)
      const hits = all.filter((x) => norm(x.name.ru).startsWith(s) || norm(x.name.en).startsWith(s) || norm(x.iata) === s || (OLD[x.iata ?? ''] ?? '').startsWith(s)).slice(0, 8).map((place) => ({ type: 'place', place, country: countries[place.cc] }))
      const lands = q.get('countries') ? Object.entries(countries).filter(([, n]) => norm(n.ru).startsWith(s) || norm(n.en).startsWith(s)).slice(0, 3).map(([cc, name]) => ({ type: 'country', cc, name })) : []
      return { hits: [...hits, ...lands] }
    }
    case 'countries': return { cc: id, name: countries[id], places: all.filter((x) => x.cc === id).slice(0, 40) }
    case 'routes': { const r = raw.routes.find((x) => x.id === id)!; return { ...r, days: r.days.map((l) => l.map((i) => destOf(r.slug)!.highlights[i])) } }
    case 'places': {
      const place = placeOf(id), d = destOf(id)
      if (sub === 'about') return { info: null }
      if (sub === 'weather') { const r = seed(id), warm = 27 - Math.abs(place.lat) * 0.4; return { days: Array.from({ length: 7 }, (_, i) => { const max = warm + r() * 5; return { date: addDays(todayIso(), i), max, min: max - 6, rain: 0, symbol: ['clearsky_day', 'cloudy', 'rain', 'fair_day'][Math.floor(r() * 4)] } }) } }
      return { place, country: countries[place.cc], line: d?.line, months: d?.months, tags: d?.tags, highlights: d?.highlights ?? [] }
    }
    case 'flights': return id === 'cheapest' ? cheapest(q.get('from')!) : id === 'calendar' ? calendar(q) : flights(q)
    case 'stays': return id ? { details: null } : stays(q)
    case 'pois': { const place = placeOf(q.get('place')!), k = q.get('kind')!, own = pois(place, k === 'sights' ? ['sight'] : [k]), base = real(place, k); if (base.length) return { items: base, at: '', source: 'tripuxa' }; return { items: own.length > 2 ? own : [...own, ...samples(place, k)], at: '', source: 'osm' } }
    case 'events': return { configured: false, items: [] }
    case 'transport': {
      if (id === 'cars') return { links: partner([['KAYAK', 'https://www.kayak.com/cars'], ['Google', 'https://www.google.com/search?q=car+rental']]), offices: [] }
      if (id === 'local') return { lines: ['M1', 'M2', 'M3', 'M4', 'M5'].map((ref, i) => ({ mode: 'subway', ref, name: ref, color: ['#e4002b', '#00a651', '#0072bc', '#e6007e', '#6f2c91'][i] })).concat(['T1', 'T4', 'T5'].map((ref) => ({ mode: 'tram', ref, name: ref, color: '#8a9aa5' }))), stations: [], airport: null }
      const f = { lat: +q.get('flat')!, lon: +q.get('flon')! }, t = { lat: +q.get('tlat')!, lon: +q.get('tlon')! }, d = km(f, t) * 1.3, line = [[f.lon, f.lat], [t.lon, t.lat]]
      return { straightKm: d, transit: 'https://www.google.com/maps', routes: [['foot', 4.8], ['bike', 15], ['car', 24]].map(([mode, v]) => ({ mode, km: +d.toFixed(1), minutes: Math.max(1, Math.round((d / (v as number)) * 60)), line })) }
    }
    case 'plan': return plan(body)
    case 'wiki': return { info: null }
    case 'click': return null
    case 'rates': return { rates: FX }
    case 'wallet': return walletApi(method, id, body)
    case 'trips': {
      if (!id && method === 'GET') return { trips: [...db.trips].sort((x, y) => (x.start_date ?? '9').localeCompare(y.start_date ?? '9')).map((t) => ({ ...t, items_count: t.items.length, spent: t.items.reduce((s, i) => s + (i.cost ?? 0), 0), booked_count: 0 })) }
      if (!id) { const { items = [], ...rest } = body; const t: TripFull = { id: uid(), origin: null, notes: '', share_token: null, ...rest, items: items.map(item) }; db.trips.push(t); return { trip: sorted(t) } }
      const t = db.trips.find((x) => x.id === id)
      if (!t) throw 'not_found'
      if (sub === 'share') { t.share_token = body.on ? 'demo' : null; return { token: t.share_token } }
      if (sub === 'items') { if (method === 'POST') t.items.push(...body.items.map(item)); else if (method === 'PATCH') Object.assign(t.items.find((i) => i.id === sid)!, body); else t.items = t.items.filter((i) => i.id !== sid) }
      else if (method === 'PATCH') Object.assign(t, body)
      else if (method === 'DELETE') { db.trips = db.trips.filter((x) => x !== t); return { ok: true } }
      return { trip: sorted(t) }
    }
  }
  throw 'not_found'
}
const MAP = (dark: boolean) => ({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': dark ? '#1b262d' : '#e3ebef' } }] })
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function send(method: string, path: string, body?: unknown): Promise<{ status: number; data: unknown }> {
  await wait(/^\/(flights|stays|plan)/.test(path) ? 700 : /^\/(pois|transport)/.test(path) ? 250 : 0)
  try {
    const data = structuredClone(handle(method, path, body && structuredClone(body)))
    if (method !== 'GET') save()
    return { status: 200, data }
  } catch (e) { return { status: e === 'not_found' ? 404 : 500, data: { error: { code: typeof e === 'string' ? e : 'internal' } } } }
}
