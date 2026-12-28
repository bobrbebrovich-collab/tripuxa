import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

/**
 * Маршрутизатор с поведением нативного приложения: переход вперёд и назад анимируется в разные стороны,
 * прокрутка каждого экрана сохраняется, вкладки помнят, где вы остановились.
 */
export type Loc = { path: string; query: URLSearchParams; key: string; tab: string }
type Entry = { url: string; key: string; tab: string; hero?: string }
type Motion = 'push' | 'pop' | 'tab' | 'zoom' | 'none'

export const TABS = ['/', '/trips', '/wallet', '/profile']
const tabOf = (url: string, fallback: string) => {
  const path = url.split('?')[0]
  return TABS.includes(path) ? path : path.startsWith('/trips') ? '/trips' : fallback
}

/** Превью живёт внутри чужой страницы и не может менять адрес, поэтому история хранится в памяти. */
const memory = import.meta.env.VITE_PREVIEW === '1'
let depth = 0
let serial = 0
const here = () => (memory ? '/' : location.pathname + location.search)
let current: Entry = { url: here(), key: '0', tab: tabOf(here(), '/') }
let snapshot = toLoc(current)
const stack: Entry[] = [current]
const scrolls = new Map<string, number>()
const tabs = new Map<string, Entry>()
const listeners = new Set<() => void>()

function toLoc(e: Entry): Loc {
  const [path, query = ''] = e.url.split('?')
  return { path, query: new URLSearchParams(query), key: e.key, tab: e.tab }
}

if (!memory) {
  history.scrollRestoration = 'manual'
  history.replaceState({ depth: 0, ...current }, '')
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const heroOf = (id?: string) => (id ? document.querySelector<HTMLElement>(`[data-hero="${CSS.escape(id)}"]`) : null)

function show(next: Entry, motion: Motion) {
  scrolls.set(current.key, scrollY)
  // Фото карточки «вырастает» в обложку экрана, а при возврате сжимается обратно.
  const hero = motion === 'push' ? next.hero : motion === 'pop' ? current.hero : undefined
  if (hero) motion = 'zoom'
  const forward = hero === next.hero
  const apply = () => {
    if (hero && forward) heroOf(hero)?.style.removeProperty('view-transition-name')
    current = next
    snapshot = toLoc(next)
    flushSync(() => listeners.forEach((l) => l()))
    scrollTo({ top: scrolls.get(next.key) ?? 0, behavior: 'instant' })
    if (hero && !forward) heroOf(hero)?.style.setProperty('view-transition-name', 'hero')
  }
  if (motion === 'none' || reduced() || !document.startViewTransition) return apply()
  if (hero && forward) heroOf(hero)?.style.setProperty('view-transition-name', 'hero')
  document.documentElement.dataset.nav = motion
  const transition = document.startViewTransition(apply)
  transition.ready.catch(() => {})
  transition.finished.finally(() => {
    delete document.documentElement.dataset.nav
    heroOf(hero)?.style.removeProperty('view-transition-name')
  })
}

export function navigate(url: string, options: { replace?: boolean; motion?: Motion; hero?: string } = {}) {
  if (url === current.url && !options.replace) return void scrollTo({ top: 0, behavior: 'smooth' })
  const next: Entry = { url, hero: options.replace ? current.hero : options.hero, key: options.replace && url.split('?')[0] === current.url.split('?')[0] ? current.key : `${Date.now()}-${++serial}`, tab: tabOf(url, current.tab) }
  if (options.replace) {
    stack[stack.length - 1] = next
    if (!memory) history.replaceState({ depth, ...next }, '', url)
    return show(next, options.motion ?? 'none')
  }
  depth++
  stack.push(next)
  if (!memory) history.pushState({ depth, ...next }, '', url)
  show(next, options.motion ?? 'push')
}

/** Возврат на вкладку восстанавливает её последний экран, повторное нажатие ведёт в начало. */
export function openTab(root: string) {
  if (current.tab === root) return navigate(root, { motion: 'pop' })
  tabs.set(current.tab, current)
  const next = tabs.get(root) ?? { url: root, key: `tab${root}`, tab: root }
  depth++
  stack.push(next)
  if (!memory) history.pushState({ depth, ...next }, '', next.url)
  show(next, 'tab')
}

export function back(fallback = '/') {
  if (stack.length > 1 || depth > 0) {
    if (!memory) return history.back()
    stack.pop()
    return show(stack[stack.length - 1], 'pop')
  }
  navigate(fallback, { replace: true, motion: 'pop' })
}

addEventListener('popstate', (e) => {
  if (memory) return
  const state = e.state as ({ depth: number } & Entry) | null
  const to = state?.depth ?? 0
  const motion: Motion = (e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition ? 'none' : to < depth ? 'pop' : 'push'
  if (to < depth) stack.length = Math.max(1, stack.length - (depth - to))
  depth = to
  show({ url: here(), key: state?.key ?? '0', tab: state?.tab ?? tabOf(here(), '/'), hero: state?.hero }, motion)
})

export const useLoc = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => snapshot)

/** Меняет параметры текущего экрана без новой записи в истории. */
export function setQuery(patch: Record<string, string | null>) {
  const { path, query } = snapshot
  const next = new URLSearchParams(query)
  for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k)
  const s = next.toString()
  navigate(s ? `${path}?${s}` : path, { replace: true })
}

/** Внешняя ссылка из обработчика нажатия. */
export const openLink = (url: string) => Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener noreferrer' }).click()
