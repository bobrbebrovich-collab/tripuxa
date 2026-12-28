import { afterAll, beforeAll, expect, test } from 'vitest'
import { day, start, trip } from './helper.ts'

let s: Awaited<ReturnType<typeof start>>
beforeAll(async () => { s = await start({ env: { AI_LIMIT_GUEST: '3' } }) })
afterAll(() => s.close())

test('поиск городов: языки, раскладка, коды', async () => {
  const c = s.client(), ids = async (q: string, more = '') => (await c.get(`/search?q=${encodeURIComponent(q)}${more}`)).data.hits
  expect((await ids('рим'))[0].place.id).toBe('rome')
  expect((await ids('Rome'))[0].place.id).toBe('rome')
  expect((await ids('hbv'))[0].place.id).toBe('rome')
  expect((await ids('IST', '&airports=1')).some((h: { code?: string; place?: { iata: string } }) => h.code === 'IST' || h.place?.iata === 'IST')).toBe(true)
  expect((await ids('итал', '&countries=1'))[0].type).toBe('country')
  expect(await ids('ъъъъъ')).toEqual([])
})

test('направления, маршруты, страны', async () => {
  const c = s.client(), d = (await c.get('/destinations')).data
  expect(d.destinations.length).toBeGreaterThan(20)
  for (const r of d.routes) expect((await c.get(`/routes/${r.id}`)).data.days.flat().every(Boolean)).toBe(true)
  for (const x of d.destinations) expect((await c.get(`/places/${x.place.id}`)).status).toBe(200)
  expect((await c.get('/countries/it')).data.places.length).toBeGreaterThan(5)
  expect((await c.get('/countries/zz')).status).toBe(404)
  expect((await c.get('/places/nope')).status).toBe(404)
})

test('билеты: точные даты, запасной месяц, кеш, ошибки', async () => {
  const c = s.client(), url = `/flights?from=MOW&to=ROM&depart=${day(20)}&ret=${day(25)}&currency=RUB`
  const r = (await c.get(url)).data
  expect(r).toMatchObject({ configured: true, exact: true })
  expect(r.offers[0]).toMatchObject({ price: 21000, airline: { name: 'Тестовые авиалинии' } })
  expect(new URL(r.offers[0].url)).toMatchObject({ host: 'www.aviasales.ru' })
  expect(r.offers[0].url).toContain('marker=test')
  const before = s.mock.calls.length
  await c.get(url)
  expect(s.mock.calls.length).toBe(before)
  expect((await c.get(`/flights?from=MOW&to=NYC&depart=${day(20)}&currency=RUB`)).data).toMatchObject({ exact: false })
  for (const bad of [`from=MOW&to=MOW&depart=${day(20)}&currency=RUB`, `from=MOW&to=ROM&depart=2020-01-01&currency=RUB`, `from=MOW&to=ROM&depart=${day(20)}&ret=${day(10)}&currency=RUB`, `from=MOW&to=ROM&depart=x&currency=RUB`]) expect((await c.get(`/flights?${bad}`)).code).toBe('validation')
})

test('билеты: время прилёта по поясам и цены по дням', async () => {
  const c = s.client(), [o] = (await c.get(`/flights?from=MOW&to=ROM&depart=${day(20)}&currency=RUB`)).data.offers
  const winter = /CET|GMT\+1$/.test(new Date(`${day(20)}T12:00:00Z`).toLocaleString('en-US', { timeZone: 'Europe/Rome', timeZoneName: 'shortOffset' }))
  expect(o.arriveAt).toBe(`${day(20)}T${winter ? '11' : '12'}:20:00`)
  const month = `${day(20).slice(0, 7)}-15`, url = (more: string) => `/flights/calendar?from=MOW&to=ROM&start=${day(20).slice(0, 7)}-01&end=${day(20).slice(0, 7)}-28&currency=RUB${more}`
  expect((await c.get(url(''))).data.days).toEqual({ [month]: 18500 })
  expect((await c.get(url('&direct=1'))).data.days).toEqual({ [month]: 21000 })
  expect((await c.get(url('&nights=3'))).data.days).toEqual({})
  expect((await c.get(`/flights/calendar?from=MOW&to=ROM&start=${day(1)}&end=${day(90)}&currency=RUB`)).code).toBe('validation')
})

test('сбой поставщика: свежих данных нет, честная ошибка; старые остаются', async () => {
  const c = s.client(), url = `/flights?from=MOW&to=IST&depart=${day(20)}&currency=RUB`
  s.mock.down.add('api.travelpayouts.com')
  expect(await c.get(url)).toMatchObject({ status: 502, code: 'upstream' })
  s.mock.down.clear()
  expect((await c.get(url)).data.offers).toHaveLength(2)
})

