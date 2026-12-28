import './shim.ts'
import { prefs } from './prefs.ts'
import { setFares } from './fares.ts'
import { send, setRates } from './real.ts'

/** Единственная точка входа для Swift: тот же ответ, что у сервера, строкой JSON. */
;(globalThis as any).tripuxa = (method: string, path: string, body: string, lang: 'ru' | 'en', currency: string, done: (status: number, json: string) => void) => {
  prefs.lang = lang
  prefs.currency = currency
  void send(method, path, body ? JSON.parse(body) : undefined).then((r) => done(r.status, JSON.stringify(r.data ?? null)))
}
;(globalThis as any).tripuxaRates = setRates
;(globalThis as any).tripuxaFares = setFares
