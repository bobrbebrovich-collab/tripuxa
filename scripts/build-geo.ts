/**
 * Собирает server/data/geo.json из открытых данных:
 *  - города и переводы: dr5hn/countries-states-cities-database (ODbL)
 *  - аэропорты: OurAirports (public domain)
 *
 * node scripts/build-geo.ts [папка-кеш]
 */
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

const cacheDir = process.argv[2] ?? '.geo-cache'
await mkdir(cacheDir, { recursive: true })

async function cached(name: string, url: string): Promise<string | null> {
  const file = join(cacheDir, name)
  if (await stat(file).catch(() => null)) return readFile(file, 'utf8')
  const res = await fetch(url)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  const text = await res.text()
  await mkdir(join(file, '..'), { recursive: true })
  await writeFile(file, text)
  return text
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false }
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else if (c !== '\r') cell += c
  }
  return rows
}

type City = { id: number; en: string; ru: string; cc: string; lat: number; lon: number; pop: number; iata: string; tz: string; wd: string }
type Airport = { iata: string; name: string; cc: string; lat: number; lon: number; rank: number; city: number }

// Коды городов, которые охватывают несколько аэропортов.
const METRO: Record<string, string[]> = {
  MOW: ['SVO', 'DME', 'VKO', 'ZIA'], LON: ['LHR', 'LGW', 'STN', 'LTN', 'LCY', 'SEN'], PAR: ['CDG', 'ORY', 'BVA'],
  NYC: ['JFK', 'EWR', 'LGA'], ROM: ['FCO', 'CIA'], MIL: ['MXP', 'LIN', 'BGY'], TYO: ['HND', 'NRT'], OSA: ['KIX', 'ITM', 'UKB'],
  SEL: ['ICN', 'GMP'], BJS: ['PEK', 'PKX'], SHA: ['PVG', 'SHA'], STO: ['ARN', 'BMA', 'NYO', 'VST'], BUE: ['EZE', 'AEP'],
  RIO: ['GIG', 'SDU'], SAO: ['GRU', 'CGH', 'VCP'], CHI: ['ORD', 'MDW'], WAS: ['IAD', 'DCA'], YTO: ['YYZ', 'YTZ'], YMQ: ['YUL'],
  BUH: ['OTP', 'BBU'], LED: ['LED'], IST: ['IST', 'SAW'], BKK: ['BKK', 'DMK'], DXB: ['DXB', 'DWC'], JKT: ['CGK', 'HLP'],
  THR: ['IKA', 'THR'], TAS: ['TAS'], REK: ['KEF', 'RKV'], HOU: ['IAH', 'HOU'], OSL: ['OSL', 'TRF'], TCI: ['TFS', 'TFN'], VCE: ['VCE', 'TSF'], DPS: ['DPS'],
}
const metroOf = new Map(Object.entries(METRO).flatMap(([m, list]) => list.map((a) => [a, m] as const)))
// Административные «секции», которые на деле являются городами.
const SECTION_OK = new Set(['Q612'])
// Набор данных не покрывает часть территорий.
const EXTRA: Omit<City, 'id'>[] = [
  { en: 'Hong Kong', ru: 'Гонконг', cc: 'HK', lat: 22.2783, lon: 114.1747, pop: 7500000, iata: 'HKG', tz: 'Asia/Hong_Kong', wd: 'Q8646' },
  { en: 'Macau', ru: 'Макао', cc: 'MO', lat: 22.2006, lon: 113.5461, pop: 680000, iata: 'MFM', tz: 'Asia/Macau', wd: 'Q14773' },
  { en: 'Gibraltar', ru: 'Гибралтар', cc: 'GI', lat: 36.1447, lon: -5.3526, pop: 34000, iata: 'GIB', tz: 'Europe/Gibraltar', wd: 'Q1410' },
  { en: 'Willemstad', ru: 'Виллемстад', cc: 'CW', lat: 12.1084, lon: -68.9335, pop: 136000, iata: 'CUR', tz: 'America/Curacao', wd: 'Q132679' },
]
const RU_FIX: Record<number, string> = {
  106536: 'Самуи', 166302: 'Ханой', 52607: 'Санторини',
}
const RU_BY_NAME: Record<string, string> = {
  'Belgrade/RS': 'Белград', 'Bursa/TR': 'Бурса', 'Gaziantep/TR': 'Газиантеп', 'Zaragoza/ES': 'Сарагоса', 'Sevilla/ES': 'Севилья',
  'Göteborgs stad/SE': 'Гётеборг', 'Puebla/MX': 'Пуэбла', 'Tijuana/MX': 'Тихуана', 'Pristina/XK': 'Приштина', 'Chongqing/CN': 'Чунцин',
  'Van/TR': 'Ван', 'Erzurum/TR': 'Эрзурум', 'Vũng Tàu/VN': 'Вунгтау',
}
const WD_BY_NAME: Record<string, string> = {
  'Tbilisi/GE': 'Q994', 'Baku/AZ': 'Q9248', 'Zürich/CH': 'Q72', 'Kyiv/UA': 'Q1899', 'Mexico City/MX': 'Q1489', 'Auckland/NZ': 'Q37100',
  'Da Nang/VN': 'Q25282', 'Perth/AU': 'Q3183', 'Manchester/GB': 'Q18125', 'Bishkek/KG': 'Q9361', 'Lisbon/PT': 'Q597',
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r
  return Math.hypot(x, y) * 6371
}

