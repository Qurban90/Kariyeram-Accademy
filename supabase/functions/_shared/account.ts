import { ApiError, unwrap } from './errors.ts'
import type { Db } from './handlers.ts'
import type { LiveDeps } from './live.ts'
import { withAvatarUrls } from './social.ts'
import type { AvatarStore } from './supabase.ts'

export interface AdminDeps {
  deleteAuthUser(userId: string): Promise<void>
  /** GoTrue qadağası (null = götür). */
  setBan(userId: string, hours: number | null): Promise<void>
}

type Log = (msg: string, data: Record<string, unknown>) => void
const noop: Log = () => {}
const AVATAR_PATH = /^a\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/
const errText = (e: unknown) => String(e).slice(0, 200)

export const consent = async (db: Db, user: string, docs: string[], displayName?: string) =>
  unwrap(await db.rpc<Record<string, unknown>>('accept_consents', { p_user: user, p_docs: docs, p_display_name: displayName ?? null }))

export const revoke = async (db: Db, user: string, doc: string) => unwrap(await db.rpc<Record<string, unknown>>('revoke_consent', { p_user: user, p_doc: doc }))

/** İxrac (9.3, v2): öz avatar yolu ictimai ünvana çevrilir (yükləmək üçün), qalanı DB-dən olduğu kimi. */
export const exportData = async (db: Db, user: string, store?: AvatarStore) =>
  withAvatarUrls(await db.rpc<Record<string, unknown>>('export_my_data', { p_user: user }), (p) => (store ? store.publicUrl(p) : null))

/**
 * avatars bucket-ində heç bir profilə bağlı olmayan, 1 gündən köhnə faylları Storage API ilə silir (DB yalnız siyahını
 * verir: `avatar_orphans`; cədvəldən birbaşa silmə faylı silmir). Hər faylın uğursuzluğu yalnız jurnal.
 */
export async function sweepAvatarOrphans(db: Db, store: AvatarStore, log: Log = noop, limit = 20) {
  const r = await db.rpc<{ paths?: unknown } | null>('avatar_orphans', { p_limit: limit })
  const paths = Array.isArray(r?.paths) ? (r!.paths as unknown[]).filter((p): p is string => typeof p === 'string' && AVATAR_PATH.test(p)) : []
  let removed = 0
  let failed = 0
  for (const p of paths) {
    try {
      await store.remove(p)
      removed++
    } catch (e) {
      failed++
      log('avatar_remove_failed', { why: 'orphan_sweep', err: errText(e) })
    }
  }
  return { found: paths.length, removed, failed }
}

const HIBP_RANGE = 'https://api.pwnedpasswords.com/range/'
/** Doldurma ilə cavab təxminən 85 KB-dır (2026-12-22 ölçüsü); bundan xeyli böyük cavab etibarsız sayılır. */
const RANGE_MAX = 200_000

/**
 * Sızmış parol yoxlaması üçün aralıq (ADR 0018; Have I Been Pwned, k-anonimlik). Klient SHA-1-in yalnız ilk 5 simvolunu verir,
 * cavab həmin başlıqlı bütün quyruqlardır, müqayisə klientdədir: server parolun sızıb-sızmadığını da bilmir. Doldurma sətirləri
 * (`Add-Padding`, say 0) kəsilmir ki, cavabın ölçüsü başlığı bildirməsin. Başlıq, cavab və istifadəçi jurnala yazılmır.
 * Limit: istifadəçi üzrə dəqiqədə 10, gündə 200. Xidmət 2 s-də cavab verməsə və ya xətalı olsa `range: null` (klient parolu buraxır).
 */
