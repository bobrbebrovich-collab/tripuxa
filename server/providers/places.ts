import type { Lang, Place } from '../geo.ts'
import { destinationOf } from '../geo.ts'
import type { Cache } from '../upstream.ts'
import { distanceKm } from '../geo.ts'
import { searchFoursquare } from './misc.ts'
import { searchOsm, type PlaceKind, type Poi } from './osm.ts'

export type PlacesResult = { items: Poi[]; at: string; source: 'osm' | 'foursquare' | 'tripuxa' }

const curatedPois = (place: Place, lang: Lang, kinds: string[]): Poi[] =>
  (destinationOf(place.id)?.highlights ?? []).filter((h) => kinds.includes(h.kind)).map((h, i) => ({
    id: `tx:${place.id}:${h.name.en}`, name: h.name[lang], nameLocal: lang === 'ru' ? h.name.en : undefined, kind: h.kind === 'nature' ? 'nature' : h.kind === 'food' ? 'food' : 'sights', sort: '',
    lat: h.lat, lon: h.lon, km: +distanceKm(place, h).toFixed(2), address: '', amenities: [], fame: 500 - i,
  }))

/** Места рядом с точкой. Если открытые данные недоступны, для направлений из подборки остаётся редакционный список. */
export async function searchPois(cache: Cache, kind: PlaceKind, place: Place, lang: Lang, at?: { lat: number; lon: number }): Promise<PlacesResult> {
  const point = at ?? place
  const fsq = await searchFoursquare(cache, kind, point, lang).catch(() => null)
  if (fsq?.items.length) return { ...fsq, source: 'foursquare' }
  try {
    return { ...(await searchOsm(cache, kind, point, lang)), source: 'osm' }
  } catch (e) {
    const own = kind === 'sights' ? curatedPois(place, lang, ['sight', 'nature', 'food']) : kind === 'nature' ? curatedPois(place, lang, ['nature']) : []
    if (!own.length) throw e
    return { items: own, at: new Date().toISOString(), source: 'tripuxa' }
  }
}
