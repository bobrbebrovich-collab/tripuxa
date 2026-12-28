import type { User } from './auth.ts'
import { config } from './config.ts'
import type { Db } from './db.ts'
import { AppError } from './errors.ts'
import { rates } from './providers/misc.ts'
import { itemInput, Trips } from './trips.ts'
import type { Cache } from './upstream.ts'

/**
 * Кошелёк путешественника. Сейчас это тестовый счёт: деньги не настоящие, номера карты нет, оплата идёт только внутри приложения.
 * Настоящую карту выпускает банк-партнёр, и тогда балансом и списаниями управляет он, а не эти таблицы (docs/WALLET.md).
 */
export const CATEGORIES = ['food', 'stay', 'transport', 'shopping', 'other'] as const
export type Category = (typeof CATEGORIES)[number]
export type WalletOp = {
  id: string; key: string; kind: 'topup' | 'pay' | 'swap'; currency: string; amount: number; discount: number; title: string; category: Category | null
  /** Сумма в валюте страны, если она отличается от валюты счёта. */
  local: { amount: number; currency: string } | null; trip: { id: string; title: string } | null; at: string
}
export type WalletState = {
  mode: 'demo' | 'soon'; waiting: boolean; offers: { category: Category; percent: number }[]
  wallet: { main: string; total: number; frozen: boolean; dayLimit: number | null; spentToday: number; tail: string; pockets: { currency: string; balance: number }[]; month: { spent: number; saved: number; by: { category: Category; amount: number }[] } } | null
  ops: WalletOp[]
}

/** Примеры скидок для тестового режима. Настоящие появятся из договоров с партнёрами. */
const OFFERS: WalletState['offers'] = [{ category: 'stay', percent: 5 }, { category: 'food', percent: 3 }, { category: 'transport', percent: 2 }]
type Row = { id: string; main: string; frozen: boolean; day_limit: string | null; tail: string }
type OpRow = { id: string; key: string; kind: WalletOp['kind']; currency: string; amount: string; discount: string; title: string; category: Category | null; local_amount: string | null; local_currency: string | null; trip_id: string | null; trip_title: string | null; created_at: Date }
type Rates = Record<string, number>
/** Деньги хранятся целым числом сотых долей: суммы не расходятся из-за дробного округления. */
const cents = (n: number) => Math.round(n * 100)
const convert = (n: number, from: string, to: string, table: Rates) => {
  if (from === to) return n
  if (!table[from] || !table[to]) throw new AppError('validation')
  return (n / table[from]) * table[to]
}

