import { afterAll, beforeAll, expect, test } from 'vitest'
import { day, start, trip } from './helper.ts'

let s: Awaited<ReturnType<typeof start>>
beforeAll(async () => { s = await start({ env: { CARD_MODE: 'demo' } }) })
afterAll(() => s.close())
let n = 0
const key = () => `test-key-${++n}`
// Курс имитации: 1 USD = 90 RUB = 0,9 EUR, то есть 10 EUR = 1000 RUB
async function holder(currency = 'RUB', money = 10_000) {
  const c = s.client()
  await c.post('/auth/register', { email: `w${++n}@example.com`, password: 'correct horse 1', name: '' })
  await c.post('/wallet', { currency })
  if (money) await c.post('/wallet/topup', { amount: money, key: key() })
  return c
}
const pay = (more: object = {}) => ({ amount: 1000, currency: 'RUB', title: 'Сувениры', category: 'other', key: key(), ...more })
const balance = async (c: Awaited<ReturnType<typeof holder>>) => Object.fromEntries((await c.get('/wallet')).data.wallet.pockets.map((p: { currency: string; balance: number }) => [p.currency, p.balance]))

test('кошелёк открывает только человек с аккаунтом, второго не бывает', async () => {
  const guest = s.client()
  expect((await guest.get('/wallet')).data).toMatchObject({ mode: 'demo', wallet: null })
  expect((await guest.post('/wallet', { currency: 'RUB' })).status).toBe(401)
  await guest.post('/trips', trip())
  expect((await guest.post('/wallet', { currency: 'RUB' })).status).toBe(401)
  const c = await holder('EUR', 50), again = (await c.post('/wallet', { currency: 'USD' })).data.wallet
  expect(again).toMatchObject({ main: 'EUR', total: 50, frozen: false, pockets: [{ currency: 'EUR', balance: 50 }] })
})

test('покупка в чужой валюте идёт по курсу, скидка вычитается и видна в тратах месяца', async () => {
  const c = await holder(), r = (await c.post('/wallet/pay', pay({ amount: 10, currency: 'EUR', category: 'stay' }))).data
  expect(r.ops[0]).toMatchObject({ kind: 'pay', currency: 'RUB', amount: -950, discount: 50, local: { amount: 10, currency: 'EUR' } })
  expect(r.wallet).toMatchObject({ total: 9050, spentToday: 950, month: { spent: 950, saved: 50, by: [{ category: 'stay', amount: 950 }] } })
  expect((await c.post('/wallet/pay', pay({ currency: 'XXX' }))).code).toBe('validation')
})

test('обмен и оплата со счёта в валюте страны', async () => {
  const c = await holder()
  expect((await c.post('/wallet/swap', { amount: 2000, from: 'RUB', to: 'EUR', key: key() })).status).toBe(200)
  expect(await balance(c)).toEqual({ RUB: 8000, EUR: 20 })
  expect((await c.get('/wallet')).data.wallet.total).toBe(10_000)
  const r = (await c.post('/wallet/pay', pay({ amount: 15, currency: 'EUR' }))).data
  expect(r.ops[0]).toMatchObject({ currency: 'EUR', amount: -15, local: null })
  // На счёте в евро осталось 5: покупка на 8 целиком уходит с основного
  await c.post('/wallet/pay', pay({ amount: 8, currency: 'EUR' }))
  expect(await balance(c)).toEqual({ RUB: 7200, EUR: 5 })
  expect((await c.post('/wallet/swap', { amount: 6, from: 'EUR', to: 'RUB', key: key() })).code).toBe('low_balance')
  expect((await c.post('/wallet/swap', { amount: 6, from: 'RUB', to: 'RUB', key: key() })).code).toBe('validation')
  expect((await c.post('/wallet/swap', { amount: 0.01, from: 'RUB', to: 'EUR', key: key() })).code).toBe('validation')
})

test('одновременные операции не тратят одни и те же деньги', async () => {
  const c = await holder('RUB', 2500)
  const all = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? c.post('/wallet/pay', pay()) : c.post('/wallet/swap', { amount: 1000, from: 'RUB', to: 'EUR', key: key() }))))
  expect(all.filter((r) => r.status === 200)).toHaveLength(2)
  expect(all.filter((r) => r.code === 'low_balance')).toHaveLength(8)
  expect((await balance(c)).RUB).toBe(500)
})

test('повтор запроса не списывает и не зачисляет дважды', async () => {
  const c = await holder(), p = pay(), t = { amount: 100, key: key() }, x = { amount: 1000, from: 'RUB', to: 'EUR', key: key() }
  await Promise.all([p, p].map((b) => c.post('/wallet/pay', b)).concat([t, t].map((b) => c.post('/wallet/topup', b)), [x, x].map((b) => c.post('/wallet/swap', b))))
  expect(await balance(c)).toEqual({ RUB: 8100, EUR: 10 })
  expect((await c.get('/wallet')).data.ops).toHaveLength(5)
})

test('заморозка, дневной лимит и неверные суммы', async () => {
  const c = await holder()
  await c.patch('/wallet', { frozen: true })
  expect((await c.post('/wallet/pay', pay())).code).toBe('card_frozen')
  await c.patch('/wallet', { frozen: false, dayLimit: 1500 })
  expect((await c.post('/wallet/pay', pay())).status).toBe(200)
  expect((await c.post('/wallet/pay', pay())).code).toBe('card_limit')
  expect((await c.patch('/wallet', { dayLimit: null })).data.wallet.dayLimit).toBeNull()
  expect((await c.post('/wallet/pay', pay())).data.wallet.total).toBe(8000)
  for (const amount of [0, -5, 0.001, 1e12, '5', null]) for (const path of ['/wallet/pay', '/wallet/topup']) expect((await c.post(path, { ...pay(), amount })).code).toBe('validation')
})

test('покупка попадает в бюджет своей поездки, в чужую не попадает и денег не списывает', async () => {
  const c = await holder(), mine = (await c.post('/trips', trip({ start_date: day(-1), end_date: day(2), items: [] }))).data.trip.id
  const r = (await c.post('/wallet/pay', pay({ title: 'Ужин', category: 'food', tripId: mine }))).data
  expect(r.ops[0]).toMatchObject({ amount: -970, trip: { id: mine, title: 'Рим' } })
  expect((await c.get(`/trips/${mine}`)).data.trip.items).toMatchObject([{ kind: 'food', title: 'Ужин', day: 1, cost: 970 }])
  const other = await holder()
  expect((await other.post('/wallet/pay', pay({ tripId: mine }))).code).toBe('not_found')
  expect((await other.get('/wallet')).data).toMatchObject({ wallet: { total: 10_000 }, ops: [{ kind: 'topup' }] })
  await c.del(`/trips/${mine}`)
  expect((await c.get('/wallet')).data.ops[0].trip).toBeNull()
})

test('копейки не теряются, без курса доступны свои деньги', async () => {
  const a = await holder('RUB', 0), b = await holder('RUB', 0)
  for (let i = 0; i < 10; i++) await a.post('/wallet/topup', { amount: 0.1, key: key() })
  expect(await balance(a)).toEqual({ RUB: 1 })
  expect((await b.get('/wallet')).data).toMatchObject({ wallet: { total: 0 }, ops: [] })
})
