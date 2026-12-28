import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { curated, distanceKm } from '../../server/geo.ts'

type Item = { id: string; name: string; lat: number; lon: number; km: number; website?: string; photo?: string }
test('готовая база мест есть у каждого направления и похожа на правду', () => {
  for (const { place } of curated) {
    const file = new URL(`../../server/data/places/${place.slug}.json`, import.meta.url)
    expect(existsSync(file), place.slug).toBe(true)
    const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Item[]>
    const see = [...data.sights, ...data.nature]
    expect(see.length, `${place.slug}: что посмотреть`).toBeGreaterThanOrEqual(8)
    // В горных деревнях ресторанов единицы, это правда о месте, а не ошибка выгрузки.
    expect(data.food.length, `${place.slug}: рестораны`).toBeGreaterThanOrEqual(['braies', 'melchsee-frutt'].includes(place.slug ?? '') ? 1 : 5)
    expect(data.hotels.length, `${place.slug}: отели`).toBeGreaterThanOrEqual(5)
    for (const list of Object.values(data)) if (Array.isArray(list)) for (const p of list) {
      expect(p.name.length).toBeGreaterThan(0)
      // Отобранные вручную места могут быть дальше: Улувату в 40 км от Убуда.
      expect(distanceKm(place, p), `${place.slug}: ${p.name}`).toBeLessThan(p.id.startsWith('tx:') ? 45 : 30)
      if (p.website) expect(p.website).toMatch(/^https?:\/\//)
      if (p.photo) expect(p.photo).toMatch(/^https:\/\/commons\.wikimedia\.org\//)
    }
  }
})
