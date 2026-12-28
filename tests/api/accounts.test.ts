import { afterAll, beforeAll, expect, test } from 'vitest'
import { day, start, trip } from './helper.ts'

let s: Awaited<ReturnType<typeof start>>
beforeAll(async () => { s = await start() })
afterAll(() => s.close())
const pass = 'correct horse 1'

test('гость сохраняет поездку, регистрируется и ничего не теряет', async () => {
  const a = s.client()
  expect((await a.get('/me')).data.user).toBeNull()
  expect(a.cookie).toBe('')
  const made = await a.post('/trips', trip())
  expect(made.status).toBe(201)
  expect(made.data.trip.items).toHaveLength(2)
  const guestCookie = a.cookie
  const reg = await a.post('/auth/register', { email: ' Anna@Example.com ', password: pass, name: 'Анна' })
  expect(reg.data.user).toMatchObject({ email: 'anna@example.com', name: 'Анна' })
  expect(JSON.stringify(reg.data)).not.toMatch(/hash/)
  expect(a.cookie).not.toBe(guestCookie)
  expect((await a.get('/trips')).data.trips).toHaveLength(1)
  const old = s.client(); old.cookie = guestCookie
  expect((await old.get('/me')).data.user).toBeNull()
})

test('вход с другого устройства видит те же поездки и забирает гостевые', async () => {
  const b = s.client()
  await b.post('/trips', trip({ title: 'Гостевая' }))
  await b.put('/favorites/place%3Arome', { type: 'place', title: 'Рим', lat: 1, lon: 1, placeId: 'rome' })
  expect((await b.post('/auth/login', { email: 'anna@example.com', password: 'wrong password' })).code).toBe('bad_credentials')
  expect((await b.post('/auth/login', { email: 'nobody@example.com', password: pass })).code).toBe('bad_credentials')
  expect((await b.post('/auth/login', { email: 'ANNA@example.com', password: pass })).status).toBe(200)
  expect((await b.get('/trips')).data.trips.map((t: { title: string }) => t.title).sort()).toEqual(['Гостевая', 'Рим'])
  expect((await b.get('/favorites')).data.favorites).toHaveLength(1)
  await b.post('/auth/logout')
  expect((await b.get('/trips')).data.trips).toHaveLength(0)
})

test('повторная регистрация и плохие данные отклоняются', async () => {
  const c = s.client()
  expect((await c.post('/auth/register', { email: 'anna@example.com', password: pass })).code).toBe('email_taken')
  expect((await c.post('/auth/register', { email: 'x', password: pass })).code).toBe('validation')
  expect((await c.post('/auth/register', { email: 'x@example.com', password: 'short' })).code).toBe('validation')
})

test('чужие поездки недоступны', async () => {
  const owner = s.client(), other = s.client()
  const { id, items } = (await owner.post('/trips', trip())).data.trip
  await other.post('/trips', trip())
  for (const r of [await other.get(`/trips/${id}`), await other.patch(`/trips/${id}`, { title: 'x' }), await other.del(`/trips/${id}`), await other.post(`/trips/${id}/items`, { items: [{ kind: 'other', title: 'x' }] }), await other.patch(`/trips/${id}/items/${items[0].id}`, { title: 'x' }), await other.del(`/trips/${id}/items/${items[0].id}`), await other.post(`/trips/${id}/share`, { on: true })]) expect(r.status).toBe(404)
  const own = (await other.get('/trips')).data.trips[0].id
  expect((await other.patch(`/trips/${own}/items/${items[0].id}`, { title: 'x' })).status).toBe(404)
  expect((await owner.get(`/trips/${id}`)).data.trip.items[0].title).toBe('Колизей')
  expect((await s.client().get(`/trips/${id}`)).status).toBe(401)
})

test('правка поездки: даты, места, бюджет', async () => {
  const a = s.client()
  const { id, items } = (await a.post('/trips', trip())).data.trip
  let t = (await a.post(`/trips/${id}/items`, { items: [{ kind: 'food', title: 'Ужин', day: 3, time: '19:30', cost: 2500.5 }] })).data.trip
  expect(t.items.at(-1)).toMatchObject({ day: 3, time: '19:30', cost: 2500.5 })
  t = (await a.patch(`/trips/${id}/items/${items[0].id}`, { note: 'купить билет' })).data.trip
  expect(t.items.find((i: { id: string }) => i.id === items[0].id)).toMatchObject({ note: 'купить билет', cost: 1500, title: 'Колизей' })
  t = (await a.patch(`/trips/${id}`, { end_date: day(31), budget: 100000 })).data.trip
  expect(t.items.find((i: { title: string }) => i.title === 'Ужин').day).toBeNull()
  expect(t.budget).toBe(100000)
  expect((await a.patch(`/trips/${id}`, { end_date: day(1) })).code).toBe('validation')
  expect((await a.patch(`/trips/${id}/items/${items[0].id}`, { url: 'javascript:alert(1)' })).code).toBe('validation')
  expect((await a.post('/trips', trip({ start_date: '2027-02-31' }))).code).toBe('validation')
  expect((await a.get('/trips')).data.trips[0]).toMatchObject({ items_count: 3, spent: 4000.5, booked_count: 1 })
  expect((await a.del(`/trips/${id}`)).status).toBe(200)
  expect((await a.get(`/trips/${id}`)).status).toBe(404)
})

