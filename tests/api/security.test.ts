import { afterAll, beforeAll, expect, test } from 'vitest'
import { day, start, trip } from './helper.ts'

let s: Awaited<ReturnType<typeof start>>
beforeAll(async () => { s = await start({ keys: false, rateLimit: true }) })
afterAll(() => s.close())

test('без ключей сервис работает и честно говорит, что не подключено', async () => {
  const c = s.client()
  expect((await c.get('/config')).data).toMatchObject({ ai: false, flights: false, hotels: false, events: false, email: false })
  const f = (await c.get(`/flights?from=MOW&to=ROM&depart=${day(20)}&currency=RUB`)).data
  expect(f).toMatchObject({ configured: false, offers: [] })
  expect(f.links.length).toBeGreaterThan(1)
  const h = (await c.get(`/stays?place=rome&checkin=${day(20)}&checkout=${day(24)}&currency=RUB`)).data
  expect(h).toMatchObject({ configured: false, source: 'osm' })
  expect(h.stays.every((x: { total: null; rating?: number }) => x.total === null && x.rating === undefined)).toBe(true)
  expect((await c.get(`/events?place=rome&from=${day(1)}&to=${day(9)}`)).data).toEqual({ configured: false, items: [] })
  expect((await c.post('/auth/forgot', { email: 'a@example.com' })).code).toBe('not_configured')
  expect((await c.post('/plan', { place: 'rome', days: 3, currency: 'RUB' })).data.plan.engine).toBe('auto')
})

test('запросы с чужих сайтов отклоняются', async () => {
  const c = s.client()
  expect((await c.call('POST', '/trips', trip(), { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
  expect((await c.call('POST', '/trips', trip(), { origin: 'https://evil.example' })).status).toBe(403)
  expect((await c.call('POST', '/trips', trip(), { origin: 'null' })).status).toBe(403)
  expect((await c.call('POST', '/trips', 'title=x', { 'content-type': 'text/plain' })).status).toBeGreaterThanOrEqual(400)
})

test('заголовки, cookie и ошибки не выдают лишнего', async () => {
  const c = s.client()
  const res = await s.app.inject({ method: 'POST', url: '/api/trips', payload: trip() })
  const cookie = String(res.headers['set-cookie'])
  expect(cookie).toMatch(/HttpOnly/)
  expect(cookie).toMatch(/SameSite=Lax/)
  const me = await c.get('/me')
  expect(me.headers['cache-control']).toBe('no-store')
  expect(me.headers['content-security-policy']).toContain("script-src 'self'")
  expect(me.headers['x-content-type-options']).toBe('nosniff')
  expect((await c.get('/nothing')).status).toBe(404)
  expect((await c.call('POST', '/trips', '{bad', { 'content-type': 'application/json' })).status).toBe(400)
  expect((await c.get("/trips/1' OR '1'='1")).status).toBe(401)
  expect((await c.get(`/search?q=${encodeURIComponent("'; DROP TABLE users;--")}`)).status).toBe(200)
})

test('перебор пароля ограничен', async () => {
  const codes: (string | undefined)[] = []
  for (let i = 0; i < 22; i++) codes.push((await s.client().post('/auth/login', { email: 'victim@example.com', password: `guess ${i}` })).code)
  expect(codes[0]).toBe('bad_credentials')
  expect(codes.at(-1)).toBe('rate_limited')
  expect((await s.client().get('/health')).status).toBe(200)
})