export async function passwordRange(db: Db, user: string, body: Record<string, unknown>, log: Log = noop, opts: { fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<{ range: string | null }> {
  const { prefix } = body
  // Əlavə sahə də rədd olunur: səhv klient parolu və ya tam heşi göndərə bilməsin.
  if (Object.keys(body).length !== 1 || typeof prefix !== 'string' || !/^[0-9A-Fa-f]{5}$/.test(prefix)) throw new ApiError('bad_prefix')
  if (await db.rpc<boolean>('_user_rate', { p_user: user, p_bucket: 'pw_check', p_per_min: 10, p_per_day: 200 }) !== true) throw new ApiError('rate_limited', 429)
  let why: string
  try {
    const res = await (opts.fetch ?? fetch)(HIBP_RANGE + prefix.toUpperCase(), { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(opts.timeoutMs ?? 2_000) })
    const text = await res.text()
    if (res.status === 200 && text.length <= RANGE_MAX && /^[0-9A-F]{35}:\d+(?:\r?\n[0-9A-F]{35}:\d+)*\s*$/i.test(text)) return { range: text }
    why = res.status === 200 ? 'bad_body' : `http_${res.status}`
  } catch (e) {
    // Xətanın mətni yazılmır: ünvanda heşin başlığı ola bilər.
    why = e instanceof Error ? e.name : 'error'
  }
  log('password_range_unavailable', { why })
  return { range: null }
}

export interface DeleteDeps { avatars?: AvatarStore; live?: LiveDeps; log?: Log }

/**
 * Hesab silinməsi (9.3; App Store 5.1.1(v), Google Play). Təsdiq sözü məcburidir (təsadüfi kliklə silinmə olmasın).
 *   1. `prepare_account_deletion` (DB, bir tranzaksiya): hesab hamıdan gizlədilir, bütün sosial izlər silinir, şikayətçi
 *      anonimləşir, avatar yolu BAZADAN təmizlənir (sətir birinci) və köhnə yol qaytarılır.
 *   2. Avatar faylı Storage-dan silinir. Uğursuzluq silməni dayandırmır: fayl yetim qalır, `sweepAvatarOrphans` süpürür.
 *   3. Canlı dərsdədirsə LiveKit otağından çıxarılır (uğursuzluq: jurnal).
 *   4. GoTrue istifadəçini silir: refresh tokenlər və sessiyalar GoTrue-da, qalan sətirlər `auth.users` kaskadı ilə.
 *      Bu addım uğursuz olsa xəta qaytarılır; klient təkrar edə bilər (hər addım idempotentdir).
 *   5. Yetim avatar süpürgəsi (ən çox 10, uğursuzluq: jurnal).
 */
export async function deleteAccount(db: Db, admin: AdminDeps, user: string, confirm: string, deps: DeleteDeps = {}) {
  if (confirm !== 'SİL') throw new ApiError('confirm_required')
  const log = deps.log ?? noop
  const raw = await db.rpc<Record<string, unknown> | null>('prepare_account_deletion', { p_user: user })
  if (!raw || typeof raw !== 'object') throw new ApiError('internal', 500)
  const r = unwrap(raw)
  if (typeof r.avatar_path === 'string') {
    if (!deps.avatars) log('avatar_orphan', { why: 'storage_not_configured' })
    else await deps.avatars.remove(r.avatar_path).catch((e) => log('avatar_remove_failed', { why: 'account_delete', err: errText(e) }))
  }
  const rooms = Array.isArray(r.rooms) ? (r.rooms as unknown[]).filter((x): x is string => typeof x === 'string') : []
  if (rooms.length && deps.live?.rooms) {
    const res = await Promise.allSettled(rooms.map((room) => deps.live!.rooms!.removeParticipant(room, user)))
    const failed = res.filter((x) => x.status === 'rejected').length
    if (failed) log('account_delete_kick_failed', { failed })
  }
  await admin.deleteAuthUser(user)
  if (deps.avatars) {
    await sweepAvatarOrphans(db, deps.avatars, log, 10).catch((e) => log('avatar_sweep_failed', { err: errText(e) }))
  }
  return { deleted: true }
}
