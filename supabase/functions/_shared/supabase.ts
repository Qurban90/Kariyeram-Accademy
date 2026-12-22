/** Asılılıqsız Supabase klienti (REST): RPC, istifadəçi yoxlaması, admin silmə. Timeout ilə. */
import type { Db } from './handlers.ts'
import { jwtClaims } from './mfa.ts'

export interface SupaConfig {
  url: string
  serviceKey: string
  timeoutMs?: number
}

type CallInit = { method: string; headers?: Record<string, string>; body?: string | Uint8Array<ArrayBuffer> }

async function call(cfg: SupaConfig, path: string, init: CallInit) {
  const { r, done } = await callOpen(cfg, path, init)
  done()
  return r
}

/** `call` kimi, amma timeout gövdə oxunana qədər qüvvədə qalır: çağıran gövdəni oxuyub `done()` çağırır. */
async function callOpen(cfg: SupaConfig, path: string, init: CallInit): Promise<{ r: Response; done: () => void }> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), cfg.timeoutMs ?? 8000)
  try {
    const r = await fetch(`${cfg.url}${path}`, {
      method: init.method,
      headers: { apikey: cfg.serviceKey, authorization: `Bearer ${cfg.serviceKey}`, 'content-type': 'application/json', ...init.headers },
      body: init.body,
      signal: ctl.signal,
    })
    return { r, done: () => clearTimeout(t) }
  } catch (e) {
    clearTimeout(t)
    throw e
  }
}

export function restDb(cfg: SupaConfig): Db {
  return {
    async rpc(fn, args) {
      const req = () => call(cfg, `/rest/v1/rpc/${encodeURIComponent(fn)}`, { method: 'POST', body: JSON.stringify(args) })
      let r: Response
      try {
        r = await req()
      } catch (e) {
        // Yalnız şəbəkə səviyyəsində xəta (bağlantı qırıldı, HTTP cavabı yoxdur): bir dəfə təkrar.
        // RPC-lər təkrara dözümlüdür (submit_answer → out_of_order, razılıq/cihaz idempotent). Timeout (AbortError) təkrar edilmir.
        if (!(e instanceof TypeError)) throw e
        await new Promise((res) => setTimeout(res, 50 + Math.random() * 100))
        r = await req()
      }
      const text = await r.text()
      if (!r.ok) throw new Error(`rpc ${fn}: ${r.status} ${text.slice(0, 200)}`)
      return (text ? JSON.parse(text) : null) as never
    },
  }
}

export interface AuthUser { id: string; bannedUntil: string | null; aal: string; hasMfa: boolean }

/**
 * İstifadəçi JWT-sini GoTrue-da yoxlayır (imza, müddət, silinmiş istifadəçi, ləğv olunmuş sessiya).
 * Yerli imza yoxlamasından bir şəbəkə gedişi bahadır, amma "bütün cihazlardan çıxış" və silinmə dərhal işləyir (ADR-0007).
 */
export async function getUser(cfg: SupaConfig, jwt: string): Promise<AuthUser | null> {
  return (await lookupUser(cfg, jwt)).user
}

/**
 * `getUser` + rədd səbəbi. `gone`: GoTrue tokenin imzasını qəbul edib, amma `sub` istifadəçisi YOXDUR (`user_not_found`:
 * hesab silinib). Başqa hər rədd (müddət, imza, ləğv olunmuş sessiya, GoTrue 5xx) `gone: false`-dur. Klient bunu hesab
 * silmənin itən cavabını təsdiqləmək üçün işlədir (retry.ts `deleteAccountStep`).
 */
export async function lookupUser(cfg: SupaConfig, jwt: string): Promise<{ user: AuthUser | null; gone: boolean }> {
  const r = await call(cfg, '/auth/v1/user', { method: 'GET', headers: { authorization: `Bearer ${jwt}` } })
  if (!r.ok) {
    let gone = false
    if (r.status >= 400 && r.status < 500) {
      try {
        const e = (await r.json()) as { error_code?: unknown; code?: unknown; msg?: unknown; message?: unknown }
        gone = e.error_code === 'user_not_found' || e.code === 'user_not_found'
      } catch { /* boş və ya zədəli gövdə: səbəb bilinmir */ }
    }
    return { user: null, gone }
  }
  const u = (await r.json()) as { id?: string; banned_until?: string | null; factors?: { status?: string }[] | null }
  if (typeof u.id !== 'string') return { user: null, gone: false }
  // Token GoTrue-da yoxlandı; aal (autentifikasiya səviyyəsi) onun claim-indədir.
  const aal = jwtClaims(jwt).aal
  return {
    user: {
      id: u.id,
      bannedUntil: typeof u.banned_until === 'string' ? u.banned_until : null,
      aal: typeof aal === 'string' ? aal : 'aal1',
      hasMfa: Array.isArray(u.factors) && u.factors.some((f) => f?.status === 'verified'),
    },
    gone: false,
  }
}

