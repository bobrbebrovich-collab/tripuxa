/** Замены серверных модулей для сборки ядра: настроек, базы и сети в приложении нет. Номер партнёра не секрет, он виден в каждой ссылке. */
export const config = { travelpayoutsMarker: '831882', bookingAid: '' }
export const distanceKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}
const none = (): never => { throw new Error('только на сервере') }
export { none as rates, none as searchPois, none as tierOf }
export const DAILY_USD = {}
