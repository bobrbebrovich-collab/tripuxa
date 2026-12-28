import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { Db } from './db.ts'
import { AppError } from './errors.ts'

const text = z.object({ ru: z.string().max(200), en: z.string().max(200) })
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d))
const link = z.string().max(2000).refine((u) => u === '' || /^https?:\/\//i.test(u) || /^\/[^/]/.test(u))
const money = z.number().min(0).max(1e11)

export const KINDS = ['sight', 'food', 'stay', 'flight', 'transport', 'event', 'other'] as const

export const itemInput = z.object({
  kind: z.enum(KINDS), title: z.string().trim().min(1).max(300), day: z.number().int().min(0).max(365).nullable().default(null),
  pos: z.number().optional(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().default(null),
  note: z.string().max(4000).default(''), lat: z.number().min(-90).max(90).nullable().default(null), lon: z.number().min(-180).max(180).nullable().default(null),
  address: z.string().max(500).default(''), url: link.default(''), photo: link.default(''), ref: z.string().max(200).nullable().default(null),
  cost: money.nullable().default(null), booked: z.boolean().default(false), booking_code: z.string().max(100).default(''),
})
export type ItemInput = z.infer<typeof itemInput>
/** Без значений по умолчанию: PATCH меняет только присланные поля. */
export const itemPatch = z.object(Object.fromEntries(Object.entries(itemInput.shape).map(([k, v]) => [k, (v instanceof z.ZodDefault ? v.unwrap() : v)])) as unknown as { [K in keyof ItemInput]: z.ZodType<ItemInput[K]> }).partial()

const placeRef = z.object({ id: z.string().max(60), name: text, cc: z.string().max(2), lat: z.number(), lon: z.number(), iata: z.string().max(3).default(''), photo: z.string().max(60).optional() })
const originRef = z.object({ code: z.string().max(3), name: text })
const base = {
  title: z.string().trim().min(1).max(120), place: placeRef, origin: originRef.nullable(),
  start_date: date.nullable(), end_date: date.nullable(), travelers: z.number().int().min(1).max(20),
  budget: money.nullable(), currency: z.string().regex(/^[A-Z]{3}$/), notes: z.string().max(10_000),
}
const datesOk = (t: { start_date?: string | null; end_date?: string | null }) =>
  !t.start_date || !t.end_date || (t.end_date >= t.start_date && Date.parse(t.end_date) - Date.parse(t.start_date) <= 365 * 864e5)
export const tripInput = z.object({
  ...base, origin: base.origin.default(null), start_date: base.start_date.default(null), end_date: base.end_date.default(null),
  travelers: base.travelers.default(1), budget: base.budget.default(null), notes: base.notes.default(''), items: z.array(itemInput).max(200).default([]),
}).refine(datesOk)
export const tripPatch = z.object(base).partial().refine(datesOk)

export type Trip = {
  id: string; user_id: string; title: string; place: z.infer<typeof placeRef>; origin: z.infer<typeof originRef> | null; start_date: string | null; end_date: string | null
  travelers: number; budget: number | null; currency: string; notes: string; share_token: string | null; created_at: Date; updated_at: Date
}
export type Item = ItemInput & { id: string; trip_id: string; pos: number }

const TRIP = `id, user_id, title, place, origin, start_date::text, end_date::text, travelers, budget::float8, currency, notes, share_token, created_at, updated_at`
const ITEM = `id, trip_id, kind, title, day, pos, time, note, lat, lon, address, url, photo, ref, cost::float8, booked, booking_code`
const uuid = z.uuid()

export class Trips {
  #db: Db
  constructor(db: Db) {
    this.#db = db
  }

  async list(userId: string) {
    const trips = await this.#db.query<Trip>(`SELECT ${TRIP} FROM trips WHERE user_id = $1 ORDER BY coalesce(start_date, 'infinity'::date), created_at DESC`, [userId])
    const sums = await this.#db.query<{ trip_id: string; items: number; spent: number; booked: number }>(
      `SELECT i.trip_id, count(*)::int AS items, coalesce(sum(i.cost), 0)::float8 AS spent, (count(*) FILTER (WHERE i.booked))::int AS booked
       FROM trip_items i JOIN trips t ON t.id = i.trip_id WHERE t.user_id = $1 GROUP BY i.trip_id`, [userId])
    const byTrip = new Map(sums.map((s) => [s.trip_id, s]))
    return trips.map((t) => ({ ...t, items_count: byTrip.get(t.id)?.items ?? 0, spent: byTrip.get(t.id)?.spent ?? 0, booked_count: byTrip.get(t.id)?.booked ?? 0 }))
  }

  async #own(userId: string, id: string, db = this.#db): Promise<Trip> {
    if (!uuid.safeParse(id).success) throw new AppError('not_found')
    const [trip] = await db.query<Trip>(`SELECT ${TRIP} FROM trips WHERE id = $1 AND user_id = $2`, [id, userId])
    if (!trip) throw new AppError('not_found')
    return trip
  }

  #items(tripId: string) {
    return this.#db.query<Item>(`SELECT ${ITEM} FROM trip_items WHERE trip_id = $1 ORDER BY day NULLS LAST, pos, created_at`, [tripId])
  }

  async get(userId: string, id: string) {
    const trip = await this.#own(userId, id)
    return { ...trip, items: await this.#items(id) }
  }

  async create(userId: string, data: z.infer<typeof tripInput>) {
    const [{ n }] = await this.#db.query<{ n: number }>('SELECT count(*)::int AS n FROM trips WHERE user_id = $1', [userId])
    if (n >= 200) throw new AppError('conflict')
    const id = await this.#db.tx(async (t) => {
      const [row] = await t.query<{ id: string }>(
        `INSERT INTO trips (user_id, title, place, origin, start_date, end_date, travelers, budget, currency, notes)
         VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [userId, data.title, JSON.stringify(data.place), data.origin && JSON.stringify(data.origin), data.start_date, data.end_date, data.travelers, data.budget, data.currency, data.notes])
      await this.#insert(t, row.id, data.items, 0)
      return row.id
    })
    return this.get(userId, id)
  }

  async #insert(db: Db, tripId: string, items: ItemInput[], from: number) {
    for (const [i, it] of items.entries()) {
      await db.query(
        `INSERT INTO trip_items (trip_id, kind, title, day, pos, time, note, lat, lon, address, url, photo, ref, cost, booked, booking_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [tripId, it.kind, it.title, it.day, it.pos ?? from + i + 1, it.time, it.note, it.lat, it.lon, it.address, it.url, it.photo, it.ref, it.cost, it.booked, it.booking_code])
    }
  }

  async update(userId: string, id: string, data: z.infer<typeof tripPatch>) {
    const trip = await this.#own(userId, id)
    if (!datesOk({ ...trip, ...data })) throw new AppError('validation')
    const entries = Object.entries(data).filter(([, v]) => v !== undefined)
    if (entries.length) {
      const sets = entries.map(([k], i) => `${k} = $${i + 2}${k === 'place' || k === 'origin' ? '::jsonb' : ''}`)
      await this.#db.query(`UPDATE trips SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, [id, ...entries.map(([k, v]) => ((k === 'place' || k === 'origin') && v ? JSON.stringify(v) : v))])
    }
    const next = { ...trip, ...data }
    if (next.start_date && next.end_date) {
      // Поездку сократили — места из исчезнувших дней возвращаются в «Без даты».
      const days = Math.round((Date.parse(next.end_date) - Date.parse(next.start_date)) / 864e5) + 1
      await this.#db.query('UPDATE trip_items SET day = NULL WHERE trip_id = $1 AND day >= $2', [id, days])
    }
    return this.get(userId, id)
  }

  async remove(userId: string, id: string) {
    await this.#own(userId, id)
    await this.#db.query('DELETE FROM trips WHERE id = $1', [id])
  }

  async addItems(userId: string, id: string, items: ItemInput[]) {
    await this.#own(userId, id)
    const [{ n, last }] = await this.#db.query<{ n: number; last: number }>('SELECT count(*)::int AS n, coalesce(max(pos), 0)::float8 AS last FROM trip_items WHERE trip_id = $1', [id])
    if (n + items.length > 500) throw new AppError('conflict')
    await this.#db.tx((t) => this.#insert(t, id, items, last))
    await this.#touch(id)
    return this.get(userId, id)
  }

  async updateItem(userId: string, id: string, itemId: string, data: z.infer<typeof itemPatch>) {
    await this.#own(userId, id)
    if (!uuid.safeParse(itemId).success) throw new AppError('not_found')
    const entries = Object.entries(data).filter(([, v]) => v !== undefined)
    if (entries.length) {
      const rows = await this.#db.query(`UPDATE trip_items SET ${entries.map(([k], i) => `${k} = $${i + 3}`).join(', ')} WHERE id = $1 AND trip_id = $2 RETURNING id`, [itemId, id, ...entries.map(([, v]) => v)])
      if (!rows.length) throw new AppError('not_found')
      await this.#touch(id)
    }
    return this.get(userId, id)
  }

  async removeItem(userId: string, id: string, itemId: string) {
    await this.#own(userId, id)
    if (!uuid.safeParse(itemId).success) throw new AppError('not_found')
    await this.#db.query('DELETE FROM trip_items WHERE id = $1 AND trip_id = $2', [itemId, id])
    await this.#touch(id)
    return this.get(userId, id)
  }

  async share(userId: string, id: string, on: boolean) {
    const trip = await this.#own(userId, id)
    const token = on ? trip.share_token ?? randomBytes(12).toString('base64url') : null
    await this.#db.query('UPDATE trips SET share_token = $2 WHERE id = $1', [id, token])
    return { share_token: token }
  }

  /** По ссылке видно только маршрут: без цен, броней, заметок и личных данных. */
  async shared(token: string) {
    const [trip] = await this.#db.query<Trip>(`SELECT ${TRIP} FROM trips WHERE share_token = $1`, [token.slice(0, 40)])
    if (!trip) throw new AppError('not_found')
    const items = (await this.#items(trip.id)).filter((i) => i.kind !== 'flight' && i.kind !== 'stay' && !i.booked)
    return {
      title: trip.title, place: trip.place, start_date: trip.start_date, end_date: trip.end_date, travelers: trip.travelers,
      items: items.map(({ kind, title, day, pos, time, lat, lon, address, photo, ref }) => ({ kind, title, day, pos, time, lat, lon, address, photo, ref })),
    }
  }

  #touch(id: string) {
    return this.#db.query('UPDATE trips SET updated_at = now() WHERE id = $1', [id])
  }
}
