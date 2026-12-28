import './shim.ts'
import { prefs } from './prefs.ts'
import { setFares, setRides } from './fares.ts'
import { send, setPlaces, setRates, setWiki } from './real.ts'
import { localize } from './world.ts'

/** Единственная точка входа для Swift: тот же ответ, что у сервера, строкой JSON. */
;(globalThis as any).tripuxa = (method: string, path: string, body: string, lang: string, currency: string, done: (status: number, json: string) => void) => {
  prefs.lang = lang as 'ru'
  prefs.currency = currency
  void send(method, path, body ? JSON.parse(body) : undefined).then((r) => done(r.status, JSON.stringify(r.data ?? null, localize)))
}
;(globalThis as any).tripuxaRates = setRates
;(globalThis as any).tripuxaFares = setFares
;(globalThis as any).tripuxaRides = setRides
;(globalThis as any).tripuxaPlaces = setPlaces
;(globalThis as any).tripuxaWiki = setWiki
