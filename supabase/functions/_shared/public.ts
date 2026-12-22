/**
 * Girişsiz marşrutlar (`public/*`, ADR 0011): girişsiz səviyyə testinin diaqnostika hovuzu və səsli dərs biletinin
 * istifadəsi (`public/lesson/redeem`; onu saytın Worker-i çağırır, aşağıdakı IP limiti ona aid deyil: lessons.ts).
 * index.ts bunları istifadəçi yoxlamasından ƏVVƏL ayırır; Authorization-dakı anon JWT heç vaxt istifadəçi sayılmır.
 *
 * Diaqnostikanın limiti: mənbə üzrə dəqiqədə 10, gündə 100 (hər iki marşrut birlikdə). Mənbə = IPv4 ünvanı və ya IPv6-nın /64 şəbəkəsi
 * (bir abunəçiyə adətən bütöv /64 verilir; ünvan-ünvan saysaq, limit sonsuz yan keçilərdi).
 * Xam IP saxlanmır və jurnala yazılmır: açar = HMAC-SHA256(RATE_LIMIT_SALT, "YYYY-MM-DD|mənbə"). Sirr sabitdir,
 * mesajdakı tarix dəyişir: açar hər UTC günü dəyişir və günlər arasında eyni mənbə əlaqələndirilmir.
 * Sui-istifadədə fail-closed (429); limit funksiyasının özü xəta verərsə fail-open + jurnal.
 */
import { ApiError, unwrap } from './errors.ts'
import type { Db } from './handlers.ts'
import { redeem, type MissWindow } from './lessons.ts'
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
  /** TRUSTED_PROXY_HOPS: x-forwarded-for-un sağdan neçənci elementi (0 = x-forwarded-for işlədilmir; defolt). */
  hops?: number
  log: (msg: string, data: Record<string, unknown>) => void
  now?: Date
  /** "İzolyatda gündə bir dəfə" jurnal qeydləri üçün yaddaş (testlərdə hər dəfə yeni). */
  once?: Set<string>
  /** Uğursuz bilet cəhdlərinin dəqiqə pəncərəsi (testlərdə hər dəfə yeni). */
  lessonMisses?: MissWindow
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

/** IPv4 xüsusi diapazonlar (qlobal deyil): [şəbəkə, prefiks uzunluğu]. */
const V4_SPECIAL: [number, number][] = [
  [0x00000000, 8], // 0.0.0.0/8 "bu şəbəkə"
  [0x0a000000, 8], // 10/8 (RFC 1918)
  [0x64400000, 10], // 100.64/10 (CGNAT, RFC 6598)
  [0x7f000000, 8], // 127/8 loopback
  [0xa9fe0000, 16], // 169.254/16 link-local
  [0xac100000, 12], // 172.16/12 (RFC 1918)
  [0xc0000000, 24], // 192.0.0/24 IETF
  [0xc0000200, 24], // 192.0.2/24 sənədləşdirmə
  [0xc0a80000, 16], // 192.168/16 (RFC 1918)
  [0xc6120000, 15], // 198.18/15 benchmark
  [0xc6336400, 24], // 198.51.100/24 sənədləşdirmə
  [0xcb007100, 24], // 203.0.113/24 sənədləşdirmə
  [0xe0000000, 4], // 224/4 multicast
  [0xf0000000, 4], // 240/4 reserved + 255.255.255.255
]

/**
 * Yalnız qlobal (internetdə marşrutlanan) ünvan limit mənbəyi ola bilər. Xüsusi ünvan (RFC 1918, loopback, link-local,
 * CGNAT, unique-local və s.) başlıqda görünürsə, o, klient deyil, infrastrukturdur (proksi, şlüz): onu qəbul etsək
 * bütün qonaqlar səssizcə bir açara düşərdi. IPv6: yalnız 2000::/3 (qlobal unicast), sənədləşdirmə 2001:db8::/32 xaric.
 */
