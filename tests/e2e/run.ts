import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { browser, stop, url } from './boot.ts'

/** Сквозная проверка главных путей. SHOTS=папка сохраняет снимки экранов. */
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const problems: string[] = []
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'ru-RU' }
type Page = any
const only = process.env.ONLY
async function scenario(name: string, options: object, steps: (p: Page, api: { shot: (n: string) => Promise<void>; b: (label: string | RegExp) => any; ok: (c: unknown, what: string) => void; check: (what: string) => Promise<void>; context: any }) => Promise<void>) {
  if (only && !name.includes(only)) return
  const started = Date.now(), context = await browser.newContext(options), p = await context.newPage(), before = problems.length
  p.setDefaultTimeout(5000)
  let offline = false
  const setOffline = context.setOffline.bind(context); context.setOffline = (v: boolean) => { offline = v; return setOffline(v) }
  p.on('pageerror', (e: Error) => problems.push(`${name}: ${e.message}`))
  p.on('console', (m: any) => { if (m.type() === 'error' && !offline && !/status of 40[139]/.test(m.text()) && !/pics\.avs\.io/.test(m.location().url)) problems.push(`${name}: ${m.text().slice(0, 300)}`) })
  const ok = (c: unknown, what: string) => { if (!c) problems.push(`${name}: ${what}`) }
  const check = async (what: string) => { const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(over <= 0, `${what}: экран шире на ${over}px`) }
  const shot = async (n: string) => { await p.waitForTimeout(500); await check(n); if (shots) await p.screenshot({ path: join(shots, `${name}-${n}.png`) }) }
  const b = (label: string | RegExp) => p.getByRole('button', { name: label }).first()
  const limit = new Promise<never>((_, fail) => setTimeout(() => fail(new Error('сценарий завис')), 45_000).unref())
  try { await Promise.race([p.goto(url).then(() => steps(p, { shot, b, ok, check, context })), limit]) } catch (e) { problems.push(`${name}: ${(e as Error).message.split('\n').slice(0, 5).join(' ')}`); if (shots) await p.screenshot({ path: join(shots, `${name}-FAIL.png`) }).catch(() => {}) }
  await context.close()
  console.log(`${!problems.slice(before).some((x) => x.startsWith(name)) ? 'ok  ' : 'FAIL'} ${name} ${((Date.now() - started) / 1000).toFixed(1)}s${problems.slice(before).filter((x) => x.startsWith(name)).map((x) => `\n       ${x}`).join('')}`)
}
const register = async (p: Page, email: string) => {
  await p.goto(`${url}/auth?mode=register`)
  await p.locator('#auth-name').fill('Анна'); await p.locator('#auth-email').fill(email); await p.locator('input[type=password]').fill('correct horse 1')
  await p.locator('form .btn').click(); await p.locator('.avatar').waitFor()
}
const pickCity = async (p: Page, text: string) => { await p.locator('.sheet input').first().fill(text); await p.waitForTimeout(400); await p.locator('.sheet .cell').first().click(); await p.locator('.sheet').waitFor({ state: 'detached' }) }
const pickDates = async (p: Page) => { const free = p.locator('.cal .grid button:not(:disabled)'); await free.nth(20).click(); await free.nth(23).click(); await p.locator('.sheet .foot .btn').click(); await p.locator('.sheet').waitFor({ state: 'detached' }) }

