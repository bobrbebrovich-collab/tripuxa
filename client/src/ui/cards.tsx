import { memo, useState } from 'react'
import { placeRef, track, tripCall, useApi, useLike, useStay, useTrips, type EventItem, type FlightOffer, type NewItem, type PartnerLink, type Place, type Poi, type Stay, type TripRow, type WikiInfo } from '../api.ts'
import { addDays, daysBetween, fmtDay, fmtMinutes, fmtRange, lang, money, t, todayIso, tx, type Key } from '../i18n.ts'
import { getPrefs } from '../prefs.ts'
import { navigate } from '../router.ts'
import { Icon } from './icons.tsx'
import { ActionButton, Bones, Cell, Empty, Photo, Sheet, toast, toastError, useSheetClose } from './kit.tsx'
import MapView from './map.tsx'
import { lookOf, obj } from './objects.ts'
import { Viewer } from './spin.tsx'

export function Like({ id, data, className = 'icon-btn' }: { id: string; data: Parameters<typeof useLike>[1]; className?: string }) {
  const { on, toggle } = useLike(id, data)
  return <button type="button" className={className} aria-pressed={on} aria-label={on ? t('unlike') : t('like')} onClick={(e) => { e.stopPropagation(); toggle() }}><Icon name={on ? 'liked' : 'like'} /></button>
}
export const placeFav = (p: Place, country: string) => () => ({ type: 'place' as const, title: tx(p.name), sub: country, photo: p.photo ?? '', lat: p.lat, lon: p.lon, placeId: p.id, url: '', kind: '' })

export function PlaceCard({ place, sub, from }: { place: Place; sub: string; from: string }) {
  const hero = `${from}-${place.id}`
  return (
    <div className="card">
      <button className="press" style={{ display: 'block', width: '100%' }} onClick={() => navigate(`/place/${place.id}`, { hero })}>
        <span data-hero={hero} style={{ display: 'block' }}><Photo src={place.photo} small /></span>
        <h3 className="clip">{tx(place.name)}</h3><p className="small clip">{sub}</p>
      </button>
      <Like id={`place:${place.id}`} data={placeFav(place, sub)} className="icon-btn like" />
    </div>
  )
}

export const tripDays = (r: { start_date: string | null; end_date: string | null }) => (r.start_date && r.end_date ? daysBetween(r.start_date, r.end_date) + 1 : 0)
export function tripWhen(r: { start_date: string | null; end_date: string | null }): string {
  if (!r.start_date) return ''
  const n = daysBetween(todayIso(), r.start_date)
  if (n === 0) return t('today')
  if (n === 1) return t('tomorrow')
  if (n > 1) return t('inDays', { n })
  return (r.end_date ?? r.start_date) >= todayIso() ? t('underway') : ''
}
export function TripTicket({ trip, from = 'trip' }: { trip: TripRow; from?: string }) {
  const hero = `${from}-${trip.id}`
  return (
    <button className="card press tripcard" onClick={() => navigate(`/trips/${trip.id}`, { hero })}>
      <div data-hero={hero} style={{ borderRadius: 'var(--r-m)' }}><Photo src={trip.place.photo} icon="trips" /></div>
      <h3>{trip.title}</h3><p className="small">{fmtRange(trip.start_date, trip.end_date)}</p>
    </button>
  )
}

const hhmm = (at: string) => at.slice(11, 16)
type Way = { from: string; to: string; at: string; end?: string; minutes?: number; transfers: number }
const ways = (o: FlightOffer): Way[] => [{ from: o.from, to: o.to, at: o.departAt, end: o.arriveAt, minutes: o.minutes, transfers: o.transfers }, ...(o.returnAt ? [{ from: o.to, to: o.from, at: o.returnAt, end: o.returnArriveAt, minutes: o.returnMinutes, transfers: o.returnTransfers ?? 0 }] : [])]
const stopsText = (n: number) => (n ? t('stops', { n }) : t('direct'))
/** Знак авиакомпании. Если картинки нет, остаются буквы кода. */
function Airline({ code }: { code: string }) {
  const [bad, setBad] = useState(false)
  return <span className="airline" aria-hidden>{bad ? code : <img src={`https://pics.avs.io/al_square/72/72/${code}.png`} width="36" height="36" alt="" loading="lazy" decoding="async" onError={() => setBad(true)} />}</span>
}

