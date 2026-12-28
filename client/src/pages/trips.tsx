import { useState, type FormEvent } from 'react'
import { api, client, placeRef, removeTrip, tripCall, useApi, useDestinations, useTrip, useTrips, type Item, type NewItem, type Plan, type Place, type TripFull, type TripRow } from '../api.ts'
import { addDays, daysBetween, fmtDay, fmtRange, lang, money, t, todayIso, tx, type Key } from '../i18n.ts'
import { CURRENCIES, setPrefs, usePrefs } from '../prefs.ts'
import { back, navigate, openLink, setQuery, useLoc } from '../router.ts'
import { draft, placePoint } from '../store.ts'
import { directions, TripTicket, tripDays } from '../ui/cards.tsx'
import { Icon, type IconName } from '../ui/icons.tsx'
import { ActionButton, Bones, Cell, Chips, Confirm, Empty, Failed, Field, Load, Nav, Photo, Seg, Sheet, Stepper, toast, toastError, useSheetClose } from '../ui/kit.tsx'
import MapView from '../ui/map.tsx'
import { DateSheet, PlaceSheet } from '../ui/pickers.tsx'
import { Page } from './services.tsx'

// ── Список поездок ───────────────────────────────────────────────────────────
export function Trips() {
  const q = useTrips()
  const [create, setCreate] = useState(false)
  return (
    <main className="page">
      <div className="row" style={{ marginBottom: 18, minHeight: 44 }}><h1 className="grow">{t('trips')}</h1><button className="icon-btn fill" onClick={() => setCreate(true)} aria-label={t('newTrip')}><Icon name="add" /></button></div>
      <Load q={q} bones={<Bones n={3} h={230} />}>{({ trips }) => {
        const today = todayIso(), past = trips.filter((r) => r.end_date && r.end_date < today).reverse()
        const groups: [Key, TripRow[]][] = [['upcoming', trips.filter((r) => r.start_date && (r.end_date ?? r.start_date) >= today)], ['undated', trips.filter((r) => !r.start_date)], ['past', past]]
        return trips.length ? <>{groups.filter(([, l]) => l.length).map(([key, list], i) => <section key={key} className={i ? 'section' : ''}><h2 style={{ marginBottom: 14 }}>{t(key)}</h2><div className="places cards">{list.map((r) => <TripTicket key={r.id} trip={r} from="list" />)}</div></section>)}</>
          : <Empty icon="trips" title={t('noTrips')} line={t('noTripsLine')}><button className="btn" onClick={() => navigate('/planner')}>{t('buildTrip')}</button><button className="btn tint" style={{ marginTop: 4 }} onClick={() => setCreate(true)}>{t('emptyTrip')}</button></Empty>
      }}</Load>
      {create && <TripForm onClose={() => setCreate(false)} />}
    </main>
  )
}

