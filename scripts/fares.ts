/**
 * Собирает настоящие цены Aviasales в файлы для приложения: node scripts/fares.ts out
 * Ключ TRAVELPAYOUTS_TOKEN остаётся на GitHub, в приложение он не попадает.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { curated, codeName } from '../server/geo.ts'
import { arrival } from '../server/providers/flights.ts'
import { aviasalesOffer } from '../server/providers/links.ts'

const token = process.env.TRAVELPAYOUTS_TOKEN, out = process.argv[2] ?? 'fares', base = process.env.FARES_API ?? 'https://api.travelpayouts.com', pause = Number(process.env.FARES_PAUSE ?? 220)
if (!token) { console.log('Ключа нет, цены не обновляются'); process.exit(0) }
const FROM = (process.env.FARES_FROM ?? 'MOW LED KZN SVX OVB AER ALA NQZ TAS MSQ TBS EVN GYD BSZ IST DXB UFA KUF CEK MRV DYU RMO BER PAR LON ROM MIL MAD BCN WAW PRG VIE BUD TLV NYC LAX MIA TYO SEL BKK DEL').split(' '), MONTHS = Number(process.env.FARES_MONTHS ?? 4)
const TO = [...new Set(curated.map((c) => c.place.iata).filter((x): x is string => !!x))]
const months = Array.from({ length: MONTHS }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + i); return d.toISOString().slice(0, 7) })
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
type Ticket = { origin: string; destination: string; origin_airport?: string; destination_airport?: string; price: number; airline: string; departure_at: string; return_at?: string; transfers?: number; return_transfers?: number; duration?: number; duration_to?: number; duration_back?: number; link: string }

async function get(path: string, params: Record<string, string>): Promise<any> {
  for (let n = 0; ; n++) {
    await sleep(pause)
    const r = await fetch(`${base}${path}?${new URLSearchParams(params)}`, { headers: { 'x-access-token': token! }, signal: AbortSignal.timeout(20_000) }).catch(() => null)
    if (r?.ok) return r.json()
    if (r?.status === 401 || r?.status === 403) throw new Error('Travelpayouts не принял ключ')
    if (n === 3) return null
    await sleep(r?.status === 429 ? 60_000 : 3000 * (n + 1))
  }
}
const names: Record<string, { ru: string; en: string }> = {}
for (const a of (await get('/data/ru/airlines.json', {})) ?? []) names[a.code] = { ru: a.name || a.name_translations?.en || a.code, en: a.name_translations?.en || a.name || a.code }
mkdirSync(out, { recursive: true })
let files = 0, total = 0, failed = 0, done = 0
// Сколько успели за отведённое время, то и публикуем: остальные направления остаются с прошлого раза
const started = Date.now(), limit = Number(process.env.FARES_MINUTES ?? 60) * 60_000
const pairs = FROM.flatMap((from) => TO.filter((to) => to !== from).map((to) => [from, to] as const))
// Первыми идут направления, которые дольше всех не обновлялись
const age = (p: readonly [string, string]) => { const f = `${out}/${p[0]}-${p[1]}.json`; return existsSync(f) ? Date.parse(JSON.parse(readFileSync(f, 'utf8')).at) : 0 }
const queue = pairs.map((p) => ({ p, at: age(p) })).sort((x, y) => x.at - y.at).map((x) => x.p)
async function route(from: string, to: string) {
  const best = new Map<string, Ticket>()
  for (const month of months) for (const oneWay of ['true', 'false']) {
    const r = await get('/aviasales/v3/prices_for_dates', { origin: from, destination: to, departure_at: month, one_way: oneWay, currency: 'rub', sorting: 'price', direct: 'false', limit: '1000', page: '1' })
    if (!r?.success) { failed++; continue }
    // На каждую пару дат хватает трёх самых дешёвых вариантов
    const seen = new Map<string, number>()
    for (const t of r.data as Ticket[]) { const k = `${t.departure_at.slice(0, 10)}${t.return_at?.slice(0, 10) ?? ''}`, n = seen.get(k) ?? 0; if (n < 3) { seen.set(k, n + 1); best.set(`${k}${n}`, t) } }
  }
  if (!best.size) return
  // Пояс берём у города, который спрашивали: Aviasales называет Баку BAK, а в справочнике он GYD
  const fares = [...best.values()].map((t) => ({
    p: t.price, c: t.airline, n: names[t.airline] ?? { ru: t.airline, en: t.airline }, f: t.origin_airport || t.origin, t: t.destination_airport || t.destination, d: t.departure_at, a: arrival(from, to, t.departure_at, t.duration_to || (t.return_at ? undefined : t.duration)),
    r: t.return_at || undefined, ra: t.return_at ? arrival(to, from, t.return_at, t.duration_back) : undefined, s: t.transfers ?? 0, rs: t.return_transfers, m: t.duration_to || (t.return_at ? undefined : t.duration), rm: t.duration_back || undefined, u: aviasalesOffer(t.link, 'ru'),
  }))
  writeFileSync(`${out}/${from}-${to}.json`, JSON.stringify({ at: new Date().toISOString(), currency: 'RUB', fares }))
  files++; total += fares.length
}
await Promise.all(Array.from({ length: Number(process.env.FARES_PARALLEL ?? 4) }, async () => {
  for (let p = queue.shift(); p && Date.now() - started < limit; p = queue.shift()) {
    await route(...p)
    if (++done % 25 === 0) console.log(`${done} из ${pairs.length}, направлений с ценами ${files}, без ответа ${failed}`)
  }
}))
console.log(`Проверено ${done} из ${pairs.length}. Направлений ${files}, билетов ${total}, без ответа ${failed}. Пример: ${codeName(FROM[0]!).ru}`)
if (!files) throw new Error('Aviasales не отдал ни одной цены')