test('жильё с ценами', async () => {
  const c = s.client()
  const r = (await c.get(`/stays?place=rome&checkin=${day(20)}&checkout=${day(24)}&adults=2&currency=RUB`)).data
  expect(r).toMatchObject({ configured: true, source: 'liteapi' })
  expect(r.stays.filter((x: { total: number | null }) => x.total !== null)).toHaveLength(5)
  expect(r.stays.at(-1).total).toBeNull()
  expect(r.stays[0].amenities).toContain('wifi')
  const details = (await c.get('/stays/lite:h0')).data.details
  expect(details.description).not.toMatch(/<|script>/)
  expect((await c.get(`/stays?place=rome&checkin=${day(24)}&checkout=${day(20)}&currency=RUB`)).code).toBe('validation')
})

test('места, события, погода, статья', async () => {
  const c = s.client()
  const sights = (await c.get('/pois?place=rome&kind=sights')).data
  expect(sights).toMatchObject({ source: 'osm' })
  expect(sights.items.length).toBeGreaterThan(10)
  const food = (await c.get('/pois?place=rome&kind=food')).data.items
  expect(food.every((p: { website?: string }) => !p.website || p.website.startsWith('https://'))).toBe(true)
  expect((await c.get(`/events?place=rome&from=${day(1)}&to=${day(9)}`)).data.items[0].name).toBe('Test Concert')
  const days = (await c.get('/places/rome/weather')).data.days
  expect(days.length).toBeGreaterThan(5)
  expect(days[0].symbol).toBe('clearsky')
  expect((await c.get('/places/rome/about')).data.info.extract).toBe('Описание из теста.')
})

test('открытые карты недоступны: остаётся редакционный список, а не выдуманный', async () => {
  s.mock.down = new Set(['overpass-api.de', 'overpass.private.coffee'])
  const c = s.client()
  expect((await c.get('/pois?place=paris&kind=sights')).data.source).toBe('tripuxa')
  expect((await c.get('/pois?place=paris&kind=food')).code).toBe('upstream')
  s.mock.down.clear()
})

test('транспорт', async () => {
  const c = s.client()
  const local = (await c.get('/transport/local?place=rome')).data
  expect(local.lines).toHaveLength(2)
  expect(local.lines.find((l: { ref: string }) => l.ref === '8').color).toBeUndefined()
  expect((await c.get(`/transport/cars?place=rome&from=${day(1)}&to=${day(4)}`)).data.offices).toHaveLength(3)
  const cmp = (await c.get('/transport/compare?flat=41.9&flon=12.4&tlat=41.95&tlon=12.5')).data
  expect(cmp.routes.map((r: { mode: string }) => r.mode)).toEqual(['foot', 'bike', 'car'])
  expect((await c.get('/transport/route?points=41.9,12.4&mode=foot')).code).toBe('validation')
})

test('маршрут от ИИ: только настоящие места; при сбое собирается автоматически', async () => {
  const c = s.client(), ask = { place: 'rome', days: 3, currency: 'RUB', travelers: 2 }
  const a = (await c.post('/plan', ask)).data
  expect(a.plan).toMatchObject({ engine: 'ai', summary: 'Тестовый маршрут' })
  expect(a.plan.days).toHaveLength(3)
  expect(a.plan.days[0].items).toHaveLength(2)
  expect(a.plan.days[0].items[1].time).toBe('')
  expect(a.plan.estimate).toMatchObject({ currency: 'RUB' })
  s.mock.down.add('claude')
  const b = (await c.post('/plan', { ...ask, days: 2 })).data
  s.mock.down.clear()
  expect(b.plan.engine).toBe('auto')
  expect(b.plan.days.every((d: { items: unknown[] }) => d.items.length > 0)).toBe(true)
  const save = await c.post('/trips', trip({ items: a.plan.days.flatMap((d: { items: { time: string }[] }) => d.items.map((i) => ({ ...i, time: i.time || null }))) }))
  expect(save.status).toBe(201)
})

test('лимит ИИ у гостя: дальше маршрут собирается без него', async () => {
  const c = s.client()
  let last: { limited: boolean; plan: { engine: string } } | undefined
  for (let i = 0; i < 8 && !last?.limited; i++) last = (await c.post('/plan', { place: 'rome', days: 1, currency: 'RUB' })).data
  expect(last).toMatchObject({ limited: true, plan: { engine: 'auto' } })
})
