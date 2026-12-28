import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useSearch, type SearchHit } from '../api.ts'
import { fmtDay, iso, lang, parseDay, t, todayIso, tx } from '../i18n.ts'
import { hitKey, recent, remember } from '../store.ts'
import { Icon } from './icons.tsx'
import { Bones, CloseButton, Failed, Photo, Sheet, Stepper, useSheetClose } from './kit.tsx'

const MONTHS = 13
/** Выбор даты или периода. Дни идут подряд, как в календаре iOS: первое касание — начало, второе — конец. */
export function DateSheet({ start, end, single, past, onPick, onClose }: { start: string | null; end: string | null; single?: boolean; past?: boolean; onPick: (start: string, end: string | null) => void; onClose: () => void }) {
  const [a, setA] = useState(start)
  const [b, setB] = useState(single ? null : end)
  const today = todayIso()
  const months = useMemo(() => {
    const now = new Date()
    return Array.from({ length: MONTHS + (past ? 6 : 0) }, (_, i) => new Date(now.getFullYear(), now.getMonth() + i - (past ? 6 : 0), 1, 12))
  }, [past])
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(lang(), { weekday: 'short' }).format(new Date(2024, 0, 1 + i, 12))), [])
  const jump = useRef(false)
  const pick = (d: string) => {
    if (single || !a || b || d <= a) { setA(d); setB(null) } else setB(d)
  }
  return (
    <Sheet title={single ? t('depart') : t('dates')} full onClose={onClose}
      foot={<CloseButton disabled={!a || (!single && !b)} onClick={() => a && onPick(a, b)}>{a ? (single ? fmtDay(a, { day: 'numeric', month: 'long' }) : b ? `${fmtDay(a)} – ${fmtDay(b)}, ${t('nights', { n: Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 864e5) })}` : `${fmtDay(a)} – …`) : t('chooseDates')}</CloseButton>}>
      <div className="cal">
        <div className="week" aria-hidden>{week.map((w) => <span key={w}>{w}</span>)}</div>
        {months.map((m) => {
          const count = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(), pad = (m.getDay() + 6) % 7, id = iso(m).slice(0, 7)
          return (
            <section key={id} ref={(el) => { if (el && !jump.current && id === (a ?? today).slice(0, 7)) { jump.current = true; requestAnimationFrame(() => { el.parentElement!.parentElement!.scrollTop = el.offsetTop - 110 }) } }}>
              <h3>{new Intl.DateTimeFormat(lang() === 'ru' ? 'ru-RU' : 'en-GB', { month: 'long', year: 'numeric' }).format(m).replace(' г.', '')}</h3>
              <div className="grid">
                {Array.from({ length: pad }, (_, i) => <span key={`p${i}`} />)}
                {Array.from({ length: count }, (_, i) => {
                  const d = `${id}-${String(i + 1).padStart(2, '0')}`
                  const cls = d === a ? `edge ${b ? 'a' : ''}` : d === b ? 'edge b' : a && b && d > a && d < b ? 'in' : ''
                  return <button key={d} type="button" className={`num ${cls}`} disabled={!past && d < today} aria-pressed={d === a || d === b} aria-label={fmtDay(d, { day: 'numeric', month: 'long' })} onClick={() => pick(d)}>{i + 1}</button>
                })}
              </div>
            </section>
          )
        })}
      </div>
    </Sheet>
  )
}

export function HitRow({ hit, onClick }: { hit: SearchHit; onClick: () => void }) {
  const title = hit.type === 'place' ? tx(hit.place.name) : hit.type === 'country' ? tx(hit.name) : hit.title
  const sub = hit.type === 'place' ? tx(hit.country) : hit.type === 'country' ? t('country') : `${tx(hit.city)}, ${tx(hit.country)}`
  return (
    <button type="button" className="cell" onClick={onClick}>
      {hit.type === 'place' && hit.place.photo ? <Photo src={hit.place.photo} small style={{ width: 40, height: 40, borderRadius: 10 }} /> : <span style={{ width: 40, display: 'grid', placeItems: 'center', color: 'var(--accent)' }}><Icon name={hit.type === 'airport' ? 'plane' : hit.type === 'country' ? 'globe' : 'place'} /></span>}
      <span className="grow"><span className="clip" style={{ display: 'block' }}>{title}</span><span className="small">{sub}</span></span>
      {hit.type === 'airport' || (hit.type === 'place' && hit.place.iata) ? <span className="value num">{hit.type === 'airport' ? hit.code : hit.place.iata}</span> : null}
    </button>
  )
}

