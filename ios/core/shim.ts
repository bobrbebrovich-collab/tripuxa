/** Чего нет в JavaScriptCore вне браузера. Только то, что нужно макету данных. */
const g = globalThis as any
class Params {
  m = new Map<string, string>()
  constructor(from?: any) {
    if (typeof from === 'string') for (const p of from.replace(/^\?/, '').split('&').filter(Boolean)) { const [k, v = ''] = p.split('='); this.m.set(dec(k), dec(v)) }
    else if (from instanceof Params) from.m.forEach((v, k) => this.m.set(k, v))
    else if (from) for (const k of Object.keys(from)) this.m.set(k, String(from[k]))
  }
  get(k: string) { return this.m.get(k) ?? null }
  set(k: string, v: unknown) { this.m.set(k, String(v)) }
  toString() { return [...this.m].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&') }
}
const dec = (s: string) => decodeURIComponent(s.replace(/\+/g, ' '))
g.URLSearchParams ??= Params
g.structuredClone ??= (x: unknown) => (x === undefined ? x : JSON.parse(JSON.stringify(x)))
g.setTimeout ??= (f: () => void) => { f(); return 0 }
g.crypto ??= {}
g.crypto.randomUUID ??= () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))
// Хранилище даёт приложение: nativeLoad и nativeSave
g.localStorage ??= { getItem: () => g.nativeLoad?.() ?? null, setItem: (_: string, v: string) => g.nativeSave?.(v) }