/** Создание и настройки поездки: одна форма. */
function TripForm({ trip, onClose, onDelete, onShare }: { trip?: TripFull; onClose: () => void; onDelete?: () => void; onShare?: () => void }) {
  const prefs = usePrefs(), d = draft.get()
  const [place, setPlace] = useState<Place | null>(trip ? (trip.place as Place) : d.place)
  const [title, setTitle] = useState(trip?.title ?? '')
  const [dates, setDates] = useState({ start: trip ? trip.start_date : d.start, end: trip ? trip.end_date : d.end })
  const [people, setPeople] = useState(trip?.travelers ?? d.adults + d.ages.length)
  const [budget, setBudget] = useState(trip?.budget ? String(trip.budget) : '')
  const [currency, setCurrency] = useState(trip?.currency ?? prefs.currency)
  const [sheet, setSheet] = useState<'place' | 'dates' | null>(null)
  const save = async () => {
    if (!place) return setSheet('place')
    const body = { title: title.trim() || tx(place.name), place: placeRef(place), start_date: dates.start, end_date: dates.end, travelers: people, budget: Number(budget.replace(',', '.')) || null, currency }
    const saved = await tripCall(trip ? 'PATCH' : 'POST', trip ? `/trips/${trip.id}` : '/trips', body)
    onClose()
    if (!trip) navigate(`/trips/${saved.id}`)
  }
  return (
    <Sheet title={trip ? t('tripSettings') : t('newTrip')} onClose={onClose} foot={<ActionButton className="btn wide" run={async () => save()}>{t('save')}</ActionButton>}>
      <div className="stack">
        <div className="group">
          <Cell icon="place" label={place ? tx(place.name) : t('chooseCity')} onClick={() => setSheet('place')} />
          <Cell icon="calendar" label={dates.start ? fmtRange(dates.start, dates.end) : t('chooseDates')} onClick={() => setSheet('dates')} />
          <Field label={t('name')}><input id="trip-title" value={title} maxLength={120} placeholder={place ? tx(place.name) : ''} onChange={(e) => setTitle(e.target.value)} /></Field>
        </div>
        <div className="group">
          <Stepper label={t('travellers')} value={people} min={1} max={20} onChange={setPeople} />
          <div className="row" style={{ position: 'relative' }}><div className="grow"><Field label={t('budget')}><input id="trip-budget" inputMode="decimal" value={budget} placeholder="0" onChange={(e) => setBudget(e.target.value.replace(/[^\d.,]/g, ''))} /></Field></div>
            <select aria-label={t('currency')} value={currency} onChange={(e) => setCurrency(e.target.value)} style={{ border: 0, background: 'none', padding: '0 16px', color: 'var(--accent)', fontWeight: 560 }}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        </div>
        {trip && onDelete && <div className="group"><Cell icon="share" label={t('share')} onClick={onShare} /><Cell icon="trash" bad label={t('deleteTrip')} chevron={false} onClick={onDelete} /></div>}
      </div>
      {sheet === 'place' && <PlaceSheet title={t('chooseCity')} onClose={() => setSheet(null)} onPick={(h) => { if (h.type === 'place') setPlace(h.place) }} />}
      {sheet === 'dates' && <DateSheet past start={dates.start} end={dates.end} onClose={() => setSheet(null)} onPick={(start, end) => setDates({ start, end })} />}
    </Sheet>
  )
}

// ── Поездка ──────────────────────────────────────────────────────────────────
const KIND: Record<Item['kind'], { icon: IconName; key: Key; color: string }> = {
  sight: { icon: 'compass', key: 'kSight', color: '#00b5e2' }, food: { icon: 'food', key: 'kFood', color: '#f29a38' }, stay: { icon: 'bed', key: 'kStay', color: '#0077c2' }, flight: { icon: 'plane', key: 'kFlight', color: '#3d5a80' },
  transport: { icon: 'car', key: 'kTransport', color: '#4aa77a' }, event: { icon: 'ticket', key: 'kEvent', color: '#d2577f' }, other: { icon: 'info', key: 'kOther', color: '#8a9aa5' },
}
function StopRow({ item, onOpen }: { item: Pick<Item, 'kind' | 'title' | 'time' | 'note' | 'booked'>; onOpen: () => void }) {
  return (
    <button className="stop" onClick={onOpen}>
      {item.time ? <time>{item.time}</time> : <Icon name={KIND[item.kind].icon} size={22} />}
      <span><span style={{ display: 'block' }}>{item.title}</span>{item.booked ? <span className="tag"><Icon name="done" size={16} />{t('isBooked')}</span> : item.note ? <span className="small clip" style={{ display: 'block' }}>{item.note}</span> : null}</span>
      <Icon name="right" size={18} className="chev" />
    </button>
  )
}