/** Поле и список результатов: одинаковые на экране поиска и в шторках. */
export function PlaceSearch({ airports, countries, onPick, children, autoFocus = true }: { airports?: boolean; countries?: boolean; onPick: (hit: SearchHit) => void; children?: ReactNode; autoFocus?: boolean }) {
  const [q, setQ] = useState('')
  const res = useSearch(q, { airports, countries })
  const old = recent.use().hits.filter((h) => airports || h.type !== 'airport').filter((h) => countries || h.type !== 'country')
  const pick = (hit: SearchHit) => { remember(hit); onPick(hit) }
  const hits = res.data?.hits
  return (
    <>
      <div className="search-field flat" style={{ position: 'sticky', top: 0, zIndex: 3 }}>
        <Icon name="search" size={22} />
        <input autoFocus={autoFocus} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchHint')} aria-label={t('searchHint')} enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} onKeyDown={(e) => { if (e.key === 'Enter' && hits?.[0]) pick(hits[0]) }} />
        {q && <button type="button" onClick={() => setQ('')} aria-label={t('clear')}><Icon name="close" size={20} /></button>}
      </div>
      <div style={{ marginTop: 16 }}>
        {!q.trim() ? <>
          {old.length > 0 && <section style={{ marginBottom: 24 }}><h3 className="sub" style={{ margin: '0 0 8px 4px' }}>{t('recent')}</h3><div className="group">{old.map((h) => <HitRow key={hitKey(h)} hit={h} onClick={() => pick(h)} />)}</div></section>}
          {children}
        </> : hits ? (hits.length ? <div className="group">{hits.map((h) => <HitRow key={h.type + hitKey(h)} hit={h} onClick={() => pick(h)} />)}</div>
          : <div className="empty"><h3>{t('nothingFound')}</h3><p>{t('tryOther')}</p></div>)
          : res.error ? <Failed error={res.error} retry={() => res.refetch()} /> : <Bones n={5} h={56} />}
      </div>
    </>
  )
}

function PlaceSheetBody(p: { airports?: boolean; onPick: (hit: SearchHit) => void }) {
  const close = useSheetClose()
  return <PlaceSearch airports={p.airports} onPick={(h) => { p.onPick(h); close() }} />
}
export const PlaceSheet = ({ title, airports, onPick, onClose }: { title: string; airports?: boolean; onPick: (hit: SearchHit) => void; onClose: () => void }) =>
  <Sheet title={title} full onClose={onClose}><PlaceSheetBody airports={airports} onPick={onPick} /></Sheet>

export type People = { adults: number; ages: number[]; infants: number; rooms: number; business: boolean }
export function PeopleSheet({ value, mode, onChange, onClose }: { value: People; mode: 'flight' | 'stay'; onChange: (p: Partial<People>) => void; onClose: () => void }) {
  return (
    <Sheet title={mode === 'flight' ? t('passengers') : t('guestsRooms')} onClose={onClose} foot={<CloseButton>{t('done')}</CloseButton>}>
      <div className="group">
        <Stepper label={t('adults')} value={value.adults} min={1} max={9} onChange={(adults) => onChange({ adults, infants: Math.min(value.infants, adults), rooms: Math.min(value.rooms, adults) })} />
        <Stepper label={t('children')} hint={mode === 'flight' ? t('childrenHint') : undefined} value={value.ages.length} max={6} onChange={(n) => onChange({ ages: n > value.ages.length ? [...value.ages, 7] : value.ages.slice(0, n) })} />
        {mode === 'stay' && value.ages.map((age, i) => (
          <label className="cell" key={i}><span className="grow">{lang() === 'ru' ? `Возраст ребёнка ${i + 1}` : `Child ${i + 1} age`}</span>
            <select value={age} onChange={(e) => onChange({ ages: value.ages.map((x, k) => (k === i ? Number(e.target.value) : x)) })} style={{ border: 0, background: 'none', color: 'var(--accent)', fontWeight: 560 }}>{Array.from({ length: 18 }, (_, n) => <option key={n} value={n}>{n}</option>)}</select></label>
        ))}
        {mode === 'flight' ? <>
          <Stepper label={t('infants')} hint={t('infantsHint')} value={value.infants} max={Math.min(6, value.adults)} onChange={(infants) => onChange({ infants })} />
          <label className="cell"><span className="grow">{t('business')}</span><input type="checkbox" role="switch" className="switch" checked={value.business} onChange={(e) => onChange({ business: e.target.checked })} /></label>
        </> : <Stepper label={t('rooms')} value={value.rooms} min={1} max={Math.min(8, value.adults)} onChange={(rooms) => onChange({ rooms })} />}
      </div>
    </Sheet>
  )
}
