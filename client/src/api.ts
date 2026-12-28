import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Item as DbItem, Trip as DbTrip } from '../../server/trips.ts'
import type { Highlight, Tag, Text } from '../../server/data/destinations.ts'
import type { Place, SearchHit } from '../../server/geo.ts'
import type { CheapDirection, FlightResult } from '../../server/providers/flights.ts'
import type { StayDetails, StayResult } from '../../server/providers/hotels.ts'
import type { DayWeather, EventItem, Route, WikiInfo } from '../../server/providers/misc.ts'
import type { Poi, TransitLine } from '../../server/providers/osm.ts'
import type { PlacesResult } from '../../server/providers/places.ts'
import type { PartnerLink } from '../../server/providers/links.ts'
import type { Plan } from '../../server/planner.ts'
import type { WalletState } from '../../server/wallet.ts'
import { t } from './i18n.ts'
import { getPrefs, setPrefs, type Prefs } from './prefs.ts'
import { send } from './transport.ts'

export type { CheapDirection, DayWeather, EventItem, FlightResult, Highlight, PartnerLink, Place, Plan, Poi, Route, SearchHit, StayResult, Tag, Text, TransitLine, WikiInfo }
export type { FlightOffer } from '../../server/providers/flights.ts'
export type { Stay } from '../../server/providers/hotels.ts'
export type { PlanItem } from '../../server/planner.ts'
export type { Category, WalletOp, WalletState } from '../../server/wallet.ts'
export type Item = DbItem
export type Trip = Omit<DbTrip, 'user_id' | 'created_at' | 'updated_at'>
export type TripFull = Trip & { items: Item[] }
export type TripRow = Trip & { items_count: number; spent: number; booked_count: number }
export type NewItem = Partial<Omit<Item, 'id' | 'trip_id'>> & Pick<Item, 'kind' | 'title'>
export type Me = { id: string; email: string | null; name: string } & Omit<Prefs, 'theme'>
export type Favorite = { type: 'place' | 'poi' | 'stay'; title: string; sub: string; photo: string; lat: number; lon: number; placeId: string; url: string; kind: string }
export type Destination = { place: Place; country: Text; tags: Tag[]; months: number[]; line: Text; tier: number }
export type RouteCard = { id: string; slug: string; title: Text; days: number; photo?: string; place: Place }
export type Config = { ai: boolean; flights: boolean; hotels: boolean; events: boolean; ratings: boolean; email: boolean; map: { light: string; dark: string } }

export class ApiError extends Error {
  code: string
  constructor(code: string) { super(code); this.code = code }
}
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res
  try { res = await send(method, path, body) } catch { throw new ApiError('offline') }
  if (res.status >= 400) throw new ApiError((res.data as { error?: { code?: string } } | null)?.error?.code ?? 'internal')
  return res.data as T
}
export const errorText = (e: unknown): string => {
  const code = e instanceof ApiError ? e.code : ''
  return ({ offline: t('offlineLine'), rate_limited: t('tooMany'), validation: t('badInput'), upstream: t('failedLine'), bad_credentials: t('badLogin'), email_taken: t('emailTaken'), card_frozen: t('cardFrozen'), low_balance: t('lowBalance'), card_limit: t('overLimit') } as Record<string, string>)[code] ?? t('unknownError')
}

export const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 5 * 60_000, gcTime: 30 * 60_000, refetchOnWindowFocus: false, retry: (n, e) => n < 1 && e instanceof ApiError && e.code === 'offline' } },
})
const enc = (o: Record<string, string | number | boolean | undefined>) =>
  new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (v === undefined || v === '' || v === false ? [] : [[k, v === true ? '1' : String(v)]]))).toString()

export const useApi = <T,>(path: string | null, options: { stale?: number; focus?: boolean; keep?: boolean } = {}) =>
  useQuery<T>({
    queryKey: [path, getPrefs().lang], queryFn: () => api<T>('GET', path!), enabled: path !== null, staleTime: options.stale ?? 5 * 60_000, refetchOnWindowFocus: options.focus ? 'always' : false,
    ...(options.keep ? { placeholderData: (prev: T | undefined) => prev as never } : {}),
  })

export const useConfig = () => useApi<Config>('/config', { stale: Infinity }).data
export const useMe = () => useApi<{ user: Me | null }>('/me', { focus: true }).data?.user ?? null
export const useDestinations = () => useApi<{ destinations: Destination[]; routes: RouteCard[] }>('/destinations', { stale: Infinity })
export const useTrips = () => useApi<{ trips: TripRow[] }>('/trips', { stale: 0, focus: true })
export const useTrip = (id: string) => useApi<{ trip: TripFull }>(`/trips/${id}`, { stale: 15_000, focus: true })
export const usePlace = (id: string | null) => useApi<{ place: Place; country: Text; line?: Text; months?: number[]; tags?: Tag[]; highlights: Highlight[] }>(id ? `/places/${id}` : null, { stale: Infinity })
export const useAbout = (id: string) => useApi<{ info: WikiInfo | null }>(`/places/${id}/about`, { stale: Infinity })
export const useWeather = (id: string) => useApi<{ days: DayWeather[] }>(`/places/${id}/weather`)
export const useSearch = (q: string, o: { airports?: boolean; countries?: boolean }) => useApi<{ hits: SearchHit[] }>(q.trim() ? `/search?${enc({ q: q.trim().slice(0, 80), ...o })}` : null, { stale: Infinity, keep: true })
export const useFlights = (q: Record<string, string | number | boolean | undefined> | null) => useApi<FlightResult & { from: { code: string; name: Text }; to: { code: string; name: Text }; place: Place | null }>(q && `/flights?${enc(q)}`)
export const useFlightDays = (q: Record<string, string | number | boolean | undefined>) => useApi<{ days: Record<string, number> }>(`/flights/calendar?${enc(q)}`, { keep: true }).data?.days
export const useStays = (q: Record<string, string | number | undefined> | null) => useApi<StayResult>(q && `/stays?${enc(q)}`)
export const useStay = (id: string) => useApi<{ details: StayDetails | null }>(id.startsWith('lite:') ? `/stays/${encodeURIComponent(id)}` : null)
export const usePois = (place: string | null, kind: string) => useApi<PlacesResult>(place && `/pois?${enc({ place, kind })}`, { stale: 60 * 60_000 })
export const useEvents = (place: string | null, from: string, to: string) => useApi<{ configured: boolean; items: EventItem[] }>(place && `/events?${enc({ place, from, to })}`)

