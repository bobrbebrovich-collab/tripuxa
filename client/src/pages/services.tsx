import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useApi, useDestinations, useEvents, useFlightDays, useFlights, usePlace, usePois, useStays, useTrips, type CheapDirection, type EventItem, type FlightOffer, type PartnerLink, type Place, type Poi, type Route, type Stay, type TransitLine } from '../api.ts'
import { addDays, daysBetween, fmtDay, fmtMinutes, fmtRange, lang, money, t, todayIso, tx, type Key } from '../i18n.ts'
import { usePrefs } from '../prefs.ts'
import { navigate, setQuery, useLoc } from '../router.ts'
import { defaultDates, draft, picks, placePoint, pointOf, recent, rememberSearch, searches, type Search } from '../store.ts'
import { AddSheet, amenityLabel, eventItem, FlightSheet, FlightTicket, kmText, Partners, PoiRow, PoiSheet, StayCard, StaySheet, stayType } from '../ui/cards.tsx'
import { Icon } from '../ui/icons.tsx'
import { Bones, Cell, Chips, CloseButton, Empty, Failed, Load, Nav, Photo, Seg, Sheet } from '../ui/kit.tsx'
import MapView from '../ui/map.tsx'
import { buzz } from '../ui/objects.ts'
import { DateSheet, PeopleSheet, PlaceSheet } from '../ui/pickers.tsx'
import { BuildSheet } from './build.tsx'

export const Page = ({ title, children, right, wide, sub }: { title: string; children: ReactNode; right?: ReactNode; wide?: boolean; sub?: ReactNode }) =>
  <main className={`page ${wide ? '' : 'narrow'}`}><Nav title={title} right={right} /><h1>{title}</h1>{sub && <p className="sub" style={{ marginTop: 5 }}>{sub}</p>}<div style={{ marginTop: 18 }}>{children}</div></main>

const peopleText = (d: { adults: number; ages: number[]; infants?: number }, key: Key) => t(key, { n: d.adults + d.ages.length + (d.infants ?? 0) })
const qs = (o: Record<string, string | number | undefined | false>) => new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (v ? [[k, String(v)]] : []))).toString()

