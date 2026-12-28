import { afterAll, beforeAll, expect, test } from 'vitest'
import { start } from './helper.ts'

let s: Awaited<ReturnType<typeof start>>
beforeAll(async () => { s = await start({ env: { CARD_MODE: 'soon' } }) })
afterAll(() => s.close())

test('пока нет банка-партнёра, работает только список ожидания', async () => {
  const c = s.client(), key = 'test-key-1'
  expect((await c.get('/wallet')).data).toEqual({ mode: 'soon', waiting: false, offers: [], wallet: null, ops: [] })
  expect((await c.post('/wallet/wait')).status).toBe(401)
  await c.post('/auth/register', { email: 'wait@example.com', password: 'correct horse 1', name: '' })
  expect((await c.post('/wallet/wait')).data.waiting).toBe(true)
  expect((await c.post('/wallet/wait')).data.waiting).toBe(true)
  for (const [path, body] of [['', { currency: 'RUB' }], ['/topup', { amount: 5, key }], ['/swap', { amount: 5, key, from: 'RUB', to: 'EUR' }], ['/pay', { amount: 5, currency: 'RUB', category: 'other', title: 'x', key }]] as const) expect((await c.post(`/wallet${path}`, body)).code).toBe('not_configured')
})
