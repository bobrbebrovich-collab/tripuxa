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
  must(stays.length && stays.every((s: any) => s.total > 0 && s.demo === true && (s.links[0].partner === 'ostrovok' || s.links[0].url.includes('checkin=2027-02-01'))), `жильё ${slug}`)
  must(plan.estimate.total > 0, `оценка ${slug}`)
}
const ask = '/flights?from=MOW&to=IST&a=524901&b=istanbul&depart=2027-02-01&ret=2027-02-06&adults=2'
const f = await call('GET', ask); must(f.demo && f.offers.length === 8 && f.offers.every((o: any) => o.price > 0 && o.arriveAt > o.departAt && o.url), 'примеры билетов должны быть помечены'); must(f.links[0].url === 'https://www.aviasales.ru/search/MOW0102IST06022?marker=831882', `ссылка на билеты: ${f.links[0].url}`)
must((await call('GET', ask)).offers[0].price === f.offers[0].price, 'цена прыгает')
const cal = await call('GET', ask.replace('?', '/calendar?') + '&start=2027-01-29&count=7'); must(cal.days.length === 7 && cal.days[3].price === f.offers[0].price, 'календарь цен')
const ground = async (a: string, b: string, ride: string) => (await call('GET', `/flights?from=&to=&a=${a}&b=${b}&depart=2027-02-01&adults=1&ride=${ride}`)).offers.length
must(await ground('kazan', 'saint-petersburg', 'train') && await ground('prague', 'venice', 'bus') && !(await ground('kazan', 'tokyo', 'train')) && !(await ground('bali', 'singapore', 'bus')), 'поезда и автобусы')
// Настоящие цены вытесняют примеры
const fare = (d: string, r: string | undefined, p: number) => ({ p, c: 'XX', n: { ru: 'Тест', en: 'Test' }, f: 'SVO', t: 'IST', d: `${d}T10:00:00+03:00`, r: r && `${r}T10:00:00+03:00`, s: 0, rs: 0, m: 240, rm: 245, u: 'https://www.aviasales.ru/x' })
// Сервисы под карту: где оплату не примут, туда не ведём, а Visa и Mastercard получают весь выбор в своей валюте
const names = async (path: string) => { const r = await call('GET', path); return (r.links as { partner: string; url: string }[]) }
const home = (place: string, card: string) => names(`/stays?place=${place}&checkin=2027-02-01&checkout=2027-02-03&adults=2&card=${card}`)
for (const [place, card] of [['istanbul', 'ru'], ['istanbul', 'by'], ['kazan', 'intl'], ['kazan', 'ru']] as const) must((await home(place, card)).every((l) => !['booking', 'airbnb'].includes(l.partner)) && (await home(place, card))[0]!.partner === 'ostrovok', `жильё ${place} с картой ${card}`)
must((await home('istanbul', 'intl'))[0]!.url.includes('selected_currency=RUB'), 'валюта у партнёра')
const air = '/flights?from=BER&to=IST&a=x&b=istanbul&alat=52&alon=13&acc=DE&depart=2027-02-01&ret=2027-02-06&adults=2&ride=plane&card='
must((await names(air + 'intl')).some((l) => l.url.endsWith('/ber/ist/270201/270206/?adultsv2=2&currency=RUB')) && !(await names(air + 'ru')).some((l) => l.partner === 'skyscanner'), 'билеты под карту')
must((await names(air + 'ru')).find((l) => l.partner === 'aviasales')!.url.includes('marker=831882'), 'комиссия за билеты')
must(!(await names(air.replace('acc=DE', 'acc=RU') + 'intl')).some((l) => l.partner === 'skyscanner'), 'Skyscanner не показывает рейсы из России')
box.tripuxaFares('MOW-IST', JSON.stringify({ at: '2027-01-01T00:00:00Z', currency: 'RUB', fares: [fare('2027-02-01', '2027-02-06', 20000), fare('2027-02-03', '2027-02-08', 15000), fare('2027-02-01', undefined, 9000)] }))
const live = await call('GET', ask); must(!live.demo && live.exact && live.offers.length === 1 && live.offers[0].price === 40000, 'настоящие цены'); must((await call('GET', ask.replace('02-01', '02-02'))).exact === false, 'ближайшие даты')
box.tripuxaFares('MOW-IST', 'мусор'); must(!(await call('GET', ask)).demo, 'испорченный файл не должен стирать цены')
must(!(await call('GET', '/trips')).trips.length, 'в приложении не должно быть поездки-примера')
must(!(await call('GET', '/pois?place=99972&kind=food')).items.length, 'выдуманные места')
must((await call('GET', '/wallet')).wallet, 'кошелёк'); must((await call('GET', '/rates')).rates.RUB === 77.7, 'курсы')
await call('POST', '/wallet/topup', { amount: 10, key: 'k' }); must(saved, 'данные не сохраняются')
if (process.env.SHOW) for (const p of process.env.SHOW.split(' ')) console.log(JSON.stringify(await call('GET', p)).slice(0, 700))
console.log(`core.js в порядке, городов ${files.length}`)