/**
 * Token istifadəçi tokeninə OXŞAYIRMI (imza YOXLANMIR: bu, yalnız erkən RƏDD üçündür, heç vaxt qəbul üçün yox).
 * `anon` açarı da etibarlı imzalı JWT-dir və şlüzdən keçir, amma istifadəçisi (`sub`) yoxdur: əvvəl hər belə sorğu GoTrue-ya
 * bir şəbəkə gedişi edirdi (ictimai açarla GoTrue-nu yükləmək olurdu). `sub` UUID deyilsə və ya müddət 60 saniyədən çox
 * əvvəl bitibsə, GoTrue onsuz da rədd edəcək: sorğu ora getmədən 401 alır. Qalan hər token GoTrue-da tam yoxlanır.
 */
export function plausibleUserJwt(jwt: string, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (jwt.length > 8192 || jwt.split('.').length !== 3) return false
  const c = jwtClaims(jwt)
  if (typeof c.sub !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.sub)) return false
  if (typeof c.exp === 'number' && Number.isFinite(c.exp) && c.exp + 60 < nowSec) return false
  return true
}

/** Tətbiq konfiqurasiyası (tək sətir). */
export async function getAppConfig(cfg: SupaConfig): Promise<{ minVersion: string; maintenance: boolean; message: string | null; staffMfaRequired: boolean }> {
  const r = await call(cfg, '/rest/v1/app_config?select=min_version,maintenance,message,staff_mfa_required&limit=1', { method: 'GET' })
  if (!r.ok) throw new Error(`app_config: ${r.status}`)
  const rows = (await r.json()) as { min_version: string; maintenance: boolean; message: string | null; staff_mfa_required: boolean }[]
  const c = rows[0]
  if (!c) throw new Error('app_config: empty')
  // Fail-closed: sütun yoxdursa və ya null-dursa MFA məcburi sayılır; yalnız açıq `false` söndürür.
  return { minVersion: c.min_version, maintenance: c.maintenance, message: c.message, staffMfaRequired: c.staff_mfa_required !== false }
}

/** GoTrue qadağası: yeni giriş və token yeniləmə bloklanır. hours = null qadağanı götürür. */
export async function setAuthBan(cfg: SupaConfig, id: string, hours: number | null): Promise<void> {
  const r = await call(cfg, `/auth/v1/admin/users/${encodeURIComponent(id)}`, {
    method: 'PUT', body: JSON.stringify({ ban_duration: hours === null ? 'none' : `${hours}h` }),
  })
  if (!r.ok) throw new Error(`auth ban: ${r.status}`)
}

