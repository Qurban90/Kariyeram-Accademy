/**
 * Cihaz diaqnostikası (yalnız native). Real telefonda çökməni görmək üçün jurnal (logcat) əlçatan deyil, ona görə tətbiq
 * hər mərhələdə serverə qısa iz buraxır və son izə görə harada dayandığı bilinir.
 *
 * İz necə gedir: `app_config` cədvəlinə adi oxuma sorğusu, mətn `message` süzgəcindədir (heç nə qaytarmır, heç nə yazmır);
 * sorğunun ünvanı Supabase-in giriş jurnalında qalır. Ayrıca server kodu və cədvəl lazım deyil.
 * Məxfilik: izdə yalnız mərhələnin adı, yığımın nömrəsi, təsadüfi işə salma nömrəsi və xətanın mətni olur.
 * İstifadəçi ID-si, e-poçt, kod və token göndərilmir; mətn yalnız hərf, rəqəm və bir neçə durğu işarəsinə qədər təmizlənir.
 */
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'
import { config, configError } from '../config'
import { reportCrash } from './crashReport'
import { trackError } from './metrics'
import { secureStorage } from './storage'

const on = Platform.OS !== 'web' && !configError
const build = (process.env.EXPO_PUBLIC_BUILD ?? 'dev').slice(0, 7)
const run = Math.random().toString(16).slice(2, 8)
let seq = 0

const clean = (s: unknown, max: number) => String(s ?? '').replace(/[^A-Za-z0-9 _.:/()=-]/g, '_').slice(0, max)

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Tətbiqin sabit marşrut seqmentləri (`apps/app/app/` ağacı; `[param]` seqmentləri burada yoxdur). Yeni ekran əlavə
 * olunanda `diag.test.ts` ağacı oxuyub bu siyahı ilə müqayisə edir.
 */
export const NAV_STATIC_SEGMENTS: ReadonlySet<string> = new Set([
  '(tabs)', 'index', 'exam', 'feed', 'me', 'pack', 'review', 'subjects',
  'account-delete', 'admin', 'board', 'diary', 'friends', 'find', 'requests', 'legal', 'lesson', 'library', 'live', 'new',
  'mistakes', 'mix', 'notifications', 'onboarding', 'profile', 'qr', 'scan', 'result', 'room', 'search', 'set-password', 'settings',
  'account', 'blocks', 'password', 'privacy', 'sign-in', 'teacher', 'test', 'u', 'welcome',
])

/**
 * `nav` izinin ünvanında şəxsi məlumatı gizlədir (D-208, saf). İcazə siyahısı üsulu: yalnız tətbiqin sabit marşrut
 * seqmenti (`NAV_STATIC_SEGMENTS`) olduğu kimi qalır. Qalan hər seqment: yalnız rəqəm → `:n`, UUID/uzun ID → `:id`,
 * başqa hər şey (qısa kod, e-poçt, JWT, faiz-kodlu mətn, ad) → `:p`. Sorğu sətri və `#` (həm də kodlu `%3F`/`%23`)
 * və sonrası atılır (yerində `:q`).
 */
