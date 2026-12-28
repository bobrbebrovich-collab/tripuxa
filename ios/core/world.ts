/**
 * Города мира: cities.json из приложения (названия на языках приложения и фото из Викиданных и Wikimedia Commons).
 * Поиск идёт по названию на любом из языков, по коду аэропорта и по стране.
 */
import { countries, dests, setCities } from '../../client/preview/transport.ts'
import { prefs } from './prefs.ts'

type Line = [id: string, cc: string, lat: number, lon: number, iata: string, photo: string, wd: string, pop: number, ...names: string[]]
type Two = { ru: string; en: string }
export type Town = { id: string; name: Two; cc: string; lat: number; lon: number; iata: string; photo?: string; wd: string; pop: number; tz: string }
const file = JSON.parse((globalThis as any).nativeFile?.('cities') ?? '{"langs":["en","ru"],"popular":[],"cities":[]}') as { langs: string[]; popular: string[]; cities: Line[] }
const NAMES = 8
const names = new Map<string, Line>()
/** Готовый уменьшенный снимок, а страница файла с автором и лицензией открывается по тому же имени. */
// Нет снимка в списке: приложение спросит его у Викиданных по номеру города
const shot = (f: string, wd: string) => (f ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(f)}?width=960` : wd ? `wd:${wd}` : undefined)
const towns: Town[] = file.cities.map((c) => { names.set(c[0], c); return { id: c[0], cc: c[1], lat: c[2], lon: c[3], iata: c[4], photo: shot(c[5], c[6]), wd: c[6], pop: c[7], tz: '', name: { en: c[NAMES] as string, ru: (c[NAMES + 1] as string) || (c[NAMES] as string) } } })
if (towns.length) {
  // Направления из редакции остаются собой, но берут у города фото и названия
  const own = new Map(dests.map((d) => [(d.place as unknown as Town).wd, d.place as unknown as Town]))
  setCities(towns.filter((t) => { const d = t.wd && own.get(t.wd); if (!d) return true; d.photo ??= t.photo; d.pop = t.pop; names.set(d.id, names.get(t.id)!); return false }) as any)
}
const spot = (lang: string) => file.langs.indexOf(lang) + NAMES
const label = (id: string) => { const n = names.get(id), i = spot(prefs.lang); return n && i >= NAMES ? (n[i] as string) || (n[NAMES] as string) : undefined }

const regions = new Map<string, any>()
const region = (lang: string, cc: string): string | undefined => {
  try {
    if (!regions.has(lang)) regions.set(lang, new (Intl as any).DisplayNames([lang], { type: 'region' }))
    const s = regions.get(lang).of(cc)
    return s === cc ? undefined : s
  } catch { return undefined }
}
export const countryOf = (cc: string): Two => countries[cc] ?? { ru: region('ru', cc) ?? cc, en: region('en', cc) ?? cc }

/** Своего аэропорта нет: берём ближайший, до которого доезжают по земле. */
const air = towns.filter((t) => t.iata), nearest = new Map<string, string>()
function gate(p: Town): string {
  if (!nearest.has(p.id)) {
    let best = '', far = 170
    for (const t of air) { if (Math.abs(t.lat - p.lat) > 1.6) continue; const d = Math.hypot(t.lat - p.lat, (t.lon - p.lon) * Math.cos((p.lat * Math.PI) / 180)) * 111 * (t.cc === p.cc ? 1 : 1.8) * (t.pop > 300_000 ? 0.7 : 1); if (d < far) { far = d; best = t.iata } }
    nearest.set(p.id, best)
  }
  return nearest.get(p.id)!
}

/** Перед выдачей в приложение подписывает города и страны на выбранном языке. */
export const localize = (_: string, v: any) => {
  if (v?.name?.en !== undefined && v.cc && v.iata === '' && names.has(v.id)) v = { ...v, iata: gate(v) }
  if (!v || typeof v !== 'object' || prefs.lang === 'ru' || prefs.lang === 'en') return v
  const cc = v.cc ?? v.place?.cc, my = v.cc && v.name?.en !== undefined && v.id ? label(v.id) : undefined
  const out = my ? { ...v, name: { ru: v.name.ru, en: v.name.en, my, ml: prefs.lang } } : v
  if (!cc || v.country?.en === undefined) return out
  return { ...out, country: { ru: v.country.ru, en: v.country.en, my: region(prefs.lang, cc) ?? v.country.en, ml: prefs.lang } }
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'ʻ`]/g, '').replace(/[-–]/g, ' ')
const OLD: Record<string, string> = { ALA: 'алма ата', NQZ: 'нур султан', LED: 'спб', DEL: 'дели', MRV: 'минеральные воды' }
let index: { town: Town; keys: string[] }[] | undefined, lands: Map<string, Town[]> | undefined
function build(all: Town[]) {
  index = all.map((town) => ({ town, keys: [...new Set([town.name.ru, town.name.en, ...((names.get(town.id)?.slice(NAMES + 2) as string[]) ?? [])].filter(Boolean).map(norm)), OLD[town.iata]].filter(Boolean) as string[] }))
  lands = new Map()
  for (const t of all) { if (!lands.has(t.cc)) lands.set(t.cc, []); lands.get(t.cc)!.push(t) }
}
const loved = (t: Town) => Number(file.popular.includes(t.id) || !/^g?\d+$/.test(t.id))
export function search(q: string, all: Town[]) {
  if (!index) build(all)
  const s = norm(q.trim())
  if (!s) return []
  const start: Town[] = [], inside: Town[] = []
  for (const { town, keys } of index!) { if (town.iata.toLowerCase() === s || keys.some((k) => k.startsWith(s))) start.push(town); else if (s.length > 2 && keys.some((k) => k.includes(` ${s}`))) inside.push(town) }
  // Точное совпадение и направления из редакции впереди, дальше по числу жителей
  const exact = (t: Town) => Number(t.iata.toLowerCase() === s || [t.name.ru, t.name.en, label(t.id) ?? ''].some((n) => norm(n) === s)), big = (x: Town, y: Town) => exact(y) - exact(x) || y.pop - x.pop
  const land = s.length < 3 ? [] : [...lands!.keys()].filter((cc) => [countryOf(cc).ru, countryOf(cc).en, region(prefs.lang, cc) ?? ''].some((n) => norm(n).startsWith(s))).slice(0, 2).flatMap((cc) => [...lands!.get(cc)!].sort((x, y) => loved(y) - loved(x) || y.pop - x.pop).slice(0, 30))
  const cities = [...start.sort(big), ...inside.sort(big)].slice(0, land.length ? 6 : 14)
  // Набрали страну целиком: сначала её главные города
  const whole = land.length && [countryOf(land[0]!.cc).ru, countryOf(land[0]!.cc).en, region(prefs.lang, land[0]!.cc) ?? ''].some((n) => norm(n) === s) && !cities.some(exact)
  return [...new Map([...(whole ? [...land, ...cities] : [...cities, ...land])].map((t) => [t.id, t])).values()].map((place) => ({ type: 'place', place, country: countryOf(place.cc) }))
}