// ── Билеты ───────────────────────────────────────────────────────────────────
const flightUrl = (s: Search) => `/flights/results?${qs({ from: s.from!.code, to: s.to!.code, depart: s.start!, ret: !s.oneWay && s.end ? s.end : undefined, adults: s.adults, children: s.ages.length, infants: s.infants, business: s.business && 1 })}`
export function Flights() {
  const d = draft.use(), prefs = usePrefs(), past = searches.use().list, places = useDestinations().data?.destinations
  const from = d.from ?? prefs.home
  const [sheet, setSheet] = useState<'from' | 'to' | 'dates' | 'people' | null>(null)
  const cheap = useApi<{ directions: CheapDirection[] }>(from && `/flights/cheapest?from=${from.code}&currency=${prefs.currency}`).data?.directions
  const go = (s: Search) => { draft.set(s); rememberSearch(s); navigate(flightUrl(s)) }
  const find = () => {
    if (!from) return setSheet('from')
    if (!d.to || d.to.code === from.code) return setSheet('to')
    if (!d.start || (!d.oneWay && !d.end)) return setSheet('dates')
    go({ from, to: d.to, start: d.start, end: d.end, adults: d.adults, ages: d.ages, infants: d.infants, business: d.business, oneWay: d.oneWay })
  }
  const dates = d.start ? (d.oneWay || !d.end ? fmtDay(d.start) : fmtRange(d.start, d.end)) : ''
  return (
    <Page title={t('flights')}>
      <div className="stack">
        <Seg value={d.oneWay ? 'one' : 'both'} options={[{ id: 'both', label: `${t('depart')} – ${t('ret').toLowerCase()}` }, { id: 'one', label: t('oneWay') }]} onChange={(v) => draft.set({ oneWay: v === 'one' })} />
        <div className="group route">
          <button className="cell" onClick={() => setSheet('from')}><span className={`grow clip ${from ? '' : 'empty-field'}`}>{from ? tx(from.name) : t('from')}</span>{from && <span className="value num">{from.code}</span>}</button>
          <button className="cell" onClick={() => setSheet('to')}><span className={`grow clip ${d.to ? '' : 'empty-field'}`}>{d.to ? tx(d.to.name) : t('to')}</span>{d.to && <span className="value num">{d.to.code}</span>}</button>
          <button className="icon-btn fill" aria-label={t('swap')} disabled={!from && !d.to} onClick={() => draft.set({ from: d.to, to: from })}><Icon name="swap" size={22} /></button>
        </div>
        <div className="pair">
          <button className="group" onClick={() => setSheet('dates')}><span className="small">{t('dates')}</span><b className="clip">{dates || t('chooseDates')}</b></button>
          <button className="group" onClick={() => setSheet('people')}><span className="small">{d.business ? t('business') : t('economy')}</span><b className="clip">{peopleText(d, 'flyers')}</b></button>
        </div>
        <button className="btn wide" onClick={find}>{t('findFlights')}</button>
      </div>
      {past.length > 0 && <section className="section"><header><h2>{t('recentFlights')}</h2></header>
        <div className="group">{past.map((s) => <Cell key={s.from!.code + s.to!.code} label={`${tx(s.from!.name)} – ${tx(s.to!.name)}`} sub={`${s.oneWay || !s.end ? fmtDay(s.start!) : fmtRange(s.start, s.end)}, ${peopleText(s, 'flyers')}`} onClick={() => go(s)} />)}</div></section>}
      {from && !!cheap?.length && <section className="section"><header><h2>{t('cheapFrom', { c: tx(from.name) })}</h2></header>
        <div className="group">{cheap.slice(0, 8).map((c) => { const start = c.departAt.slice(0, 10), end = c.returnAt?.slice(0, 10) ?? null
          return <button className="cell" key={c.to} onClick={() => go({ from, to: { code: c.to, name: c.name, cc: '' }, start, end, oneWay: !end, adults: d.adults, ages: d.ages, infants: d.infants, business: false })}>
            <Photo src={places?.find((x) => x.place.iata === c.to)?.place.photo} small icon="plane" className="thumb-s" /><span className="grow">{tx(c.name)}<span className="small" style={{ display: 'block' }}>{end ? fmtRange(start, end) : fmtDay(start)}</span></span><b className="num">{money(c.price, prefs.currency)}</b></button> })}</div></section>}
      {(sheet === 'from' || sheet === 'to') && <PlaceSheet key={sheet} title={t(sheet)} airports onClose={() => setSheet(null)} onPick={(h) => { const p = pointOf(h); if (p) draft.set({ [sheet]: p }) }} />}
      {sheet === 'dates' && <DateSheet start={d.start} end={d.end} single={d.oneWay} onClose={() => setSheet(null)} onPick={(start, end) => draft.set({ start, end: end ?? (d.end && d.end > start ? d.end : null) })} />}
      {sheet === 'people' && <PeopleSheet mode="flight" value={d} onChange={draft.set} onClose={() => setSheet(null)} />}
    </Page>
  )
}

