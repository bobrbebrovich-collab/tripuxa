import { browser, stop, url } from './boot.ts'

/** Нажимает каждую видимую кнопку на каждом экране и в каждой шторке: ищет ошибки, кнопки без действия, выезд за край и окна, которые не закрываются. */
type Page = any
const SCREENS = ['/', '/search', '/flights', '/flights/results?from=MOW&to=ROM&depart=D20&ret=D25&adults=2', '/stays', '/stays/results?place=rome&checkin=D20&checkout=D25&adults=2&rooms=1', '/explore?place=rome', '/explore?place=rome&kind=food', '/explore?place=rome&kind=events', '/transport?place=rome', '/transport?place=rome&tab=city', '/transport?place=rome&tab=cars', '/place/rome', '/country/IT', '/planner', '/wallet', '/profile', '/favorites', '/history', '/about', '/auth', '/trips', 'TRIP', 'WALLET']
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
const VIEWS = [{ name: 'телефон', viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true }, { name: 'компьютер', viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }]
const problems = new Set<string>()
let clicks = 0
const BUTTONS = 'button:not(:disabled), [role=switch], a[href^="/"], select'

async function crawl(view: (typeof VIEWS)[number], screens: string[], state: any) {
  const context = await browser.newContext({ ...view, locale: 'ru-RU', serviceWorkers: 'block', storageState: state.storage })
  await context.route((u: URL) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r: any) => r.abort())
  const p: Page = await context.newPage()
  p.setDefaultTimeout(2500)
  let at = ''
  const bad = (what: string) => problems.add(`${view.name} ${at}: ${what}`)
  p.on('pageerror', (e: Error) => bad(`ошибка ${e.message}`))
  p.on('console', (m: any) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) bad(`консоль ${m.text().slice(0, 200)}`) })
  p.on('dialog', (d: any) => d.dismiss())
  await p.addInitScript(() => {
    const w = window as any; w.__n = 0
    addEventListener('DOMContentLoaded', () => new MutationObserver(() => { w.__n++ }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true }))
    addEventListener('scroll', () => { w.__n++ }, true); const open = window.open; window.open = (...a) => { w.__n++; return a ? null : open() }
    HTMLAnchorElement.prototype.click = function () { w.__n++ }
  })
  // У каждого захода свой адрес, иначе сработает защита от частых запросов
  const go = async (path: string) => { await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` }); await p.goto(url + path); await p.waitForFunction(() => document.querySelector('#root main') && !document.querySelector('.sk'), null, { timeout: 4000, polling: 50 }).catch(() => {}); await p.waitForTimeout(120) }
  /** Кнопки верхнего слоя: открытой шторки или экрана. */
  const layer = () => p.evaluateHandle(() => [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.getElementById('root'))
  const list = async () => (await layer()).evaluate((root: HTMLElement, sel: string) => {
    const all = [...root.querySelectorAll<HTMLElement>(sel)].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getBoundingClientRect().width > 0)
    const seen = new Map<string, number>(), out: { i: number; name: string; chrome: boolean }[] = []
    all.forEach((e, i) => { const kind = `${e.className}|${e.closest('.cal, .rows, .places, .cities, .days-price, .chips') ? 'список' : e.innerText || e.getAttribute('aria-label')}`, n = seen.get(kind) ?? 0; seen.set(kind, n + 1); if (n < 2) out.push({ i, name: (e.innerText || e.getAttribute('aria-label') || e.className).replace(/\s+/g, ' ').slice(0, 40), chrome: !!e.closest('.tabbar, .topbar') }) })
    return out
  }, BUTTONS)
  const press = async (i: number, name: string) => {
    clicks++
    const before = await p.evaluate(() => [location.href, (window as any).__n])
    const target = await (await layer()).evaluateHandle((root: HTMLElement, [sel, n]: [string, number]) => [...root.querySelectorAll<HTMLElement>(sel)].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getBoundingClientRect().width > 0)[n], [BUTTONS, i])
    const el = target.asElement(); if (!el) return
    if (await el.evaluate((e: Element) => e.tagName === 'SELECT')) return
    const already = await el.evaluate((e: Element) => e.getAttribute('aria-pressed') === 'true' || e.hasAttribute('aria-current'))
    try { await el.click({ timeout: 2000 }) } catch (e) { return bad(`«${name}» не нажимается: ${(e as Error).message.split('\n').filter((l) => /intercepts|outside|visible|detached/.test(l))[0]?.trim() ?? ''}`) }
    await p.waitForTimeout(300)
    const after = await p.evaluate(() => [location.href, (window as any).__n]).catch(() => ['', 0])
    if (!already && before[0] === after[0] && before[1] === after[1]) bad(`«${name}» ничего не делает`)
    const wide = await p.evaluate(() => { const d = [...document.querySelectorAll('dialog[open]')].at(-1); return Math.max(document.documentElement.scrollWidth - innerWidth, d ? d.scrollWidth - d.clientWidth : 0) }).catch(() => 0)
    if (wide > 1) bad(`после «${name}» экран шире на ${wide}px`)
  }
  for (const raw of screens) {
    const path = raw === 'TRIP' ? state.trip : raw === 'WALLET' ? '/wallet' : raw.replace(/D(\d+)/g, (_, n) => day(+n))
    await context.clearCookies(); await context.addCookies(raw === 'WALLET' ? state.holder : state.storage.cookies)
    at = raw.split('?')[0] + (/kind|tab/.exec(raw) ? ` ${raw.split('&').at(-1)}` : ''); await go(path)
    if (await p.locator('.sk').count()) bad('загрузка не закончилась')
    for (const { i, name, chrome } of await list()) {
      if (chrome && raw !== '/') continue // панель вкладок одна на все экраны
      if (p.url() !== url + path || await p.locator('dialog[open]').count()) await go(path)
      await press(i, name)
      if (!await p.locator('dialog[open]').count()) { if (p.url() !== url + path || /Выйти|Удалить/.test(name)) await go(path); continue }
      const inside = (await list()).slice(0, 14)
      for (const b of inside) {
        if (!await p.locator('dialog[open]').count() || p.url() !== url + path) { await go(path); await press(i, name); clicks--; if (!await p.locator('dialog[open]').count()) break }
        if (/Удалить аккаунт/.test(b.name)) continue
        await press(b.i, `${name} › ${b.name}`)
        // Окно поверх окна закрываем, чтобы вернуться к исходному
        while (await p.locator('dialog[open]').count() > 1) { const n = await p.locator('dialog[open]').count(); await p.keyboard.press('Escape'); await p.waitForTimeout(330); if (await p.locator('dialog[open]').count() >= n) { bad(`окно «${b.name}» не закрывается`); await go(path); break } }
      }
      if (await p.locator('dialog[open]').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); if (await p.locator('dialog[open]').count()) { bad(`шторка «${name}» не закрывается`); await go(path) } }
    }
  }
  await context.close()
}

// Гость с одной поездкой, чтобы экраны не были пустыми
const first = await browser.newContext({ locale: 'ru-RU' }), p: Page = await first.newPage()
await p.goto(url)
const trip = await p.evaluate(async ([start, end]: string[]) => {
  const place = (await (await fetch('/api/places/rome')).json()).place, h = { 'content-type': 'application/json' }
  const r = await fetch('/api/trips', { method: 'POST', headers: h, body: JSON.stringify({ title: 'Рим', place: { id: place.id, name: place.name, cc: place.cc, lat: place.lat, lon: place.lon, iata: place.iata, photo: place.photo }, start_date: start, end_date: end, travelers: 2, budget: 100000, currency: 'RUB', items: [{ kind: 'sight', title: 'Колизей', day: 0, time: '10:00', cost: 2000, lat: 41.89, lon: 12.49 }, { kind: 'food', title: 'Ужин', day: 1 }, { kind: 'other', title: 'Идея' }] }) })
  return (await r.json()).trip?.id
}, [day(20), day(24)])
if (!trip) problems.add('поездка для проверки не создалась')
const storage = await first.storageState()
// Человек с аккаунтом и деньгами на тестовой карте
const wallet = await p.evaluate(async () => {
  const post = (path: string, body: object) => fetch(`/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  await post('/auth/register', { email: `click${Date.now()}@example.com`, password: 'correct horse 1', name: 'Test' }); await post('/wallet', { currency: 'RUB' }); await post('/wallet/topup', { amount: 90000, key: 'click-topup' })
  await post('/wallet/swap', { amount: 2000, from: 'RUB', to: 'EUR', key: 'click-swap' })
  for (let i = 0; i < 6; i++) await post('/wallet/pay', { amount: 5 + i, currency: i % 2 ? 'EUR' : 'USD', title: `Кафе ${i}`, category: 'food', key: `click-pay-${i}` })
  return (await (await fetch('/api/wallet')).json()).ops.length
})
if (wallet !== 9) problems.add(`кошелёк для проверки не готов: ${wallet}`)
const state = { storage, holder: (await first.storageState()).cookies, trip: `/trips/${trip}` }
const part = process.env.PART?.split('/').map(Number)
if (part) SCREENS.splice(0, SCREENS.length, ...SCREENS.filter((_, i) => i % part[1] === part[0]))
const lanes = VIEWS.filter((v) => !process.env.VIEW || v.name === process.env.VIEW).flatMap((v) => Array.from({ length: 4 }, (_, n) => [v, SCREENS.filter((_, i) => i % 4 === n)] as const))
await Promise.all(lanes.map(([v, s]) => crawl(v, s, state).catch((e) => { problems.add(`${v.name}: обход прерван ${(e as Error).message.slice(0, 200)}`) })))
const server = await stop()
if (server) problems.add(`ошибки сервера: ${server}`)
console.log(`нажатий: ${clicks}\n${problems.size ? [...problems].join('\n') : 'ошибок нет'}`)
process.exit(problems.size ? 1 : 0)
