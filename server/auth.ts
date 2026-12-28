import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { fastifyCookie } from '@fastify/cookie'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { config } from './config.ts'
import type { Db } from './db.ts'
import { AppError } from './errors.ts'
import { request } from './upstream.ts'

export type User = {
  id: string; email: string | null; name: string; lang: string; currency: string
  home: { code: string; name: { ru: string; en: string }; cc: string } | null; interests: string[]; level: number; created_at: Date
}
const COOKIE = 'tripuxa_session'
const SESSION_DAYS = 90
const FIELDS = 'id, email, name, lang, currency, home, interests, level, created_at'

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((ok, fail) => scrypt(password.normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 5, maxmem: 64 * 1024 * 1024 }, (e, key) => (e ? fail(e) : ok(key))))

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  return `s1$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`
}
const dummy = await hashPassword(randomBytes(12).toString('hex'))
export async function checkPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [, salt, key] = (stored ?? dummy).split('$')
  const same = timingSafeEqual(await derive(password, Buffer.from(salt, 'base64')), Buffer.from(key, 'base64'))
  return same && !!stored
}

const cookieOptions = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: config.production && config.publicUrl.startsWith('https'), maxAge: SESSION_DAYS * 86400 }

export class Auth {
  #db: Db
  #fails = new Map<string, { n: number; until: number }>()
  constructor(db: Db) {
    this.#db = db
  }

