import { existsSync } from 'node:fs'

if (existsSync('.env')) process.loadEnvFile('.env')

const env = process.env
const str = (name: string, fallback = '') => env[name]?.trim() || fallback
const int = (name: string, fallback: number) => {
  const n = Number(env[name])
  return env[name] && Number.isFinite(n) ? n : fallback
}

export const config = {
  production: env.NODE_ENV === 'production',
  port: int('PORT', 3000),
  host: str('HOST', '0.0.0.0'),
  /** Публичный адрес сайта. Нужен для ссылок в письмах и для User-Agent открытых API. */
  publicUrl: str('PUBLIC_URL', 'http://localhost:3000').replace(/\/$/, ''),
  /** Открытые сервисы (Overpass, MET Norway, Википедия) просят представляться адресом сайта. */
  userAgent: str('UPSTREAM_USER_AGENT', `Tripuxa/1.0 (+${str('PUBLIC_URL', 'http://localhost:3000')})`),
  trustProxy: int('TRUST_PROXY', 0),
  /** Пусто — встроенный Postgres (PGlite) в папке .data. Для запуска нужен настоящий Postgres. */
  databaseUrl: str('DATABASE_URL'),
  dataDir: str('DATA_DIR', '.data'),
  databaseSsl: str('DATABASE_SSL') === '1',

  anthropicKey: str('ANTHROPIC_API_KEY'),
  aiModel: str('AI_MODEL', 'claude-opus-5-6'),
  aiLimitGuest: int('AI_LIMIT_GUEST', 5),
  aiLimitUser: int('AI_LIMIT_USER', 30),
  aiLimitTotal: int('AI_LIMIT_TOTAL', 100),

  /** demo: тестовый кошелёк с ненастоящими деньгами. soon: только список ожидания. На рабочем сервере по умолчанию soon. */
  cardMode: (str('CARD_MODE', env.NODE_ENV === 'production' ? 'soon' : 'demo') === 'demo' ? 'demo' : 'soon') as 'demo' | 'soon',

  travelpayoutsToken: str('TRAVELPAYOUTS_TOKEN'),
  travelpayoutsMarker: str('TRAVELPAYOUTS_MARKER'),
  liteapiKey: str('LITEAPI_KEY'),
  /** Адрес своей витрины бронирования LiteAPI (White Label), например https://hotels.example.com */
  liteapiSite: str('LITEAPI_WHITELABEL_URL').replace(/\/$/, ''),
  bookingAid: str('BOOKING_AID'),
  ticketmasterKey: str('TICKETMASTER_KEY'),
  foursquareKey: str('FOURSQUARE_KEY'),
  resendKey: str('RESEND_API_KEY'),
  mailFrom: str('MAIL_FROM', 'Tripuxa <no-reply@example.com>'),

  overpassUrls: str('OVERPASS_URLS', 'https://overpass-api.de/api/interpreter,https://overpass.private.coffee/api/interpreter').split(',').map((s) => s.trim()),
  routingUrl: str('ROUTING_URL', 'https://routing.openstreetmap.de').replace(/\/$/, ''),
  mapStyleLight: str('MAP_STYLE_LIGHT', 'https://tiles.openfreemap.org/styles/positron'),
  mapStyleDark: str('MAP_STYLE_DARK', 'https://tiles.openfreemap.org/styles/dark'),

  /** Только для тестов: все внешние запросы уходят на этот адрес, хост становится первой частью пути. */
  upstreamOverride: env.NODE_ENV === 'production' ? '' : str('UPSTREAM_OVERRIDE'),
}