export function maskNavPath(raw: unknown): string {
  const s = String(raw ?? '')
  const cut = s.search(/[?#]|%3f|%23/i)
  const path = cut >= 0 ? s.slice(0, cut) : s
  const masked = path.split('/').map((seg) => {
    if (seg === '' || NAV_STATIC_SEGMENTS.has(seg)) return seg
    if (/^\d+$/.test(seg)) return ':n'
    if (UUID_RE.test(seg) || (seg.length >= 16 && /^[A-Za-z0-9_-]+$/.test(seg) && /\d/.test(seg))) return ':id'
    return ':p'
  }).join('/')
  return cut >= 0 ? `${masked}:q` : masked
}

/**
 * Bir işə salmada iz həddi (D-208). Adi izlər (uğurlu mərhələlər də: sahib qapalı testdə telefonları onlarla izləyir)
 * ən çox `normal`. Xəta izlərinin öz kiçik həddi var: adi hədd dolsa da gedir, amma xəta döngüsü jurnalı doldura bilmir.
 * `js_stack` yalnız öz xəta izi göndəriləndə gedir (`installCrashCapture`).
 */
export const DIAG_CAPS = { normal: 40, js_fatal: 3, js_error: 3, js_stack: 6 } as const
type CapKey = keyof typeof DIAG_CAPS
export type CrumbCounts = Record<CapKey, number>
export const CRUMB_COUNTS_START: CrumbCounts = { normal: 0, js_fatal: 0, js_error: 0, js_stack: 0 }

/** İz göndərilsinmi (saf): hədd daxilindədirsə yeni saylarla `true`. */
export function crumbGate(counts: CrumbCounts, stage: string): { allow: boolean; counts: CrumbCounts } {
  const key: CapKey = stage === 'js_fatal' || stage === 'js_error' || stage === 'js_stack' ? stage : 'normal'
  if (counts[key] >= DIAG_CAPS[key]) return { allow: false, counts }
  return { allow: true, counts: { ...counts, [key]: counts[key] + 1 } }
}

let counts: CrumbCounts = CRUMB_COUNTS_START

/**
 * Mərhələ izi. Gözləmir və heç vaxt xəta atmır. Göndərildisə `true`. Sıra nömrəsi atılan izlərdə də artır: jurnalda
 * nömrədəki boşluq həddə görə atılmış izləri göstərir (əlavə sorğu olmadan).
 */
export function crumb(stage: string, detail: unknown = ''): boolean {
  if (!on) return false
  const n = ++seq
  const gate = crumbGate(counts, stage)
  if (!gate.allow) return false
  counts = gate.counts
  const text = stage === 'nav' ? maskNavPath(detail) : detail
  const msg = `diag|${build}|${run}|${n}|${clean(stage, 40)}|${clean(text, 170)}`
  try {
    void fetch(`${config.supabaseUrl}/rest/v1/app_config?select=min_version&limit=1&message=eq.${encodeURIComponent(msg)}`, {
      headers: { apikey: config.supabaseAnonKey },
    }).catch(() => {})
  } catch { /* şəbəkə yoxdur */ }
  return true
}

/* ───────────── JS xətalarının tutulması ───────────── */

export interface Crash { message: string; stack: string }
let crash: Crash | null = null
const crashSubs = new Set<(c: Crash | null) => void>()

interface ErrorUtilsLike { getGlobalHandler?: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler?: (h: (e: unknown, fatal?: boolean) => void) => void }

/**
 * Buraxılış yığımında tutulmayan JS xətası tətbiqi dərhal bağlayır ("App keeps stopping"). Burada xəta qeydə alınır,
 * serverə iz gedir və tətbiq bağlanmaq əvəzinə xəta ekranını göstərir (mətn görünür, ekran şəkli çəkmək olur).
 */
export function installCrashCapture() {
  if (!on) return
  const eu = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils
  const prev = eu?.getGlobalHandler?.()
  eu?.setGlobalHandler?.((e, fatal) => {
    const err = e as { message?: unknown; stack?: unknown } | null
    const c: Crash = { message: String(err?.message ?? e).slice(0, 400), stack: String(err?.stack ?? '').split('\n').slice(0, 8).join('\n') }
    trackError(`js:${typeof (err as { name?: unknown } | null)?.name === 'string' ? (err as { name: string }).name : 'Error'}`, c.message)
    reportCrash(e, fatal ? 'js_fatal' : 'js_error')
    if (crumb(fatal ? 'js_fatal' : 'js_error', c.message)) crumb('js_stack', c.stack.replace(/\n/g, ' / '))
    if (fatal && !__DEV__) { crash = c; crashSubs.forEach((f) => f(c)); return }
    prev?.(e, fatal)
  })
}

export function useCrash(): [Crash | null, () => void] {
  const [c, set] = useState(crash)
  useEffect(() => { crashSubs.add(set); set(crash); return () => { crashSubs.delete(set) } }, [])
  return [c, () => { crash = null; crashSubs.forEach((f) => f(null)) }]
}