/** Лента дат: самая низкая найденная цена на каждый день. Нажатие сдвигает всю поездку. */
function PriceDays({ params, currency, direct, onPick }: { params: Record<string, string>; currency: string; direct: boolean; onPick: (day: string) => void }) {
  const [around] = useState(params.depart), today = todayIso(), start = addDays(around, -4) < today ? today : addDays(around, -4)
  const nights = params.ret ? daysBetween(params.depart, params.ret) : undefined, list = Array.from({ length: 16 }, (_, i) => addDays(start, i))
  const days = useFlightDays({ from: params.from, to: params.to, start, end: list.at(-1), nights: nights === undefined ? undefined : String(nights), business: params.business, direct: direct ? 1 : undefined, currency })
  const low = days && Math.min(...Object.values(days))
  return <div className="days-price">{list.map((d) => <button key={d} ref={(el) => { if (el && d === around && !el.dataset.seen) { el.dataset.seen = '1'; el.parentElement!.scrollLeft = el.offsetLeft - el.parentElement!.clientWidth / 2 + el.offsetWidth / 2 } }} aria-pressed={d === params.depart} onClick={() => onPick(d)}>
    <span>{fmtDay(d, { weekday: 'short', day: 'numeric' })}</span><b className={`num ${days?.[d] !== undefined && days[d] === low ? 'low' : ''}`}>{days?.[d] !== undefined ? money(days[d], currency) : '–'}</b></button>)}</div>
}
const PARTS = [{ id: 'morning', from: 0, to: 12 }, { id: 'daytime', from: 12, to: 18 }, { id: 'evening', from: 18, to: 24 }] as const
export function FlightResults() {
  const { query } = useLoc(), { currency } = usePrefs()
  const params = Object.fromEntries([...query].filter(([k]) => !['sort', 'nonstop', 'part'].includes(k)))
  const q = useFlights({ ...params, currency }), names = draft.get()
  const [open, setOpen] = useState<FlightOffer | null>(null), [dates, setDates] = useState(false)
  const sort = (query.get('sort') ?? 'price') as 'price' | 'fast' | 'early', nonstop = query.get('nonstop') === '1', part = PARTS.find((x) => x.id === query.get('part'))
  const d = q.data, quick = (o: FlightOffer) => (o.minutes ?? 9e9) + (o.returnMinutes ?? 0)
  const list = useMemo(() => d?.offers.filter((o) => (!nonstop || !(o.transfers || o.returnTransfers)) && (!part || (+o.departAt.slice(11, 13) >= part.from && +o.departAt.slice(11, 13) < part.to)))
    .sort((a, b) => (sort === 'fast' ? quick(a) - quick(b) : sort === 'early' ? a.departAt.slice(11).localeCompare(b.departAt.slice(11)) : a.price - b.price)) ?? [], [d, nonstop, part, sort])
  const cheapest = list.length > 1 && Math.min(...list.map((o) => o.price)), fastest = list.length > 1 && Math.min(...list.map(quick))
  const badge = (o: FlightOffer) => (o === list.find((x) => x.price === cheapest) ? t('best') : o === list.find((x) => quick(x) === fastest && x.minutes) ? t('quick') : undefined)
  const from = d ? tx(d.from.name) : names.from ? tx(names.from.name) : params.from, to = d ? tx(d.to.name) : names.to ? tx(names.to.name) : params.to
  const move = (depart: string, ret?: string | null) => { setQuery({ depart, ret: ret ?? null }); draft.set({ start: depart, end: ret ?? draft.get().end }) }
  const people = Number(params.adults || 1) + Number(params.children || 0) + Number(params.infants || 0)
  return (
    <main className="page narrow"><Nav title={`${from} – ${to}`} fallback="/flights" /><h1>{from} – {to}</h1>
      <button className="link row dates-link" onClick={() => setDates(true)}><Icon name="calendar" size={20} />{params.ret ? fmtRange(params.depart, params.ret) : fmtDay(params.depart)}, {t('flyers', { n: people })}<Icon name="down" size={18} /></button>
      {d?.configured !== false && <PriceDays params={params} currency={currency} direct={nonstop} onPick={(day) => move(day, params.ret && addDays(day, daysBetween(params.depart, params.ret)))} />}
      {!d ? (q.error ? <Failed error={q.error} retry={() => q.refetch()} /> : <Bones n={4} h={190} />) : <>
        {d.configured && d.offers.length > 0 && <div className="stack" style={{ gap: 12, marginBottom: 16 }}>
          <Seg label={t('sort')} value={sort} options={[{ id: 'price', label: t('cheapest') }, { id: 'fast', label: t('fastest') }, { id: 'early', label: t('earliest') }]} onChange={(v) => setQuery({ sort: v === 'price' ? null : v })} />
          <Chips value={[nonstop && 'direct', part?.id].filter(Boolean) as string[]} options={[{ id: 'direct', label: t('direct') }, ...PARTS.map((x) => ({ id: x.id as string, label: t(x.id) }))]} onChange={(v) => setQuery(v === 'direct' ? { nonstop: nonstop ? null : '1' } : { part: part?.id === v ? null : v })} /></div>}
        {!d.configured ? <Empty icon="plane" title={t('noPrices')} line={t('noFlightPricesLine')} /> : !d.offers.length ? <Empty icon="plane" title={t('noFlights')} line={t('noFlightsLine')} /> : !list.length ? <Empty icon="plane" title={t('nothingFound')}><button className="btn small soft" onClick={() => setQuery({ nonstop: null, part: null })}>{t('showAll')}</button></Empty> :
          <div className="stack">{!d.exact && <div className="notice"><Icon name="info" size={20} />{t('nearDates')}</div>}{list.map((o) => <FlightTicket key={o.id} offer={o} badge={badge(o)} onOpen={() => setOpen(o)} />)}<p className="small">{t('flightsFresh')}</p></div>}
        <Partners links={d.links} kind="flight" />
      </>}
      {open && <FlightSheet offer={open} from={from} to={to} place={d?.place ?? null} onClose={() => setOpen(null)} />}
      {dates && <DateSheet start={params.depart} end={params.ret ?? null} single={!params.ret} onClose={() => setDates(false)} onPick={move} />}
    </main>
  )
}

