// Оболочка приложения доступна без сети. Ответы /api здесь не хранятся: личные данные кеширует само приложение.
const SHELL = 'tripuxa-shell-1'

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(SHELL), page = await fetch('/', { cache: 'no-cache' })
  if (!page.ok) throw new Error('shell')
  const assets = [...new Set([...(await page.clone().text()).matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]))]
  await cache.put('/', page)
  await cache.addAll(assets)
  await self.skipWaiting()
})()))
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key !== SHELL) await caches.delete(key)
  await self.clients.claim()
})()))

/** Вышла новая версия — старые файлы сборки больше не нужны. */
async function refresh(page) {
  const cache = await caches.open(SHELL), old = await cache.match('/')
  if (old && (await old.text()) !== (await page.clone().text())) for (const r of await cache.keys()) if (new URL(r.url).pathname.startsWith('/assets/')) await cache.delete(r)
  await cache.put('/', page)
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(async (res) => {
      if (res.ok) await refresh(res.clone())
      return res
    }).catch(async () => (await caches.match('/')) ?? Response.error()))
    return
  }
  if (!/^\/(assets|img)\//.test(url.pathname) && !/^\/(theme\.js|icon-\d+\.png)$/.test(url.pathname)) return
  e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then(async (res) => {
    if (res.ok) await (await caches.open(SHELL)).put(e.request, res.clone())
    return res
  })))
})
