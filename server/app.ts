import { existsSync } from 'node:fs'
import { join } from 'node:path'
import compress from '@fastify/compress'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import serveStatic from '@fastify/static'
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify'
import { z } from 'zod'
import { Auth, type User } from './auth.ts'
import { config } from './config.ts'
import { routes, tierOf } from './data/destinations.ts'
import type { Db } from './db.ts'
import { AppError } from './errors.ts'
import { codeName, countryName, countryPlaces, curated, destinationOf, getPlace, searchPlaces, type Lang, placeByIata } from './geo.ts'
import { aiEnabled, makePlan, reserveAi } from './ai.ts'
import { cheapestFrom, priceCalendar, searchFlights } from './providers/flights.ts'
import { searchStays, stayDetails } from './providers/hotels.ts'
import { carLinks, transitLink } from './providers/links.ts'
import { compareRoutes, rates, route, searchEvents, weather, wikiInfo } from './providers/misc.ts'
import { searchOsm, transitLines } from './providers/osm.ts'
import { searchPois } from './providers/places.ts'
import { itemInput, itemPatch, tripInput, tripPatch, Trips } from './trips.ts'
import { Cache } from './upstream.ts'
import { CATEGORIES, Wallets } from './wallet.ts'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => { const t = new Date(d); return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(d) })
const currency = z.string().regex(/^[A-Z]{3}$/)
const code = z.string().regex(/^[A-Z]{3}$/)
const lat = z.coerce.number().min(-90).max(90), lon = z.coerce.number().min(-180).max(180)
const flag = z.enum(['0', '1']).default('0').transform((v) => v === '1')
const interests = z.array(z.enum(['culture', 'food', 'nature', 'sea', 'active', 'shopping'])).max(6)
const password = z.string().min(8).max(200)
const email = z.string().trim().toLowerCase().max(200).pipe(z.email())
const today = () => new Date(Date.now() - 12 * 3600e3).toISOString().slice(0, 10)

