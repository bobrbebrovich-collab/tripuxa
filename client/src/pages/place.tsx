import { useState } from 'react'
import { useAbout, useApi, usePlace, useWeather, type Highlight, type Place, type Poi, type Text } from '../api.ts'
import { fmtDay, t, tx, type Key } from '../i18n.ts'
import { navigate } from '../router.ts'
import { draft, placePoint } from '../store.ts'
import { AddSheet, Like, placeFav, PoiSheet, poiItem } from '../ui/cards.tsx'
import { Icon, type IconName } from '../ui/icons.tsx'
import { Bones, Cell, Failed, Load, Nav, Photo } from '../ui/kit.tsx'
import MapView from '../ui/map.tsx'
import { obj } from '../ui/objects.ts'

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}
export const highlightPoi = (h: Highlight, place: Place): Poi => ({ id: `tx:${place.id}:${h.name.en}`, name: tx(h.name), nameLocal: tx(h.name) === h.name.en ? undefined : h.name.en, kind: h.kind === 'sight' ? 'sights' : h.kind, sort: '', lat: h.lat, lon: h.lon, km: km(place, h), address: '', amenities: [], fame: 0 })
const symbol = (s: string): IconName => (/snow|sleet/.test(s) ? 'snow' : /rain|thunder/.test(s) ? 'rain' : /clear|fair/.test(s) ? 'sun' : 'cloud')

export function usePlaceActions(place: Place | undefined) {
  const set = () => { if (place) draft.set({ place, to: placePoint(place) }) }
  return {
    fly: () => { set(); navigate('/flights') }, stay: () => { set(); navigate('/stays') },
    transport: () => navigate(`/transport?place=${place!.id}`), sights: (kind = 'sights') => navigate(`/explore?place=${place!.id}&kind=${kind}`),
    plan: () => { set(); navigate('/planner') },
  }
}

export function PlacePage({ id }: { id: string }) {
  const q = usePlace(id), about = useAbout(id), weather = useWeather(id)
  const place = q.data?.place
  const go = usePlaceActions(place)
  const [poi, setPoi] = useState<Poi | null>(null)
  const [adding, setAdding] = useState<Poi | null>(null)
  if (!q.data || !place) return <main className="page"><Nav />{q.error ? <Failed error={q.error} retry={() => q.refetch()} /> : <Bones />}</main>
  const { country, line, months, highlights } = q.data
  const photo = place.photo ?? about.data?.info?.photo
  const pois = highlights.map((h) => highlightPoi(h, place))
  const names = months?.toSorted((a, b) => a - b).map((m) => fmtDay(`2024-${String(m).padStart(2, '0')}-10`, { month: 'long' }))
  const tiles: [string, Key, () => void][] = [['airplane', 'flights', go.fly], ['hotel', 'stays', go.stay], ['classical_building', 'sights', () => go.sights()], ['spaghetti', 'restaurants', () => go.sights('food')], ['taxi', 'transport', go.transport]]
  return (
    <main className="page">
      <Nav title={tx(place.name)} over={photo ? 300 : 24} right={<Like id={`place:${place.id}`} data={placeFav(place, tx(country))} />} />
      {photo && <Photo src={photo} className="hero with" eager />}
      <div className="two">
        <div className="stack">
          <div><h1>{tx(place.name)}</h1><button className="link" style={{ marginTop: 4 }} onClick={() => navigate(`/country/${place.cc}`)}>{tx(country)}</button></div>
          {line && <p className="lead">{tx(line)}</p>}
          <div className="objects">{tiles.map(([o, key, run]) => <button key={key} className="press" onClick={run}><img src={obj(o)} alt="" draggable={false} /><span>{t(key)}</span></button>)}</div>
          <button className="btn wide" onClick={go.plan}>{t('buildTrip')}</button>
          {pois.length > 0 && <section className="section" style={{ marginTop: 18 }}><header><h2>{t('whatToSee')}</h2><button className="link" onClick={() => go.sights()}>{t('seeAll')}</button></header>
            <div className="group">{pois.slice(0, 4).map((p) => <Cell key={p.id} label={p.name} onClick={() => setPoi(p)} />)}</div></section>}
        </div>
        <aside className="stack section" style={{ marginTop: 'var(--aside, 34px)' }}>
          {weather.data && weather.data.days.length > 0 && <section><h2 style={{ marginBottom: 12 }}>{t('weather')}</h2><div className="group weather">{weather.data.days.slice(0, 5).map((d) => <div key={d.date}><span className="small">{fmtDay(d.date, { weekday: 'short' })}</span><Icon name={symbol(d.symbol)} /><b className="num">{Math.round(d.max)}°</b><span className="small num">{Math.round(d.min)}°</span></div>)}</div></section>}
          {names && <p>{t('goodMonths', { m: names.join(', ') })}</p>}
          {about.data?.info && <section><h2 style={{ margin: '8px 0 10px' }}>{t('about')}</h2><p>{about.data.info.extract}</p><a className="link" href={about.data.info.url} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: 8 }}>{t('readMore')}</a></section>}
          {!place.iata && place.airport && <p className="sub">{t('nearestAirport', { c: tx(place.airport.name), n: place.airport.km })}</p>}
        </aside>
      </div>
      {poi && <PoiSheet poi={poi} place={place} onAdd={() => setAdding(poi)} onClose={() => setPoi(null)} />}
      {adding && <AddSheet items={[poiItem(adding)]} place={place} onClose={() => setAdding(null)} />}
    </main>
  )
}
export function CountryPage({ cc }: { cc: string }) {
  const q = useApi<{ cc: string; name: Text; places: Place[] }>(`/countries/${cc}`, { stale: Infinity })
  return (
    <main className="page narrow">
      <Nav title={q.data && tx(q.data.name)} />
      <Load q={q}>{(d) => <><h1 style={{ marginBottom: 18 }}>{tx(d.name)}</h1><div className="group">{d.places.map((p) => <Cell key={p.id} icon="place" label={tx(p.name)} value={p.iata || undefined} onClick={() => navigate(`/place/${p.id}`)} />)}</div></>}</Load>
    </main>
  )
}

