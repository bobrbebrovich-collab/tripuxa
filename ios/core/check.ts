/** Проверяет core.js без браузерных API: все города, настоящие места, сборка маршрута, поездка и кошелёк. */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import vm from 'node:vm'
const root = new URL('../../', import.meta.url)
let saved: string | null = null
const file = (id: string) => { const u = new URL(`server/data/places/${id}.json`, root); return existsSync(u) ? readFileSync(u, 'utf8') : null }
const box: any = vm.createContext({ nativeLoad: () => saved, nativeSave: (s: string) => { saved = s }, nativeFile: file })
vm.runInContext(readFileSync(new URL('../Resources/core.js', import.meta.url), 'utf8'), box)
const call = (method: string, path: string, body?: object) => new Promise<any>((ok, no) => box.tripuxa(method, path, body ? JSON.stringify(body) : '', 'ru', 'RUB', (s: number, j: string) => (s === 200 ? ok(JSON.parse(j)) : no(new Error(`${method} ${path}: ${s} ${j}`)))))
const must = (x: unknown, what: string) => { if (!x) throw new Error(what) }
box.tripuxaRates(JSON.stringify({ USD: 1, RUB: 77.7, EUR: 0.85, TRY: 42 }))
const { destinations } = await call('GET', '/destinations'), files = readdirSync(new URL('server/data/places/', root)).map((f) => f.slice(0, -5))
for (const slug of files) {
  must(destinations.some((d: any) => d.place.id === slug), `нет направления ${slug}`)
  const days = 3, { plan } = await call('POST', '/plan', { place: slug, days, travelers: 2, pace: 1, level: 1 }), items = plan.days.flatMap((d: any) => d.items), stays = (await call('GET', `/stays?place=${slug}&checkin=2027-02-01&checkout=2027-02-05&adults=2`)).stays
  must(plan.days.length === days && items.length >= 3, `пустой маршрут ${slug}`); must(new Set(items.map((i: any) => i.ref)).size === items.length, `повтор в маршруте ${slug}`)
  must(stays.length && stays.every((s: any) => s.total === null && s.links[0].url.includes('checkin=2027-02-01')), `жильё ${slug}`)
  must(plan.estimate.total > 0, `оценка ${slug}`)
}
const f = await call('GET', '/flights?from=MOW&to=IST&depart=2027-02-01&ret=2027-02-06&adults=2'); must(!f.configured && !f.offers.length && f.links[0].url === 'https://www.aviasales.ru/search/MOW0102IST06022', `ссылка на билеты: ${f.links[0].url}`)
must(!(await call('GET', '/trips')).trips.length, 'в приложении не должно быть поездки-примера')
must(!(await call('GET', '/pois?place=99972&kind=food')).items.length, 'выдуманные места')
must((await call('GET', '/wallet')).wallet, 'кошелёк'); must((await call('GET', '/rates')).rates.RUB === 77.7, 'курсы')
await call('POST', '/wallet/topup', { amount: 10, key: 'k' }); must(saved, 'данные не сохраняются')
if (process.env.SHOW) for (const p of process.env.SHOW.split(' ')) console.log(JSON.stringify(await call('GET', p)).slice(0, 700))
console.log(`core.js в порядке, городов ${files.length}`)