const parse = <T extends z.ZodType>(schema: T, data: unknown): z.infer<T> => {
  const r = schema.safeParse(data ?? {})
  if (!r.success) throw new AppError('validation', r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
  return r.data
}
const langOf = (req: FastifyRequest): Lang => (req.headers['x-lang'] === 'en' ? 'en' : 'ru')
const strict = (max: number, timeWindow = '1 minute') => ({ config: { rateLimit: { max, timeWindow } } })
const publicUser = (u: User | null) => u && { id: u.id, email: u.email, name: u.name, lang: u.lang, currency: u.currency, home: u.home, interests: u.interests, level: u.level }

export async function buildApp(db: Db, options: { clientDir?: string; logger?: boolean; rateLimit?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ? { level: 'info', redact: ['req.headers.cookie', 'req.headers.authorization'] } : false, trustProxy: config.trustProxy ? (_: string, hop: number) => hop < config.trustProxy : false, bodyLimit: 512 * 1024 })
  const cache = new Cache(db), auth = new Auth(db), trips = new Trips(db), wallets = new Wallets(db, cache)

  await app.register(cookie)
  await app.register(compress, { threshold: 1024 })
  const tiles = [...new Set([config.mapStyleLight, config.mapStyleDark].map((u) => new URL(u).origin))]
  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:', 'https:'], fontSrc: ["'self'"],
        connectSrc: ["'self'", ...tiles], workerSrc: ["'self'", 'blob:'], objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"],
        ...(config.production && config.publicUrl.startsWith('https') ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    strictTransportSecurity: config.publicUrl.startsWith('https') ? { maxAge: 31536000 } : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }, crossOriginEmbedderPolicy: false,
  })
  if (options.rateLimit !== false) {
    await app.register(rateLimit, { max: 300, timeWindow: '1 minute', allowList: (req) => !req.url.startsWith('/api/'), errorResponseBuilder: () => new AppError('rate_limited') })
  }

  app.setErrorHandler((raw, req, reply) => {
    const error = raw as Error & { statusCode?: number }
    if (error instanceof AppError) {
      if (error.code === 'upstream') req.log.warn(error.message)
      return reply.status(error.status).send({ error: { code: error.code, message: error.code === 'validation' ? error.message : undefined } })
    }
    const status = error.statusCode ?? 500
    if (status < 500) return reply.status(status).send({ error: { code: status === 429 ? 'rate_limited' : 'validation' } })
    req.log.error(error)
    if (!options.logger) console.error(error)
    return reply.status(500).send({ error: { code: 'internal' } })
  })

  // Защита от межсайтовых запросов: изменения принимаются только со своего адреса.
  app.addHook('onRequest', async (req) => {
    if (!req.url.startsWith('/api/') || req.method === 'GET' || req.method === 'HEAD') return
    const site = req.headers['sec-fetch-site'], origin = req.headers.origin
    if (site && site !== 'same-origin' && site !== 'none') throw new AppError('forbidden')
    if (origin && URL.parse(origin)?.host !== req.host) throw new AppError('forbidden')
  })
  app.addHook('onSend', async (req, reply) => {
    if (req.url.startsWith('/api/') && !reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store')
  })

  const placeOf = (id: string) => {
    const p = getPlace(id)
    if (!p) throw new AppError('not_found')
    return p
  }

  // ── Служебное ──────────────────────────────────────────────────────────────
  app.get('/api/health', async () => { await db.query('SELECT 1'); return { ok: true } })
  app.get('/api/config', async () => ({
    ai: aiEnabled, flights: !!config.travelpayoutsToken, hotels: !!config.liteapiKey, events: !!config.ticketmasterKey, ratings: !!config.foursquareKey, email: !!config.resendKey,
    map: { light: config.mapStyleLight, dark: config.mapStyleDark },
  }))
  app.get('/api/rates', async () => ({ rates: await rates(cache) }))
  app.post('/api/click', strict(60), async (req, reply) => {
    const b = parse(z.object({ partner: z.string().regex(/^[a-z-]{2,30}$/), kind: z.string().regex(/^[a-z-]{2,20}$/) }), req.body)
    const user = await auth.current(req)
    await db.query('INSERT INTO clicks (user_id, partner, kind) VALUES ($1, $2, $3)', [user?.id ?? null, b.partner, b.kind])
    return reply.status(204).send()
  })

  // ── Аккаунт ────────────────────────────────────────────────────────────────
  app.get('/api/me', async (req) => ({ user: publicUser(await auth.current(req)) }))
  app.patch('/api/me', async (req, reply) => {
    const b = parse(z.object({
      name: z.string().trim().max(80), lang: z.enum(['ru', 'en']), currency, interests, level: z.number().int().min(0).max(2),
      home: z.object({ code, name: z.object({ ru: z.string().max(100), en: z.string().max(100) }), cc: z.string().length(2) }).nullable(),
    }).partial(), req.body)
    const user = await auth.ensure(req, reply)
    const entries = Object.entries(b)
    if (entries.length) {
      const json = (k: string) => k === 'home' || k === 'interests'
      await db.query(`UPDATE users SET ${entries.map(([k], i) => `${k} = $${i + 2}${json(k) ? '::jsonb' : ''}`).join(', ')} WHERE id = $1`, [user.id, ...entries.map(([k, v]) => (json(k) && v !== null ? JSON.stringify(v) : v))])
    }
    return { user: publicUser({ ...user, ...b } as User) }
  })
  app.post('/api/auth/register', strict(10, '10 minutes'), async (req, reply) => {
    const b = parse(z.object({ email, password, name: z.string().trim().max(80).default('') }), req.body)
    return { user: publicUser(await auth.register(req, reply, b)) }
  })
  app.post('/api/auth/login', strict(20, '10 minutes'), async (req, reply) => {
    const b = parse(z.object({ email, password: z.string().max(200) }), req.body)
    return { user: publicUser(await auth.login(req, reply, b)) }
  })
  app.post('/api/auth/logout', async (req, reply) => { await auth.end(req, reply); return { user: null } })
  app.post('/api/auth/forgot', strict(5, '10 minutes'), async (req) => {
    if (!config.resendKey) throw new AppError('not_configured')
    const b = parse(z.object({ email }), req.body)
    // Не ждём письмо: по времени ответа нельзя понять, есть ли такой адрес.
    auth.forgot(b.email, langOf(req)).catch((e) => req.log.error(e))
    return { ok: true }
  })
  app.post('/api/auth/reset', strict(10, '10 minutes'), async (req, reply) => {
    const b = parse(z.object({ token: z.string().min(20).max(100), password }), req.body)
    await auth.reset(reply, b.token, b.password)
    return { ok: true }
  })
  app.post('/api/auth/password', strict(10, '10 minutes'), async (req, reply) => {
    const b = parse(z.object({ old: z.string().max(200), password }), req.body)
    await auth.changePassword(await auth.require(req), reply, b.old, b.password)
    return { ok: true }
  })
  app.delete('/api/me', strict(5, '10 minutes'), async (req, reply) => {
    const user = await auth.require(req)
    if (user.email) await auth.verify(user, parse(z.object({ password: z.string().max(200) }), req.body).password)
    await db.query('DELETE FROM users WHERE id = $1', [user.id])
    auth.clear(reply)
    return { user: null }
  })
  app.get('/api/me/export', strict(5, '10 minutes'), async (req, reply) => {
    const user = await auth.require(req)
    const list = await trips.list(user.id)
    reply.header('content-disposition', 'attachment; filename="tripuxa-data.json"')
    return {
      profile: { ...publicUser(user), created_at: user.created_at }, trips: await Promise.all(list.map((t) => trips.get(user.id, t.id))),
      favorites: await db.query('SELECT key, data, created_at FROM favorites WHERE user_id = $1', [user.id]), wallet: await wallets.state(user),
    }
  })

  // ── Избранное ──────────────────────────────────────────────────────────────
  app.get('/api/favorites', async (req) => {
    const user = await auth.current(req)
    return { favorites: user ? await db.query('SELECT key, data FROM favorites WHERE user_id = $1 ORDER BY created_at DESC', [user.id]) : [] }
  })
  const favKey = z.object({ key: z.string().min(1).max(200) })
  app.put('/api/favorites/:key', async (req, reply) => {
    const { key } = parse(favKey, req.params)
    const data = parse(z.object({
      type: z.enum(['place', 'poi', 'stay']), title: z.string().max(300), sub: z.string().max(300).default(''), photo: z.string().max(2000).default(''),
      lat: z.number(), lon: z.number(), placeId: z.string().max(60), url: z.string().max(2000).refine((u) => !u || /^https?:\/\//i.test(u)).default(''), kind: z.string().max(20).default(''),
    }), req.body)
    const user = await auth.ensure(req, reply)
    const [{ n }] = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM favorites WHERE user_id = $1', [user.id])
    if (n >= 1000) throw new AppError('conflict')
    await db.query('INSERT INTO favorites (user_id, key, data) VALUES ($1, $2, $3::jsonb) ON CONFLICT (user_id, key) DO UPDATE SET data = excluded.data', [user.id, key, JSON.stringify(data)])
    return { ok: true }
  })
  app.delete('/api/favorites/:key', async (req) => {
    const user = await auth.require(req)
    await db.query('DELETE FROM favorites WHERE user_id = $1 AND key = $2', [user.id, parse(favKey, req.params).key])
    return { ok: true }
  })

  // ── Направления ────────────────────────────────────────────────────────────
  app.get('/api/search', async (req, reply) => {
    const q = parse(z.object({ q: z.string().max(80), airports: flag, countries: flag }), req.query)
    reply.header('cache-control', 'public, max-age=3600')
    return { hits: searchPlaces(q.q, { airports: q.airports, countries: q.countries }) }
  })
  app.get('/api/destinations', async (_, reply) => {
    reply.header('cache-control', 'public, max-age=3600')
    return {
      destinations: curated.map(({ destination: d, place }) => ({ place, country: countryName(place.cc), tags: d.tags, months: d.months, line: d.line, tier: tierOf(place.cc) })),
      routes: routes.map((r) => ({ id: r.id, slug: r.slug, title: r.title, days: r.days.length, photo: destinationOf(r.slug)!.photo, place: getPlace(r.slug)! })),
    }
  })
  app.get('/api/routes/:id', async (req) => {
    const r = routes.find((x) => x.id === (req.params as { id: string }).id)
    if (!r) throw new AppError('not_found')
    const d = destinationOf(r.slug)!
    return { id: r.id, title: r.title, place: getPlace(r.slug)!, days: r.days.map((list) => list.map((i) => d.highlights[i])) }
  })
  app.get('/api/countries/:cc', async (req) => {
    const cc = String((req.params as { cc: string }).cc).toUpperCase()
    const places = countryPlaces(cc)
    if (!places.length) throw new AppError('not_found')
    return { cc, name: countryName(cc), places }
  })
  app.get('/api/places/:id', async (req) => {
    const place = placeOf((req.params as { id: string }).id)
    const d = destinationOf(place.id)
    return { place, country: countryName(place.cc), line: d?.line, months: d?.months, tags: d?.tags, highlights: d?.highlights ?? [] }
  })
  app.get('/api/places/:id/about', strict(60), async (req) => {
    const place = placeOf((req.params as { id: string }).id)
    const lang = langOf(req)
    return { info: await wikiInfo(cache, { wd: place.wd, title: lang === 'ru' ? place.name.ru : place.name.en }, lang) }
  })
  app.get('/api/places/:id/weather', strict(60), async (req) => {
    const place = placeOf((req.params as { id: string }).id)
    return { days: await weather(cache, place, place.tz) }
  })
  app.get('/api/wiki/:wd', strict(60), async (req) => {
    const { wd } = parse(z.object({ wd: z.string().regex(/^Q\d{1,12}$/) }), req.params)
    return { info: await wikiInfo(cache, { wd }, langOf(req)) }
  })

  // ── Поиск услуг ────────────────────────────────────────────────────────────
  app.get('/api/flights', strict(40), async (req) => {
    const q = parse(z.object({
      from: code, to: code, depart: date, ret: date.optional(), adults: z.coerce.number().int().min(1).max(9).default(1), children: z.coerce.number().int().min(0).max(6).default(0),
      infants: z.coerce.number().int().min(0).max(6).default(0), business: flag, direct: flag, currency,
    }), req.query)
    if (q.from === q.to || q.depart < today() || (q.ret && q.ret < q.depart) || q.infants > q.adults) throw new AppError('validation')
    return { ...(await searchFlights(cache, q, langOf(req))), from: { code: q.from, name: codeName(q.from) }, to: { code: q.to, name: codeName(q.to) }, place: placeByIata(q.to) ?? null }
  })
  app.get('/api/flights/calendar', strict(40), async (req) => {
    const q = parse(z.object({ from: code, to: code, start: date, end: date, nights: z.coerce.number().int().min(0).max(365).optional(), business: flag, direct: flag, currency }), req.query)
    if (q.from === q.to || q.end < q.start || Date.parse(q.end) - Date.parse(q.start) > 31 * 864e5) throw new AppError('validation')
    return { days: await priceCalendar(cache, q) }
  })
  app.get('/api/flights/cheapest', strict(40), async (req) => {
    const q = parse(z.object({ from: code, currency }), req.query)
    return (await cheapestFrom(cache, q.from, q.currency)) ?? { directions: [], at: null }
  })
  const childAges = z.string().regex(/^(\d{1,2}(,\d{1,2})*)?$/).default('').transform((s) => (s ? s.split(',').map(Number) : [])).pipe(z.array(z.number().max(17)).max(6))
  app.get('/api/stays', strict(40), async (req) => {
    const q = parse(z.object({ place: z.string().max(60), checkin: date, checkout: date, adults: z.coerce.number().int().min(1).max(16).default(2), children: childAges, rooms: z.coerce.number().int().min(1).max(8).default(1), currency }), req.query)
    if (q.checkin < today() || q.checkout <= q.checkin || Date.parse(q.checkout) - Date.parse(q.checkin) > 60 * 864e5 || q.rooms > q.adults) throw new AppError('validation')
    const place = placeOf(q.place)
    const user = await auth.current(req)
    return searchStays(cache, { nameEn: place.name.en, lat: place.lat, lon: place.lon, slug: place.slug }, { ...q, nationality: user?.home?.cc || (langOf(req) === 'ru' ? 'RU' : 'US') }, langOf(req))
  })
  app.get('/api/stays/:id', strict(60), async (req) => ({ details: await stayDetails(cache, String((req.params as { id: string }).id).slice(0, 80), langOf(req)) }))
  app.get('/api/pois', strict(60), async (req) => {
    const q = parse(z.object({ place: z.string().max(60), kind: z.enum(['sights', 'nature', 'food', 'cafe', 'bar', 'shopping']), lat: lat.optional(), lon: lon.optional() }), req.query)
    return searchPois(cache, q.kind, placeOf(q.place), langOf(req), q.lat !== undefined && q.lon !== undefined ? { lat: q.lat, lon: q.lon } : undefined)
  })
  app.get('/api/events', strict(40), async (req) => {
    const q = parse(z.object({ place: z.string().max(60), from: date, to: date }), req.query)
    if (q.to < q.from) throw new AppError('validation')
    return searchEvents(cache, placeOf(q.place), q.from, q.to)
  })

  // ── Транспорт ──────────────────────────────────────────────────────────────
  app.get('/api/transport/local', strict(40), async (req) => {
    const q = parse(z.object({ place: z.string().max(60) }), req.query)
    const place = placeOf(q.place)
    const [lines, stations] = await Promise.allSettled([transitLines(cache, place), searchOsm(cache, 'stations', place, langOf(req))])
    if (lines.status === 'rejected' && stations.status === 'rejected') throw lines.reason
    return { lines: lines.status === 'fulfilled' ? lines.value.lines : [], stations: stations.status === 'fulfilled' ? stations.value.items.slice(0, 20) : [], airport: place.iata ? null : place.airport ?? null }
  })
  app.get('/api/transport/cars', strict(40), async (req) => {
    const q = parse(z.object({ place: z.string().max(60), from: date, to: date }), req.query)
    const place = placeOf(q.place)
    const offices = await searchOsm(cache, 'rental', place, langOf(req)).catch(() => null)
    return { links: carLinks(place.name.en, q.from, q.to, langOf(req)), offices: offices?.items.sort((a, b) => a.km - b.km) ?? null }
  })
  app.get('/api/transport/compare', strict(40), async (req) => {
    const q = parse(z.object({ flat: lat, flon: lon, tlat: lat, tlon: lon }), req.query)
    const from = { lat: q.flat, lon: q.flon }, to = { lat: q.tlat, lon: q.tlon }
    return { ...(await compareRoutes(cache, from, to)), transit: transitLink(from, to) }
  })
  app.get('/api/transport/route', strict(60), async (req) => {
    const q = parse(z.object({ points: z.string().max(600), mode: z.enum(['car', 'bike', 'foot']) }), req.query)
    const points = q.points.split(';').map((p) => { const [a, b] = p.split(','); return parse(z.object({ lat, lon }), { lat: a, lon: b }) })
    if (points.length < 2 || points.length > 15) throw new AppError('validation')
    return { route: await route(cache, points, q.mode) }
  })

  // ── Планировщик ──────────────────────────────────────────────────────
  app.post('/api/plan', strict(12), async (req, reply) => {
    const b = parse(z.object({
      place: z.string().max(60), days: z.number().int().min(1).max(21), travelers: z.number().int().min(1).max(20).default(1), interests: interests.default([]),
      pace: z.number().int().min(0).max(2).default(1), level: z.number().int().min(0).max(2).default(1), currency, wishes: z.string().max(500).default(''), ai: z.boolean().default(true),
    }), req.body)
    const place = placeOf(b.place)
    let ai = b.ai && aiEnabled, limited = false
    if (ai) {
      const user = await auth.ensure(req, reply)
      try { await reserveAi(db, user) } catch { ai = false; limited = true }
    }
    return { plan: await makePlan(cache, { ...b, place, lang: langOf(req) }, ai), limited }
  })

  // ── Кошелёк ────────────────────────────────────────────────────────────────
  const amount = z.number().min(0.01).max(10_000_000).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6), key = z.string().min(8).max(60)
  const wallet = <T>(method: 'POST' | 'PATCH', path: string, body: z.ZodType<T>, run: (user: User, b: T) => Promise<void>) =>
    app.route({ method, url: `/api/wallet${path}`, ...strict(40), handler: async (req) => {
      const user = await auth.require(req)
      if (!user.email) throw new AppError('unauthorized')
      await run(user, parse(body, req.body ?? {}))
      return wallets.state(user)
    } })
  app.get('/api/wallet', async (req) => wallets.state(await auth.current(req)))
  wallet('POST', '', z.object({ currency }), (u, b) => wallets.open(u, b.currency))
  wallet('PATCH', '', z.object({ frozen: z.boolean().optional(), dayLimit: z.number().min(0).max(10_000_000).nullable().optional() }), (u, b) => wallets.change(u, b))
  wallet('POST', '/topup', z.object({ amount, key }), (u, b) => wallets.topup(u, b))
  wallet('POST', '/swap', z.object({ amount, key, from: currency, to: currency }), (u, b) => wallets.swap(u, b))
  wallet('POST', '/pay', z.object({ amount, currency, key, title: z.string().trim().min(1).max(120), category: z.enum(CATEGORIES), tripId: z.string().max(60).optional() }), (u, b) => wallets.pay(u, b))
  wallet('POST', '/wait', z.object({}), (u) => wallets.wait(u))

  // ── Поездки ────────────────────────────────────────────────────────────────
  type P = { id: string; itemId: string; token: string }
  app.get('/api/trips', async (req) => { const u = await auth.current(req); return { trips: u ? await trips.list(u.id) : [] } })
  app.post('/api/trips', async (req, reply) => {
    const b = parse(tripInput, req.body)
    return reply.status(201).send({ trip: await trips.create((await auth.ensure(req, reply)).id, b) })
  })
  app.get('/api/trips/:id', async (req) => ({ trip: await trips.get((await auth.require(req)).id, (req.params as P).id) }))
  app.patch('/api/trips/:id', async (req) => ({ trip: await trips.update((await auth.require(req)).id, (req.params as P).id, parse(tripPatch, req.body)) }))
  app.delete('/api/trips/:id', async (req) => { await trips.remove((await auth.require(req)).id, (req.params as P).id); return { ok: true } })
  app.post('/api/trips/:id/items', async (req) => {
    const b = parse(z.object({ items: z.array(itemInput).min(1).max(200) }), req.body)
    return { trip: await trips.addItems((await auth.require(req)).id, (req.params as P).id, b.items) }
  })
  app.patch('/api/trips/:id/items/:itemId', async (req) => { const p = req.params as P; return { trip: await trips.updateItem((await auth.require(req)).id, p.id, p.itemId, parse(itemPatch, req.body)) } })
  app.delete('/api/trips/:id/items/:itemId', async (req) => { const p = req.params as P; return { trip: await trips.removeItem((await auth.require(req)).id, p.id, p.itemId) } })
  app.post('/api/trips/:id/share', async (req) => trips.share((await auth.require(req)).id, (req.params as P).id, parse(z.object({ on: z.boolean() }), req.body).on))
  app.get('/api/shared/:token', strict(60), async (req) => ({ trip: await trips.shared((req.params as P).token) }))
  app.post('/api/shared/:token/copy', strict(20), async (req, reply) => {
    const t = await trips.shared((req.params as P).token)
    const user = await auth.ensure(req, reply)
    return { trip: await trips.create(user.id, parse(tripInput, { ...t, currency: user.currency, items: t.items })) }
  })

  app.all('/api/*', async () => { throw new AppError('not_found') })

  // ── Клиент ─────────────────────────────────────────────────────────────────
  if (options.clientDir && existsSync(join(options.clientDir, 'index.html'))) {
    await app.register(serveStatic, {
      root: options.clientDir, wildcard: true, index: false,
      setHeaders: (res, path) => {
        if (/[\\/]assets[\\/]/.test(path)) res.header('cache-control', 'public, max-age=31536000, immutable')
        else if (/[\\/]img[\\/]/.test(path)) res.header('cache-control', 'public, max-age=604800')
        else res.header('cache-control', 'no-cache')
      },
    })
    app.get('/', (_, reply) => reply.sendFile('index.html'))
    app.setNotFoundHandler((req, reply) => {
      if ((req.method === 'GET' || req.method === 'HEAD') && req.headers.accept?.includes('text/html')) return reply.sendFile('index.html')
      return reply.status(404).send({ error: { code: 'not_found' } })
    })
  }

  const sweep = setInterval(() => Promise.all([cache.sweep(), auth.sweep()]).catch((e) => app.log.error(e)), 6 * 3600e3)
  sweep.unref()
  app.addHook('onClose', async () => clearInterval(sweep))
  return app
}
