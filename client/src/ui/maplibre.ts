import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { AttributionControl, LngLatBounds, Map, Marker, setWorkerUrl, type GeoJSONSource, type StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Pin } from './map.tsx'

setWorkerUrl(workerUrl)
const LINE = { type: 'FeatureCollection' as const, features: [] }

export function create(el: HTMLElement, style: string | StyleSpecification, dark: boolean, ready: () => void): Map {
  const map = new Map({ container: el, style, center: [20, 30], zoom: 1.5, attributionControl: false, dragRotate: false, pitchWithRotate: false, fadeDuration: 150 })
  map.touchZoomRotate.disableRotation()
  map.addControl(new AttributionControl({ compact: true }))
  map.on('load', () => {
    map.addSource('route', { type: 'geojson', data: LINE })
    map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': dark ? '#43cdfb' : '#0077c2', 'line-width': 4, 'line-opacity': 0.8 } })
    ready()
  })
  return map
}

export function place(map: Map, pins: Pin[], line: [number, number][] | null, pick: (id: string) => void): Marker[] {
  map.getSource<GeoJSONSource>('route')?.setData(line ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } } : LINE)
  const bounds = new LngLatBounds()
  const marks = pins.map((p) => {
    const el = document.createElement('button')
    el.className = 'pin'
    el.type = 'button'
    el.textContent = p.label ?? ''
    el.setAttribute('aria-label', p.label ?? '')
    el.onclick = (e) => { e.stopPropagation(); pick(p.id) }
    bounds.extend([p.lon, p.lat])
    return new Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(map)
  })
  line?.forEach((c) => bounds.extend(c))
  if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 56, maxZoom: 14.5, duration: 0 })
  return marks
}