/** Билет в выдаче: цена, авиакомпания и линия «вылет — прилёт». */
export function FlightTicket({ offer: o, badge, onOpen }: { offer: FlightOffer; badge?: string; onOpen: () => void }) {
  return (
    <button className="flight" onClick={onOpen}>
      {badge && <span className="badge">{badge}</span>}
      <span className="top"><span className="grow"><b className="price num">{money(o.price, o.currency)}</b><span className="small">{o.airline.name}</span></span><Airline code={o.airline.code} /></span>
      {ways(o).map((w) => <span className="way" key={w.at + w.from}>
        <span><b className="num">{hhmm(w.at)}</b><span className="small">{w.from}, {fmtDay(w.at.slice(0, 10))}</span></span>
        <span className="line"><span className="small">{w.minutes ? fmtMinutes(w.minutes) : ''}</span><i data-n={Math.min(w.transfers, 3)} /><span className="small">{stopsText(w.transfers)}</span></span>
        <span className="end">{w.end ? <><b className="num">{hhmm(w.end)}</b><span className="small">{w.to}, {fmtDay(w.end.slice(0, 10))}</span></> : <b>{w.to}</b>}</span>
      </span>)}
    </button>
  )
}

export function FlightSheet({ offer: o, from, to, place, onClose }: { offer: FlightOffer; from: string; to: string; place: Place | null; onClose: () => void }) {
  const [adding, setAdding] = useState(false)
  const items: NewItem[] = ways(o).map((w, i) => ({ kind: 'flight', title: i ? `${to} – ${from}` : `${from} – ${to}`, day: i ? daysBetween(o.departAt.slice(0, 10), w.at.slice(0, 10)) : 0, time: hhmm(w.at), cost: i || o.currency !== getPrefs().currency ? null : o.price, url: o.url, note: `${o.airline.name}, ${w.from} – ${w.to}` }))
  if (adding && place) return <AddSheet items={items} place={place} start={o.departAt.slice(0, 10)} end={o.returnAt?.slice(0, 10) ?? null} onClose={onClose} />
  return (
    <Sheet title={`${from} – ${to}`} onClose={onClose} foot={<div className="row"><div className="grow"><b className="price num">{money(o.price, o.currency)}</b><div className="small">{t('perOne')}</div></div><a className="btn" href={o.url} target="_blank" rel="noopener noreferrer" onClick={() => track('aviasales', 'flight')}>{t('buy', { p: 'Aviasales' })}</a></div>}>
      <div className="stack">
        {ways(o).map((w, i) => <section className="trace" key={w.at + w.from}>
          <header className="row"><Airline code={o.airline.code} /><div className="grow"><h3>{t(i ? 'ret' : 'depart')}</h3><p className="small">{[o.airline.name, w.minutes && fmtMinutes(w.minutes), stopsText(w.transfers).toLowerCase()].filter(Boolean).join(', ')}</p></div></header>
          <div className="point"><b className="num">{hhmm(w.at)}</b><span>{i ? to : from}<span className="small">{w.from}, {fmtDay(w.at.slice(0, 10), { weekday: 'short', day: 'numeric', month: 'long' })}</span></span></div>
          <div className="point"><b className="num">{w.end ? hhmm(w.end) : ''}</b><span>{i ? from : to}<span className="small">{w.to}{w.end ? `, ${fmtDay(w.end.slice(0, 10), { weekday: 'short', day: 'numeric', month: 'long' })}` : ''}</span></span></div>
        </section>)}
        {place && <div className="group"><Cell icon="add" label={t('addToTrip')} onClick={() => setAdding(true)} /></div>}
        <p className="small">{t('flightsFresh')}</p>
      </div>
    </Sheet>
  )
}

