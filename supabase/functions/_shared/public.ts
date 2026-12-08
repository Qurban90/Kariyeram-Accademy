/**
 * Girişsiz marşrutlar (`public/*`, ADR 0011): girişsiz səviyyə testinin diaqnostika hovuzu.
 * index.ts bunları istifadəçi yoxlamasından ƏVVƏL ayırır; Authorization-dakı anon JWT heç vaxt istifadəçi sayılmır.
 *
 * Limit: IP üzrə dəqiqədə 10, gündə 100 (hər iki marşrut birlikdə). Xam IP saxlanmır və jurnala yazılmır:
 * açar = HMAC-SHA256(sirr, "YYYY-MM-DD|ip"), gündə dəyişir (günlər arasında eyni IP əlaqələndirilmir).
 * Sui-istifadədə fail-closed (429); limit funksiyasının özü xəta verərsə fail-open + jurnal.
 */
import { ApiError, unwrap } from './errors.ts'
import type { Db } from './handlers.ts'
import { int, obj, uuid } from './validate.ts'

export const MAX_BODY_PUBLIC = 4 * 1024

export interface PublicDeps {
  db: Db
  /** ipKey() nəticəsi (64 hex). */
  key: string
  log: (msg: string, data: Record<string, unknown>) => void
}

type Handler = (db: Db, body: Record<string, unknown>) => Promise<unknown>

const handlers: Record<string, Handler> = {
  'public/diagnostic': async (db) => unwrap(await db.rpc<Record<string, unknown>>('diagnostic_items', {})),
  'public/diagnostic/answer': async (db, b) => {
    const question = uuid(b, 'question')
    const chosen = b.chosen === null ? null : int(b, 'chosen', 0, 5)!
    return unwrap(await db.rpc<Record<string, unknown>>('diagnostic_check', { p_question: question, p_chosen: chosen }))
  },
}

export const isPublicRoute = (route: string) => route.startsWith('public/')

const IP = /^[0-9a-fA-F:.]{2,45}$/

/**
 * Müştəri IP-si. Supabase Edge üçün rəsmi sənəddə başlıq göstərilməyib (YOXLANMAYIB, bax docs/DEPLOYMENT.md):
 * sıra cf-connecting-ip → x-forwarded-for-un birinci elementi → x-real-ip. İstehsalda real başlıq yoxlanandan sonra
 * `CLIENT_IP_HEADER` mühit dəyişəni ilə tək başlığa bərkidilir (kod dəyişmədən).
 */
export function clientIp(h: Headers, only?: string): string | null {
  const pick = (name: string) => {
    const v = h.get(name)?.split(',')[0]?.trim()
    return v && IP.test(v) ? v : null
  }
  if (only) return pick(only.toLowerCase())
  return pick('cf-connecting-ip') ?? pick('x-forwarded-for') ?? pick('x-real-ip')
}

/** HMAC-SHA256(secret, "YYYY-MM-DD|ip") hex. IP bilinmirsə hamı üçün ümumi "unknown" açarı (fail-closed). */
export async function ipKey(ip: string | null, secret: string, now: Date): Promise<string> {
  const enc = new TextEncoder()
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(`${now.toISOString().slice(0, 10)}|${ip ?? 'unknown'}`)))
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function take(d: PublicDeps): Promise<void> {
  let r: { ok?: unknown; error?: unknown } | null
  try {
    r = await d.db.rpc<{ ok?: unknown; error?: unknown }>('public_rate_take', { p_key: d.key })
  } catch (e) {
    d.log('rate_limiter_error', { err: String(e).slice(0, 200) })
    return
  }
  if (r && r.ok === false) throw new ApiError('rate_limited', 429)
  if (!r || r.ok !== true) d.log('rate_limiter_error', { err: String(r?.error ?? 'unexpected') })
}

export async function dispatchPublic(route: string, d: PublicDeps, rawBody: unknown): Promise<unknown> {
  const h = Object.prototype.hasOwnProperty.call(handlers, route) ? handlers[route] : undefined
  if (!h) throw new ApiError('not_found', 404)
  await take(d)
  return h(d.db, obj(rawBody))
}