const csv = parseCsv((await cached('airports.csv', 'https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv'))!)
const col = Object.fromEntries(csv[0].map((n, i) => [n, i]))
const rawAirports = csv.slice(1).filter((r) => r[col.iata_code]?.length === 3 && r[col.scheduled_service] === 'yes' && r[col.type] !== 'closed')

const codes = [...new Set(csv.slice(1).map((r) => r[col.iso_country]))].filter(Boolean)
const cities: City[] = []
const byCountry = new Map<string, City[]>()
const airportCountries = new Map<string, { lat: number; lon: number }[]>()
for (const r of rawAirports) {
  const list = airportCountries.get(r[col.iso_country]) ?? []
  list.push({ lat: +r[col.latitude_deg], lon: +r[col.longitude_deg] })
  airportCountries.set(r[col.iso_country], list)
}

const queue = [...codes]
await Promise.all(Array.from({ length: 10 }, async () => {
  for (let cc = queue.pop(); cc; cc = queue.pop()) {
    const text = await cached(`cc/${cc}.json`, `https://raw.githubusercontent.com/dr5hn/countries-states-cities-database/master/contributions/cities/${cc}.json`)
    if (!text) continue
    const near = airportCountries.get(cc) ?? []
    const list: City[] = []
    for (const c of JSON.parse(text)) {
      const key = `${c.name}/${cc}`, wd = WD_BY_NAME[key] ?? c.wikiDataId ?? '', pop = c.population ?? 0
      const ru: string = RU_FIX[c.id] ?? RU_BY_NAME[key] ?? c.translations?.ru ?? ''
      if (c.type === 'section' && !SECTION_OK.has(wd)) continue
      const p = { lat: +c.latitude, lon: +c.longitude }
      // Малые города нужны, если это известное место (есть перевод и Wikidata) — курорты, деревни, острова.
      const keep = pop >= 30000 || (ru && wd && (pop >= 1000 || (pop >= 300 && near.some((a) => km(a, p) < 15))))
      if (!keep) continue
      list.push({ id: c.id, en: c.name, ru: ru.replace(/\s*\(.*\)$/, ''), cc, lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4), pop, iata: '', tz: c.timezone ?? '', wd })
    }
    byCountry.set(cc, list)
  }
}))
let extraId = 9_000_001
for (const e of EXTRA) byCountry.set(e.cc, [...(byCountry.get(e.cc) ?? []), { id: extraId++, ...e }])
// Один объект Wikidata — одна запись.
for (const list of byCountry.values()) {
  const seen = new Set<string>()
  list.sort((a, b) => b.pop - a.pop)
  for (const c of list) if (!c.wd || !seen.has(c.wd)) { seen.add(c.wd); cities.push(c) }
}
cities.sort((a, b) => b.pop - a.pop)

const TYPE: Record<string, number> = { large_airport: 3, medium_airport: 2, small_airport: 1 }
const airports: Airport[] = []
for (const r of rawAirports) {
  const a = { iata: r[col.iata_code], name: r[col.name], cc: r[col.iso_country], lat: +(+r[col.latitude_deg]).toFixed(4), lon: +(+r[col.longitude_deg]).toFixed(4), rank: TYPE[r[col.type]] ?? 0 }
  const list = cities.filter((c) => c.cc === a.cc)
  const muni = norm(r[col.municipality].split(/[(/,]/)[0])
  const named = muni && list.filter((c) => norm(c.en) === muni && km(a, c) < 90).sort((x, y) => y.pop - x.pop)[0]
  const metro = metroOf.get(a.iata)
  const metroCity = metro && airports.find((x) => metroOf.get(x.iata) === metro && x.city)?.city
  const near = list.filter((c) => km(a, c) < 45).sort((x, y) => y.pop / (12 + km(a, y)) - x.pop / (12 + km(a, x)))[0]
  airports.push({ ...a, city: metroCity || (named || near)?.id || 0 })
}
// Аэропорты агломерации принадлежат самому крупному городу из найденных.
const cityById = new Map(cities.map((c) => [c.id, c]))
for (const [metro, list] of Object.entries(METRO)) {
  const group = airports.filter((a) => list.includes(a.iata))
  const main = group.map((a) => cities.filter((c) => c.cc === a.cc && km(a, c) < 80)[0]).filter(Boolean).sort((a, b) => b.pop - a.pop)[0]
  if (!main) continue
  for (const a of group) a.city = main.id
  main.iata = metro
}
for (const a of [...airports].sort((x, y) => y.rank - x.rank)) {
  const c = cityById.get(a.city)
  if (c && !c.iata) c.iata = a.iata
}

const out = {
  cities: cities.map((c) => [c.id, c.en, c.ru === c.en ? '' : c.ru, c.cc, c.lat, c.lon, c.pop, c.iata, c.tz, c.wd]),
  airports: airports.map((a) => [a.iata, a.name, a.cc, a.lat, a.lon, a.city, a.rank]),
}
await writeFile('server/data/geo.json', JSON.stringify(out))
console.log(`Городов: ${cities.length}, аэропортов: ${airports.length}, без города: ${airports.filter((a) => !a.city).length}`)
