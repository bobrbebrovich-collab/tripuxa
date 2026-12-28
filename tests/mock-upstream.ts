import { createServer, type IncomingMessage, type Server } from 'node:http'

/** Имитация внешних сервисов для тестов. Хост исходного запроса приходит первой частью пути. */
export type Mock = { server: Server; url: string; calls: string[]; down: Set<string>; mails: { to: string[]; text: string }[]; ai: Record<string, unknown>[]; close: () => Promise<void> }

const body = async (req: IncomingMessage) => { let s = ''; for await (const c of req) s += c; return s }
const near = (lat: number, lon: number, i: number) => ({ lat: lat + Math.sin(i * 1.7) * 0.012, lon: lon + Math.cos(i * 2.3) * 0.016 })

function overpass(query: string) {
  const [, lat, lon] = /around:\d+,([-\d.]+),([-\d.]+)/.exec(query) ?? ['', '41.9', '12.5']
  const make = (n: number, from: number, tags: (i: number) => Record<string, string>) => Array.from({ length: n }, (_, i) => ({ type: 'node', id: from + i, ...near(+lat, +lon, from + i), tags: tags(i) }))
  if (query.includes('type=route')) return [{ type: 'relation', id: 1, tags: { route: 'subway', ref: 'M1', name: 'Line 1', colour: '#cc0000' } }, { type: 'relation', id: 2, tags: { route: 'tram', ref: '8', name: 'Tram 8', colour: 'url(x)' } }]
  if (query.includes('car_rental')) return make(3, 900, (i) => ({ name: `Test Rental ${i + 1}`, amenity: 'car_rental' }))
  if (query.includes('railway=station')) return make(2, 950, (i) => ({ name: `Test Station ${i + 1}`, railway: 'station' }))
  if (query.includes('amenity=restaurant')) return make(12, 300, (i) => ({ name: `Test Restaurant ${i + 1}`, amenity: 'restaurant', cuisine: 'italian;pizza', opening_hours: 'Mo-Su 12:00-23:00', website: i === 0 ? 'javascript:alert(1)' : 'https://example.com/menu' }))
  if (query.includes('amenity=cafe')) return make(4, 400, (i) => ({ name: `Test Cafe ${i + 1}`, amenity: 'cafe' }))
  if (query.includes('tourism~"^(hotel')) return make(5, 500, (i) => ({ name: `Test OSM Hotel ${i + 1}`, tourism: 'hotel', stars: '4' }))
  if (query.includes('natural')) return make(4, 600, (i) => ({ name: `Test Park ${i + 1}`, leisure: 'park', wikidata: `Q6${i}` }))
  if (query.includes('tourism')) return make(24, 100, (i) => ({ name: `Test Sight ${i + 1}`, 'name:ru': i === 0 ? '<img src=x onerror=alert(1)>' : `Место ${i + 1}`, tourism: i % 3 ? 'attraction' : 'museum', wikidata: `Q${1000 + i}` }))
  return []
}

function tickets(q: URLSearchParams) {
  const depart = q.get('departure_at')!, ret = q.get('return_at')
  if (q.get('destination') === 'NYC' && depart.length === 10) return []
  const d = depart.length === 10 ? depart : `${depart}-15`, r = ret && (ret.length === 10 ? ret : `${ret}-22`)
  return [[21000, 'TK', 0, '09:20', 240], [18500, 'PC', 1, '17:05', 420]].map(([price, airline, transfers, time, min]) => ({
    origin: q.get('origin'), destination: q.get('destination'), origin_airport: q.get('origin'), destination_airport: q.get('destination'), price, airline, flight_number: '100',
    departure_at: `${d}T${time}:00+03:00`, ...(r ? { return_at: `${r}T12:00:00+03:00`, return_transfers: transfers, duration_back: min } : {}), transfers, duration_to: min, link: '/search/TEST1?t=x',
  })).filter((t) => q.get('direct') !== 'true' || !t.transfers)
}

function weather() {
  const start = new Date(); start.setUTCHours(0, 0, 0, 0)
  return { properties: { timeseries: Array.from({ length: 36 }, (_, i) => ({ time: new Date(+start + i * 6 * 3600e3).toISOString(), data: { instant: { details: { air_temperature: 10 + (i % 4) * 3 } }, next_6_hours: { summary: { symbol_code: 'clearsky_day' }, details: { precipitation_amount: 0 } } } })) } }
}

const usage = { input_tokens: 10, output_tokens: 10 }
function claude(req: { messages: { role: string; content: unknown }[]; model: string }): unknown {
  const message = (content: unknown[], stop_reason: string) => ({ id: 'msg_test', type: 'message', role: 'assistant', model: req.model, content, stop_reason, stop_sequence: null, usage })
  const input = JSON.parse(String(req.messages[0].content)) as { days: number; places: { id: string }[] }
  const days = Array.from({ length: input.days }, (_, d) => ({ title: `Тестовый день ${d + 1}`, items: [{ id: input.places[d * 2]?.id ?? 'x', time: '10:00', note: 'Проверка' }, { id: 'invented', time: '12:00', note: '' }, { id: input.places[d * 2 + 1]?.id ?? 'x', time: '25:99', note: '' }] }))
  return message([{ type: 'text', text: JSON.stringify({ summary: 'Тестовый маршрут', days }) }], 'end_turn')
}

