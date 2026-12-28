import { getPrefs } from './prefs.ts'

const headers = () => ({ 'x-lang': getPrefs().lang, 'x-currency': getPrefs().currency })

export async function send(method: string, path: string, body?: unknown): Promise<{ status: number; data: unknown }> {
  const res = await fetch(`/api${path}`, { method, headers: { ...headers(), ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: res.status, data: res.status === 204 ? null : await res.json().catch(() => null) }
}