test('ссылка на поездку не раскрывает брони и заметки', async () => {
  const a = s.client(), b = s.client()
  const { id } = (await a.post('/trips', trip({ budget: 777, notes: 'личные заметки', items: [{ kind: 'sight', title: 'Колизей', day: 0, note: 'личное', cost: 1, url: 'https://private.example/ticket' }, { kind: 'stay', title: 'Мой отель', address: 'тайный адрес' }, { kind: 'food', title: 'Стол', booked: true }] }))).data.trip
  const { share_token } = (await a.post(`/trips/${id}/share`, { on: true })).data
  const seen = await b.get(`/shared/${share_token}`)
  expect(seen.data.trip.items.map((i: { title: string }) => i.title)).toEqual(['Колизей'])
  expect(JSON.stringify(seen.data)).not.toMatch(/личн|777|private|Мой отель|тайный|user_id/)
  const copy = await b.post(`/shared/${share_token}/copy`)
  expect(copy.data.trip.id).not.toBe(id)
  expect((await b.get('/trips')).data.trips).toHaveLength(1)
  await a.post(`/trips/${id}/share`, { on: false })
  expect((await b.get(`/shared/${share_token}`)).status).toBe(404)
})

test('восстановление и смена пароля', async () => {
  const a = s.client()
  await a.post('/auth/register', { email: 'reset@example.com', password: pass })
  expect((await a.post('/auth/forgot', { email: 'nobody@example.com' })).data).toEqual({ ok: true })
  expect((await a.post('/auth/forgot', { email: 'reset@example.com' })).data).toEqual({ ok: true })
  await expect.poll(() => s.mock.mails.length).toBe(1)
  const token = /token=([\w-]+)/.exec(s.mock.mails[0].text)![1]
  const b = s.client()
  expect((await b.post('/auth/reset', { token, password: 'new password 2' })).status).toBe(200)
  expect((await b.post('/auth/reset', { token, password: 'new password 3' })).status).toBe(404)
  expect((await a.get('/me')).data.user).toBeNull()
  expect((await b.post('/auth/password', { old: 'nope', password: 'new password 4' })).code).toBe('bad_credentials')
  expect((await b.post('/auth/password', { old: 'new password 2', password: 'new password 4' })).status).toBe(200)
  expect((await s.client().post('/auth/login', { email: 'reset@example.com', password: 'new password 4' })).status).toBe(200)
})

test('выгрузка и удаление данных', async () => {
  const a = s.client()
  await a.post('/trips', trip())
  await a.post('/auth/register', { email: 'gone@example.com', password: pass })
  const out = await a.get('/me/export')
  expect(out.data.trips[0].items).toHaveLength(2)
  expect(JSON.stringify(out.data)).not.toMatch(/password|token_hash/)
  expect((await a.del('/me', { password: 'wrong' })).code).toBe('bad_credentials')
  expect((await a.del('/me', { password: pass })).status).toBe(200)
  expect(await s.db.query(`SELECT 1 FROM users WHERE email = 'gone@example.com'`)).toHaveLength(0)
  const g = s.client()
  await g.post('/trips', trip())
  expect((await g.del('/me')).status).toBe(200)
})

test('настройки профиля', async () => {
  const a = s.client()
  const r = await a.patch('/me', { currency: 'EUR', interests: ['food'], home: { code: 'MOW', name: { ru: 'Москва', en: 'Moscow' }, cc: 'RU' } })
  expect(r.data.user).toMatchObject({ currency: 'EUR', interests: ['food'], home: { code: 'MOW' } })
  expect((await a.get('/me')).data.user).toMatchObject({ currency: 'EUR', interests: ['food'], home: { code: 'MOW' } })
  expect((await a.patch('/me', { home: null })).data.user.home).toBeNull()
  expect((await a.patch('/me', { email: 'hack@example.com', id: 'x' })).data.user.email).toBeNull()
})