export class Wallets {
  #db: Db
  #cache: Cache
  constructor(db: Db, cache: Cache) { this.#db = db; this.#cache = cache }

  async state(user: User | null): Promise<WalletState> {
    const mode = config.cardMode, none: WalletState = { mode, waiting: false, offers: mode === 'demo' ? OFFERS : [], wallet: null, ops: [] }
    if (!user) return none
    if (mode === 'soon') return { ...none, waiting: (await this.#db.query('SELECT 1 FROM wallet_waitlist WHERE user_id = $1', [user.id])).length > 0 }
    const [w] = await this.#db.query<Row>('SELECT * FROM wallets WHERE user_id = $1', [user.id])
    if (!w) return none
    const [balances, today, by, ops] = await Promise.all([
      this.#balances(this.#db, w.id), this.#today(this.#db, w.id),
      this.#db.query<{ category: Category; spent: string; saved: string }>(`SELECT category, sum(main_amount)::text AS spent, sum(main_discount)::text AS saved FROM wallet_ops WHERE wallet_id = $1 AND kind = 'pay' AND created_at >= date_trunc('month', now()) GROUP BY category ORDER BY sum(main_amount) DESC`, [w.id]),
      this.#db.query<OpRow>('SELECT o.*, t.title AS trip_title FROM wallet_ops o LEFT JOIN trips t ON t.id = o.trip_id WHERE wallet_id = $1 ORDER BY seq DESC LIMIT 200', [w.id]),
    ])
    // Без свежего курса общий баланс считается только по основной валюте
    const table: Rates = balances.size > 1 ? await rates(this.#cache).catch(() => ({})) : {}
    let total = 0
    for (const [currency, sum] of balances) try { total += convert(sum, currency, w.main, table) } catch { /* курса нет */ }
    const pockets = [...balances].filter(([c, sum]) => sum > 0 || c === w.main).map(([currency, sum]) => ({ currency, balance: sum / 100 }))
    return {
      ...none,
      wallet: {
        main: w.main, total: Math.round(total) / 100, frozen: w.frozen, dayLimit: w.day_limit === null ? null : Number(w.day_limit) / 100, spentToday: today / 100, tail: w.tail,
        pockets: pockets.sort((a, b) => Number(b.currency === w.main) - Number(a.currency === w.main) || a.currency.localeCompare(b.currency)),
        month: { spent: by.reduce((s, x) => s + Number(x.spent), 0) / 100, saved: by.reduce((s, x) => s + Number(x.saved), 0) / 100, by: by.map((x) => ({ category: x.category, amount: Number(x.spent) / 100 })) },
      },
      ops: ops.map((o) => ({
        id: o.id, key: o.key, kind: o.kind, currency: o.currency, amount: Number(o.amount) / 100, discount: Number(o.discount) / 100, title: o.title, category: o.category,
        local: o.local_currency ? { amount: Number(o.local_amount) / 100, currency: o.local_currency } : null, trip: o.trip_id && o.trip_title !== null ? { id: o.trip_id, title: o.trip_title } : null, at: new Date(o.created_at).toISOString(),
      })),
    }
  }

  async wait(user: User) {
    await this.#db.query('INSERT INTO wallet_waitlist (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [user.id])
  }

  async open(user: User, currency: string) {
    this.#demo()
    const tail = String(Math.floor(Math.random() * 10_000)).padStart(4, '0')
    await this.#db.query('INSERT INTO wallets (user_id, main, tail) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO NOTHING', [user.id, currency, tail])
  }

  async change(user: User, patch: { frozen?: boolean; dayLimit?: number | null }) {
    this.#demo()
    const rows = await this.#db.query(
      'UPDATE wallets SET frozen = coalesce($2::boolean, frozen), day_limit = CASE WHEN $3::boolean THEN $4::bigint ELSE day_limit END WHERE user_id = $1 RETURNING id',
      [user.id, patch.frozen ?? null, patch.dayLimit !== undefined, patch.dayLimit == null ? null : cents(patch.dayLimit)])
    if (!rows.length) throw new AppError('not_found')
  }

  async topup(user: User, o: { amount: number; key: string }) {
    await this.#write(user, o.key, async (db, w) => {
      await db.query(`INSERT INTO wallet_ops (wallet_id, key, kind, currency, amount) VALUES ($1, $2, 'topup', $3, $4)`, [w.id, o.key, w.main, cents(o.amount)])
    })
  }

  /** Обмен между своими счетами: одна операция из двух строк. */
  async swap(user: User, o: { amount: number; from: string; to: string; key: string }) {
    const table = await rates(this.#cache)
    await this.#write(user, o.key, async (db, w) => {
      const give = cents(o.amount), get = Math.floor(convert(give, o.from, o.to, table) + 1e-6)
      if (o.from === o.to || get < 1) throw new AppError('validation')
      if (give > ((await this.#balances(db, w.id)).get(o.from) ?? 0)) throw new AppError('low_balance')
      for (const [currency, amount, local, localCurrency] of [[o.from, -give, get, o.to], [o.to, get, give, o.from]] as const) {
        await db.query(`INSERT INTO wallet_ops (wallet_id, key, kind, currency, amount, local_amount, local_currency) VALUES ($1, $2, 'swap', $3, $4, $5, $6)`, [w.id, o.key, currency, amount, local, localCurrency])
      }
    })
  }

  /** Списывает со счёта в валюте страны, если там хватает денег, иначе с основного по курсу. */
  async pay(user: User, o: { amount: number; currency: string; title: string; category: Category; key: string; tripId?: string }) {
    const table = await rates(this.#cache)
    await this.#write(user, o.key, async (db, w) => {
      if (w.frozen) throw new AppError('card_frozen')
      const percent = OFFERS.find((x) => x.category === o.category)?.percent ?? 0
      const price = (currency: string) => { const full = Math.max(1, Math.round(convert(cents(o.amount), o.currency, currency, table))), discount = Math.floor((full * percent) / 100); return { currency, discount, amount: full - discount } }
      const balances = await this.#balances(db, w.id), main = price(w.main)
      const direct = balances.has(o.currency) ? price(o.currency) : null
      const from = direct && direct.amount <= balances.get(o.currency)! ? direct : main, foreign = from.currency !== o.currency
      if (from.amount > (balances.get(from.currency) ?? 0)) throw new AppError('low_balance')
      if (w.day_limit !== null && (await this.#today(db, w.id)) + main.amount > Number(w.day_limit)) throw new AppError('card_limit')
      await db.query(
        `INSERT INTO wallet_ops (wallet_id, key, kind, currency, amount, discount, main_amount, main_discount, title, category, local_amount, local_currency, trip_id) VALUES ($1, $2, 'pay', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [w.id, o.key, from.currency, -from.amount, from.discount, main.amount, main.discount, o.title, o.category, foreign ? cents(o.amount) : null, foreign ? o.currency : null, o.tripId ?? null])
      if (o.tripId) {
        const trips = new Trips(db), trip = await trips.get(user.id, o.tripId), now = new Date().toISOString().slice(0, 10)
        const day = trip.start_date && trip.end_date && now >= trip.start_date && now <= trip.end_date ? Math.round((Date.parse(now) - Date.parse(trip.start_date)) / 864e5) : null
        const cost = Math.round(convert(from.amount, from.currency, trip.currency, table)) / 100
        await trips.addItems(user.id, trip.id, [itemInput.parse({ kind: o.category === 'shopping' ? 'other' : o.category, title: o.title, day, cost })])
      }
    })
  }

  /** Строка кошелька блокируется до конца операции: две покупки сразу не потратят одни и те же деньги. Повтор с тем же ключом ничего не меняет. */
  async #write(user: User, key: string, run: (db: Db, w: Row) => Promise<void>) {
    this.#demo()
    await this.#db.tx(async (db) => {
      const [w] = await db.query<Row>('SELECT * FROM wallets WHERE user_id = $1 FOR UPDATE', [user.id])
      if (!w) throw new AppError('not_found')
      const [done] = await db.query('SELECT 1 FROM wallet_ops WHERE wallet_id = $1 AND key = $2', [w.id, key])
      if (!done) await run(db, w)
    })
  }
  async #balances(db: Db, id: string): Promise<Map<string, number>> {
    const rows = await db.query<{ currency: string; sum: string }>('SELECT currency, sum(amount)::text AS sum FROM wallet_ops WHERE wallet_id = $1 GROUP BY currency UNION ALL SELECT main, \'0\' FROM wallets w WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM wallet_ops o WHERE o.wallet_id = w.id AND o.currency = w.main)', [id])
    return new Map(rows.map((r) => [r.currency, Number(r.sum)]))
  }
  async #today(db: Db, id: string): Promise<number> {
    const [r] = await db.query<{ sum: string }>(`SELECT coalesce(sum(main_amount), 0)::text AS sum FROM wallet_ops WHERE wallet_id = $1 AND kind = 'pay' AND created_at >= date_trunc('day', now())`, [id])
    return Number(r!.sum)
  }
  #demo() { if (config.cardMode !== 'demo') throw new AppError('not_configured') }
}
