import { ApiError, unwrap } from './errors.ts'
import type { Db } from './handlers.ts'
import type { AvatarStore } from './supabase.ts'

/**
 * Sosial cavabların ortaq emalı (CONTRACTS-WAVE-3 2.2, 5.2). Klient avatar YOLUNU görmür: hər `avatar_path` açarı
 * cavab klientə getməzdən əvvəl ictimai ünvana (`avatar_url`) çevrilir və yol çıxarılır.
 */

const AVATAR_PATH = /^a\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/

/**
 * Obyektdə (iç-içə obyekt və massivlər daxil) hər `avatar_path` → `avatar_url`. Yol formatı yanlışdırsa və ya boşdursa
 * `avatar_url: null` (gözlənilməz dəyər ünvana çevrilmir). Digər açarlar və açarların sırası dəyişmir.
 */
export function withAvatarUrls<T>(v: T, publicUrl: (path: string) => string | null): T {
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(walk)
    if (!x || typeof x !== 'object') return x
    const out: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(x as Record<string, unknown>)) {
      if (k === 'avatar_path') out.avatar_url = typeof val === 'string' && AVATAR_PATH.test(val) ? publicUrl(val) : null
      else out[k] = walk(val)
    }
    return out
  }
  return walk(v) as T
}

const urls = <T>(v: T, store: AvatarStore | undefined): T => withAvatarUrls(v, (p) => (store ? store.publicUrl(p) : null))

/** RPC çağırışı + xəta (`{error}` → ApiError) + `avatar_path` → `avatar_url`. Baxan/aktor həmişə tokendən (`user`). */
const call = async (db: Db, store: AvatarStore | undefined, fn: string, args: Record<string, unknown>) =>
  urls(unwrap(await db.rpc<Record<string, unknown>>(fn, args)), store)

/**
 * profile/get (ProfileView, 5.4 matrisi). `no` yoxdursa özü. Görünməyən (yoxdur, məni bloklayıb, razılıqsız) → 404.
 * Daxili UUID cavabda yoxdur (kart `no` ilə).
 */
export const profile = (db: Db, store: AvatarStore | undefined, viewer: string, no: number | undefined) =>
  call(db, store, 'profile_view', { p_viewer: viewer, p_no: no ?? null })

/** profile/search: yalnız dəqiq `#nömrə` / `@ad` (normallaşdırma və `bad_q` DB-də); `{ result: kart | null }`. */
export const search = (db: Db, store: AvatarStore | undefined, viewer: string, q: string) =>
  call(db, store, 'profile_search', { p_viewer: viewer, p_q: q })

export type FriendAction = 'request' | 'cancel' | 'remove'
const FRIEND_RPC: Record<FriendAction, string> = { request: 'friend_request', cancel: 'friend_cancel', remove: 'friend_remove' }
/** friend/request, friend/cancel, friend/remove → `{ relation }`. */
export const friend = (db: Db, user: string, action: FriendAction, no: number) =>
  call(db, undefined, FRIEND_RPC[action], { p_user: user, p_no: no })
/** friend/respond → `{ relation }`; gələn sorğu yoxdursa 404. */
export const respond = (db: Db, user: string, no: number, accept: boolean) =>
  call(db, undefined, 'friend_respond', { p_user: user, p_no: no, p_accept: accept })

/** friends/list: yalnız öz siyahım; kursor şəffaf deyil (pozuqdursa `bad_cursor`). */
export const friends = (db: Db, store: AvatarStore | undefined, user: string, kind: string, cursor: string | undefined) =>
  call(db, store, 'friends_list', { p_user: user, p_kind: kind, p_cursor: cursor ?? null })

export const block = (db: Db, user: string, no: number, blocked: boolean) =>
  call(db, undefined, 'block_set', { p_user: user, p_no: no, p_blocked: blocked })
export const blocks = (db: Db, store: AvatarStore | undefined, user: string) => call(db, store, 'blocks_list', { p_user: user })

export const notifications = (db: Db, store: AvatarStore | undefined, user: string, before: number | undefined) =>
  call(db, store, 'notifications_list', { p_user: user, p_before: before ?? null })
export const readNotifications = (db: Db, user: string, upTo: number | undefined) =>
  call(db, undefined, 'notifications_read', { p_user: user, p_up_to: upTo ?? null })
export const summary = (db: Db, user: string) => call(db, undefined, 'social_summary', { p_user: user })

// ---- Dalğa 3, S4: bülleten (T7) ----

/** feed/list: dostlar + özü, 20-lik, `id desc`; `next` = sonuncunun id-si (və ya null). */
export const feed = (db: Db, store: AvatarStore | undefined, user: string, before: number | undefined) =>
  call(db, store, 'feed_list', { p_viewer: user, p_before: before ?? null })
/** feed/like: istənilən vəziyyət (idempotent), cavab `{ event, liked, like_count }` (həqiqi say). */
export const like = (db: Db, user: string, event: number, liked: boolean) =>
  call(db, undefined, 'feed_like', { p_user: user, p_event: event, p_liked: liked })
export const comments = (db: Db, store: AvatarStore | undefined, user: string, event: number, before: number | undefined) =>
  call(db, store, 'feed_comments', { p_viewer: user, p_event: event, p_before: before ?? null })
/** feed/comment: eyni `clientId` → eyni şərh. */
export const comment = (db: Db, store: AvatarStore | undefined, user: string, event: number, body: string, clientId: string) =>
  call(db, store, 'feed_comment_add', { p_user: user, p_event: event, p_body: body, p_client_id: clientId })
export const deleteComment = (db: Db, user: string, id: number) => call(db, undefined, 'feed_comment_delete', { p_user: user, p_comment: id })

/**
 * Şərh mətni: kənar boşluqlar atılır, 1..300 Unicode simvolu (kod nöqtəsi; DB `length()` və klientin
 * `checkCommentBody`-si ilə eyni; JS `length` emojini iki sayardı). Əks halda `bad_body`.
 */
export function commentBody(v: unknown): string {
  if (typeof v !== 'string') throw new ApiError('bad_body')
  const t = v.trim()
  const n = [...t].length
  if (n < 1 || n > 300) throw new ApiError('bad_body')
  return t
}

// ---- Dalğa 3, S5: şikayət (report) ----

export const REPORT_KINDS = ['comment', 'event', 'profile'] as const
export const REPORT_REASONS = ['spam', 'harassment', 'hate', 'sexual', 'impersonation', 'other'] as const
export type ReportKind = (typeof REPORT_KINDS)[number]
export type ReportReason = (typeof REPORT_REASONS)[number]

/** Şikayət qeydi: yoxdur/null/boş → undefined; 1..300 Unicode simvolu (kod nöqtəsi, DB ilə eyni), əks halda `bad_note`. */
export function reportNote(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined
  if (typeof v !== 'string') throw new ApiError('bad_note')
  const t = v.trim()
  if ([...t].length > 300) throw new ApiError('bad_note')
  return t || undefined
}

/**
 * report → `{ ok: true }`. Hədəf: şərh/hadisə id-si və ya profil üçün `no`. Görünmə, özünə, təkrar, limit və avtomatik
 * gizlətmə DB-dədir (`content_report`); cavab heç vaxt hədəfin vəziyyətini (gizlədildi/təkrar) açmır.
 */
export const report = (db: Db, user: string, kind: ReportKind, target: number, reason: ReportReason, note: string | undefined) =>
  call(db, undefined, 'content_report', { p_user: user, p_kind: kind, p_target: target, p_reason: reason, p_note: note ?? null })
