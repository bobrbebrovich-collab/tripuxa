import { mkdirSync } from 'node:fs'
import pg from 'pg'
import { PGlite } from '@electric-sql/pglite'
import { config } from './config.ts'

type Row = Record<string, unknown>
export interface Db {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>
  close(): Promise<void>
}

/** Миграции только дописываются в конец. Уже выпущенные не редактируются. */
const migrations: string[] = [
  `
  CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text UNIQUE,
    password_hash text,
    name text NOT NULL DEFAULT '',
    lang text NOT NULL DEFAULT 'ru',
    currency text NOT NULL DEFAULT 'RUB',
    home jsonb,
    interests jsonb NOT NULL DEFAULT '[]',
    level int NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    seen_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE sessions (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
  );
  CREATE INDEX sessions_user ON sessions(user_id);
  CREATE TABLE password_resets (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  );
  CREATE TABLE trips (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL,
    place jsonb NOT NULL,
    origin jsonb,
    start_date date,
    end_date date,
    travelers int NOT NULL DEFAULT 1,
    budget numeric(14,2),
    currency text NOT NULL,
    notes text NOT NULL DEFAULT '',
    share_token text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX trips_user ON trips(user_id);
  CREATE TABLE trip_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    kind text NOT NULL,
    title text NOT NULL,
    day int,
    pos double precision NOT NULL DEFAULT 0,
    time text,
    note text NOT NULL DEFAULT '',
    lat double precision,
    lon double precision,
    address text NOT NULL DEFAULT '',
    url text NOT NULL DEFAULT '',
    photo text NOT NULL DEFAULT '',
    ref text,
    cost numeric(14,2),
    booked boolean NOT NULL DEFAULT false,
    booking_code text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX trip_items_trip ON trip_items(trip_id);
  CREATE TABLE favorites (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key text NOT NULL,
    data jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, key)
  );
  CREATE TABLE messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role text NOT NULL,
    content text NOT NULL,
    cards jsonb NOT NULL DEFAULT '[]',
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
  );
  CREATE INDEX messages_user ON messages(user_id, created_at);
  CREATE TABLE ai_usage (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day date NOT NULL,
    count int NOT NULL,
    PRIMARY KEY (user_id, day)
  );
  CREATE TABLE clicks (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    partner text NOT NULL,
    kind text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE cache (
    key text PRIMARY KEY,
    value jsonb NOT NULL,
    stored_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
  );
  CREATE INDEX cache_expires ON cache(expires_at);
  `,
  `
  CREATE TABLE wallets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    main text NOT NULL,
    tail text NOT NULL,
    frozen boolean NOT NULL DEFAULT false,
    day_limit bigint CHECK (day_limit >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE wallet_ops (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seq bigint GENERATED ALWAYS AS IDENTITY,
    wallet_id uuid NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    key text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('topup', 'pay', 'swap')),
    currency text NOT NULL,
    amount bigint NOT NULL,
    discount bigint NOT NULL DEFAULT 0,
    main_amount bigint NOT NULL DEFAULT 0,
    main_discount bigint NOT NULL DEFAULT 0,
    title text NOT NULL DEFAULT '',
    category text,
    local_amount bigint,
    local_currency text,
    trip_id uuid REFERENCES trips(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (wallet_id, key, currency)
  );
  CREATE INDEX wallet_ops_wallet ON wallet_ops(wallet_id, seq);
  CREATE TABLE wallet_waitlist (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  `,
]

function fromPool(pool: pg.Pool): Db {
  const wrap = (run: pg.Pool | pg.PoolClient): Omit<Db, 'tx' | 'close'> => ({
    query: async <T>(sql: string, params: unknown[] = []) => (await run.query(sql, params)).rows as T[],
  })
  return {
    ...wrap(pool),
    async tx(fn) {
      const client = await pool.connect()
      const inner: Db = { ...wrap(client), tx: (f) => f(inner), close: async () => {} }
      try {
        await client.query('BEGIN')
        const result = await fn(inner)
        await client.query('COMMIT')
        return result
      } catch (e) {
        await client.query('ROLLBACK')
        throw e
      } finally {
        client.release()
      }
    },
    close: () => pool.end(),
  }
}

function fromLite(lite: PGlite): Db {
  return {
    query: async <T>(sql: string, params: unknown[] = []) => (await lite.query<T>(sql, params)).rows,
    tx: (fn) =>
      lite.transaction(async (t) => {
        const inner: Db = { query: async <T>(sql: string, params: unknown[] = []) => (await t.query<T>(sql, params)).rows, tx: (f) => f(inner), close: async () => {} }
        return fn(inner)
      }) as Promise<never>,
    close: () => lite.close(),
  }
}

export async function openDb(url = config.databaseUrl, dir: string | null = config.dataDir): Promise<Db> {
  let db: Db
  let exec: (sql: string) => Promise<unknown>
  if (url) {
    const pool = new pg.Pool({ connectionString: url, max: 10, ssl: config.databaseSsl ? { rejectUnauthorized: true } : undefined })
    pool.on('error', (e) => console.error('postgres pool', e.message))
    db = fromPool(pool)
    exec = (sql) => pool.query(sql)
  } else {
    if (dir) mkdirSync(dir, { recursive: true })
    const lite = new PGlite(dir ? `${dir}/pg` : undefined)
    db = fromLite(lite)
    exec = (sql) => lite.exec(sql)
  }
  await exec('CREATE TABLE IF NOT EXISTS schema_version (version int PRIMARY KEY)')
  const [{ v }] = await db.query<{ v: number }>('SELECT coalesce(max(version), 0)::int AS v FROM schema_version')
  for (let i = v; i < migrations.length; i++) {
    await exec(`BEGIN; ${migrations[i]}; INSERT INTO schema_version VALUES (${i + 1}); COMMIT;`)
  }
  return db
}