export async function startMock(port = 0): Promise<Mock> {
  const m = { calls: [] as string[], down: new Set<string>(), mails: [] as Mock['mails'], ai: [] as Mock['ai'] } as Mock
  m.server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://mock'), [, host, ...rest] = url.pathname.split('/'), path = `/${rest.join('/')}`, q = url.searchParams, data = await body(req)
    m.calls.push(`${host}${path}`)
    const json = (v: unknown, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)) }
    if (host === '_control') {
      if (path === '/down') m.down = new Set(q.get('hosts')?.split(',').filter(Boolean))
      return json({ calls: m.calls, mails: m.mails, ai: m.ai.length })
    }
    if (host === 'tiles') { res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); return res.end(JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': path.includes('dark') ? '#1b252c' : '#e3ebef' } }] })) }
    if (m.down.has(host) || m.down.has('*')) return json({}, 503)
    if (host.startsWith('overpass')) return json({ elements: overpass(decodeURIComponent(data.replace(/^data=/, ''))) })
    if (host === 'www.wikidata.org') return json({ entities: Object.fromEntries((q.get('ids') ?? '').split('|').map((id) => [id, { sitelinks: { ruwiki: { title: 'Тест' }, enwiki: { title: 'Test' } }, claims: {} }])) })
    if (host.endsWith('wikipedia.org')) return json({ type: 'standard', title: 'Тест', extract: 'Описание из теста.', content_urls: { desktop: { page: 'https://ru.wikipedia.org/wiki/Test' } } })
    if (host === 'api.met.no') return json(weather())
    if (host === 'open.er-api.com') return json({ rates: { USD: 1, RUB: 90, EUR: 0.9 } })
    if (host === 'routing.openstreetmap.de') return json({ code: 'Ok', routes: [{ distance: 4200, duration: path.includes('car') ? 600 : 3000, geometry: { coordinates: [[12.49, 41.89], [12.5, 41.9]] } }] })
    if (host === 'api.travelpayouts.com') {
      if (path.endsWith('airlines.json')) return json([{ code: 'TK', name: 'Тестовые авиалинии', name_translations: { en: 'Test Airlines' } }])
      if (path === '/v1/city-directions') return json({ success: true, data: { IST: { price: 9000, departure_at: '2027-03-01T10:00:00Z', transfers: 0 } } })
      return json({ success: true, data: tickets(q) })
    }
    if (host === 'api.liteapi.travel') {
      if (path.endsWith('/facilities')) return json({ data: [{ facility_id: 1, facility: 'Free WiFi' }, { facility_id: 2, facility: 'Outdoor pool' }] })
      if (path.endsWith('/data/hotels')) return json({ data: Array.from({ length: 6 }, (_, i) => ({ id: `h${i}`, name: `Test Hotel ${i + 1}`, ...(({ lat, lon }) => ({ latitude: lat, longitude: lon }))(near(+q.get('latitude')!, +q.get('longitude')!, i)), stars: 3 + (i % 3), rating: 7 + i / 3, reviewCount: 100 + i, facilityIds: i % 2 ? [1] : [1, 2] })) })
      if (path.endsWith('/hotels/rates')) return json({ data: (JSON.parse(data).hotelIds as string[]).slice(0, 5).map((id, i) => ({ hotelId: id, roomTypes: [{ offerRetailRate: { amount: 30000 + i * 7000 } }, { offerRetailRate: { amount: 90000 } }] })) })
      return json({ data: { hotelDescription: '<p>Описание <b>отеля</b></p><script>x</script>', hotelImages: [], hotelFacilities: ['WiFi'] } })
    }
    if (host === 'app.ticketmaster.com') return json({ _embedded: { events: [{ id: 'e1', name: 'Test Concert', url: 'https://example.com/e1', dates: { start: { localDate: q.get('startDateTime')!.slice(0, 10), localTime: '20:00:00' } }, _embedded: { venues: [{ name: 'Test Hall', location: { latitude: '41.9', longitude: '12.5' } }] } }] } })
    if (host === 'api.resend.com') { m.mails.push(JSON.parse(data)); return json({ id: 'x' }) }
    if (host === 'claude') {
      const input = JSON.parse(data); m.ai.push(input)
      return json(claude(input))
    }
    return json({}, 404)
  })
  await new Promise<void>((ok) => m.server.listen(port, '127.0.0.1', ok))
  m.url = `http://127.0.0.1:${(m.server.address() as { port: number }).port}`
  m.close = () => new Promise((ok) => { m.server.closeAllConnections(); m.server.close(() => ok()) })
  return m
}