// ── Жильё ────────────────────────────────────────────────────────────────────
export function Stays() {
  const d = draft.use()
  const [sheet, setSheet] = useState<'place' | 'dates' | 'people' | null>(null)
  const find = () => {
    if (!d.place) return setSheet('place')
    if (!d.start || !d.end) return setSheet('dates')
    navigate(`/stays/results?${qs({ place: d.place.id, checkin: d.start, checkout: d.end, adults: d.adults, children: d.ages.join(','), rooms: d.rooms })}`)
  }
  return (
    <Page title={t('stays')}>
      <div className="stack">
        <div className="group">
          <Cell icon="place" label={d.place ? tx(d.place.name) : t('chooseCity')} onClick={() => setSheet('place')} />
          <Cell icon="calendar" label={d.start && d.end ? fmtRange(d.start, d.end) : t('chooseDates')} value={d.start && d.end ? t('nights', { n: daysBetween(d.start, d.end) }) : undefined} onClick={() => setSheet('dates')} />
          <Cell icon="user" label={peopleText(d, 'guests')} onClick={() => setSheet('people')} />
        </div>
        <button className="btn wide" onClick={find}>{t('findStays')}</button>
      </div>
      {sheet === 'place' && <PlaceSheet title={t('chooseCity')} onClose={() => setSheet(null)} onPick={(h) => { if (h.type === 'place') draft.set({ place: h.place, to: placePoint(h.place) }) }} />}
      {sheet === 'dates' && <DateSheet start={d.start} end={d.end} onClose={() => setSheet(null)} onPick={(start, end) => draft.set({ start, end })} />}
      {sheet === 'people' && <PeopleSheet mode="stay" value={d} onChange={draft.set} onClose={() => setSheet(null)} />}
    </Page>
  )
}

