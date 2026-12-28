import { useSyncExternalStore } from 'react'

export type Prefs = {
  lang: 'ru' | 'en'; currency: string; theme: 'auto' | 'light' | 'dark'
  home: { code: string; name: { ru: string; en: string }; cc: string } | null; interests: string[]; level: number
}
export const CURRENCIES = ['RUB', 'USD', 'EUR', 'KZT', 'UZS', 'BYN', 'GEL', 'AMD', 'TRY', 'AED', 'GBP']
const KEY = 'tripuxa.prefs'
const start: Prefs = { lang: navigator.language.startsWith('en') ? 'en' : 'ru', currency: navigator.language.startsWith('en') ? 'USD' : 'RUB', theme: 'auto', home: null, interests: [], level: 1 }

let prefs: Prefs = start
try { prefs = { ...start, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { /* хранилище недоступно */ }
const listeners = new Set<() => void>()
apply()

function apply() {
  const root = document.documentElement
  root.lang = prefs.lang
  if (prefs.theme === 'auto') { if (import.meta.env.VITE_PREVIEW !== '1') delete root.dataset.theme }
  else root.dataset.theme = prefs.theme
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', isDark() ? '#0b1115' : '#f3f6f8')
}
export function isDark(): boolean {
  // Витрина дизайна открывается внутри другой страницы, и тему там может задать она.
  const set = prefs.theme !== 'auto' ? prefs.theme : import.meta.env.VITE_PREVIEW === '1' ? document.documentElement.dataset.theme : ''
  return set ? set === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { apply(); listeners.forEach((l) => l()) })

export function setPrefs(patch: Partial<Prefs>) {
  prefs = { ...prefs, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(prefs)) } catch { /* хранилище недоступно */ }
  apply()
  listeners.forEach((l) => l())
}
export const getPrefs = () => prefs
export const usePrefs = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => prefs)