export async function deleteAuthUser(cfg: SupaConfig, id: string): Promise<void> {
  const r = await call(cfg, `/auth/v1/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!r.ok) throw new Error(`auth delete: ${r.status}`)
}

/** Storage (şəxsi bucket): müəllim üçün imzalı yükləmə ünvanı; endirmə yalnız serverdə (klientə birbaşa fayl ünvanı verilmir). */
export interface StorageDeps {
  /** Faylın özü (yalnız server oxuyur; məs. su nişanı vurmaq üçün). */
  download(path: string): Promise<Uint8Array>
  signUpload(path: string): Promise<{ path: string; token: string }>
  remove(path: string): Promise<void>
  /**
   * Faylın ilk ən çox `n` baytı, HƏMİŞƏ 0-cı baytdan (Range sorğusu, bütün fayl yaddaşa yüklənmir) və ümumi ölçüsü
   * (bilinmirsə null). `bytes.byteLength` həqiqətən oxunan bayt sayıdır (boş və ya qısa ola bilər).
   * Fayl yoxdursa null. Başqa hər gözlənilməz cavab (204, 0-dan başlamayan 206, tanınmayan 400, 5xx, timeout) xəta atır.
   * D-112: yüklənmiş PDF-in məzmun yoxlaması.
   */
  head(path: string, n: number): Promise<{ bytes: Uint8Array; size: number | null } | null>
  /** `library_items`-də bu yola istinad edən sətir varmı (service_role ilə REST; bilinmirsə xəta atır). */
  referenced(path: string): Promise<boolean>
}

/** Cavab gövdəsindən ən çox `n` bayt oxuyur, qalanını oxumadan axını bağlayır (server Range-i nəzərə almasa da). */
async function readPrefix(r: Response, n: number): Promise<Uint8Array> {
  const out = new Uint8Array(n)
  let got = 0
  if (!r.body) return out.subarray(0, 0)
  const reader = r.body.getReader()
  try {
    while (got < n) {
      const { done, value } = await reader.read()
      if (done || !value) break
      const take = Math.min(value.byteLength, n - got)
      out.set(value.subarray(0, take), got)
      got += take
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return out.subarray(0, got)
}

export function restStorage(cfg: SupaConfig, bucket: string): StorageDeps {
  const p = (path: string) => path.split('/').map(encodeURIComponent).join('/')
  return {
    async download(path) {
      const r = await call(cfg, `/storage/v1/object/${bucket}/${p(path)}`, { method: 'GET' })
      if (!r.ok) throw new Error(`storage download: ${r.status}`)
      return new Uint8Array(await r.arrayBuffer())
    },
    async signUpload(path) {
      const r = await call(cfg, `/storage/v1/object/upload/sign/${bucket}/${p(path)}`, { method: 'POST', body: '{}' })
      if (!r.ok) throw new Error(`storage upload sign: ${r.status}`)
      const j = (await r.json()) as { url?: string; token?: string }
      const token = j.token ?? new URL(`http://x${j.url ?? ''}`).searchParams.get('token')
      if (!token) throw new Error('storage upload sign: no token')
      return { path, token }
    },
    async remove(path) {
      const r = await call(cfg, `/storage/v1/object/${bucket}`, { method: 'DELETE', body: JSON.stringify({ prefixes: [path] }) })
      if (!r.ok) throw new Error(`storage remove: ${r.status}`)
    },
    async head(path, n) {
      // Timeout gövdə oxunana qədər işləyir (yalnız başlıqlara qədər yox): ilişib qalan gövdə də kəsilir.
      const { r, done } = await callOpen(cfg, `/storage/v1/object/${bucket}/${p(path)}`, { method: 'GET', headers: { range: `bytes=0-${n - 1}` } })
      try {
        const drop = () => r.body?.cancel().catch(() => {})
        if (r.status === 404) { await drop(); return null }
        // Köhnə Storage "obyekt yoxdur"u 400 ilə qaytarır ({"statusCode":"404","error":"not_found",...}); başqa 400 xətadır.
        if (r.status === 400) {
          const text = new TextDecoder().decode(await readPrefix(r, 512))
          if (/not.?found/i.test(text)) return null
          throw new Error(`storage head: 400`)
        }
        // 416: aralıq ödənilə bilmir (fayl boşdur): 0 bayt oxunub, ölçü "bytes */0"-dan (yoxdursa bilinmir).
        if (r.status === 416) {
          await drop()
          const total = r.headers.get('content-range')?.match(/^bytes \*\/(\d+)$/)?.[1]
          return { bytes: new Uint8Array(0), size: total ? Number(total) : null }
        }
        if (r.status === 206) {
          // Yalnız 0-cı baytdan başlayan aralıq qəbul olunur ("bytes 0-1023/52000"; ölçü bilinmirsə "/*").
          const m = r.headers.get('content-range')?.match(/^bytes 0-\d+\/(\d+|\*)$/)
          if (!m) { await drop(); throw new Error('storage head: 206 bad range') }
          return { bytes: await readPrefix(r, n), size: m[1] === '*' ? null : Number(m[1]) }
        }
        if (r.status === 200) {
          // Range nəzərə alınmayıb: gövdə faylın əvvəlidir; ölçü Content-Length (sıxılmış gövdədə bilinmir).
          const len = r.headers.get('content-length')
          const size = len && /^\d+$/.test(len) && !r.headers.get('content-encoding') ? Number(len) : null
          return { bytes: await readPrefix(r, n), size }
        }
        // 204 və başqa hər cavab: gözlənilməzdir, "0 bayt oxundu" sayılmır.
        await drop()
        throw new Error(`storage head: ${r.status}`)
      } finally {
        done()
      }
    },
    async referenced(path) {
      const { r, done } = await callOpen(cfg, `/rest/v1/library_items?select=id&storage_path=eq.${encodeURIComponent(path)}&limit=1`, { method: 'GET' })
      try {
        if (!r.ok) { await r.body?.cancel().catch(() => {}); throw new Error(`library_items lookup: ${r.status}`) }
        const rows = (await r.json()) as unknown
        if (!Array.isArray(rows)) throw new Error('library_items lookup: bad body')
        return rows.length > 0
      } finally {
        done()
      }
    },
  }
}

/**
 * İctimai "avatars" bucket-i (CONTRACTS-WAVE-3 1.3): yazı və silmə yalnız server (service_role); oxu ictimai URL ilə.
 * Fayl adı həmişə serverin yaratdığı `a/<uuid>.jpg`-dir; `x-upsert: false` mövcud faylın üzərinə yazmır.
 */
export interface AvatarStore {
  put(path: string, bytes: Uint8Array): Promise<void>
  remove(path: string): Promise<void>
  publicUrl(path: string): string
}

export function restAvatars(cfg: SupaConfig, bucket = 'avatars'): AvatarStore {
  const p = (path: string) => path.split('/').map(encodeURIComponent).join('/')
  return {
    async put(path, bytes) {
      const r = await call(cfg, `/storage/v1/object/${bucket}/${p(path)}`, {
        method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'false' }, body: new Uint8Array(bytes),
      })
      if (!r.ok) throw new Error(`avatar upload: ${r.status}`)
    },
    async remove(path) {
      const r = await call(cfg, `/storage/v1/object/${bucket}`, { method: 'DELETE', body: JSON.stringify({ prefixes: [path] }) })
      if (!r.ok) throw new Error(`avatar remove: ${r.status}`)
    },
    publicUrl: (path) => `${cfg.url}/storage/v1/object/public/${bucket}/${p(path)}`,
  }
}