export function Partners({ links, kind, title = t('comparePartners') }: { links: PartnerLink[]; kind: string; title?: string }) {
  return <section className="section"><header><h2>{title}</h2></header><div className="group">{links.map((l) => <Cell key={l.partner} icon="globe" label={l.name} href={l.url} onClick={() => track(l.partner, kind)} />)}</div><p className="small" style={{ margin: '10px 4px 0' }}>{t('partnersLine')}</p></section>
}

const CUISINE: Record<string, string> = { italian: 'итальянская', japanese: 'японская', chinese: 'китайская', pizza: 'пицца', french: 'французская', thai: 'тайская', sushi: 'суши', barbecue: 'барбекю', bbq: 'барбекю', seafood: 'морепродукты', indian: 'индийская', burger: 'бургеры', turkish: 'турецкая', steak_house: 'стейки', asian: 'азиатская', ramen: 'рамен', korean: 'корейская', chicken: 'курица', portuguese: 'португальская', greek: 'греческая', mediterranean: 'средиземноморская', indonesian: 'индонезийская', bar_and_grill: 'гриль', spanish: 'испанская', vietnamese: 'вьетнамская', doner_kebab: 'кебаб', kebab: 'кебаб', breakfast_and_brunch: 'завтраки', vegetarian: 'вегетарианская', vegan: 'веганская', buffet: 'шведский стол', european: 'европейская', mexican: 'мексиканская', middle_eastern: 'ближневосточная', lebanese: 'ливанская', halal: 'халяль', american: 'американская', soup: 'супы', dim_sum: 'димсам', asian_fusion: 'паназиатская', moroccan: 'марокканская', african: 'африканская', singaporean: 'сингапурская', czech: 'чешская', taiwanese: 'тайваньская', malaysian: 'малайзийская', brazilian: 'бразильская', peruvian: 'перуанская', nepalese: 'непальская', catalan: 'каталонская', georgian: 'грузинская', pakistani: 'пакистанская', armenian: 'армянская', uzbek: 'узбекская', russian: 'русская', tatar: 'татарская', caucasian: 'кавказская', german: 'немецкая', noodle: 'лапша', international: 'интернациональная', regional: 'местная', local: 'местная', fusion: 'фьюжн', fish: 'рыба', sandwich: 'сэндвичи', coffee_shop: 'кофейня', swiss: 'швейцарская', austrian: 'австрийская', arab: 'арабская', arabic: 'арабская' }
const SORT: Record<string, [string, string]> = { museum: ['музей', 'museum'], gallery: ['галерея', 'gallery'], church: ['церковь', 'church'], mosque: ['мечеть', 'mosque'], temple: ['храм', 'temple'], shrine: ['святилище', 'shrine'], pagoda: ['пагода', 'pagoda'], synagogue: ['синагога', 'synagogue'], palace: ['дворец', 'palace'], castle: ['замок', 'castle'], fort: ['крепость', 'fortress'], square: ['площадь', 'square'], monument: ['памятник', 'monument'], memorial: ['мемориал', 'memorial'], tower: ['башня', 'tower'], bridge: ['мост', 'bridge'], zoo: ['зоопарк', 'zoo'], aquarium: ['океанариум', 'aquarium'], ruins: ['руины', 'ruins'], archaeological_site: ['раскопки', 'archaeological site'], city_gate: ['ворота', 'gate'], skyscraper: ['небоскрёб', 'skyscraper'], theatre: ['театр', 'theatre'], 'opera house': ['опера', 'opera house'], marketplace: ['рынок', 'market'], statue: ['статуя', 'statue'], fountain: ['фонтан', 'fountain'], cemetery: ['кладбище', 'cemetery'], mausoleum: ['мавзолей', 'mausoleum'], viewpoint: ['смотровая', 'viewpoint'], theme_park: ['парк развлечений', 'theme park'], beach: ['пляж', 'beach'], peak: ['гора', 'mountain'], lake: ['озеро', 'lake'], waterfall: ['водопад', 'waterfall'], park: ['парк', 'park'], garden: ['сад', 'garden'], bay: ['бухта', 'bay'], cave: ['пещера', 'cave'], cave_entrance: ['пещера', 'cave'], island: ['остров', 'island'], nature_reserve: ['заповедник', 'nature reserve'], 'nature reserve': ['заповедник', 'nature reserve'], library: ['библиотека', 'library'], mall: ['торговый центр', 'mall'], department_store: ['универмаг', 'department store'] }
/** Чем место является: кухня ресторана или вид достопримечательности. */
export const poiType = (p: Poi) => {
  const c = p.cuisine?.[0]
  if (c) return lang() === 'ru' ? CUISINE[c] ?? (/[a-z]/i.test(c) ? t('kRest') : c) : c.replaceAll('_', ' ')
  return SORT[p.sort]?.[lang() === 'ru' ? 0 : 1] ?? t(KIND_LABEL[p.kind] ?? 'kSight')
}
/** «Metro Restaurant المطعم» → «Metro Restaurant»: вторая письменность на карточке лишняя. */
export const shortName = (s: string) => cap((/\p{Script=Latin}{3}|\p{Script=Cyrillic}{3}/u.test(s) ? s.replace(/[^\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Common}\p{M}]+/gu, '').replace(/\(\s*\)|\s*[-|/,(]\s*$/g, '').replace(/\s+/g, ' ').trim() : s))
export const cap = (s: string) => s && s[0].toUpperCase() + s.slice(1)
const KIND_LABEL: Record<string, Key> = { sights: 'kSight', nature: 'nature', food: 'kRest', cafe: 'kCafe', bar: 'kBar', shopping: 'kShop' }
const kmText = (km: number) => `${km < 1 ? `${Math.max(50, Math.round(km * 20) * 50)} ${lang() === 'ru' ? 'м' : 'm'}` : `${km.toFixed(1).replace('.', lang() === 'ru' ? ',' : '.')} ${lang() === 'ru' ? 'км' : 'km'}`}`
export { kmText }