export function TripPage({ id }: { id: string }) {
  const q = useTrip(id), { query } = useLoc()
  const tab = (query.get('tab') ?? 'route') as 'route' | 'bookings' | 'budget'
  const [sheet, setSheet] = useState<'settings' | 'delete' | 'share' | null>(null)
  const [item, setItem] = useState<Partial<Item> | null>(null)
  if (!q.data) return <main className="page"><Nav fallback="/trips" />{q.error ? <Failed error={q.error} retry={() => q.refetch()} /> : <Bones />}</main>
  const { trip } = q.data
  const days = tripDays(trip), photo = trip.place.photo
  const pick = (day: number | null) => ({ day, kind: 'sight' as const })
  return (
    <main className="page">
      <Nav title={trip.title} fallback="/trips" over={photo ? 220 : 24} right={<button className="icon-btn" onClick={() => setSheet('settings')} aria-label={t('tripSettings')}><Icon name="more" /></button>} />
      {photo && <Photo src={photo} className="hero with trip-hero" eager />}
      <h1>{trip.title}</h1>
      <p className="sub" style={{ margin: '5px 0 18px', fontSize: 16 }}>{fmtRange(trip.start_date, trip.end_date)}{trip.travelers > 1 ? `, ${t('people', { n: trip.travelers })}` : ''}</p>
      <div style={{ maxWidth: 460 }}><Seg value={tab} options={[{ id: 'route', label: t('route') }, { id: 'bookings', label: t('bookings') }, { id: 'budget', label: t('budget') }]} onChange={(v) => setQuery({ tab: v === 'route' ? null : v })} /></div>
      {tab === 'route' ? <RouteTab trip={trip} days={days} onItem={setItem} onAdd={(d) => setItem(pick(d))} onDates={() => setSheet('settings')} /> : tab === 'bookings' ? <Bookings trip={trip} onItem={setItem} /> : <Budget trip={trip} onSettings={() => setSheet('settings')} onItem={setItem} />}
      {item && <ItemSheet trip={trip} item={item} onClose={() => setItem(null)} />}
      {sheet === 'settings' && <TripForm trip={trip} onClose={() => setSheet(null)} onDelete={() => setSheet('delete')} onShare={() => setSheet('share')} />}
      {sheet === 'share' && <ShareSheet trip={trip} onClose={() => setSheet(null)} />}
      {sheet === 'delete' && <Confirm title={t('deleteTrip')} text={t('deleteTripAsk', { t: trip.title })} action={t('remove')} onClose={() => setSheet(null)} onYes={async () => { try { await removeTrip(trip.id); back('/trips'); toast(t('tripDeleted')) } catch (e) { toastError(e) } }} />}
    </main>
  )
}

function RouteTab({ trip, days, onItem, onAdd, onDates }: { trip: TripFull; days: number; onItem: (i: Item) => void; onAdd: (day: number | null) => void; onDates: () => void }) {
  const total = Math.max(days, ...trip.items.map((i) => (i.day ?? -1) + 1))
  const today = trip.start_date ? daysBetween(trip.start_date, todayIso()) : -1
  // На экране один день: так видно, что делать сейчас. Места без дня лежат в «Идеях».
  const { query } = useLoc(), asked = query.get('day')
  const day = asked === 'ideas' || !total ? null : Math.min(total - 1, asked !== null ? Number(asked) || 0 : today >= 0 && today < total ? today : 0)
  const list = trip.items.filter((i) => i.day === day)
  const pins = list.filter((i) => i.lat !== null).map((i, n) => ({ id: i.id, lat: i.lat!, lon: i.lon!, label: String(n + 1) }))
  return (
    <div className="two" style={{ marginTop: 14 }}>
      <div>
        {total > 0 && <Chips value={day === null ? 'ideas' : String(day)} options={[...Array.from({ length: total }, (_, d) => ({ id: String(d), label: trip.start_date ? fmtDay(addDays(trip.start_date, d), { weekday: 'short', day: 'numeric' }) : t('day', { n: d + 1 }) })), { id: 'ideas', label: t('ideas') }]} onChange={(v) => setQuery({ day: v })} />}
        <div className="group" style={{ marginTop: total ? 16 : 0 }}>
          {list.map((i) => <StopRow key={i.id} item={i} onOpen={() => onItem(i)} />)}
          <button className="stop add" onClick={() => onAdd(day)}><Icon name="add" size={22} /><span>{t('add')}</span></button>
        </div>
        {!days && <button className="btn tint wide" style={{ marginTop: 16 }} onClick={onDates}>{t('chooseDates')}</button>}
      </div>
      {pins.length > 0 && <aside className="section" style={{ marginTop: 'var(--aside, 16px)' }}><MapView height={240} pins={pins} onPin={(x) => onItem(trip.items.find((i) => i.id === x)!)} line={pins.map((p) => [p.lon, p.lat])} /></aside>}
    </div>
  )
}