export function isGlobal(p: { v: 4 | 6; addr: string }): boolean {
  if (p.v === 4) {
    const n = p.addr.split('.').reduce((a, o) => a * 256 + Number(o), 0)
    return !V4_SPECIAL.some(([net, len]) => Math.floor(n / 2 ** (32 - len)) === Math.floor(net / 2 ** (32 - len)))
  }
  const first = parseInt(p.addr.slice(0, 4), 16)
  return first >= 0x2000 && first <= 0x3fff && !p.addr.startsWith('2001:0db8:')
}

export interface IpConfig {
  /** CLIENT_IP_HEADER: verilibsə yalnız bu başlıq (siyahıdırsa sağdan `hops`-cu element, defolt 1). */
  header?: string
  /** TRUSTED_PROXY_HOPS: > 0 olarsa YALNIZ x-forwarded-for-un sağdan neçənci elementi. 0/undefined: x-forwarded-for oxunmur. */
  hops?: number
}

/**
 * Müştəri IP-si: konfiqurasiya ilə seçilən TƏK mənbədən. Mənbələr arasında ardıcıllıq (kaskad) YOXDUR, çünki
 * platformanın silmədiyi hər başlığı klient özü yaza bilər: kaskadda klient saxta başlıq göndərib limit açarını seçərdi.
 * Rejimlər (biri, qalanlar oxunmur):
 * 1. `CLIENT_IP_HEADER` verilib → yalnız o başlıq (siyahıdırsa sağdan `hops`-cu element, defolt 1).
 * 2. Əks halda `TRUSTED_PROXY_HOPS` > 0 → yalnız x-forwarded-for-un sağdan N-ci elementi. cf-connecting-ip TAMAMİLƏ
 *    nəzərə alınmır (operator hops-u məhz platforma cf-connecting-ip qoymadığı üçün seçir; onda o başlığı klient yazır).
 * 3. Defolt → yalnız cf-connecting-ip (tək dəyər; siyahı qəbul olunmur). x-forwarded-for oxunmur.
 * Seçilmiş başlıq yoxdursa və ya dəyəri zədəli, siyahı (cf) və ya qlobal olmayan ünvandırsa → IP yoxdur (handlePublic: 503).
 * x-forwarded-for-un SOLDAKI elementləri klientindir (proksilər sağa əlavə edir): yalnız sağdan sayılır.
 * Supabase Edge-də hansı başlığın gəldiyi rəsmi sənəddə yoxdur (YOXLANMAYIB, docs/DEPLOYMENT.md yoxlama siyahısı).
 */