/** Снимок места, а без него предмет на цветном фоне: блюдо по кухне или символ места. */
export function PoiThumb({ poi, small }: { poi: Poi; small?: boolean }) {
  const [bad, setBad] = useState<string | null>(null), look = lookOf(poi), url = poi.photo?.replace('width=640', 'width=330')
  return <span className={`mini ${small ? 's' : ''}`} style={{ '--c': look.color }}>{url && url !== bad
    ? <img src={url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBad(url)} />
    : <img className="o" src={obj(look.obj)} alt="" loading="lazy" decoding="async" draggable={false} />}</span>
}
export const PoiRow = memo(function PoiRow({ poi, onOpen, onAdd, done }: { poi: Poi; onOpen: (p: Poi) => void; onAdd: (p: Poi) => void; done: boolean }) {
  return (
    <div className="poi">
      <button className="open" onClick={() => onOpen(poi)}><PoiThumb poi={poi} /><span className="grow"><b>{shortName(poi.name)}</b><span className="small">{cap(poiType(poi))}, {kmText(poi.km)}</span></span></button>
      <button className="plus" aria-pressed={done} onClick={() => onAdd(poi)} aria-label={`${t('addToTrip')}: ${poi.name}`}><Icon name={done ? 'done' : 'add'} size={22} /></button>
    </div>
  )
})

const WORDS: Record<string, string> = { Mo: 'пн', Tu: 'вт', We: 'ср', Th: 'чт', Fr: 'пт', Sa: 'сб', Su: 'вс', PH: 'праздники', SH: 'каникулы', off: 'закрыто', closed: 'закрыто', Jan: 'янв', Feb: 'фев', Mar: 'мар', Apr: 'апр', May: 'мая', Jun: 'июн', Jul: 'июл', Aug: 'авг', Sep: 'сен', Oct: 'окт', Nov: 'ноя', Dec: 'дек', sunrise: 'рассвет', sunset: 'закат' }
/** Часы из OpenStreetMap: «Mo-Fr 10:00-18:00; Su off» превращаем в строки на языке интерфейса. */
export const hoursText = (s: string) => s.trim() === '24/7' ? (lang() === 'ru' ? 'круглосуточно' : 'open 24 hours')
  : s.split(/\s*;\s*/).filter(Boolean).map((x) => x.replace(/(\d)-(\d)/g, '$1–$2')).join('\n').replace(/\b[A-Za-z]+\b/g, (w) => (lang() === 'ru' ? WORDS[w] ?? w : w))