/** Куда ездят чаще всего: города сверх редакционных направлений, порядок из scripts/popular.txt. */
export function popular(all: Town[]) {
  const by = new Map(all.map((t) => [t.id, t]))
  return file.popular.map((id) => by.get(id)).filter((t): t is Town => !!t?.photo).map((place) => ({ place, country: countryOf(place.cc), line: { ru: '', en: '' }, months: [], tags: [], tier: 2, highlights: [] }))
}

const NATURE = 'beach|mountain|peak|\\blake\\b|waterfall|\\bpark\\b|garden|\\bbay\\b|\\bcave|hill\\b|island|canyon|gorge|glacier|forest|viewpoint|nature reserve|lagoon|\\bcape\\b'
const SIGHT = 'museum|gallery|church|cathedral|basilica|chapel|mosque|temple|shrine|pagoda|synagogue|monaster|convent|abbey|palace|villa\\b|castle|fort\\b|fortress|citadel|square|plaza|monument|memorial|tower|bridge|\\bzoo\\b|aquarium|theatre|theater|opera|market|bazaar|ruins|archaeolog|landmark|historic|old town|gate\\b|fountain|observat|promenade|statue|library|mausoleum|cable car|amusement'
const SKIP = /former|demolish|destroyed|station|school|university|college|academy|company|hotel|hospital|embassy|ministry|football|stadium|arena|newspaper|bank\b|event|battle|attack|bombing|massacre|murder|film|book|painting|order|organi|municipality|district|village|neighbo|airport|\bcity\b|\btown\b/i
/** Статьи Википедии рядом с городом превращаются в список мест: то же правило, что и при сборке базы. */
export function fromWiki(json: string, at: { lat: number; lon: number }, km: (a: any, b: any) => number) {
  // Фото приходят порциями по пятьдесят, поэтому ответов несколько
  const seen: Record<string, any> = {}
  for (const r of JSON.parse(json) as any[]) for (const [id, p] of Object.entries(r.query?.pages ?? {})) seen[id] = { ...seen[id], ...(p as any) }
  const pages = Object.values(seen), out = { sights: [] as any[], nature: [] as any[] }
  for (const p of pages.sort((x, y) => x.index - y.index)) {
    const text = String(p.description ?? '').toLowerCase(), c = p.coordinates?.[0]
    if (!c || SKIP.test(text) || !new RegExp(`${NATURE}|${SIGHT}`).test(text)) continue
    const head = text.split(/\b(?:in|on|of|at|near|located)\b/)[0]!, wild = new RegExp(NATURE).test(head) && !new RegExp(SIGHT).test(head), en = p.title.replace(/ \(.*\)$/, ''), my = p.langlinks?.[0]
    const kind = wild ? 'nature' : 'sights', word = head.match(new RegExp(`${NATURE}|${SIGHT}`))?.[0] ?? ''
    out[kind].push({ id: `wd:${p.pageprops?.wikibase_item ?? p.pageid}`, name: en, names: { en, ...(my ? { [my.lang]: my['*'].replace(/ \(.*\)$/, '') } : {}) }, sort: ({ cathedral: 'church', basilica: 'church', chapel: 'church', fortress: 'castle', fort: 'castle', citadel: 'castle', garden: 'park' } as Record<string, string>)[word] ?? word, lat: c.lat, lon: c.lon, km: +km(at, c).toFixed(2), address: '', wd: p.pageprops?.wikibase_item, fame: 200 - out[kind].length, photo: p.thumbnail?.source })
  }
  return out
}