export const useWallet = () => useApi<WalletState>('/wallet', { stale: 0, focus: true })
export const useRates = () => useApi<{ rates: Record<string, number> }>('/rates', { stale: 60 * 60_000 }).data?.rates
export async function walletCall(method: 'POST' | 'PATCH', path: string, body: object = {}): Promise<WalletState> {
  const state = await api<WalletState>(method, `/wallet${path}`, body)
  client.setQueryData(['/wallet', getPrefs().lang], state)
  if ('tripId' in body && body.tripId) for (const key of ['/trips', `/trips/${body.tripId as string}`]) void client.invalidateQueries({ queryKey: [key] })
  return state
}

const localPrefs = () => { const { lang, currency, home, interests, level } = getPrefs(); return { lang, currency, home, interests, level } }
/** Гостевой аккаунт появляется на сервере при первом сохранении. Подхватываем его и отдаём ему настройки с устройства. */
export function adopt() {
  const key = ['/me', getPrefs().lang]
  if (client.getQueryData<{ user: Me | null }>(key)?.user) return
  void api('PATCH', '/me', localPrefs()).then((r) => client.setQueryData(key, r)).catch(() => {})
}
function refresh(trip?: TripFull) {
  if (trip) adopt()
  if (trip) client.setQueryData([`/trips/${trip.id}`, getPrefs().lang], { trip })
  void client.invalidateQueries({ queryKey: ['/trips'] })
}
export async function tripCall(method: string, path: string, body?: unknown): Promise<TripFull> {
  const { trip } = await api<{ trip: TripFull }>(method, path, body)
  refresh(trip)
  return trip
}
export const placeRef = (p: Pick<Place, 'id' | 'name' | 'cc' | 'lat' | 'lon' | 'iata' | 'photo'> & { airport?: Place['airport'] }) => ({ id: p.id, name: p.name, cc: p.cc, lat: p.lat, lon: p.lon, iata: p.iata || p.airport?.code || '', photo: p.photo })
export async function removeTrip(id: string) {
  await api('DELETE', `/trips/${id}`)
  client.removeQueries({ queryKey: [`/trips/${id}`] })
  refresh()
}

export async function register(f: { email: string; password: string; name: string }) {
  const { user } = await api<{ user: Me }>('POST', '/auth/register', f)
  signedIn({ ...user, ...localPrefs() })
  await api('PATCH', '/me', localPrefs())
}
/** После входа или выхода все личные данные перечитываются. */
export function signedIn(user: Me | null) {
  if (user) setPrefs({ lang: user.lang, currency: user.currency, home: user.home, interests: user.interests, level: user.level })
  for (const l of ['ru', 'en']) client.setQueryData(['/me', l], { user })
  // Сбрасываем, а не просто удаляем: открытые экраны сразу перечитывают данные нового владельца.
  void client.resetQueries({ predicate: (q) => /^\/(trips|favorites|wallet)/.test(String(q.queryKey[0])) })
}
/** Настройки сразу применяются на устройстве и сохраняются в аккаунте, если он есть. */
export async function savePrefs(patch: Partial<Omit<Prefs, 'theme'>>) {
  const me = client.getQueryData<{ user: Me | null }>(['/me', getPrefs().lang])?.user ?? null
  setPrefs(patch)
  if (!me) return
  client.setQueryData(['/me', getPrefs().lang], { user: { ...me, ...patch } })
  await api('PATCH', '/me', patch)
}

export const useFavorites = () => useApi<{ favorites: { key: string; data: Favorite }[] }>('/favorites', { focus: true }).data?.favorites ?? []
export function useLike(key: string, data: () => Favorite) {
  const cache = useQueryClient()
  const list = useFavorites()
  const on = list.some((f) => f.key === key)
  const id = ['/favorites', getPrefs().lang]
  const m = useMutation({
    mutationFn: (next: boolean) => api(next ? 'PUT' : 'DELETE', `/favorites/${encodeURIComponent(key)}`, next ? data() : undefined),
    onMutate: (next) => {
      const prev = cache.getQueryData(id)
      cache.setQueryData(id, { favorites: next ? [{ key, data: data() }, ...list] : list.filter((f) => f.key !== key) })
      return prev
    },
    onSuccess: adopt,
    onError: (_e, _v, prev) => cache.setQueryData(id, prev),
  })
  return { on, toggle: () => m.mutate(!on) }
}
export const track = (partner: string, kind: string) => { void send('POST', '/click', { partner, kind }).catch(() => {}) }