export const poiItem = (p: Poi): NewItem => ({ kind: p.kind === 'food' || p.kind === 'cafe' || p.kind === 'bar' ? 'food' : 'sight', title: shortName(p.name), lat: p.lat, lon: p.lon, address: p.address, url: p.website ?? '', photo: p.photo && /^https/.test(p.photo) ? p.photo : '', ref: p.id })
export const eventItem = (e: EventItem): NewItem => ({ kind: 'event', title: e.name, lat: e.lat ?? null, lon: e.lon ?? null, address: e.venue, url: e.url, photo: e.photo ?? '', time: e.time ?? null, note: fmtDay(e.date), ref: e.id })
export const directions = (p: { lat: number; lon: number }) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`

export function PoiSheet({ poi, place, onAdd, onClose, label, done }: { poi: Poi; place: Place; onAdd: () => void; onClose: () => void; label?: string; done?: boolean }) {
  const info = useApi<{ info: WikiInfo | null }>(poi.wd ? `/wiki/${poi.wd}` : null, { stale: Infinity }).data?.info
  const [bad, setBad] = useState(false), photo = !bad && (poi.photo ?? info?.photo), look = lookOf(poi), title = shortName(poi.name)
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${poi.nameLocal ?? poi.name}, ${tx(place.name)}`)}`
  const links = [['walk', 'routeTab', directions(poi)], ['phone', 'call', poi.phone && `tel:${poi.phone.replace(/[^+\d]/g, '')}`], ['globe', 'website', poi.website], ['search', 'reviewsLink', maps]] as const
  const foot = <div className="row"><button className={`btn grow ${done ? 'soft' : ''}`} onClick={onAdd}>{label ?? t('addToTrip')}</button><Like id={`poi:${poi.id}`} className="icon-btn fill" data={() => ({ type: 'poi', title: poi.name, sub: tx(place.name), photo: poi.photo ?? '', lat: poi.lat, lon: poi.lon, placeId: place.id, url: poi.website ?? '', kind: poi.kind })} /></div>
  const body = <>
    <header><h1>{title}</h1><p>{cap(poiType(poi))}, {kmText(poi.km)}</p></header>
    <nav className="acts">{links.map(([icon, text, href]) => href && <a key={icon} href={href} target={href.startsWith('tel:') ? undefined : '_blank'} rel="noopener noreferrer"><Icon name={icon} /><span>{t(text)}</span></a>)}</nav>
    {poi.hours && <p style={{ whiteSpace: 'pre-line' }}>{hoursText(poi.hours)}</p>}
    {poi.address && <p>{poi.address}</p>}
    {info?.extract && <a className="extract" href={info.url} target="_blank" rel="noopener noreferrer">{info.extract}</a>}
    {photo && poi.photoPage && <a className="small" href={poi.photoPage} target="_blank" rel="noopener noreferrer">{t('photoFrom')}</a>}
  </>
  // Крутится только еда. Остальные места открываются обычной шторкой с фотографией.
  if (['food', 'cafe', 'bar'].includes(poi.kind)) return <Viewer title={title} name={look.obj} color={look.color} back={<><b>{title}</b>{poi.address && <p>{poi.address}</p>}</>} onClose={onClose} foot={foot}>{body}</Viewer>
  return <Sheet title="" onClose={onClose} foot={foot}><div className="about-poi">{photo && <Photo src={photo} eager onBad={() => setBad(true)} />}{body}</div></Sheet>
}
const AMENITIES = ['wifi', 'pool', 'parking', 'breakfast', 'ac', 'wheelchair', 'terrace', 'vegetarian', 'takeaway'] as const
export const amenityLabel = (a: string) => ((AMENITIES as readonly string[]).includes(a) ? t(a as Key) : a)
export const Amenities = ({ list }: { list: string[] }) => <div className="chips wrap">{list.map((a) => <span key={a} className="chip">{amenityLabel(a)}</span>)}</div>

export const stayType = (s: string) => t((['hotel', 'hostel', 'guest_house', 'apartment', 'motel', 'chalet'].includes(s) ? s : 'hotel') as Key)
export const kmCenter = (km: number) => t('kmCenter', { n: km.toFixed(1).replace('.', lang() === 'ru' ? ',' : '.') })
export function StayCard({ stay: s, nights, onOpen }: { stay: Stay; nights: number; onOpen: () => void }) {
  const about = `${stayType(s.type)}${s.stars ? ` ${s.stars}★` : ''}, ${kmCenter(s.km)}`
  const price = s.total !== null ? <><b className="num">{money(s.total, s.currency)}</b> <span className="small">{t('totalFor', { n: t('nights', { n: nights }) })}</span></> : <span className="link">{t('seePrice')}</span>
  const rate = s.rating ? <span className="rate num">{s.rating.toFixed(1)}</span> : null
  // Без снимка карточка сжимается до строки: пустых серых прямоугольников в списке нет.
  if (!s.photo) return <button className="poi press" onClick={onOpen}><span className="grow"><h3>{s.name}</h3><span className="small" style={{ display: 'block' }}>{about}</span><span style={{ display: 'block', marginTop: 3 }}>{price}</span></span>{rate}</button>
  return (
    <button className="card press" onClick={onOpen}>
      <Photo src={s.photo} icon="bed" style={{ aspectRatio: '16 / 10' }} />
      <div className="row" style={{ marginTop: 10, alignItems: 'flex-start' }}><div className="grow"><h3>{s.name}</h3><p className="small">{about}</p></div>{rate}</div>
      <p style={{ marginTop: 4 }}>{price}</p>
    </button>
  )
}

export function StaySheet({ stay: s, place, start, end, onAdd, onClose }: { stay: Stay; place: Place; start: string; end: string; onAdd: () => void; onClose: () => void }) {
  const d = useStay(s.id).data?.details
  const photos = d?.photos.length ? d.photos : s.photo ? [s.photo] : []
  const main = s.links[0], n = daysBetween(start, end)
  return (
    <Sheet title={s.name} full onClose={onClose} foot={
      <div className="row"><div className="grow">{s.total !== null ? <><div className="price num">{money(s.total, s.currency)}</div><div className="small">{main?.partner === 'liteapi' ? '' : `${t('about_')} `}{t('totalFor', { n: t('nights', { n }) })}</div></> : <div className="sub">{fmtRange(start, end)}</div>}</div>
        {main && <a className="btn" href={main.url} target="_blank" rel="noopener noreferrer" onClick={() => track(main.partner, 'stay')}>{main.partner === 'liteapi' ? t('book') : t('openOn', { p: main.name })}</a>}</div>}>
      <div className="stack">
        {photos.length > 1 ? <div className="shelf wide">{photos.map((p, i) => <Photo key={p} src={p} icon="bed" style={{ aspectRatio: '4 / 3' }} eager={i < 2} />)}</div> : photos[0] && <Photo src={photos[0]} icon="bed" style={{ aspectRatio: '16 / 9' }} eager />}
        <div className="row"><div className="grow"><p>{stayType(s.type)}{s.stars ? ` ${s.stars}★` : ''}</p><p className="sub">{kmCenter(s.km)}</p></div>{s.rating ? <div style={{ textAlign: 'right' }}><span className="rate">{s.rating.toFixed(1)}</span>{s.reviews ? <p className="small">{t('reviewsN', { n: s.reviews })}</p> : null}</div> : null}</div>
        {s.amenities.length > 0 && <Amenities list={s.amenities} />}
        {d?.description && <p style={{ whiteSpace: 'pre-line' }}>{d.description}</p>}
        {s.total !== null && main?.partner !== 'liteapi' && <p className="small">{t('priceMayDiffer', { p: main?.name ?? '' })}</p>}
        <div className="group">
          <Cell icon="add" label={t('addToTrip')} onClick={onAdd} />
          {s.address && <Cell icon="place" label={s.address} sub={t('address')} href={directions(s)} />}
          {(d?.checkin || d?.checkout) && <Cell icon="clock" label={`${t('checkin')} ${d.checkin ?? ''}, ${t('checkout').toLowerCase()} ${d.checkout ?? ''}`} />}
          {s.website && <Cell icon="globe" label={t('website')} href={s.website} />}
          {s.links.slice(1).map((l) => <Cell key={l.partner} icon="search" label={t('openOn', { p: l.name })} href={l.url} onClick={() => track(l.partner, 'stay')} />)}
        </div>
        <MapView pins={[{ id: s.id, lat: s.lat, lon: s.lon }]} height={190} />
      </div>
    </Sheet>
  )
}

/** Добавление в поездку: выбрать существующую и день либо создать новую. Ничего не сохраняется без нажатия. */
export function AddSheet({ items, place, start, end, tripId, onClose }: { items: NewItem[]; place: Parameters<typeof placeRef>[0]; start?: string | null; end?: string | null; tripId?: string | null; onClose: () => void }) {
  return <Sheet title={t('addWhere')} onClose={onClose}><AddBody items={items} place={place} start={start} end={end} tripId={tripId} /></Sheet>
}
function AddBody({ items, place, start, end, tripId }: { items: NewItem[]; place: Parameters<typeof placeRef>[0]; start?: string | null; end?: string | null; tripId?: string | null }) {
  const close = useSheetClose()
  const q = useTrips()
  const [picked, setPicked] = useState<string | null>(tripId ?? null)
  if (!q.data) return q.error ? <Empty icon="warning" title={t('failed')} /> : <Bones n={2} h={56} />
  const list = q.data.trips.filter((r) => !r.end_date || r.end_date >= todayIso())
  const trip = list.find((r) => r.id === picked)
  const finish = (id: string) => { close(); toast(t('added'), { label: t('open'), run: () => navigate(`/trips/${id}`) }) }
  const add = async (id: string, day: number | null) => {
    try { await tripCall('POST', `/trips/${id}/items`, { items: items.map((i) => ({ ...i, day: i.day ?? day })) }); finish(id) } catch (e) { toastError(e) }
  }
  const n = trip ? tripDays(trip) : 0
  if (trip && n > 0 && items.some((i) => i.day == null)) {
    return <div className="group"><Cell label={t('unscheduled')} onClick={() => add(trip.id, null)} />{Array.from({ length: n }, (_, d) => <Cell key={d} label={t('day', { n: d + 1 })} value={fmtDay(addDays(trip.start_date!, d), { weekday: 'short', day: 'numeric', month: 'short' })} onClick={() => add(trip.id, d)} />)}</div>
  }
  return (
    <div className="stack">
      {list.length > 0 && <div className="group">{list.map((r) => <button key={r.id} className="cell" onClick={() => (tripDays(r) && items.some((i) => i.day == null) ? setPicked(r.id) : void add(r.id, null))}><Photo src={r.place.photo} small icon="trips" style={{ width: 40, height: 40, borderRadius: 10 }} /><span className="grow"><span className="clip" style={{ display: 'block' }}>{r.title}</span><span className="small">{fmtRange(r.start_date, r.end_date)}</span></span><Icon name="right" size={18} className="chev" /></button>)}</div>}
      <ActionButton className={`btn wide ${list.length ? 'tint' : ''}`} run={async () => {
        const trip = await tripCall('POST', '/trips', { title: tx(place.name), place: placeRef(place), start_date: start ?? null, end_date: end ?? null, travelers: 1, budget: null, currency: getPrefs().currency, items: items.map((i) => ({ ...i, day: i.day ?? (start && i.kind !== 'stay' ? 0 : null) })) })
        finish(trip.id)
      }}><Icon name="add" size={20} />{t('newTrip')}: {tx(place.name)}</ActionButton>
    </div>
  )
}
