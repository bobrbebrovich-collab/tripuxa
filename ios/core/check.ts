/** Проверяет, что core.js работает без браузерных API, и показывает форму ответов. */
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
let saved: string | null = null
const box: any = vm.createContext({ nativeLoad: () => saved, nativeSave: (s: string) => { saved = s } })
vm.runInContext(readFileSync(new URL('../Resources/core.js', import.meta.url), 'utf8'), box)
const call = (method: string, path: string, body?: object) => new Promise<any>((ok, no) => box.tripuxa(method, path, body ? JSON.stringify(body) : '', 'ru', 'RUB', (s: number, j: string) => (s === 200 ? ok(JSON.parse(j)) : no(new Error(`${method} ${path}: ${s} ${j}`)))))
const show = (name: string, x: unknown) => console.log(name, JSON.stringify(x).slice(0, Number(process.env.LEN ?? 420)))
const d = await call('GET', '/destinations'); show('destination', d.destinations[0]); show('route', d.routes[0])
show('search', (await call('GET', `/search?q=${encodeURIComponent('рим')}`)).hits[0])
show('place', await call('GET', '/places/istanbul')); show('weather', (await call('GET', '/places/istanbul/weather')).days[0])
const f = await call('GET', '/flights?from=MOW&to=IST&depart=2027-02-01&ret=2027-02-06'); show('offer', f.offers[0]); show('links', f.links)
show('cheapest', (await call('GET', '/flights/cheapest?from=MOW')).directions[0]); show('days', (await call('GET', '/flights/calendar?from=MOW&to=IST&start=2027-02-01&end=2027-02-05')).days)
show('stay', (await call('GET', '/stays?place=istanbul&checkin=2027-02-01&checkout=2027-02-05')).stays[0])
for (const k of ['food', 'sights', 'cafe']) show(k, (await call('GET', `/pois?place=istanbul&kind=${k}`)).items[0])
show('local', (await call('GET', '/transport/local?place=istanbul')).lines.slice(0, 2)); show('compare', (await call('GET', '/transport/compare?flat=41&flon=29&tlat=41.05&tlon=29.02')).routes[0])
show('plan', (await call('POST', '/plan', { place: 'istanbul', days: 2, travelers: 2, pace: 1, level: 1 })).plan)
const t = await call('GET', '/trips'); show('trip', t.trips[0]); show('full', (await call('GET', '/trips/demo')).trip.items[0])
const w = await call('GET', '/wallet'); show('wallet', w.wallet); show('op', w.ops[0]); show('after pay', (await call('POST', '/wallet/pay', { amount: 10, currency: 'EUR', title: 'x', category: 'food', key: 'k1', tripId: 'demo' })).ops[0]); show('rates', await call('GET', '/rates'))
if (!saved) throw new Error('данные не сохраняются')
console.log('core.js в порядке')
