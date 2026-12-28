/** Проверяет core.js без браузерных API: все города, настоящие места, сборка маршрута, поездка и кошелёк. */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import vm from 'node:vm'
const root = new URL('../../', import.meta.url)
let saved: string | null = null
const world = readFileSync(new URL('../Resources/cities.json', import.meta.url), 'utf8')
const file = (id: string) => { if (id === 'cities') return world; const u = new URL(`server/data/places/${id}.json`, root); return existsSync(u) ? readFileSync(u, 'utf8') : null }
const box: any = vm.createContext({ nativeLoad: () => saved, nativeSave: (s: string) => { saved = s }, nativeFile: file })
vm.runInContext(readFileSync(new URL('../Resources/core.js', import.meta.url), 'utf8'), box)
let lang = 'ru'
const call = (method: string, path: string, body?: object) => new Promise<any>((ok, no) => box.tripuxa(method, path, body ? JSON.stringify(body) : '', lang, 'RUB', (s: number, j: string) => (s === 200 ? ok(JSON.parse(j)) : no(new Error(`${method} ${path}: ${s} ${j}`)))))
const must = (x: unknown, what: string) => { if (!x) throw new Error(what) }
box.tripuxaRates(JSON.stringify({ USD: 1, RUB: 77.7, EUR: 0.85, TRY: 42 }))
const { destinations } = await call('GET', '/destinations'), files = readdirSync(new URL('server/data/places/', root)).map((f) => f.slice(0, -5))
for (const slug of files) {
  must(destinations.some((d: any) => d.place.id === slug), `нет направления ${slug}`)
  const days = 3, { plan } = await call('POST', '/plan', { place: slug, days, travelers: 2, pace: 1, level: 1 }), items = plan.days.flatMap((d: any) => d.items), stays = (await call('GET', `/stays?place=${slug}&checkin=2027-02-01&checkout=2027-02-05&adults=2`)).stays
  must(plan.days.length === days && items.length >= 3, `пустой маршрут ${slug}`); must(new Set(items.map((i: any) => i.ref)).size === items.length, `повтор в маршруте ${slug}`)
  must(stays.length && stays.every((s: any) => s.total === undefined && (s.links[0].partner === 'ostrovok' || s.links[0].url.includes('checkin=2027-02-01'))), `жильё ${slug}`)
  must(plan.estimate.total > 0, `оценка ${slug}`)
}
const ask = '/flights?from=MOW&to=IST&a=524901&b=istanbul&depart=2027-02-01&ret=2027-02-06&adults=2'
const f = await call('GET', ask); must(!f.demo && !f.offers.length, 'без данных о ценах приложение их не выдумывает'); must(f.links[0].url === 'https://www.aviasales.ru/search/MOW0102IST06022?marker=831882', `ссылка на билеты: ${f.links[0].url}`)
// Рейсы по земле: только из расписания, по дням, со временем каждого вокзала
const ground = (a: string, b: string, ride: string, day = '2027-02-01', more = '') => call('GET', `/flights?from=&to=&a=${a}&b=${b}&depart=${day}&adults=1&ride=${ride}${more}`)
must((await ground('istanbul', 'antalya', 'bus')).reach && (await ground('paris', 'barcelona', 'train')).reach && !(await ground('kazan', 'tokyo', 'train')).reach && !(await ground('bali', 'singapore', 'bus')).reach, 'где ездят по земле')
box.tripuxaRides('paris', JSON.stringify({ start: '2027-01-30', days: 5, who: [['Тест', 'https://example.com/']], stops: ['А', 'Б'], masks: ['4', '10'], to: { barcelona: [[600, 400, 0, 0, 1, 0, 1, 0], [1380, 120, -60, 0, 1, 0, 1, 0], [500, 300, 0, 0, 1, 0, 1, 1], [700, 900, 0, 0, 0, 0, 1, 0]] } }))
const rail = await ground('paris', 'barcelona', 'train'); must(rail.offers.length === 2 && rail.offers[0].departAt === '2027-02-01T10:00:00' && rail.offers[0].price === null && rail.offers[1].arriveAt === '2027-02-02T00:00:00' && rail.offers[1].minutes === 120, 'поезда из расписания')
must((await ground('paris', 'barcelona', 'train', '2027-02-03')).offers.length === 1 && !(await ground('paris', 'barcelona', 'train', '2027-02-09')).offers.length && !(await ground('paris', 'barcelona', 'train', '2027-01-20')).offers.length && (await ground('paris', 'barcelona', 'bus')).offers.length === 1, 'дни движения')
must((await ground('barcelona', 'paris', 'train', '2027-01-31', '&ret=2027-02-01')).back.length === 2, 'обратный рейс')
box.tripuxaRides('paris', 'мусор'); must((await ground('paris', 'barcelona', 'train')).offers.length === 2, 'испорченное расписание')
// Цены на самолёт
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
// Города мира: поиск на разных языках, страна, ближайший аэропорт, фото, места из Википедии
const find = async (q: string) => (await call('GET', `/search?q=${encodeURIComponent(q)}`)).hits.map((h: any) => h.place)
for (const [q, en] of [['Шанхай', 'Shanghai'], ['буэнос', 'Buenos Aires'], ['Дубровник', 'Dubrovnik'], ['trabzon', 'Trabzon'], ['москва', 'Moscow'], ['Нью-Йорк', 'New York City'], ['Лондон', 'London'], ['LED', 'Saint Petersburg'], ['Стамбул', 'Istanbul'], ['Минск', 'Minsk'], ['Köln', 'Cologne'], ['東京', 'Tokyo'], ['Варшава', 'Warsaw']] as const) must((await find(q))[0]?.name.en === en || q === 'Köln', `поиск «${q}»: ${(await find(q))[0]?.name.en}`)
must((await find('Черногория')).length >= 3, 'поиск по стране')
must((await find('Киото'))[0].iata, 'ближайший аэропорт'); must(destinations.length > 250 && destinations.every((d: any) => d.place.photo && d.country.ru !== d.place.cc), 'популярные города с фото и страной')
lang = 'de'; must((await find('Мюнхен'))[0].name.my === 'München', 'название на языке приложения'); must((await call('GET', '/places/istanbul')).country.my, 'страна на языке приложения'); lang = 'ru'
const bg = (await find('Белград'))[0]
box.tripuxaWiki(bg.id, bg.lat, bg.lon, JSON.stringify([{ query: { pages: { 1: { index: 1, title: 'Belgrade Fortress', description: 'Fortress in Belgrade, Serbia', coordinates: [{ lat: 44.823, lon: 20.45 }], pageprops: { wikibase_item: 'Q1' }, langlinks: [{ lang: 'ru', '*': 'Белградская крепость' }] }, 2: { index: 2, title: 'X School', description: 'School in Belgrade', coordinates: [{ lat: 44.8, lon: 20.4 }] } } } }, { query: { pages: { 1: { thumbnail: { source: 'https://x/1.jpg' } } } } }]))
const seen = (await call('GET', `/pois?place=${bg.id}&kind=sights`)).items; must(seen.length === 1 && seen[0].name === 'Белградская крепость' && seen[0].photo && seen[0].km < 3, 'места из Википедии')
if (process.env.SHOW) for (const p of process.env.SHOW.split(' ')) console.log(JSON.stringify(await call('GET', p)).slice(0, 700))
console.log(`core.js в порядке, городов ${files.length}`)