type Filters = { max: number; type: string; stars: number; km: number; amenities: string[] }
const noFilters: Filters = { max: 0, type: '', stars: 0, km: 0, amenities: [] }
export function StayResults() {
  const { query } = useLoc(), { currency } = usePrefs()
  const p = Object.fromEntries(['place', 'checkin', 'checkout', 'adults', 'children', 'rooms'].map((k) => [k, query.get(k) ?? undefined])) as Record<string, string>
  const place = usePlace(p.place).data?.place
  const q = useStays({ ...p, currency })
  const view = query.get('view') === 'map' ? 'map' : 'list'
  const f: Filters = useMemo(() => { try { return { ...noFilters, ...JSON.parse(query.get('f') ?? '{}') } } catch { return noFilters } }, [query])
  const setF = (patch: Partial<Filters>) => setQuery({ f: JSON.stringify({ ...f, ...patch }) })
  const [open, setOpen] = useState<Stay | null>(null), [adding, setAdding] = useState<Stay | null>(null), [filters, setFilters] = useState(false)
  const [near, setNear] = useState<string | null>(null)
  const nights = daysBetween(p.checkin, p.checkout), all = q.data?.stays ?? []
  const list = all.filter((s) => (!f.max || (s.total !== null && s.total <= f.max)) && (!f.type || s.type === f.type) && (!f.stars || (s.stars ?? 0) >= f.stars) && (!f.km || s.km <= f.km) && f.amenities.every((a) => s.amenities.includes(a)))
  const on = Number(!!f.max) + Number(!!f.type) + Number(!!f.stars) + Number(!!f.km) + f.amenities.length
  const prices = all.flatMap((s) => (s.total === null ? [] : [s.total])).sort((a, b) => a - b), top = prices.at(-1) ?? 0
  const types = [...new Set(all.map((s) => s.type))], amen = [...new Set(all.flatMap((s) => s.amenities))]
  const map = <MapView height="calc(100dvh - 260px)" active={near ?? open?.id} pins={list.slice(0, 80).map((s) => ({ id: s.id, lat: s.lat, lon: s.lon, label: s.total !== null ? money(s.total, s.currency) : s.stars ? `${s.stars}★` : '' }))} onPin={(id) => setNear(id)} />
  const picked = list.find((s) => s.id === near)
  return (
    <Page wide title={place ? tx(place.name) : t('stays')} sub={`${fmtRange(p.checkin, p.checkout)}, ${t('nights', { n: nights })}`}>
      {!q.data ? (q.error ? <Failed error={q.error} retry={() => q.refetch()} /> : <Bones n={6} h={250} />) : <>
        <div className="row" style={{ marginBottom: 16 }}><button className="btn small soft grow" onClick={() => setFilters(true)}><Icon name="filters" size={20} />{t('filters')}{on ? ` ${on}` : ''}</button><MapToggle view={view} /></div>
        {!q.data.configured && <div className="notice" style={{ marginBottom: 16 }}><Icon name="info" size={20} /><span>{t('noPrices')}. {t('noFlightPricesLine')}</span></div>}
        <div className={`split view-${view}`}>
          <div className="list">{list.length ? <div className={`places ${list.some((s) => s.photo) ? 'cards' : ''}`}>{list.map((s) => <StayCard key={s.id} stay={s} nights={nights} onOpen={() => setOpen(s)} />)}</div> : <Empty icon="bed" title={t('nothingFound')}>{on > 0 && <button className="btn small soft" onClick={() => setQuery({ f: null })}>{t('clear')}</button>}</Empty>}
            <Partners links={q.data.links} kind="stay" /></div>
          <div className="onmap">{map}{picked && <button className="poi float press" onClick={() => setOpen(picked)}><Photo src={picked.photo} icon="bed" /><span className="grow"><h3 className="clip">{picked.name}</h3><span className="small">{stayType(picked.type)}, {kmText(picked.km)}</span>{picked.total !== null && <b className="num" style={{ display: 'block' }}>{money(picked.total, picked.currency)}</b>}</span></button>}</div>
        </div>
      </>}
      {open && place && <StaySheet stay={open} place={place} start={p.checkin} end={p.checkout} onAdd={() => setAdding(open)} onClose={() => setOpen(null)} />}
      {adding && place && <AddSheet place={place} start={p.checkin} end={p.checkout} onClose={() => setAdding(null)} items={[{ kind: 'stay', title: adding.name, lat: adding.lat, lon: adding.lon, address: adding.address, url: adding.links[0]?.url ?? '', photo: adding.photo ?? '', ref: adding.id, cost: adding.total, note: fmtRange(p.checkin, p.checkout) }]} />}
      {filters && <Sheet title={t('filters')} onClose={() => setFilters(false)} foot={<div className="row"><button className="btn soft" onClick={() => setQuery({ f: null })}>{t('clear')}</button><div className="grow"><CloseButton>{t('show', { n: list.length })}</CloseButton></div></div>}>
        <div className="stack" style={{ gap: 22 }}>
          {top > 0 && <label><div className="row"><h3 className="grow">{t('priceTo')}</h3><span className="num sub">{f.max ? money(f.max, currency) : t('any')}</span></div><input type="range" className="range" min={prices[0]} max={top} step={Math.max(1, Math.round((top - prices[0]) / 50))} value={f.max || top} onChange={(e) => setF({ max: Number(e.target.value) >= top ? 0 : Number(e.target.value) })} /></label>}
          {types.length > 1 && <div className="stack" style={{ gap: 10 }}><h3>{t('type')}</h3><Chips wrap value={f.type || 'any'} options={[{ id: 'any', label: t('any') }, ...types.map((x) => ({ id: x, label: stayType(x) }))]} onChange={(v) => setF({ type: v === 'any' ? '' : v })} /></div>}
          <div className="stack" style={{ gap: 10 }}><h3>{t('stars')}</h3><Seg value={String(f.stars)} options={[{ id: '0', label: t('all') }, { id: '3', label: '3+' }, { id: '4', label: '4+' }, { id: '5', label: '5' }]} onChange={(v) => setF({ stars: Number(v) })} /></div>
          <div className="stack" style={{ gap: 10 }}><h3>{t('distance')}</h3><Seg value={String(f.km)} options={[{ id: '0', label: t('any') }, ...[1, 3, 5].map((n) => ({ id: String(n), label: t('upTo', { n }) }))]} onChange={(v) => setF({ km: Number(v) })} /></div>
          {amen.length > 0 && <div className="stack" style={{ gap: 10 }}><h3>{t('amenities')}</h3><Chips wrap value={f.amenities} options={amen.map((a) => ({ id: a, label: amenityLabel(a) }))} onChange={(a) => setF({ amenities: f.amenities.includes(a) ? f.amenities.filter((x) => x !== a) : [...f.amenities, a] })} /></div>}
        </div></Sheet>}
    </Page>
  )
}

const MapToggle = ({ view }: { view: 'map' | 'list' }) => <button className="btn small soft grow only-narrow" onClick={() => setQuery({ view: view === 'map' ? null : 'map' })}><Icon name={view === 'map' ? 'list' : 'map'} size={20} />{t(view === 'map' ? 'list' : 'map')}</button>