  async current(req: FastifyRequest): Promise<User | null> {
    const token = req.cookies[COOKIE]
    if (!token || token.length > 100) return null
    const [user] = await this.#db.query<User>(
      `SELECT ${FIELDS.split(', ').map((f) => `u.${f}`).join(', ')} FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()`, [sha(token)])
    return user ?? null
  }

  async require(req: FastifyRequest): Promise<User> {
    const user = await this.current(req)
    if (!user) throw new AppError('unauthorized')
    return user
  }

  /** Гость получает временный аккаунт при первом сохранении. При регистрации он превращается в постоянный, ничего не теряется. */
  async ensure(req: FastifyRequest, reply: FastifyReply): Promise<User> {
    const existing = await this.current(req)
    if (existing) return existing
    const lang = req.headers['x-lang'] === 'en' ? 'en' : 'ru'
    const currency = /^[A-Z]{3}$/.test(String(req.headers['x-currency'])) ? String(req.headers['x-currency']) : 'RUB'
    const [user] = await this.#db.query<User>(`INSERT INTO users (lang, currency) VALUES ($1, $2) RETURNING ${FIELDS}`, [lang, currency])
    await this.start(reply, user.id)
    return user
  }

  async start(reply: FastifyReply, userId: string) {
    const token = randomBytes(32).toString('base64url')
    await this.#db.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`, [sha(token), userId])
    reply.removeHeader('set-cookie')
    reply.header('set-cookie', fastifyCookie.serialize(COOKIE, token, cookieOptions))
  }

  async end(req: FastifyRequest, reply: FastifyReply) {
    const token = req.cookies[COOKIE]
    if (token) await this.#db.query('DELETE FROM sessions WHERE token_hash = $1', [sha(token)])
    this.clear(reply)
  }
  clear(reply: FastifyReply) {
    reply.clearCookie(COOKIE, { path: '/' })
  }

  async register(req: FastifyRequest, reply: FastifyReply, data: { email: string; password: string; name: string }): Promise<User> {
    const [taken] = await this.#db.query('SELECT 1 FROM users WHERE email = $1', [data.email])
    if (taken) throw new AppError('email_taken')
    const hash = await hashPassword(data.password)
    let user = await this.ensure(req, reply)
    if (user.email) throw new AppError('conflict')
    try {
      ;[user] = await this.#db.query<User>(`UPDATE users SET email = $2, password_hash = $3, name = $4 WHERE id = $1 RETURNING ${FIELDS}`, [user.id, data.email, hash, data.name])
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new AppError('email_taken')
      throw e
    }
    await this.#db.query('DELETE FROM sessions WHERE user_id = $1', [user.id])
    await this.start(reply, user.id)
    return user
  }

  async login(req: FastifyRequest, reply: FastifyReply, data: { email: string; password: string }): Promise<User> {
    const fail = this.#fails.get(data.email)
    if (fail && fail.n >= 8 && fail.until > Date.now()) throw new AppError('rate_limited')
    const [row] = await this.#db.query<User & { password_hash: string }>(`SELECT ${FIELDS}, password_hash FROM users WHERE email = $1`, [data.email])
    if (!(await checkPassword(data.password, row?.password_hash))) {
      const n = fail && fail.until > Date.now() ? fail.n + 1 : 1
      if (this.#fails.size > 5000) this.#fails.clear()
      this.#fails.set(data.email, { n, until: Date.now() + 15 * 60_000 })
      throw new AppError('bad_credentials')
    }
    this.#fails.delete(data.email)
    const guest = await this.current(req)
    if (guest && !guest.email) {
      await this.#db.tx(async (t) => {
        await t.query('UPDATE trips SET user_id = $2 WHERE user_id = $1', [guest.id, row.id])
        await t.query('UPDATE messages SET user_id = $2 WHERE user_id = $1', [guest.id, row.id])
        await t.query('INSERT INTO favorites (user_id, key, data, created_at) SELECT $2::uuid, key, data, created_at FROM favorites WHERE user_id = $1 ON CONFLICT DO NOTHING', [guest.id, row.id])
        await t.query('DELETE FROM users WHERE id = $1', [guest.id])
      })
    }
    await this.start(reply, row.id)
    const { password_hash: _, ...user } = row
    return user
  }

  async changePassword(user: User, reply: FastifyReply, oldPassword: string, password: string) {
    await this.verify(user, oldPassword)
    await this.#db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, await hashPassword(password)])
    await this.#db.query('DELETE FROM sessions WHERE user_id = $1', [user.id])
    await this.start(reply, user.id)
  }

  async verify(user: User, password: string) {
    const [row] = await this.#db.query<{ password_hash: string | null }>('SELECT password_hash FROM users WHERE id = $1', [user.id])
    if (!(await checkPassword(password, row?.password_hash))) throw new AppError('bad_credentials')
  }

  /** Ответ одинаковый для любого адреса, чтобы по нему нельзя было узнать, кто зарегистрирован. */
  async forgot(email: string, lang: string) {
    const [user] = await this.#db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email])
    if (!user) return
    const token = randomBytes(32).toString('base64url')
    await this.#db.query('DELETE FROM password_resets WHERE user_id = $1 OR expires_at < now()', [user.id])
    await this.#db.query(`INSERT INTO password_resets VALUES ($1, $2, now() + interval '1 hour')`, [sha(token), user.id])
    const link = `${config.publicUrl}/reset?token=${token}`
    const ru = lang !== 'en'
    await request('https://api.resend.com/emails', {
      method: 'POST', headers: { authorization: `Bearer ${config.resendKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: config.mailFrom, to: [email], subject: ru ? 'Новый пароль Tripuxa' : 'Your new Tripuxa password',
        text: ru ? `Чтобы задать новый пароль, откройте ссылку в течение часа:\n${link}\n\nЕсли вы этого не запрашивали, ничего делать не нужно.` : `Open this link within an hour to set a new password:\n${link}\n\nIf you did not request this, you can ignore this email.`,
      }),
    })
  }

  async reset(reply: FastifyReply, token: string, password: string) {
    const [row] = await this.#db.query<{ user_id: string }>('DELETE FROM password_resets WHERE token_hash = $1 AND expires_at > now() RETURNING user_id', [sha(token)])
    if (!row) throw new AppError('not_found')
    await this.#db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [row.user_id, await hashPassword(password)])
    await this.#db.query('DELETE FROM sessions WHERE user_id = $1', [row.user_id])
    await this.start(reply, row.user_id)
  }

  async sweep() {
    await this.#db.query('DELETE FROM sessions WHERE expires_at < now()')
    await this.#db.query('DELETE FROM password_resets WHERE expires_at < now()')
    // Пустые гостевые аккаунты без живых сессий и данных.
    await this.#db.query(`DELETE FROM users u WHERE email IS NULL AND created_at < now() - interval '30 days'
      AND NOT EXISTS (SELECT 1 FROM trips WHERE user_id = u.id) AND NOT EXISTS (SELECT 1 FROM favorites WHERE user_id = u.id)`)
  }
}