function Bookings({ trip, onItem }: { trip: TripFull; onItem: (i: Partial<Item>) => void }) {
  const list = trip.items.filter((i) => i.booked || i.kind === 'flight' || i.kind === 'stay')
  const prepare = (url: string) => {
    const p = trip.place as Place, start = trip.start_date && trip.start_date >= todayIso() ? trip.start_date : null
    draft.set({ place: p, to: placePoint(p), start, end: start && trip.end_date !== start ? trip.end_date : null, adults: Math.min(9, trip.travelers), ages: [], infants: 0 })
    navigate(url)
  }
  return <div className="stack" style={{ marginTop: 20, maxWidth: 680 }}>
    {list.length ? <div className="group">{list.map((i) => <button key={i.id} className="cell" onClick={() => onItem(i)}><Icon name={KIND[i.kind].icon} /><span className="grow">{i.title}<span className="small" style={{ display: 'block' }}>{i.booking_code || i.note || i.address}</span></span>{i.booked ? <span className="tag"><Icon name="done" size={16} />{t('isBooked')}</span> : i.cost ? <span className="value num">{money(i.cost, trip.currency)}</span> : null}</button>)}</div> : <Empty icon="ticket" title={t('noBookings')} line={t('noBookingsLine')} />}
    <div className="group"><Cell icon="plane" label={t('findFlights')} onClick={() => prepare('/flights')} /><Cell icon="bed" label={t('findStays')} onClick={() => prepare('/stays')} /><Cell icon="add" label={t('addBooking')} chevron={false} onClick={() => onItem({ kind: 'stay', booked: true, day: null })} /></div></div>
}

function Budget({ trip, onSettings, onItem }: { trip: TripFull; onSettings: () => void; onItem: (i: Item) => void }) {
  const costs = trip.items.filter((i) => i.cost), spent = costs.reduce((s, i) => s + i.cost!, 0), left = (trip.budget ?? 0) - spent
  const groups = (Object.keys(KIND) as Item['kind'][]).map((k) => ({ k, sum: costs.filter((i) => i.kind === k).reduce((s, i) => s + i.cost!, 0) })).filter((g) => g.sum).sort((a, b) => b.sum - a.sum)
  const whole = Math.max(trip.budget ?? 0, spent) || 1
  return <div className="stack" style={{ marginTop: 20, maxWidth: 680 }}>
    <div className="group" style={{ padding: 18 }}><p className="sub">{t('spent')}</p><p className="num" style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-.026em' }}>{money(spent, trip.currency)}</p>
      <div className="bar" style={{ margin: '14px 0 12px' }}>{groups.map((g) => <i key={g.k} style={{ width: `${(g.sum / whole) * 100}%`, background: KIND[g.k].color }} />)}</div>
      {trip.budget ? <div className="row"><span className="grow" style={left < 0 ? { color: 'var(--bad)' } : undefined}>{t(left < 0 ? 'over' : 'left')} <b className="num">{money(Math.abs(left), trip.currency)}</b></span><button className="link" onClick={onSettings}>{t('edit')}</button></div> : <button className="link" onClick={onSettings}>{t('setBudget')}</button>}</div>
    {groups.length ? groups.map((g) => <section key={g.k}><div className="row" style={{ margin: '8px 4px' }}><i style={{ width: 10, height: 10, borderRadius: 5, background: KIND[g.k].color }} /><h3 className="grow">{t(KIND[g.k].key)}</h3><b className="num">{money(g.sum, trip.currency)}</b></div><div className="group">{costs.filter((i) => i.kind === g.k).map((i) => <Cell key={i.id} label={i.title} value={<span className="num">{money(i.cost!, trip.currency)}</span>} onClick={() => onItem(i)} />)}</div></section>) : <p className="sub">{t('noCosts')}</p>}</div>
}

