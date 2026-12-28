import { useMemo } from 'react'
import { useDestinations, useTrips, type Destination, type SearchHit } from '../api.ts'
import { fmtRange, t, todayIso, tx } from '../i18n.ts'
import { usePrefs } from '../prefs.ts'
import { back, navigate } from '../router.ts'
import { tripWhen } from '../ui/cards.tsx'
import { Icon } from '../ui/icons.tsx'
import { Bones, Failed, Photo } from '../ui/kit.tsx'
import { obj } from '../ui/objects.ts'
import { HitRow, PlaceSearch } from '../ui/pickers.tsx'

export const Logo = () => <span className="brand"><img src={`${import.meta.env.BASE_URL}icon-180.png`} alt="" />Tripuxa</span>
export const SERVICES: [string, Parameters<typeof t>[0], string][] = [['airplane', 'flights', '/flights'], ['hotel', 'stays', '/stays'], ['classical_building', 'sights', '/explore'], ['spaghetti', 'restaurants', '/explore?kind=food'], ['taxi', 'transport', '/transport']]

export function Home() {
  const q = useDestinations(), trips = useTrips().data?.trips
  const next = trips?.find((r) => r.start_date && (r.end_date ?? r.start_date) >= todayIso()) ?? trips?.find((r) => !r.start_date)
  const { interests } = usePrefs(), month = new Date().getMonth() + 1
  // Выше то, что совпало с интересами и сезоном.
  const list = useMemo(() => {
    const score = (d: Destination) => d.tags.filter((x) => interests.includes(x)).length * 2 + (d.months.includes(month) ? 1 : 0)
    return q.data?.destinations.filter((d) => d.place.photo).sort((x, y) => score(y) - score(x)) ?? []
  }, [q.data, interests, month])
  return (
    <main className="page home">
      <h1>{t('whereTo')}</h1>
      <button className="search-field press" onClick={() => navigate('/search')}><Icon name="search" />{t('searchHint')}</button>
      <nav className="objects" aria-label={t('overview')}>{SERVICES.map(([o, key, url]) => <button key={key} onClick={() => navigate(url)}><img src={obj(o)} width="50" height="50" alt="" draggable={false} /><span>{t(key)}</span></button>)}</nav>
      {next && <button className="next-trip press" onClick={() => navigate(`/trips/${next.id}`)}><Photo src={next.place.photo} small icon="trips" /><span className="grow clip"><b>{next.title}</b><span className="small">{fmtRange(next.start_date, next.end_date) || t('eventsN', { n: next.items_count })}</span></span><span className="link">{tripWhen(next) || t('open')}</span></button>}
      <section><h2>{t('popular')}</h2>
        {!q.data ? q.error ? <Failed error={q.error} retry={() => q.refetch()} /> : <Bones n={2} h={210} />
          : <div className="cities">{list.slice(0, 8).map((d, i) => <button key={d.place.id} className="card press" onClick={() => navigate(`/place/${d.place.id}`, { hero: `home-${d.place.id}` })}><div data-hero={`home-${d.place.id}`} style={{ borderRadius: 'var(--r-m)' }}><Photo src={d.place.photo} small eager={i < 4} /></div><h3>{tx(d.place.name)}</h3><p className="small">{tx(d.country)}</p></button>)}</div>}
      </section>
    </main>
  )
}

export const openHit = (hit: SearchHit) => {
  if (hit.type === 'place') navigate(`/place/${hit.place.id}`)
  else if (hit.type === 'country') navigate(`/country/${hit.cc}`)
}
export function Search() {
  const list = useDestinations().data?.destinations.slice(0, 6)
  return (
    <main className="page narrow">
      <div className="row" style={{ marginBottom: 12 }}><h1 className="grow">{t('whereTo')}</h1><button className="link" onClick={() => back()}>{t('cancel')}</button></div>
      <PlaceSearch countries onPick={openHit}>
        {list && <section><h3 className="sub" style={{ margin: '0 0 8px 4px' }}>{t('popular')}</h3><div className="group">{list.map((d) => <HitRow key={d.place.id} hit={{ type: 'place', place: d.place, country: d.country }} onClick={() => navigate(`/place/${d.place.id}`)} />)}</div></section>}
      </PlaceSearch>
    </main>
  )
}
