/**
 * Girişsiz marşrutlar (`public/*`, ADR 0011): girişsiz səviyyə testinin diaqnostika hovuzu.
 * index.ts bunları istifadəçi yoxlamasından ƏVVƏL ayırır; Authorization-dakı anon JWT heç vaxt istifadəçi sayılmır.
 *
 * Limit: mənbə üzrə dəqiqədə 10, gündə 100 (hər iki marşrut birlikdə). Mənbə = IPv4 ünvanı və ya IPv6-nın /64 şəbəkəsi
 * (bir abunəçiyə adətən bütöv /64 verilir; ünvan-ünvan saysaq, limit sonsuz yan keçilərdi).
 * Xam IP saxlanmır və jurnala yazılmır: açar = HMAC-SHA256(RATE_LIMIT_SALT, "YYYY-MM-DD|mənbə"). Sirr sabitdir,
 * mesajdakı tarix dəyişir: açar hər UTC günü dəyişir və günlər arasında eyni mənbə əlaqələndirilmir.
 * Sui-istifadədə fail-closed (429); limit funksiyasının özü xəta verərsə fail-open + jurnal.
 */
import { ApiError, unwrap } from './errors.ts'
import type { Db } from './handlers.ts'
import { int, obj, uuid } from './validate.ts'

export const MAX_BODY_PUBLIC = 4 * 1024
/** RATE_LIMIT_SALT üçün minimum uzunluq (məs. `openssl rand -hex 32` = 64 simvol). */
export const MIN_SALT = 32

export interface PublicDeps {
  db: Db
  /** RATE_LIMIT_SALT. Yoxdursa marşrutlar 503 verir (service_role açarına keçid YOXDUR). */
  secret: string | undefined
  /** CLIENT_IP_HEADER (istəyə bağlı): verilibsə IP yalnız bu başlıqdan oxunur. */
  ipHeader?: string
  log: (msg: string, data: Record<string, unknown>) => void
  now?: Date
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

// ---- IP ünvanı ----

function v4(s: string): string | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s)
  if (!m) return null
  const o = m.slice(1).map(Number)
  return o.every((x) => x <= 255) ? o.join('.') : null
}

/** IPv6 → 8 hextet (4 rəqəmli, kiçik hərf). Sonda nöqtəli IPv4 ola bilər. Zona (%eth0) qəbul olunmur. */
function v6(s: string): string[] | null {
  if (!/^[0-9a-fA-F:.]+$/.test(s) || s.split('::').length > 2) return null
  let tail: string[] = []
  if (s.includes('.')) {
    const i = s.lastIndexOf(':')
    const ip4 = v4(s.slice(i + 1))
    if (!ip4) return null
    const [a, b, c, d] = ip4.split('.').map(Number) as [number, number, number, number]
    tail = [((a << 8) | b).toString(16), ((c << 8) | d).toString(16)]
    // "::ffff:" → "::ffff", "::" olduğu kimi qalır.
    s = s.slice(0, i + 1)
    if (!s.endsWith('::')) s = s.slice(0, -1)
  }
  const [head, rest] = s.includes('::') ? s.split('::') as [string, string] : [s, null]
  const part = (x: string) => (x === '' ? [] : x.split(':'))
  const h = part(head)
  const r = rest === null ? [] : part(rest)
  const groups = [...h, ...r]
  if (!groups.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return null
  const total = groups.length + tail.length
  if (rest === null ? total !== 8 : total > 7) return null
  const fill = rest === null ? [] : Array(8 - total).fill('0')
  return [...h, ...fill, ...r, ...tail].map((g) => g.toLowerCase().padStart(4, '0'))
}

/** Başlıq dəyərindən IP: `a.b.c.d`, `a.b.c.d:port`, IPv6, `[IPv6]`, `[IPv6]:port`. IPv4-mapped IPv6 → IPv4. */
export function parseIp(raw: string): { v: 4 | 6; addr: string } | null {
  let s = raw.trim()
  const br = /^\[([^\]]+)\](?::\d{1,5})?$/.exec(s)
  if (br) s = br[1]!
  else if (s.startsWith('[')) return null
  else if (/^[\d.]+:\d{1,5}$/.test(s)) s = s.slice(0, s.lastIndexOf(':'))
  if (!s.includes(':')) {
    const a = v4(s)
    return a ? { v: 4, addr: a } : null
  }
  const g = v6(s)
  if (!g) return null
  if (g.slice(0, 5).every((x) => x === '0000') && g[5] === 'ffff') {
    const n = (x: string) => parseInt(x, 16)
    return { v: 4, addr: [n(g[6]!) >> 8, n(g[6]!) & 255, n(g[7]!) >> 8, n(g[7]!) & 255].join('.') }
  }
  return { v: 6, addr: g.join(':') }
}

