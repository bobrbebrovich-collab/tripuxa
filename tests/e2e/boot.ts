import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startMock } from '../mock-upstream.ts'

/** Настоящий сервер и база на свободном порту, внешние сервисы заменены имитацией. */
const load = createRequire(import.meta.url)
let playwright: any
try { playwright = load('playwright') } catch { console.error('Нужен Playwright: npm i -D playwright && npx playwright install chromium'); process.exit(1) }

export const mock = await startMock(), port = 4300 + Math.floor(Math.random() * 500), url = `http://localhost:${port}`, dir = mkdtempSync(join(tmpdir(), 'tripuxa-e2e-'))
let log = ''
const server = spawn(process.execPath, ['server/index.ts'], { env: {
  ...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: process.env.E2E_DATABASE_URL ?? '', DATA_DIR: dir, PUBLIC_URL: url, UPSTREAM_OVERRIDE: mock.url, ANTHROPIC_BASE_URL: `${mock.url}/claude`, MAP_STYLE_LIGHT: `${mock.url}/tiles/light`, MAP_STYLE_DARK: `${mock.url}/tiles/dark`,
  TRUST_PROXY: '1', ANTHROPIC_API_KEY: 'test', TRAVELPAYOUTS_TOKEN: 'test', TRAVELPAYOUTS_MARKER: 'test', LITEAPI_KEY: 'test', TICKETMASTER_KEY: 'test', RESEND_API_KEY: 'test',
} })
server.stdout.on('data', (d) => { log += d }); server.stderr.on('data', (d) => { log += d })
for (let i = 0; i < 100; i++) { if (await fetch(`${url}/api/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 150)) }

export const browser = await playwright.chromium.launch()
/** Останавливает всё и возвращает ошибки, которые сервер записал в журнал. */
export async function stop() {
  await browser.close(); server.kill(); await mock.close(); rmSync(dir, { recursive: true, force: true })
  return log.split('\n').filter((l) => l.includes('"level":50')).slice(0, 3).join('\n').slice(0, 900)
}
