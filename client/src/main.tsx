import { StrictMode, useEffect, type CSSProperties, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import './styles.css'
import { client } from './api.ts'
import { t, type Key } from './i18n.ts'
import { usePrefs } from './prefs.ts'
import { keepOffline } from './offline.ts'
import { navigate, openTab, TABS, useLoc } from './router.ts'
import { Icon, type IconName } from './ui/icons.tsx'
import { Empty, Toaster } from './ui/kit.tsx'
import { Home, Logo, Search } from './pages/home.tsx'
import { CountryPage, PlacePage, RoutePage } from './pages/place.tsx'
import { Explore, FlightResults, Flights, StayResults, Stays, Transport } from './pages/services.tsx'
import { Planner, Shared, TripPage, Trips } from './pages/trips.tsx'
import { WalletPage } from './pages/wallet.tsx'
import { About, Auth, Favorites, History, Profile, Reset } from './pages/profile.tsx'

const TAB_ICONS: [IconName, Key][] = [['home', 'overview'], ['trips', 'trips'], ['wallet', 'wallet'], ['user', 'profile']]
const EXACT: Record<string, () => ReactNode> = {
  '/': () => <Home />, '/search': () => <Search />, '/flights': () => <Flights />, '/flights/results': () => <FlightResults />, '/stays': () => <Stays />, '/stays/results': () => <StayResults />, '/transport': () => <Transport />, '/explore': () => <Explore />,
  '/trips': () => <Trips />, '/planner': () => <Planner />, '/wallet': () => <WalletPage />, '/profile': () => <Profile />, '/auth': () => <Auth />, '/reset': () => <Reset />, '/favorites': () => <Favorites />, '/history': () => <History />, '/about': () => <About />,
}
const WITH_ID: Record<string, (id: string) => ReactNode> = {
  place: (id) => <PlacePage id={id} />, country: (id) => <CountryPage cc={id} />, route: (id) => <RoutePage id={id} />, trips: (id) => <TripPage id={id} />, shared: (id) => <Shared token={id} />,
}
function screen(path: string): ReactNode {
  if (EXACT[path]) return EXACT[path]()
  const [, section, id, extra] = path.split('/')
  if (id && !extra && WITH_ID[section]) return WITH_ID[section](decodeURIComponent(id))
  return <main className="page"><Empty icon="compass" title={t('nothingFound')}><button className="btn small" onClick={() => navigate('/', { replace: true })}>{t('overview')}</button></Empty></main>
}

function App() {
  const loc = useLoc(), { lang } = usePrefs()
  const tab = TABS.indexOf(loc.tab)
  useEffect(() => {
    // Панель вкладок прячется, пока открыта клавиатура.
    const root = document.documentElement, touch = matchMedia('(pointer: coarse)').matches
    const update = () => {
      const typing = touch && !!document.activeElement?.matches('input:not([type=checkbox]):not([type=range]), textarea')
      root.classList.toggle('kb', typing)
      root.style.setProperty('--kb', `${Math.max(0, innerHeight - (visualViewport?.height ?? innerHeight) - (visualViewport?.offsetTop ?? 0))}px`)
    }
    const later = () => setTimeout(update, 30)
    addEventListener('focusin', update)
    addEventListener('focusout', later)
    visualViewport?.addEventListener('resize', update)
    return () => { removeEventListener('focusin', update); removeEventListener('focusout', later); visualViewport?.removeEventListener('resize', update) }
  }, [])
  const tabs = TAB_ICONS.map(([icon, key], i) => <button key={key} aria-current={i === tab ? 'page' : undefined} onClick={() => openTab(TABS[i])}><Icon name={icon} size={26} />{t(key)}</button>)
  return (
    <div key={lang}>
      <header className="topbar"><div><button onClick={() => openTab('/')} aria-label="Tripuxa"><Logo /></button><nav>{TAB_ICONS.map(([, key], i) => <button key={key} aria-current={i === tab ? 'page' : undefined} onClick={() => openTab(TABS[i])}>{t(key)}</button>)}</nav><button className="icon-btn" onClick={() => navigate('/search')} aria-label={t('search')}><Icon name="search" /></button></div></header>
      {import.meta.env.VITE_PREVIEW === '1' && <p className="demo">{lang === 'ru' ? 'Макет: цены, рейсы и отели вымышлены' : 'Mock-up: prices, flights and hotels are invented'}</p>}
      <div key={loc.key}>{screen(loc.path)}</div>
      <nav className="tabbar" style={{ '--i': tab } as CSSProperties}><i aria-hidden />{tabs}</nav>
      <Toaster />
    </div>
  )
}

if (import.meta.env.VITE_PREVIEW !== '1') keepOffline(client)
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={client}><App /></QueryClientProvider></StrictMode>)