export function clientIp(h: Headers, cfg: IpConfig = {}): { ip: string | null; source: string } {
  const pick = (name: string, hops: number): string | null => {
    const v = h.get(name)
    if (v === null) return null
    const parts = v.split(',')
    if (parts.length < hops) return null
    const p = parseIp(parts[parts.length - hops]!)
    return p && isGlobal(p) ? p.addr : null
  }
  const hops = cfg.hops && cfg.hops > 0 ? Math.trunc(cfg.hops) : 0
  if (cfg.header) {
    const name = cfg.header.toLowerCase()
    return { ip: pick(name, hops || 1), source: name }
  }
  if (hops > 0) return { ip: pick('x-forwarded-for', hops), source: `x-forwarded-for#${hops}` }
  const cf = h.get('cf-connecting-ip')
  return { ip: cf === null || cf.includes(',') ? null : pick('cf-connecting-ip', 1), source: 'cf-connecting-ip' }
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

/** Modul səviyyəsində (izolyat ömrü boyu) "gündə bir dəfə" yaddaşı; testlər deps.once ilə öz yaddaşını verir. */
const isolateOnce = new Set<string>()
const isolateMisses: MissWindow = { min: 0, n: 0 }

/** Eyni hadisəni izolyatda UTC günü ərzində bir dəfə jurnala yazır (jurnal selinin qarşısı). */
function logOnce(d: PublicDeps, event: string, data: Record<string, unknown>): void {
  const seen = d.once ?? isolateOnce
  const k = `${event}|${(d.now ?? new Date()).toISOString().slice(0, 10)}`
  if (seen.has(k)) return
  seen.add(k)
  d.log(event, data)
}

async function take(d: PublicDeps, key: string): Promise<void> {
  let r: { ok?: unknown; error?: unknown; reason?: unknown } | null
  try {
    r = await d.db.rpc<{ ok?: unknown; error?: unknown; reason?: unknown }>('public_rate_take', { p_key: key })
  } catch (e) {
    d.log('rate_limiter_error', { err: String(e).slice(0, 200) })
    return
  }
  if (r && r.ok === false) {
    // Gündəlik yeni mənbə həddi doldu: yeni qonaqlar bu gün testə girə bilmir. Klient müqaviləsi bu halı ayırmır,
    // ona görə klientə adi 429 rate_limited gedir; görünürlük jurnal (rate_capacity) və audit_events (DB) ilədir.
    if (r.reason === 'capacity') logOnce(d, 'rate_capacity', { hint: 'public_rate_take: gündəlik yeni mənbə həddi doldu (DEPLOYMENT.md, Dalğa 2)' })
    throw new ApiError('rate_limited', 429)
  }
  if (!r || r.ok !== true) d.log('rate_limiter_error', { err: String(r?.error ?? 'unexpected') })
}

/**
 * Girişsiz sorğunun tam emalı: marşrut → sirr → IP → limit → handler (səsli dərs bileti sirr və IP-dən əvvəl ayrılır).
 * IP tapılmırsa sorğu RƏDD edilir (503 ip_unavailable), hamı üçün ortaq açar YOXDUR: ortaq açarı bir klient tək başına
 * doldurub bütün qonaqları bloklaya bilərdi (hədd nə qədər böyük olsa da). IP-nin olmaması platforma konfiqurasiyası
 * problemidir, istifadəçinin yox; jurnaldakı `client_ip_missing` bunu dərhal göstərir, klient isə testi ötürür.
 */
export async function handlePublic(route: string, req: { headers: Headers; body: unknown }, d: PublicDeps): Promise<unknown> {
  if (route === 'public/lesson/redeem') {
    return redeem(d.db, obj(req.body), {
      now: d.now ?? new Date(), misses: d.lessonMisses ?? isolateMisses,
      onFlood: () => logOnce(d, 'lesson_redeem_flood', { hint: 'dəqiqəlik uğursuz bilet həddi doldu (lessons.ts MISS_LIMIT)' }),
    })
  }
  const h = Object.prototype.hasOwnProperty.call(handlers, route) ? handlers[route] : undefined
  if (!h) throw new ApiError('not_found', 404)
  if (!d.secret || d.secret.length < MIN_SALT) {
    logOnce(d, 'rate_limit_salt_missing', { hint: `RATE_LIMIT_SALT (>= ${MIN_SALT} simvol) təyin edilməyib; girişsiz marşrutlar bağlıdır` })
    throw new ApiError('diagnostic_not_configured', 503)
  }
  const { ip, source } = clientIp(req.headers, { header: d.ipHeader, hops: d.hops })
  if (!ip) {
    // Funksiya "səssizcə heç vaxt işləmir" vəziyyətinə düşməsin: gündə bir dəfə, hansı mənbəyə baxıldığı ilə.
    logOnce(d, 'client_ip_missing', { source, hint: 'CLIENT_IP_HEADER / TRUSTED_PROXY_HOPS (DEPLOYMENT.md, Dalğa 2)' })
    throw new ApiError('ip_unavailable', 503)
  }
  if (source.startsWith('x-forwarded-for#')) logOnce(d, 'client_ip_source', { source })
  await take(d, await ipKey(rateBucket(ip), d.secret, d.now ?? new Date()))
  return h(d.db, obj(req.body))
}
