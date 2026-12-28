import { fileURLToPath } from 'node:url'
import { buildApp } from './app.ts'
import { config } from './config.ts'
import { openDb } from './db.ts'

if (config.production && !config.databaseUrl) console.warn('DATABASE_URL не задан: данные хранятся во встроенной базе на этом диске. Для запуска с пользователями подключите Postgres.')
const db = await openDb()
const app = await buildApp(db, { clientDir: fileURLToPath(new URL('../client/dist', import.meta.url)), logger: true })
await app.listen({ port: config.port, host: config.host })

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close()
    await db.close()
    process.exit(0)
  })
}