await Promise.all([
  scenario('путь гостя', phone, async (p, { shot, b, ok, context }) => {
    await b('Город или страна').click(); await p.locator('input').first().fill('рим'); await p.waitForTimeout(400); await p.locator('.cell').first().click()
    await p.getByRole('heading', { name: 'Рим', level: 1 }).waitFor(); await p.getByText('Погода').waitFor(); await shot('город')
    // Место: шторка с описанием. Ресторан: карточка, которую можно крутить. Отмеченное собирается в поездку.
    await p.locator('.objects').getByText('Места').click(); await p.locator('.poi').first().waitFor(); await shot('места'); const n = p.locator('.bag b')
    ok(await p.getByText('<img src=x').count(), 'разметка в названии должна остаться текстом')
    await p.locator('.poi .open').first().click(); await p.getByText('Описание из теста.').waitFor(); ok(!(await p.locator('.spin').count()), 'место открывается без карточки'); await shot('место')
    await p.locator('.sheet .foot .btn').click(); await n.waitFor(); ok(await n.innerText() === '1', 'место попало в набор')
    await b('Главное').waitFor(); await b('Еда').click(); await p.waitForTimeout(500); await p.locator('.poi').first().waitFor(); await p.locator('.poi .plus').first().click(); await p.waitForTimeout(200); ok(await n.innerText() === '2', 'ресторан попал в набор')
    await p.locator('.poi .open').nth(1).click(); await p.locator('.spin').waitFor(); await p.waitForTimeout(1300); await shot('блюдо')
    const body = p.locator('.body3'), turned = await body.getAttribute('style'); await p.locator('.spin').click(); await p.waitForTimeout(900); ok(await body.getAttribute('style') !== turned, 'карточка переворачивается'); await shot('блюдо-сзади')
    const r = (await p.locator('.spin').boundingBox())!; await p.mouse.move(r.x + 90, r.y + 200); await p.mouse.down(); for (let i = 1; i < 10; i++) await p.mouse.move(r.x + 90 + i * 20, r.y + 200); await p.mouse.up(); await p.waitForTimeout(2500)
    const angle = Number(/rotateY\((-?[\d.]+)/.exec((await body.getAttribute('style'))!)![1]); ok(Math.abs(angle % 180) < 0.1, `после броска карточка встала ровно: ${angle}`)
    await p.keyboard.press('Escape'); await p.locator('.viewer').waitFor({ state: 'detached' })
    await p.locator('.bag').click(); await shot('сборка'); await p.locator('.sheet .foot .btn').click(); await p.locator('.stop.add').waitFor(); ok(await p.locator('.stop').count() >= 2, 'места разложены по дням'); await shot('поездка')
    await p.goto(`${url}/trips`); await p.locator('.tripcard').first().click(); await p.locator('.stop.add').waitFor()
    const trip = p.url()
    await register(p, 'guest@example.com')
    await p.goto(trip); await p.locator('.stop.add').waitFor(); ok(/\/trips\//.test(trip), 'поездка гостя сохранилась после регистрации')
    // Без сети
    await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.locator('.stop.add').waitFor(); await p.waitForTimeout(800)
    await context.setOffline(true); await p.reload(); await p.locator('.stop.add').waitFor(); await shot('без-сети')
    await p.locator('.stop.add').click(); await p.waitForTimeout(400); await b('Своё событие').click(); await p.locator('#item-title').fill('Нет сети'); await b('Сохранить').click(); await p.waitForTimeout(500)
    ok(await p.locator('#item-title').count(), 'без сети форма не должна терять введённое')
    await context.setOffline(false); await b('Сохранить').click(); await p.locator('#item-title').waitFor({ state: 'detached' }); await p.reload(); await p.getByText('Нет сети').first().waitFor()
  }),
  scenario('маршрут от ИИ', { ...phone, colorScheme: 'dark' }, async (p, { shot, b, ok, context }) => {
    await register(p, 'plan@example.com')
    await p.goto(`${url}/place/rome`); await b('Собрать поездку').click(); await p.waitForTimeout(500); await b('Выберите даты').click().catch(() => {}); if (await p.locator('.cal').count()) await pickDates(p)
    await b('Составить маршрут').click(); await p.getByText('Тестовый день 1').first().waitFor(); await shot('маршрут')
    await b(/Сохранить/).click(); await p.locator('.stop').first().waitFor(); await shot('сохранено')
    await b('Бюджет').click(); await b('Задать бюджет').click().catch(() => b('Изменить').click()); await p.locator('.sheet input[inputmode]').first().fill('100000'); await b('Сохранить').click(); await p.waitForTimeout(600); await shot('бюджет')
    await b('Маршрут').click(); await p.locator('.stop').first().click(); await p.locator('#item-cost').fill('2500'); await b('Сохранить').click(); await p.waitForTimeout(600); await b('Бюджет').click(); await p.waitForTimeout(300)
    const text = (await p.locator('main').innerText()).replace(/\s/g, ' '); ok(/2 500/.test(text) && /97 500/.test(text), `бюджет пересчитан: ${text.slice(0, 200)}`)
    // Ссылка и копия у другого человека
    await p.locator('.nav button').last().click(); await b('Поделиться').click(); await b('Создать ссылку').click(); const link = await p.getByText(/\/shared\//).innerText(); await shot('ссылка')
    const other = await browser.newContext(phone), o = await other.newPage(); await o.goto(link); await o.getByText('Рим').first().waitFor(); ok(!(await o.locator('main').innerText()).includes('2 500'), 'по ссылке не видно цен')
    await o.locator('main .btn').first().click(); await o.waitForURL(/\/trips\//); await other.close()
    // Второе устройство
    const second = await browser.newContext(phone), s = await second.newPage(); await s.goto(`${url}/auth`); await s.locator('#auth-email').fill('plan@example.com'); await s.locator('input[type=password]').fill('correct horse 1'); await s.locator('form .btn').click(); await s.locator('.avatar').waitFor(); await s.goto(`${url}/trips`); await s.locator('.tripcard').first().waitFor(); ok(await s.locator('.tripcard').count() === 1, 'поездка видна на втором устройстве'); await second.close()
    void context
  }),
  scenario('билеты и жильё', { viewport: { width: 1360, height: 860 }, locale: 'ru-RU' }, async (p, { shot, b, ok }) => {
    await b('Билеты').click(); await p.waitForTimeout(400); await b('Откуда').click(); await pickCity(p, 'москва'); await b(/^Куда/).click(); await pickCity(p, 'рим'); await b('Выберите даты').click(); await pickDates(p); await b('Найти билеты').click()
    const flight = p.locator('.flight'); await flight.first().waitFor(); ok(await flight.count() === 2, 'два билета'); ok(await p.locator('.days-price button').count() === 16, 'лента цен по дням')
    await flight.first().click(); const buy = p.getByRole('link', { name: 'Купить на Aviasales' }).first(); await buy.waitFor(); ok((await buy.getAttribute('href')).startsWith('https://www.aviasales.ru/'), 'ссылка на покупку'); await shot('билет')
    await b('В поездку').click(); await b(/Новая поездка/).click(); await b('Открыть').click(); await p.getByText('Москва – Рим').first().waitFor(); await shot('рейс-в-поездке'); await p.goBack(); await flight.first().waitFor()
    await b('Без пересадок').click(); await p.waitForTimeout(300); ok(await flight.count() === 1, 'фильтр без пересадок'); await b('Вечером').click(); await p.getByText('Ничего не нашлось').waitFor(); await b('Сбросить').click(); await p.waitForTimeout(200); ok(await flight.count() === 2, 'фильтры сброшены')
    const was = p.url(); await p.locator('.days-price button').last().click(); await p.waitForTimeout(500); ok(p.url() !== was && await p.locator('.days-price [aria-pressed=true]').count() === 1, 'дата меняется в ленте'); await flight.first().waitFor()
    await p.goto(`${url}/flights`); await p.getByText('Недавние поиски').waitFor(); await shot('поиск-билетов')
    await p.goto(`${url}/stays`); await p.waitForTimeout(400); if (await b('Выберите город').count()) { await b('Выберите город').click(); await pickCity(p, 'рим') }
    await b('Найти жильё').click(); await p.waitForTimeout(700); if (await p.locator('.cal').count()) { await pickDates(p); await b('Найти жильё').click() }
    await p.getByText('Test Hotel').first().waitFor(); await p.waitForTimeout(800); await shot('жильё'); await p.getByText('Test Hotel').first().click(); await p.getByText('Описание отеля').waitFor(); ok(await p.locator('.sheet a[href*="booking.com"]').count(), 'ссылка на бронирование'); await shot('отель')
    await p.keyboard.press('Escape'); await p.goto(`${url}/transport?place=rome`); await p.waitForTimeout(500); await b('По городу').click(); await p.getByText('M1').first().waitFor(); await b('Аренда авто').click(); await p.getByText('Test Rental 1').waitFor(); await shot('авто')
  }),
  scenario('кошелёк', phone, async (p, { shot, b, ok }) => {
    await b('Кошелёк').click(); await p.getByText('Одна карта на все поездки').first().waitFor(); await shot('без аккаунта')
    await b('Создать аккаунт').click(); await p.fill('#auth-email', `w${Date.now()}@example.com`); await p.locator('input[type=password]').fill('correct horse 1'); await p.locator('form .btn').click()
    await b('Открыть тестовую карту').click(); await p.getByText('Операций пока нет').waitFor(); await shot('пустой')
    ok(await p.getByText('Деньги не настоящие').first().isVisible(), 'тестовый режим подписан')
    const card = p.locator('.spin.bank'), side = () => p.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.bank .body3')!).transform).m11 < 0)
    await p.waitForTimeout(1500); ok(!(await side()), 'карта лежит лицом'); await card.click(); await p.waitForTimeout(1500); ok(await side(), 'карта перевернулась'); await shot('оборот')
    const box = (await card.boundingBox())!; await p.mouse.move(box.x + 60, box.y + 90); await p.mouse.down(); await p.mouse.move(box.x + 260, box.y + 100, { steps: 12 }); await p.mouse.up(); await p.waitForTimeout(3000)
    ok(await p.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.bank .body3')!).transform); return Math.abs(Math.abs(m.m11) - 1) < 0.01 }), 'после броска карта остановилась ровно')
    await b('Пополнить').click(); await p.fill('#topup', '10000'); await shot('пополнение'); await b(/^Пополнить 10/).click(); await p.getByText('Карта пополнена').waitFor(); await p.waitForTimeout(500)
    await b('Обменять').click(); await p.fill('#swap', '2000'); await p.waitForTimeout(300); await shot('обмен'); await p.locator('dialog .foot .btn').click(); await p.getByText('Обмен выполнен').waitFor(); await p.waitForTimeout(500)
    ok(/20 €/.test((await p.locator('.group', { hasText: 'Евро' }).first().innerText()).replace(/\s/g, ' ')), 'на счёте в евро 20')
    await b('Оплатить').click(); await p.fill('#pay', '15'); await p.getByLabel('Валюта').selectOption('EUR'); await p.fill('#pay-title', 'Ужин'); await p.waitForTimeout(300); await shot('оплата')
    ok(/14,55/.test(await p.locator('dialog .foot .btn').innerText()), 'скидка 3% учтена на кнопке'); await p.locator('dialog .foot .btn').click(); await p.getByText('Оплачено').waitFor(); await p.waitForTimeout(600); await shot('кошелёк')
    ok(/5,45/.test(await p.locator('.group', { hasText: 'Евро' }).first().innerText()), 'списано с евро')
    await b(/^Ужин/).click(); await p.getByText('Скидка').last().waitFor(); await shot('операция'); await p.keyboard.press('Escape'); await p.waitForTimeout(400)
    await b('Оплатить').click(); await p.fill('#pay', '999999'); await p.fill('#pay-title', 'Дорого'); ok(await p.locator('dialog .foot .btn').isDisabled(), 'без денег оплатить нельзя'); await p.keyboard.press('Escape'); await p.waitForTimeout(400)
    await b(/^Лимит на день/).click(); await p.fill('#limit', '100'); await b('Сохранить').click(); await p.waitForTimeout(700); await b('Оплатить').click(); await p.fill('#pay', '10'); await p.getByLabel('Валюта').selectOption('EUR'); await p.fill('#pay-title', 'Сверх лимита'); await p.locator('dialog .foot .btn').click(); await p.getByRole('alert').getByText('больше вашего лимита').waitFor(); await p.keyboard.press('Escape'); await p.waitForTimeout(400)
    await b('Заморозить').click(); await p.getByText('Карта заморожена').waitFor(); await p.waitForTimeout(500); await shot('заморожена'); await b('Оплатить').click(); await p.waitForTimeout(200); ok(!(await p.locator('dialog').count()), 'замороженная карта не платит'); await p.locator('.money-acts button').last().click(); await p.getByText('Карта снова работает').waitFor()
    await b('Перевести цену').click(); await p.fill('#convert', '10'); await p.waitForTimeout(200); await shot('курс'); await p.keyboard.press('Escape'); await p.waitForTimeout(400)
    await p.reload(); await p.getByText('Ужин').first().waitFor()
  }),
  scenario('english', { ...phone, locale: 'en-US' }, async (p, { shot, b, ok }) => {
    for (const path of ['/', '/flights', '/stays', '/explore?place=rome', '/transport?place=rome', '/trips', '/planner', '/wallet', '/profile', '/about', '/auth', '/place/rome', '/search']) {
      await p.goto(url + path); await p.waitForTimeout(700); const text = await p.locator('body').innerText(), ru = text.match(/[а-яё]{2,}[^\n]*/gi)?.filter((x: string) => !/Русский|Описание из теста/.test(x)); ok(!ru?.length, `русский текст на ${path}: ${ru?.slice(0, 3)}`); await shot(path.replace(/\W+/g, '_'))
    }
    await b('Home').count()
  }),
  scenario('профиль', { ...phone, viewport: { width: 340, height: 640 } }, async (p, { shot, b, ok }) => {
    await register(p, 'profile@example.com'); await shot('профиль')
    await p.goto(`${url}/place/rome`); await p.locator('.nav [aria-pressed]').click(); await p.waitForTimeout(500); await p.goto(`${url}/favorites`); await p.getByText('Рим').first().waitFor()
    await p.goto(`${url}/profile`); await p.locator('select').first().selectOption('EUR'); await p.waitForTimeout(500); await b('Выйти').click(); await p.waitForTimeout(700); ok(await b('Войти').count(), 'после выхода виден вход'); await p.goto(`${url}/favorites`); await p.waitForTimeout(500); ok(!(await p.locator('main').innerText()).includes('Рим'), 'после выхода личных данных нет')
    await p.goto(`${url}/auth`); await p.locator('#auth-email').fill('profile@example.com'); await p.locator('input[type=password]').fill('wrong password'); await p.locator('form .btn').click(); await p.getByRole('alert').waitFor(); await shot('ошибка-входа')
    await p.locator('input[type=password]').fill('correct horse 1'); await p.locator('form .btn').click(); await p.locator('.avatar').waitFor(); ok(await p.locator('select').first().inputValue() === 'EUR', 'валюта сохранилась в аккаунте')
    await b('Удалить аккаунт').click(); await p.locator('.sheet input').fill('correct horse 1'); await p.locator('.sheet .foot .btn').click(); await p.waitForTimeout(900); await p.goto(`${url}/profile`); ok(await b('Войти').count(), 'аккаунт удалён')
  }),
])

const server = await stop()
if (server) problems.push(`ошибки сервера: ${server}`)
console.log(problems.length ? `\nпроблем: ${problems.length}\n${problems.filter((x) => x.startsWith('ошибки')).join('\n')}` : '\nошибок нет')
process.exit(problems.length ? 1 : 0)
