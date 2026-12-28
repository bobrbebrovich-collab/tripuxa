import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import type { User } from './auth.ts'
import { config } from './config.ts'
import type { Db } from './db.ts'
import { AppError } from './errors.ts'
import type { Poi } from './providers/osm.ts'
import { autoPlan, candidates, estimate, paceCount, toItem, type Plan, type PlanDay, type PlanRequest } from './planner.ts'
import type { Cache } from './upstream.ts'

const client = config.anthropicKey ? new Anthropic({ apiKey: config.anthropicKey, timeout: 180_000, maxRetries: 1 }) : null
export const aiEnabled = !!client
/** Если классификатор безопасности модели отклонит запрос, API сам передаст его запасной модели. */
const FALLBACK: { betas: Anthropic.Beta.AnthropicBeta[]; fallbacks: 'default' } = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }

export async function reserveAi(db: Db, user: User): Promise<number> {
  const limit = user.email ? config.aiLimitUser : config.aiLimitGuest
  const [{ total }] = await db.query<{ total: number }>('SELECT coalesce(sum(count), 0)::int AS total FROM ai_usage WHERE day = current_date')
  if (total >= config.aiLimitTotal) throw new AppError('ai_limit')
  const rows = await db.query<{ count: number }>(
    `INSERT INTO ai_usage VALUES ($1, current_date, 1) ON CONFLICT (user_id, day) DO UPDATE SET count = ai_usage.count + 1 WHERE ai_usage.count < $2 RETURNING count`, [user.id, limit])
  if (!rows.length) throw new AppError('ai_limit')
  return limit - rows[0].count
}

const brief = (p: Poi) => ({ id: p.id, name: p.name, type: p.sort || p.kind, km_from_center: p.km, lat: +p.lat.toFixed(3), lon: +p.lon.toFixed(3), hours: p.hours, cuisine: p.cuisine?.join(', '), rating: p.rating })

// ── Маршрут по дням ──────────────────────────────────────────────────────────
const planSchema = z.object({
  summary: z.string().describe('One or two plain sentences: the logic of this route.'),
  days: z.array(z.object({
    title: z.string().describe('Short name of the day, 2-5 words, no day number.'),
    items: z.array(z.object({ id: z.string().describe('id from the provided list'), time: z.string().describe('HH:MM'), note: z.string().describe('One practical sentence, or an empty string.') })),
  })),
})

export async function makePlan(cache: Cache, r: PlanRequest, useAi: boolean): Promise<Plan> {
  const [pool, cost] = await Promise.all([candidates(cache, r.place, r.lang, r.interests), estimate(cache, r)])
  if (!pool.sights.length) throw new AppError('not_found')
  if (useAi && client) {
    try {
      const { days, summary } = await aiDays(pool, r)
      return { engine: 'ai', days, summary, estimate: cost }
    } catch (e) {
      console.error('ai plan', e instanceof Error ? e.message : e)
    }
  }
  return { engine: 'auto', days: autoPlan(pool, r), summary: '', estimate: cost }
}

async function aiDays(pool: { sights: Poi[]; food: Poi[] }, r: PlanRequest): Promise<{ days: PlanDay[]; summary: string }> {
  const list = [...pool.sights.slice(0, 70), ...pool.food.slice(0, 40)]
  const byId = new Map(list.map((p) => [p.id, p]))
  const message = await client!.beta.messages.parse({
    model: config.aiModel, max_tokens: 16_000, ...FALLBACK,
    output_config: { effort: 'medium', format: betaZodOutputFormat(planSchema) },
    system: `You plan trips for Tripuxa. Build a day-by-day route using only places from the provided list, referring to them by id. Group places that are close together into the same day, order them to avoid backtracking, respect opening hours when given, and include one or two meals a day when restaurants are available. Never invent places, prices or facts. Write titles, notes and the summary in ${r.lang === 'ru' ? 'Russian' : 'English'}.`,
    messages: [{
      role: 'user',
      content: JSON.stringify({
        destination: r.place.name.en, country: r.place.cc, days: r.days, sights_per_day: paceCount(r.pace), travelers: r.travelers, interests: r.interests,
        style: ['budget', 'comfortable', 'premium'][r.level], traveller_wishes: r.wishes || undefined, places: list.map(brief),
      }),
    }],
  })
  if (message.stop_reason !== 'end_turn' || !message.parsed_output) throw new Error(`нет ответа: ${message.stop_reason}`)
  const used = new Set<string>()
  const days = Array.from({ length: r.days }, (_, day): PlanDay => {
    const d = message.parsed_output!.days[day]
    const items = (d?.items ?? []).flatMap((i) => {
      const p = byId.get(i.id)
      if (!p || used.has(i.id)) return []
      used.add(i.id)
      return [toItem(p, day, /^([01]\d|2[0-3]):[0-5]\d$/.test(i.time) ? i.time : '', i.note.slice(0, 500))]
    })
    return { title: d?.title.slice(0, 80) ?? '', items }
  })
  if (!days.some((d) => d.items.length)) throw new Error('пустой маршрут')
  return { days, summary: message.parsed_output.summary.slice(0, 600) }
}
