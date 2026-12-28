import type { QueryClient } from '@tanstack/react-query'

/** Поездки, профиль, избранное и кошелёк остаются на устройстве, поэтому маршрут открывается и без сети. */
const KEY = 'tripuxa.offline'
const KEEP = /^\/(trips(\/[\w-]+)?|me|favorites|wallet|rates|config|destinations)$/

export function keepOffline(client: QueryClient) {
  try {
    for (const [key, data, at] of JSON.parse(localStorage.getItem(KEY) ?? '[]')) client.setQueryData(key, data, { updatedAt: at })
    // Копия нужна, чтобы экран открылся сразу и без сети. Свежие данные всё равно запрашиваются.
    void client.invalidateQueries({ refetchType: 'none' })
  } catch { /* хранилище недоступно */ }
  let timer = 0
  const write = () => {
    clearTimeout(timer)
    const rows = client.getQueryCache().getAll().filter((q) => q.state.data !== undefined && KEEP.test(String(q.queryKey[0]))).map((q) => [q.queryKey, q.state.data, q.state.dataUpdatedAt])
    try { localStorage.setItem(KEY, JSON.stringify(rows)) } catch { /* нет места */ }
  }
  addEventListener('pagehide', write)
  client.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' && e.type !== 'removed') return
    clearTimeout(timer)
    timer = window.setTimeout(write, 400)
  })
  if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}