function ItemSheet({ trip, item, onClose }: { trip: TripFull; item: Partial<Item>; onClose: () => void }) {
  const [f, setF] = useState({ title: item.title ?? '', kind: item.kind ?? 'other', day: item.day ?? null, time: item.time ?? '', note: item.note ?? '', cost: item.cost ? String(item.cost) : '', booked: item.booked ?? false, booking_code: item.booking_code ?? '', url: item.url ?? '', address: item.address ?? '' })
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  // Новое добавляется в два шага: сначала выбор «найти или вписать», затем короткая форма.
  const [step, setStep] = useState<'choose' | 'form'>(item.id || item.booked ? 'form' : 'choose'), [extra, setExtra] = useState(!!item.id || !!item.booked)
  const find = (kind: string) => navigate(`/explore?place=${trip.place.id}&trip=${trip.id}&kind=${kind}`)
  const days = Math.max(tripDays(trip), (f.day ?? -1) + 1, ...trip.items.map((i) => (i.day ?? -1) + 1))
  if (step === 'choose') return (
    <Sheet key="choose" title={t('add')} onClose={onClose}><div className="group">
      <Cell icon="compass" label={t('findPlaces')} onClick={() => find('sights')} /><Cell icon="food" label={t('restaurants')} onClick={() => find('food')} /><Cell icon="edit" label={t('ownEvent')} onClick={() => { set({ kind: 'other' }); setStep('form') }} />
    </div></Sheet>
  )
  return (
    <Sheet key="form" title={item.id ? item.title! : t(item.booked ? 'addBooking' : 'ownEvent')} onClose={onClose} foot={<SaveItem disabled={!f.title.trim()} run={async () => {
      const url = f.url.trim(), body: NewItem = { ...f, title: f.title.trim(), time: f.time || null, cost: Number(f.cost.replace(',', '.')) || null, url: !url || /^https?:\/\//i.test(url) ? url : `https://${url}` }
      if (item.id) await tripCall('PATCH', `/trips/${trip.id}/items/${item.id}`, body)
      else await tripCall('POST', `/trips/${trip.id}/items`, { items: [body] })
    }} />}>
      <div className="stack">
        {item.id && item.lat != null && <div className="row"><a className="btn small tint grow" href={directions({ lat: item.lat, lon: item.lon! })} target="_blank" rel="noopener noreferrer">{t('onMaps')}</a>{/^https?:/.test(item.url ?? '') && <a className="btn small soft grow" href={item.url} target="_blank" rel="noopener noreferrer">{t('website')}</a>}</div>}
        {extra && <Chips wrap value={f.kind} options={(Object.keys(KIND) as Item['kind'][]).map((k) => ({ id: k, label: t(KIND[k].key) }))} onChange={(kind) => set({ kind })} />}
        <div className="group"><Field label={t('name')}><input id="item-title" value={f.title} maxLength={300} onChange={(e) => set({ title: e.target.value })} /></Field>
          <div className="row" style={{ position: 'relative', gap: 0 }}><div className="grow"><Field label={t('dayField')}><select id="item-day" value={f.day ?? ''} onChange={(e) => set({ day: e.target.value === '' ? null : Number(e.target.value) })}><option value="">{t('unscheduled')}</option>{Array.from({ length: days }, (_, d) => <option key={d} value={d}>{t('day', { n: d + 1 })}{trip.start_date ? `, ${fmtDay(addDays(trip.start_date, d))}` : ''}</option>)}</select></Field></div><div className="grow"><Field label={t('time')}><input id="item-time" type="time" value={f.time} onChange={(e) => set({ time: e.target.value })} /></Field></div></div>
          {extra && <Field label={`${t('cost')}, ${trip.currency}`}><input id="item-cost" inputMode="decimal" value={f.cost} placeholder="0" onChange={(e) => set({ cost: e.target.value.replace(/[^\d.,]/g, '') })} /></Field>}
          <Field label={t('note')}><textarea id="item-note" rows={2} value={f.note} maxLength={4000} onChange={(e) => set({ note: e.target.value })} /></Field></div>
        {!extra && <button type="button" className="link" style={{ justifySelf: 'start', minHeight: 36 }} onClick={() => setExtra(true)}>{t('moreOptions')}</button>}
        {extra && <div className="group"><label className="cell"><span className="grow">{t('booked')}</span><input type="checkbox" role="switch" className="switch" checked={f.booked} onChange={(e) => set({ booked: e.target.checked })} /></label>
          {f.booked && <Field label={t('bookingCode')}><input id="item-code" value={f.booking_code} maxLength={100} autoCapitalize="characters" onChange={(e) => set({ booking_code: e.target.value })} /></Field>}
          <Field label={t('link')}><input id="item-url" inputMode="url" value={f.url} placeholder="https://" onChange={(e) => set({ url: e.target.value })} /></Field></div>}
        {item.id && <div className="group"><RemoveItem trip={trip} item={item as Item} /></div>}
      </div>
    </Sheet>
  )
}
function SaveItem({ run, disabled }: { run: () => Promise<void>; disabled: boolean }) {
  const close = useSheetClose()
  return <ActionButton className="btn wide" disabled={disabled} run={async () => { await run(); close() }}>{t('save')}</ActionButton>
}
function RemoveItem({ trip, item }: { trip: TripFull; item: Item }) {
  const close = useSheetClose()
  return <Cell icon="trash" bad label={t('remove')} chevron={false} onClick={async () => {
    try {
      await tripCall('DELETE', `/trips/${trip.id}/items/${item.id}`)
      close()
      const { id: _i, trip_id: _t, ...rest } = item
      toast(`${item.title}: ${lang() === 'ru' ? 'удалено' : 'deleted'}`, { label: lang() === 'ru' ? 'Вернуть' : 'Undo', run: () => void tripCall('POST', `/trips/${trip.id}/items`, { items: [rest] }).catch(toastError) })
    } catch (e) { toastError(e) }
  }} />
}
function ShareSheet({ trip, onClose }: { trip: TripFull; onClose: () => void }) {
  const [token, setToken] = useState(trip.share_token)
  const url = `${location.origin}/shared/${token}`
  const toggle = async (on: boolean) => {
    const r = await api<{ share_token: string | null }>('POST', `/trips/${trip.id}/share`, { on })
    setToken(r.share_token)
    client.setQueryData([`/trips/${trip.id}`, lang()], { trip: { ...trip, share_token: r.share_token } })
  }
  if (import.meta.env.VITE_PREVIEW === '1') return <Sheet title={t('share')} onClose={onClose}><Empty icon="share" title={lang() === 'ru' ? 'Ссылки включатся вместе с сервером' : 'Links need the server'} line={t('shareLine')} /></Sheet>
  return <Sheet title={t('share')} onClose={onClose}><div className="stack"><p className="sub" style={{ textAlign: 'center' }}>{t('shareLine')}</p>
    {token ? <><div className="group"><Cell icon="globe" label={<span className="clip" style={{ display: 'block' }}>{url}</span>} /></div>
      <ActionButton className="btn wide" run={async () => { if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ title: trip.title, url }).catch(() => {}); await navigator.clipboard.writeText(url); toast(t('copied')) }}>{t('copyLink')}</ActionButton>
      <ActionButton className="btn danger wide" run={() => toggle(false)}>{t('stopSharing')}</ActionButton></> : <ActionButton className="btn wide" run={() => toggle(true)}>{lang() === 'ru' ? 'Создать ссылку' : 'Create a link'}</ActionButton>}</div></Sheet>
}