/**
 * Müştəri IP-si yalnız platformanın qoyduğu başlıqdan. x-forwarded-for-un BİRİNCİ elementi heç vaxt oxunmur: onu klient
 * yazır, proksilər isə sona əlavə edir. Sıra: `CLIENT_IP_HEADER` (verilibsə yalnız o, siyahıdırsa sonuncu element) →
 * `cf-connecting-ip` → x-forwarded-for-un SONUNCU elementi. Supabase Edge-də hansının gəldiyi rəsmi sənəddə yoxdur
 * (YOXLANMAYIB, docs/DEPLOYMENT.md: deploydan əvvəlki yoxlama siyahısı). Kanonik ünvan və ya null.
 */
export function clientIp(h: Headers, only?: string): string | null {
  const last = (name: string) => {
    const v = h.get(name)
    if (!v) return null
    return parseIp(v.split(',').at(-1) ?? '')?.addr ?? null
  }
  if (only) return last(only.toLowerCase())
  const cf = h.get('cf-connecting-ip')
  const fromCf = cf ? parseIp(cf)?.addr ?? null : null
  return fromCf ?? last('x-forwarded-for')
}

/** Limit mənbəyi: IPv4 olduğu kimi, IPv6 /64 şəbəkəsi (kanonik ünvanın ilk 4 hextet-i). */
export function rateBucket(ip: string): string {
  if (!ip.includes(':')) return `v4:${ip}`
  return `v6:${ip.split(':').slice(0, 4).join(':')}::/64`
}

/** HMAC-SHA256(secret, "YYYY-MM-DD|mənbə") hex. */
export async function ipKey(bucket: string, secret: string, now: Date): Promise<string> {
  const enc = new TextEncoder()
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(`${now.toISOString().slice(0, 10)}|${bucket}`)))
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function take(d: PublicDeps, key: string): Promise<void> {
  let r: { ok?: unknown; error?: unknown } | null
  try {
    r = await d.db.rpc<{ ok?: unknown; error?: unknown }>('public_rate_take', { p_key: key })
  } catch (e) {
    d.log('rate_limiter_error', { err: String(e).slice(0, 200) })
    return
  }
  if (r && r.ok === false) throw new ApiError('rate_limited', 429)
  if (!r || r.ok !== true) d.log('rate_limiter_error', { err: String(r?.error ?? 'unexpected') })
}

/**
 * Girişsiz sorğunun tam emalı: marşrut → sirr → IP → limit → handler.
 * IP tapılmırsa sorğu RƏDD edilir (503 ip_unavailable), hamı üçün ortaq açar YOXDUR: ortaq açarı bir klient tək başına
 * doldurub bütün qonaqları bloklaya bilərdi (hədd nə qədər böyük olsa da). IP-nin olmaması platforma konfiqurasiyası
 * problemidir, istifadəçinin yox; jurnaldakı `client_ip_missing` bunu dərhal göstərir, klient isə testi ötürür.
 */
export async function handlePublic(route: string, req: { headers: Headers; body: unknown }, d: PublicDeps): Promise<unknown> {
  const h = Object.prototype.hasOwnProperty.call(handlers, route) ? handlers[route] : undefined
  if (!h) throw new ApiError('not_found', 404)
  if (!d.secret || d.secret.length < MIN_SALT) {
    d.log('rate_limit_salt_missing', { hint: `RATE_LIMIT_SALT (>= ${MIN_SALT} simvol) təyin edilməyib; girişsiz marşrutlar bağlıdır` })
    throw new ApiError('diagnostic_not_configured', 503)
  }
  const ip = clientIp(req.headers, d.ipHeader)
  if (!ip) {
    d.log('client_ip_missing', { header: d.ipHeader ?? 'cf-connecting-ip | x-forwarded-for (son)' })
    throw new ApiError('ip_unavailable', 503)
  }
  await take(d, await ipKey(rateBucket(ip), d.secret, d.now ?? new Date()))
  return h(d.db, obj(req.body))
}
