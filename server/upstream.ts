import { config } from './config.ts'
import type { Db } from './db.ts'
import { AppError } from './errors.ts'

export const USER_AGENT = config.userAgent

export type FetchOptions = { method?: string; headers?: Record<string, string>; body?: string; timeout?: number }

export async function request(url: string, options: FetchOptions = {}, tries = 3): Promise<Response> {
  const target = config.upstreamOverride ? url.replace(/^https?:\/\//, `${config.upstreamOverride}/`) : url
  let res: Response
  try {
    res = await fetch(target, {
      method: options.method ?? 'GET',
      headers: { 'user-agent': USER_AGENT, accept: 'application/json', ...options.headers },
      body: options.body,
      signal: AbortSignal.timeout(options.timeout ?? 12_000),
    })
  } catch (e) {
    throw new AppError('upstream', `${new URL(url).host}: ${(e as Error).name}`)
  }
  if (!res.ok) {
    await res.body?.cancel()
    // Сервис просит подождать несколько секунд: ждём столько, сколько он назвал, и повторяем.
    const wait = Number(res.headers.get('retry-after') ?? NaN)
    if ((res.status === 429 || res.status === 503) && wait >= 0 && wait <= 5 && tries > 1) {
      await new Promise((ok) => setTimeout(ok, wait * 1000 + Math.random() * 500))
      return request(url, options, tries - 1)
    }
    throw new AppError('upstream', `${new URL(url).host}: HTTP ${res.status}`)
  }
  return res
}

export async function getJson<T>(url: string, options?: FetchOptions): Promise<T> {
  const res = await request(url, options)
  try {
    return (await res.json()) as T
  } catch {
    throw new AppError('upstream', `${new URL(url).host}: некорректный ответ`)
  }
}

export type Cached<T> = { value: T; at: string }
/** Срок хранения может зависеть от ответа: неполный живёт недолго. */
type Ttl<T> = number | ((value: T) => number)
type Entry = { value: unknown; at: number; until: number }

const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

/** Два уровня: память процесса и таблица cache. При сбое провайдера отдаём последний удачный ответ. */
export class Cache {
  #memory = new Map<string, Entry>()
  #flight = new Map<string, Promise<Cached<unknown>>>()
  #asked = new Map<string, number>()
  #db: Db
  constructor(db: Db) {
    this.#db = db
  }

  async get<T>(key: string, ttl: Ttl<T>, load: () => Promise<T>): Promise<Cached<T>> {
    const hit = this.#memory.get(key)
    if (hit && hit.until > Date.now()) {
      this.#memory.delete(key)
      this.#memory.set(key, hit)
      return { value: hit.value as T, at: new Date(hit.at).toISOString() }
    }
    const running = this.#flight.get(key)
    if (running) return running as Promise<Cached<T>>
    const job = this.#load(key, ttl, load).finally(() => this.#flight.delete(key))
    this.#flight.set(key, job)
    return job
  }

  async #load<T>(key: string, ttl: Ttl<T>, load: () => Promise<T>): Promise<Cached<T>> {
    const [row] = await this.#db.query<{ value: T; stored_at: Date; expires_at: Date }>('SELECT value, stored_at, expires_at FROM cache WHERE key = $1', [key])
    if (row && row.expires_at.getTime() > Date.now()) return this.#remember(key, row.value, row.stored_at.getTime(), row.expires_at.getTime())
    let value: T
    try {
      value = await load()
    } catch (e) {
      if (!row) throw e
      // Повторим запрос к провайдеру через пару минут, а пока показываем сохранённое.
      return this.#remember(key, row.value, row.stored_at.getTime(), Date.now() + 2 * MINUTE)
    }
    const now = Date.now(), life = typeof ttl === 'function' ? ttl(value) : ttl
    await this.#db.query(
      `INSERT INTO cache (key, value, stored_at, expires_at) VALUES ($1, $2::jsonb, now(), $3)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, stored_at = excluded.stored_at, expires_at = excluded.expires_at`,
      [key, JSON.stringify(value), new Date(now + life)],
    )
    return this.#remember(key, value, now, now + life)
  }

  #remember<T>(key: string, value: T, at: number, until: number): Cached<T> {
    this.#memory.set(key, { value, at, until })
    if (this.#memory.size > 400) this.#memory.delete(this.#memory.keys().next().value!)
    return { value, at: new Date(at).toISOString() }
  }

  /** То, что уже есть, без ожидания. Если записи нет или она устарела, обновляем в фоне, но не чаще раза в 15 минут. */
  async peek<T>(key: string, ttl: Ttl<T>, load: () => Promise<T>): Promise<T | undefined> {
    const hit = this.#memory.get(key)
    if (hit && hit.until > Date.now()) return hit.value as T
    const [row] = await this.#db.query<{ value: T; stored_at: Date; expires_at: Date }>('SELECT value, stored_at, expires_at FROM cache WHERE key = $1', [key])
    if (row && row.expires_at.getTime() > Date.now()) return this.#remember(key, row.value, row.stored_at.getTime(), row.expires_at.getTime()).value
    if ((this.#asked.get(key) ?? 0) < Date.now() - 15 * MINUTE) {
      this.#asked.set(key, Date.now())
      void this.get(key, ttl, load).catch(() => {})
    }
    return row?.value
  }

  /** Старые записи полезны как запас на случай сбоя, но не дольше месяца. */
  async sweep() {
    await this.#db.query(`DELETE FROM cache WHERE expires_at < now() - interval '30 days'`)
  }
}