export function Shared({ token }: { token: string }) {
  const q = useApi<{ trip: Pick<TripFull, 'title' | 'place' | 'start_date' | 'end_date'> & { items: Item[] } }>(`/shared/${token}`)
  return <main className="page narrow"><Nav /><Load q={q}>{({ trip }) => {
    const days = [...new Set(trip.items.map((i) => i.day))].sort((a, b) => (a ?? 999) - (b ?? 999))
    return <>{trip.place.photo && <Photo src={trip.place.photo} style={{ height: 240, marginBottom: 18 }} eager />}<p className="sub">{t('sharedRoute')}</p><h1>{trip.title}</h1><p className="sub" style={{ marginTop: 5 }}>{fmtRange(trip.start_date, trip.end_date)}</p>
      {days.map((d) => <section className="day" key={d ?? 'x'}><header><h2>{d === null ? t('unscheduled') : t('day', { n: d + 1 })}</h2></header><div className="group">{trip.items.filter((i) => i.day === d).map((i) => <Cell key={i.id} icon={KIND[i.kind].icon} label={i.title} href={i.lat !== null ? directions({ lat: i.lat, lon: i.lon! }) : undefined} />)}</div></section>)}
      <div className="section"><ActionButton className="btn wide" run={async () => { const r = await tripCall('POST', `/shared/${token}/copy`); navigate(`/trips/${r.id}`); toast(t('saved')) }}>{t('saveToMine')}</ActionButton></div></>
  }}</Load></main>
}