// ── Город для разделов «Еда», «Места», «Транспорт» ───────────────────────────
function useCity(): { place: Place | null; loading: boolean } {
  const { query } = useLoc()
  const trips = useTrips().data?.trips
  const next = trips?.find((r) => (r.end_date ?? '9') >= todayIso())
  const last = recent.use().hits.find((h) => h.type === 'place')
  const id = query.get('place') ?? draft.use().place?.id ?? next?.place.id ?? (last?.type === 'place' ? last.place.id : null)
  const q = usePlace(id)
  return { place: q.data?.place ?? null, loading: !!id && q.isPending }
}
function CityGate({ title, children }: { title: string; children: (place: Place) => ReactNode }) {
  const { place, loading } = useCity()
  const [sheet, setSheet] = useState(false)
  return (
    <main className="page"><Nav title={title} />
      <h1>{title}</h1>
      <button className="link row" style={{ gap: 4, marginTop: 6, fontSize: 17 }} onClick={() => setSheet(true)}><Icon name="place" size={20} />{place ? tx(place.name) : t('chooseCity')}<Icon name="down" size={18} /></button>
      <div style={{ marginTop: 16 }}>{place ? children(place) : loading ? <Bones /> : <Empty icon="place" title={t('chooseCity')}><button className="btn small" onClick={() => setSheet(true)}>{t('search')}</button></Empty>}</div>
      {sheet && <PlaceSheet title={t('chooseCity')} onClose={() => setSheet(false)} onPick={(h) => { if (h.type === 'place') { draft.set({ place: h.place, to: placePoint(h.place) }); setQuery({ place: h.place.id }) } }} />}
    </main>
  )
}

/** Сначала места, чьё название можно прочитать: латиница или кириллица. */
const legible = (items: Poi[]) => { const ok = (p: Poi) => /[a-zа-яё]{3}/i.test(p.name); return [...items.filter(ok), ...items.filter((p) => !ok(p))] }
// ── Еда и места ──────────────────────────────────────────────────────────────
const KINDS: { id: string; key: Key }[] = [{ id: 'sights', key: 'attractions' }, { id: 'food', key: 'food' }, { id: 'cafe', key: 'cafe' }, { id: 'nature', key: 'nature' }, { id: 'events', key: 'events' }, { id: 'bar', key: 'bar' }, { id: 'shopping', key: 'shopping' }]
export function Explore() {
  const { query } = useLoc(), kind = query.get('kind') ?? 'sights'
  return (
    <CityGate title={kind === 'food' ? t('restaurants') : t('sights')}>{(place) => <>
      <Chips value={kind} options={KINDS.map((k) => ({ id: k.id, label: t(k.key) }))} onChange={(k) => setQuery({ kind: k })} />
      <div style={{ marginTop: 16 }}>{kind === 'events' ? <Events place={place} tripId={query.get('trip')} /> : <Pois key={kind + place.id} place={place} kind={kind} tripId={query.get('trip')} />}</div>
    </>}</CityGate>
  )
}
function Pois({ place, kind, tripId }: { place: Place; kind: string; tripId: string | null }) {
  const q = usePois(place.id, kind), bag = picks.use(), chosen = bag.place === place.id ? bag.items : []
  const { query } = useLoc(), view = query.get('view') === 'map' ? 'map' : 'list'
  const [open, setOpen] = useState<Poi | null>(null), [limit, setLimit] = useState(20), [build, setBuild] = useState(false)
  const items = useMemo(() => legible(q.data?.items ?? []), [q.data])
  const pins = useMemo(() => items.slice(0, Math.max(limit, 40)).map((p, i) => ({ id: p.id, lat: p.lat, lon: p.lon, label: String(i + 1) })), [items, limit])
  const has = (p: Poi) => chosen.some((x) => x.id === p.id)
  const toggle = useCallback((p: Poi) => {
    const now = picks.get(), list = now.place === place.id ? now.items : []
    picks.set({ place: place.id, items: list.some((x) => x.id === p.id) ? list.filter((x) => x.id !== p.id) : [...list, p] })
    buzz()
  }, [place.id])
  return <Load q={q}>{() => !items.length ? <Empty icon="compass" title={t('nothingFound')} /> : <>
    <div className="only-narrow row" style={{ marginBottom: 14 }}><MapToggle view={view} /></div>
    <div className={`split view-${view}`}>
      <div className="list"><div className="rows">{items.slice(0, limit).map((p) => <PoiRow key={p.id} poi={p} done={has(p)} onOpen={setOpen} onAdd={toggle} />)}</div>
        {items.length > limit && <button className="btn soft wide" style={{ marginTop: 14 }} onClick={() => setLimit(limit + 20)}>{t('more')}</button>}</div>
      <div className="onmap"><MapView height="calc(100dvh - 300px)" active={open?.id} pins={pins} onPin={(id) => setOpen(items.find((p) => p.id === id)!)} /></div>
    </div>
    {chosen.length > 0 && <button className="bag press" onClick={() => setBuild(true)}><b className="num">{chosen.length}</b>{tripId ? t('add') : t('assemble')}</button>}
    {open && <PoiSheet poi={open} place={place} label={has(open) ? t('taken') : t('addToTrip')} done={has(open)} onAdd={() => { toggle(open); if (!has(open)) setOpen(null) }} onClose={() => setOpen(null)} />}
    {build && <BuildSheet place={place} items={chosen} tripId={tripId} onRemove={toggle} onClose={() => setBuild(false)} />}
  </>}</Load>
}
function Events({ place, tripId }: { place: Place; tripId: string | null }) {
  const d = draft.use(), from = d.start ?? todayIso(), to = d.end ?? addDays(from, 30)
  const q = useEvents(place.id, from, to)
  const [adding, setAdding] = useState<EventItem | null>(null)
  return <Load q={q}>{(r) => !r.configured ? <Empty icon="ticket" title={t('eventsOff')} line={t('eventsOffLine')} /> : !r.items.length ? <Empty icon="ticket" title={t('nothingFound')} /> : <>
    <div className="places">{r.items.map((e) => <div className="poi" key={e.id}><a className="open" href={e.url} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}><Photo src={e.photo} icon="ticket" /><span className="grow"><h3>{e.name}</h3><span className="small">{fmtDay(e.date)}{e.time ? `, ${e.time}` : ''}. {e.venue}</span>{e.priceMin && e.currency ? <b className="num" style={{ display: 'block' }}>{lang() === 'ru' ? 'от' : 'from'} {money(e.priceMin, e.currency)}</b> : null}</span></a><button className="icon-btn fill" aria-label={`${t('addToTrip')}: ${e.name}`} onClick={() => setAdding(e)}><Icon name="add" /></button></div>)}</div>
    {adding && <AddSheet items={[eventItem(adding)]} place={place} tripId={tripId} onClose={() => setAdding(null)} />}</>}</Load>
}

