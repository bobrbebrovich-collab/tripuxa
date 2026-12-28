import { useState, type FormEvent } from 'react'
import { api, client, errorText, register, savePrefs, signedIn, useConfig, useFavorites, useMe, useTrips, type Me } from '../api.ts'
import { t, todayIso, tx } from '../i18n.ts'
import { CURRENCIES, setPrefs, usePrefs } from '../prefs.ts'
import { back, navigate, openLink, openTab, useLoc } from '../router.ts'
import { forgetLocal, pointOf } from '../store.ts'
import { Like, TripTicket } from '../ui/cards.tsx'
import { Icon } from '../ui/icons.tsx'
import { ActionButton, Cell, Chips, Empty, Field, Photo, Sheet, toast, toastError } from '../ui/kit.tsx'
import { PlaceSheet } from '../ui/pickers.tsx'
import { Page } from './services.tsx'
import { TAGS } from './trips.tsx'

const save = (p: Parameters<typeof savePrefs>[0]) => void savePrefs(p).catch(toastError)
export function Profile() {
  const me = useMe(), p = usePrefs(), favs = useFavorites()
  const past = useTrips().data?.trips.filter((r) => r.end_date && r.end_date < todayIso()).length ?? 0
  const [sheet, setSheet] = useState<'home' | 'password' | 'delete' | 'name' | 'interests' | null>(null)
  const known = !!me?.email
  return (
    <main className="page narrow">
      <h1 style={{ minHeight: 44 }}>{t('profile')}</h1>
      <div className="stack" style={{ marginTop: 14, gap: 22 }}>
        {known ? <div className="group"><button className="cell" style={{ minHeight: 76 }} onClick={() => setSheet('name')}><span className="avatar">{(me!.name || me!.email!)[0].toUpperCase()}</span><span className="grow"><b>{me!.name || me!.email}</b>{me!.name && <span className="small" style={{ display: 'block' }}>{me!.email}</span>}</span><Icon name="right" size={18} className="chev" /></button></div>
          : <div className="group" style={{ padding: 18 }}><h2>{t('signUp')}</h2><p className="sub" style={{ margin: '4px 0 14px', fontSize: 15 }}>{t('signInLine')}</p><div className="row"><button className="btn grow" onClick={() => navigate('/auth?mode=register')}>{t('signUp')}</button><button className="btn tint" onClick={() => navigate('/auth')}>{t('signIn')}</button></div></div>}
        <div className="group"><Cell icon="like" label={t('favorites')} value={favs.length || ''} onClick={() => navigate('/favorites')} /><Cell icon="clock" label={t('history')} value={past || ''} onClick={() => navigate('/history')} /></div>
        <div className="group">
          <Cell icon="plane" label={t('homeCity')} value={p.home ? tx(p.home.name) : t('notSet')} onClick={() => setSheet('home')} />
          <label className="cell"><Icon name="money" /><span className="grow">{t('currency')}</span><select value={p.currency} onChange={(e) => save({ currency: e.target.value })} className="value select">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="cell"><Icon name="globe" /><span className="grow">{t('language')}</span><select value={p.lang} onChange={(e) => save({ lang: e.target.value as 'ru' | 'en' })} className="value select"><option value="ru">Русский</option><option value="en">English</option></select></label>
          <label className="cell"><Icon name="sun" /><span className="grow">{t('theme')}</span><select value={p.theme} onChange={(e) => setPrefs({ theme: e.target.value as 'auto' })} className="value select">{(['auto', 'light', 'dark'] as const).map((x) => <option key={x} value={x}>{t(x)}</option>)}</select></label>
          <Cell icon="compass" label={t('interestsRow')} value={p.interests.length || t('notSet')} onClick={() => setSheet('interests')} />
        </div>
        <div className="group">
          {known && <Cell icon="settings" label={t('changePassword')} onClick={() => setSheet('password')} />}
          {me && import.meta.env.VITE_PREVIEW !== '1' && <Cell icon="download" label={t('exportData')} chevron={false} onClick={async () => { try { const data = await api('GET', '/me/export'), url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); Object.assign(document.createElement('a'), { href: url, download: 'tripuxa-data.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000) } catch (e) { toastError(e) } }} />}
          <Cell icon="info" label={t('privacy')} onClick={() => navigate('/about')} />
        </div>
        {me && <div className="group">{known && <Cell label={t('signOut')} chevron={false} onClick={async () => { try { await api('POST', '/auth/logout'); forgetLocal(); signedIn(null) } catch (e) { toastError(e) } }} />}<Cell bad label={t('deleteAccount')} chevron={false} onClick={() => setSheet('delete')} /></div>}
      </div>
      {sheet === 'home' && <PlaceSheet title={t('homeCity')} airports onClose={() => setSheet(null)} onPick={(h) => { const x = pointOf(h); if (x) save({ home: { ...x, cc: x.cc || (h.type === 'airport' ? p.home?.cc || 'RU' : x.cc) } }) }} />}
      {sheet === 'interests' && <Sheet title={t('interests')} onClose={() => setSheet(null)}><Chips wrap value={p.interests} options={TAGS.map((x) => ({ id: x.id, label: t(x.key) }))} onChange={(v) => save({ interests: p.interests.includes(v) ? p.interests.filter((x) => x !== v) : [...p.interests, v] })} /></Sheet>}
      {sheet === 'name' && me && <NameSheet me={me} onClose={() => setSheet(null)} />}
      {sheet === 'password' && <PasswordSheet onClose={() => setSheet(null)} />}
      {sheet === 'delete' && me && <DeleteSheet needPassword={known} onClose={() => setSheet(null)} />}
    </main>
  )
}
function NameSheet({ me, onClose }: { me: Me; onClose: () => void }) {
  const [name, setName] = useState(me.name)
  return <Sheet title={t('yourName')} onClose={onClose} foot={<ActionButton className="btn wide" run={async () => { const r = await api<{ user: Me }>('PATCH', '/me', { name }); client.setQueryData(['/me', me.lang], r); onClose() }}>{t('save')}</ActionButton>}><div className="group"><Field label={t('yourName')}><input id="name" value={name} maxLength={80} autoComplete="name" onChange={(e) => setName(e.target.value)} /></Field></div></Sheet>
}
function PasswordSheet({ onClose }: { onClose: () => void }) {
  const [old, setOld] = useState(''), [password, setPassword] = useState('')
  return <Sheet title={t('changePassword')} onClose={onClose} foot={<ActionButton className="btn wide" disabled={!old || password.length < 8} run={async () => { await api('POST', '/auth/password', { old, password }); onClose(); toast(t('passwordChanged')) }}>{t('save')}</ActionButton>}><div className="group"><Field label={t('currentPassword')}><input type="password" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} /></Field><Field label={t('newPassword')}><input type="password" autoComplete="new-password" value={password} placeholder={t('passwordHint')} onChange={(e) => setPassword(e.target.value)} /></Field></div></Sheet>
}
function DeleteSheet({ needPassword, onClose }: { needPassword: boolean; onClose: () => void }) {
  const [password, setPassword] = useState('')
  return <Sheet title={t('deleteAccount')} onClose={onClose} foot={<ActionButton className="btn danger wide" disabled={needPassword && !password} run={async () => { await api('DELETE', '/me', needPassword ? { password } : undefined); onClose(); forgetLocal(); setPrefs({ home: null, interests: [] }); signedIn(null); openTab('/') }}>{t('deleteAccount')}</ActionButton>}><div className="stack"><p style={{ textAlign: 'center' }}>{t('deleteAccountAsk')}</p>{needPassword && <div className="group"><Field label={t('password')}><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field></div>}</div></Sheet>
}

export function Auth() {
  const { query } = useLoc(), config = useConfig()
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(query.get('mode') === 'register' ? 'register' : 'login')
  const [f, setF] = useState({ email: '', password: '', name: '' }), [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (mode === 'forgot') { await api('POST', '/auth/forgot', { email: f.email }); setSent(true) }
      else {
        if (mode === 'register') await register(f)
        else signedIn((await api<{ user: Me }>('POST', '/auth/login', { email: f.email, password: f.password })).user)
        back('/profile')
      }
    } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }
  return (
    <Page title={t(mode === 'login' ? 'signIn' : mode === 'register' ? 'signUp' : 'forgot')}>
      {sent ? <Empty icon="check" title={t('done')} line={t('forgotSent')} /> : <form className="stack" onSubmit={submit}>
        <p className="lead">{mode !== 'forgot' && t('signInLine')}</p>
        <div className="group">{mode === 'register' && <Field label={t('yourName')}><input id="auth-name" autoComplete="name" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>}
          <Field label={t('email')}><input id="auth-email" type="email" required autoComplete="email" inputMode="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          {mode !== 'forgot' && <Field label={t('password')}><input type="password" required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder={mode === 'register' ? t('passwordHint') : ''} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>}</div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn wide" disabled={busy}>{t(mode === 'login' ? 'signIn' : mode === 'register' ? 'signUp' : 'sendLink')}</button>
        <div className="row" style={{ justifyContent: 'center', gap: 24, minHeight: 44 }}><button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>{t(mode === 'login' ? 'signUp' : 'haveAccount')}</button>{mode === 'login' && config?.email && <button type="button" className="link" onClick={() => { setMode('forgot'); setError('') }}>{t('forgot')}</button>}</div>
      </form>}
    </Page>
  )
}
export function Reset() {
  const token = useLoc().query.get('token') ?? '', [password, setPassword] = useState(''), [error, setError] = useState('')
  return <Page title={t('newPassword')}><form className="stack" onSubmit={async (e) => { e.preventDefault(); try { await api('POST', '/auth/reset', { token, password }); toast(t('passwordChanged')); navigate('/auth', { replace: true }) } catch { setError(t('linkExpired')) } }}><div className="group"><Field label={t('newPassword')}><input type="password" autoComplete="new-password" required minLength={8} placeholder={t('passwordHint')} value={password} onChange={(e) => setPassword(e.target.value)} /></Field></div>{error && <p className="error" role="alert">{error}</p>}<button className="btn wide">{t('save')}</button></form></Page>
}

export function Favorites() {
  const list = useFavorites()
  return <Page title={t('favorites')}>{list.length ? <div className="places">{list.map(({ key, data }) => (
    <div className="poi" key={key}><button className="row grow press" onClick={() => (data.type === 'place' ? navigate(`/place/${data.placeId}`) : openLink(data.url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${data.title} ${data.lat},${data.lon}`)}`))}><Photo src={data.photo} small icon={data.type === 'stay' ? 'bed' : 'compass'} /><span className="grow"><h3>{data.title}</h3><span className="small">{data.sub}</span></span></button><Like id={key} data={() => data} /></div>))}</div> : <Empty icon="like" title={t('noFavorites')} line={t('noFavoritesLine')}><button className="btn small" onClick={() => navigate('/search')}>{t('search')}</button></Empty>}</Page>
}
export function History() {
  const list = useTrips().data?.trips.filter((r) => r.end_date && r.end_date < todayIso()).reverse() ?? []
  return <Page wide title={t('history')}>{list.length ? <div className="places cards">{list.map((r) => <TripTicket key={r.id} trip={r} from="history" />)}</div> : <Empty icon="clock" title={t('noTrips')} />}</Page>
}

const SOURCES: [string, string, string][] = [
  ['OpenStreetMap', 'https://www.openstreetmap.org/copyright', 'ODbL'], ['Overture Maps Foundation', 'https://overturemaps.org', 'CDLA Permissive 2.0'], ['OpenFreeMap', 'https://openfreemap.org', ''], ['Fluent Emoji, Microsoft', 'https://github.com/microsoft/fluentui-emoji', 'MIT'], ['Wikipedia, Wikimedia Commons', 'https://commons.wikimedia.org', 'CC BY-SA'], ['Countries States Cities Database', 'https://github.com/dr5hn/countries-states-cities-database', 'ODbL'],
  ['OurAirports', 'https://ourairports.com', ''], ['MET Norway', 'https://www.met.no', 'CC BY 4.0'], ['Rates By Exchange Rate API', 'https://www.exchangerate-api.com', ''], ['Aviasales', 'https://www.aviasales.com', ''],
]
export function About() {
  const ru = usePrefs().lang === 'ru'
  const text = ru
    ? ['Мы храним почту, имя, настройки, поездки, избранное и операции тестового кошелька. Пароль хранится только в виде необратимого хеша.', 'Когда маршрут составляет ИИ, город, число дней и ваши пожелания обрабатывает языковая модель Claude компании Anthropic. Имя и почту мы ей не передаём.', 'Кошелёк работает в тестовом режиме. Номера банковских карт мы не спрашиваем и не храним.', 'Когда вы открываете партнёра, он видит даты и маршрут поиска. Имя и почту мы ему не передаём. За переход или покупку Tripuxa может получить комиссию, для вас цена не меняется.', 'Скачать или удалить все данные можно в профиле.']
    : ['We store your email, name, settings, trips, favourites and test wallet activity. Your password is kept only as an irreversible hash.', 'When AI builds a route, the city, number of days and your wishes are processed by Claude, a language model by Anthropic. We do not send your name or email.', 'The wallet runs in test mode. We never ask for or store bank card numbers.', 'When you open a partner, they see the dates and route you searched. We do not share your name or email. Tripuxa may earn a commission; the price for you stays the same.', 'You can download or delete all your data in Profile.']
  return <Page title={t('privacy')}><div className="stack">{text.map((x) => <p key={x}>{x}</p>)}</div><section className="section"><header><h2>{ru ? 'Источники' : 'Sources'}</h2></header><div className="group">{SOURCES.map(([n, u, l]) => <Cell key={n} label={n} value={l} href={u} />)}</div></section></Page>
}