// ── Планировщик ──────────────────────────────────────────────────────────────
export const TAGS: { id: string; key: Key }[] = [{ id: 'culture', key: 'iCulture' }, { id: 'food', key: 'iFood' }, { id: 'nature', key: 'iNature' }, { id: 'sea', key: 'iSea' }, { id: 'active', key: 'iActive' }, { id: 'shopping', key: 'iShopping' }]
export function Planner() {
  const routes = useDestinations().data?.routes
  const d = draft.use(), prefs = usePrefs()
  const [days, setDays] = useState(d.start && d.end ? Math.min(21, daysBetween(d.start, d.end) + 1) : 5)
  const [people, setPeople] = useState(d.adults + d.ages.length), [tags, setTags] = useState<string[]>(prefs.interests), [pace, setPace] = useState(1), [level, setLevel] = useState(prefs.level), [extra, setExtra] = useState(false), [wishes, setWishes] = useState('')
  const [sheet, setSheet] = useState<'place' | 'dates' | null>(null), [busy, setBusy] = useState(false), [res, setRes] = useState<{ plan: Plan; limited: boolean } | null>(null)
  const make = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!d.place) return setSheet('place')
    setBusy(true)
    scrollTo({ top: 0 })
    if (!prefs.interests.length && tags.length) setPrefs({ interests: tags })
    try { setRes(await api('POST', '/plan', { place: d.place.id, days, travelers: people, interests: tags, pace, level, currency: prefs.currency, wishes: wishes.trim() })) } catch (err) { toastError(err) } finally { setBusy(false) }
  }
  if (busy) return <main className="page narrow"><Nav onBack={() => setBusy(false)} /><Empty icon="stars" title={t('making')} line={t('makingLine')} /><Bones n={3} h={150} /></main>
  if (res && d.place) return <PlanView res={res} place={d.place} start={d.start} days={days} people={people} onChange={() => { setRes(null); scrollTo({ top: 0 }) }} />
  return (
    <Page title={t('buildTrip')}>
      <form className="stack" onSubmit={make}>
        <div className="group">
          <Cell icon="place" label={d.place ? tx(d.place.name) : t('chooseCity')} onClick={() => setSheet('place')} />
          <Cell icon="calendar" label={d.start && d.end ? fmtRange(d.start, d.end) : t('chooseDates')} onClick={() => setSheet('dates')} />
          {!(d.start && d.end) && <Stepper label={lang() === 'ru' ? 'Сколько дней' : 'How many days'} value={days} min={1} max={21} onChange={setDays} />}
          <Stepper label={t('travellers')} value={people} min={1} max={20} onChange={setPeople} />
        </div>
        <div className="stack" style={{ gap: 10 }}><h3>{t('interests')}</h3><Chips wrap value={tags} options={TAGS.map((x) => ({ id: x.id, label: t(x.key) }))} onChange={(v) => setTags(tags.includes(v) ? tags.filter((x) => x !== v) : [...tags, v])} /></div>
        {!extra ? <button type="button" className="link" style={{ justifySelf: 'start', minHeight: 36 }} onClick={() => setExtra(true)}>{t('moreOptions')}</button> : <>
        <div className="stack" style={{ gap: 10 }}><h3>{t('pace')}</h3><Seg value={String(pace)} options={(['calm', 'normal', 'intense'] as const).map((k, i) => ({ id: String(i), label: t(k) }))} onChange={(v) => setPace(Number(v))} /></div>
        <div className="stack" style={{ gap: 10 }}><h3>{t('spending')}</h3><Seg value={String(level)} options={(['cheap', 'comfort', 'premium'] as const).map((k, i) => ({ id: String(i), label: t(k) }))} onChange={(v) => setLevel(Number(v))} /></div>
        <div className="group"><Field label={t('wishes')}><textarea id="wishes" rows={2} maxLength={500} value={wishes} placeholder={t('wishesHint')} onChange={(e) => setWishes(e.target.value)} /></Field></div></>}
        <button className="btn wide" type="submit">{t('makeRoute')}</button>
      </form>
      {!!routes?.length && <section className="section"><header><h2>{t('readyRoutes')}</h2></header><div className="group">{routes.map((r) => <Cell key={r.id} label={tx(r.title)} value={t('days', { n: r.days })} onClick={() => navigate(`/route/${r.id}`)} />)}</div></section>}
      {sheet === 'place' && <PlaceSheet title={t('chooseCity')} onClose={() => setSheet(null)} onPick={(h) => { if (h.type === 'place') draft.set({ place: h.place, to: placePoint(h.place) }) }} />}
      {sheet === 'dates' && <DateSheet start={d.start} end={d.end} onClose={() => setSheet(null)} onPick={(start, end) => { draft.set({ start, end }); if (end) setDays(Math.min(21, daysBetween(start, end) + 1)) }} />}
    </Page>
  )
}
function PlanView({ res: { plan, limited }, place, start, days, people, onChange }: { res: { plan: Plan; limited: boolean }; place: Place; start: string | null; days: number; people: number; onChange: () => void }) {
  const e = plan.estimate
  const save = async () => {
    const trip = await tripCall('POST', '/trips', { title: tx(place.name), place: placeRef(place), start_date: start, end_date: start ? addDays(start, days - 1) : null, travelers: people, budget: e.total, currency: e.currency, items: plan.days.flatMap((d) => d.items).map((i) => ({ ...i, time: i.time || null })) })
    navigate(`/trips/${trip.id}`, { replace: true, motion: 'push' })
    toast(t('saved'))
  }
  const pins = plan.days.flatMap((d, n) => d.items.map((i, k) => ({ id: `${n}-${k}`, lat: i.lat, lon: i.lon, label: String(n + 1) })))
  return (
    <main className="page"><Nav onBack={onChange} title={tx(place.name)} />
      <h1>{tx(place.name)}: {t('days', { n: days })}</h1><p className="sub" style={{ margin: '6px 0 16px' }}>{t(plan.engine === 'ai' ? 'byAi' : 'byAuto')}</p>
      {limited && <div className="notice" style={{ marginBottom: 16 }}><Icon name="info" size={20} />{t('aiLimited')}</div>}
      <div className="two"><div>{plan.summary && <p className="lead">{plan.summary}</p>}
        {plan.days.map((d, n) => <section className="day" key={n}><header><h2>{t('day', { n: n + 1 })}</h2><span className="sub">{d.title}</span></header><div className="group">{d.items.length ? d.items.map((i, k) => <StopRow key={k} item={{ ...i, booked: false }} onOpen={() => openLink(directions(i))} />) : <Cell label={t('freeDay')} />}</div></section>)}</div>
        <aside className="stack section"><div className="group" style={{ padding: 18 }}><h3>{t('roughCost')}</h3><p className="num" style={{ fontSize: 28, fontWeight: 700, letterSpacing: '-.026em', margin: '2px 0 10px' }}>≈ {money(e.total, e.currency)}</p>{e.parts.map((p) => <div className="row" key={p.key} style={{ padding: '3px 0' }}><span className="grow sub">{t(({ stay: 'pStay', food: 'pFood', local: 'pLocal' } as const)[p.key])}</span><span className="num">{money(p.amount, e.currency)}</span></div>)}<p className="small" style={{ marginTop: 10 }}>{t('roughCostLine')}</p></div>
          {pins.length > 0 && <MapView height={260} pins={pins} />}<ActionButton className="btn wide" run={save}>{t('saveTrip')}</ActionButton><button className="btn soft wide" onClick={onChange}>{t('change')}</button></aside></div>
    </main>
  )
}