// ── Транспорт ────────────────────────────────────────────────────────────────
export function Transport() {
  const { query } = useLoc(), tab = (query.get('tab') ?? 'route') as 'route' | 'city' | 'cars'
  return <CityGate title={t('transport')}>{(place) => <>
    <Seg value={tab} options={[{ id: 'route', label: t('routeTab') }, { id: 'city', label: t('aroundCity') }, { id: 'cars', label: t('carRental') }]} onChange={(v) => setQuery({ tab: v })} />
    <div style={{ marginTop: 18 }}>{tab === 'route' ? <Compare key={place.id} place={place} /> : tab === 'city' ? <Local place={place} /> : <Cars place={place} />}</div>
  </>}</CityGate>
}
type Spot = { name: string; lat: number; lon: number }
function Compare({ place }: { place: Place }) {
  const [a, setA] = useState<Spot | null>(null), [b, setB] = useState<Spot | null>(null), [sheet, setSheet] = useState<'a' | 'b' | null>(null), [mode, setMode] = useState('')
  const q = useApi<{ routes: Route[]; straightKm: number; transit: string }>(a && b ? `/transport/compare?${qs({ flat: a.lat, flon: a.lon, tlat: b.lat, tlon: b.lon })}` : null)
  const best = q.data?.routes.find((r) => r.mode === mode) ?? q.data?.routes[0]
  const icon = { foot: 'walk', bike: 'bike', car: 'car' } as const
  return (
    <div className="two"><div className="stack">
      <div className="group"><Cell icon="place" label={a?.name ?? t('from')} sub={a ? t('from') : undefined} onClick={() => setSheet('a')} /><Cell icon="map" label={b?.name ?? t('to')} sub={b ? t('to') : undefined} onClick={() => setSheet('b')} /></div>
      {!a || !b ? <Empty icon="map" title={t('compareWays')} line={t('pickTwo')} /> : !q.data ? (q.error ? <Failed error={q.error} retry={() => q.refetch()} /> : <Bones n={3} h={56} />) : <>
        <div className="group">{q.data.routes.map((r) => <button key={r.mode} className="cell" aria-pressed={r === best} onClick={() => setMode(r.mode)}><Icon name={icon[r.mode]} /><span className="grow">{t(r.mode)}<span className="small" style={{ display: 'block' }}>{kmText(r.km)}</span></span><b className="num">{fmtMinutes(r.minutes)}</b>{r === best && <Icon name="done" size={20} style={{ color: 'var(--accent)' }} />}</button>)}
          <Cell icon="bus" label={t('transit')} sub={t('transitLine')} href={q.data.transit} /></div>
        <p className="small">{t('noTraffic')}</p></>}
    </div>
      {a && b && <MapView height={320} pins={[{ id: 'a', ...a, label: 'A' }, { id: 'b', ...b, label: 'B' }]} line={best?.line} />}
      {sheet && <SpotSheet place={place} title={t(sheet === 'a' ? 'from' : 'to')} onClose={() => setSheet(null)} onPick={sheet === 'a' ? setA : setB} />}</div>
  )
}
function SpotSheet({ place, title, onPick, onClose }: { place: Place; title: string; onPick: (s: Spot) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const data = [usePois(place.id, 'sights').data, usePois(place.id, 'food').data, usePois(place.id, 'nature').data].flatMap((r) => r?.items ?? [])
  const spots: Spot[] = [{ name: `${tx(place.name)}, ${lang() === 'ru' ? 'центр' : 'centre'}`, lat: place.lat, lon: place.lon }, ...data.filter((p, i) => data.findIndex((x) => x.name === p.name) === i)]
  const list = spots.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 60)
  return <Sheet title={title} full onClose={onClose}>
    <div className="search-field flat" style={{ marginBottom: 14 }}><Icon name="search" size={22} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('pickPoint')} aria-label={t('pickPoint')} /></div>
    {list.length ? <div className="group">{list.map((s, i) => <CloseButton key={i} className="cell" onClick={() => onPick(s)}><Icon name="place" />{s.name}</CloseButton>)}</div> : <Empty icon="search" title={t('nothingFound')} />}</Sheet>
}
function Local({ place }: { place: Place }) {
  const q = useApi<{ lines: TransitLine[]; stations: Poi[]; airport: Place['airport'] | null }>(`/transport/local?place=${place.id}`)
  return <Load q={q}>{(d) => {
    const modes = [...new Set(d.lines.map((l) => l.mode))]
    return <div className="stack">{modes.length ? modes.map((m) => <section key={m}><h2 style={{ margin: '4px 0 10px' }}>{t(m as Key)}</h2><div className="chips wrap">{d.lines.filter((l) => l.mode === m).map((l) => <span key={l.ref} className="chip" title={l.name}>{l.color && <i style={{ width: 10, height: 10, borderRadius: 5, background: l.color }} />}{l.ref}</span>)}</div></section>) : <Empty icon="train" title={t('noLines')} line={t('noLinesLine')} />}
      {d.airport && <p className="sub">{t('nearestAirport', { c: tx(d.airport.name), n: d.airport.km })}</p>}
      {d.stations.length > 0 && <section className="section"><header><h2>{t('stations')}</h2></header><div className="group">{d.stations.map((s) => <Cell key={s.id} icon="train" label={s.name} value={kmText(s.km)} href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}`} />)}</div></section>}</div>
  }}</Load>
}
function Cars({ place }: { place: Place }) {
  const d = draft.use(), dates = d.start && d.end ? { start: d.start, end: d.end } : defaultDates()
  const [sheet, setSheet] = useState(false)
  const q = useApi<{ links: PartnerLink[]; offices: Poi[] | null }>(`/transport/cars?${qs({ place: place.id, from: dates.start, to: dates.end })}`)
  return <div className="stack"><div className="group"><Cell icon="calendar" label={fmtRange(dates.start, dates.end)} value={t('days', { n: daysBetween(dates.start, dates.end) })} onClick={() => setSheet(true)} /></div>
    <Load q={q}>{(r) => <><Partners links={r.links} kind="car" />{!!r.offices?.length && <section className="section"><header><h2>{t('rentalOffices')}</h2></header><div className="group">{r.offices.slice(0, 12).map((o) => <Cell key={o.id} icon="car" label={o.name} sub={o.address || undefined} value={kmText(o.km)} href={o.website ?? `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lon}`} />)}</div></section>}</>}</Load>
    {sheet && <DateSheet start={dates.start} end={dates.end} onClose={() => setSheet(false)} onPick={(start, end) => draft.set({ start, end })} />}</div>
}
