import { randomBytes } from 'node:crypto'
import type { InjectOptions } from 'fastify'
import pg from 'pg'
import { startMock } from '../mock-upstream.ts'

/** Сервер с чистой базой. С TEST_DATABASE_URL те же тесты идут на настоящем Postgres. */
export async function start(options: { keys?: boolean; rateLimit?: boolean; env?: Record<string, string> } = {}) {
  const mock = await startMock(), keys = options.keys !== false
  Object.assign(process.env, {
    UPSTREAM_OVERRIDE: mock.url, ANTHROPIC_BASE_URL: `${mock.url}/claude`, PUBLIC_URL: 'http://localhost', DATABASE_URL: '',
    ...Object.fromEntries(['ANTHROPIC_API_KEY', 'TRAVELPAYOUTS_TOKEN', 'TRAVELPAYOUTS_MARKER', 'LITEAPI_KEY', 'TICKETMASTER_KEY', 'RESEND_API_KEY'].map((k) => [k, keys ? 'test' : ''])), FOURSQUARE_KEY: '', LITEAPI_WHITELABEL_URL: '', ...options.env,
  })
  const [{ buildApp }, { openDb }] = await Promise.all([import('../../server/app.ts'), import('../../server/db.ts')])
  const admin = process.env.TEST_DATABASE_URL
  let url = ''
  if (admin) {
    const name = `t_${randomBytes(6).toString('hex')}`, c = new pg.Client(admin)
    await c.connect(); await c.query(`CREATE DATABASE ${name}`); await c.end()
    url = Object.assign(new URL(admin), { pathname: `/${name}` }).href
  }
  const db = await openDb(url, null), app = await buildApp(db, { rateLimit: options.rateLimit ?? false })
  await app.ready()
  const client = () => {
    let cookie = ''
    const call = async (method: string, path: string, payload?: unknown, headers: Record<string, string> = {}) => {
      const res = await app.inject({ method, url: `/api${path}`, payload, headers: { ...(cookie ? { cookie } : {}), ...headers } } as InjectOptions)
      for (const c of res.cookies) if (c.name === 'tripuxa_session') cookie = c.value ? `${c.name}=${c.value}` : ''
      let data: any = null
      try { data = res.json() } catch { data = res.body }
      return { status: res.statusCode, data, headers: res.headers, code: data?.error?.code as string | undefined }
    }
    return { call, get: (p: string) => call('GET', p), post: (p: string, b?: unknown) => call('POST', p, b), patch: (p: string, b?: unknown) => call('PATCH', p, b), put: (p: string, b?: unknown) => call('PUT', p, b), del: (p: string, b?: unknown) => call('DELETE', p, b), get cookie() { return cookie }, set cookie(v) { cookie = v } }
  }
  return { mock, db, app, client, close: async () => { await app.close(); await db.close(); await mock.close() } }
}
export const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
export const rome = { id: 'rome', name: { ru: 'Рим', en: 'Rome' }, cc: 'IT', lat: 41.89, lon: 12.48 }
export const trip = (more: object = {}) => ({ title: 'Рим', currency: 'RUB', place: rome, start_date: day(30), end_date: day(33), items: [{ kind: 'sight', title: 'Колизей', day: 0, cost: 1500 }, { kind: 'flight', title: 'Рейс', day: 0, booked: true, booking_code: 'SECRET1', note: 'личное' }], ...more })