export function RoutePage({ id }: { id: string }) {
  const q = useApi<{ id: string; title: Text; place: Place; days: Highlight[][] }>(`/routes/${id}`, { stale: Infinity })
  const [adding, setAdding] = useState(false)
  const [poi, setPoi] = useState<Poi | null>(null)
  if (!q.data) return <main className="page narrow"><Nav />{q.error ? <Failed error={q.error} retry={() => q.refetch()} /> : <Bones />}</main>
  const { place, days, title } = q.data
  const flat = days.map((list) => list.map((h) => highlightPoi(h, place)))
  return (
    <main className="page">
      <Nav title={tx(title)} over={300} />
      <Photo src={place.photo} className="hero with" eager />
      <div className="two">
        <div><h1>{tx(title)}</h1><p className="sub" style={{ marginTop: 6 }}>{t('days', { n: days.length })}, {tx(place.name)}</p>
          {flat.map((list, d) => <section className="day" key={d}><header><h2>{t('day', { n: d + 1 })}</h2></header>
            <div className="group">{list.length ? list.map((p) => <Cell key={p.id} label={p.name} onClick={() => setPoi(p)} />) : <Cell label={t('freeDay')} />}</div></section>)}</div>
        <aside className="stack section"><MapView height={320} pins={flat.flatMap((l, d) => l.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, label: String(d + 1) })))} onPin={(x) => setPoi(flat.flat().find((p) => p.id === x)!)} />
          <button className="btn wide" onClick={() => setAdding(true)}>{t('addToTrip')}</button></aside>
      </div>
      {poi && <PoiSheet poi={poi} place={place} onAdd={() => setAdding(true)} onClose={() => setPoi(null)} />}
      {adding && <AddSheet items={flat.flatMap((l, day) => l.map((p) => ({ ...poiItem(p), day })))} place={place} onClose={() => setAdding(false)} />}
    </main>
  )
}
