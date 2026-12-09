/**
 * Ayarlar (CONTRACTS-WAVE-3 5.3 "T9"): settings/*, account/security. İcazə və qaydalar DB-dədir (settings_* RPC-ləri,
 * _actor_ok, _user_rate); burada yalnız gövdənin RPC arqumentlərinə çevrilməsi və avatar faylının emalı.
 *
 * Avatar axını: base64 deşifrə → ≤ 256 KB → `sanitizeJpeg` (struktur, ölçü 128..1024, APPn/COM atılır) →
 * `a/<təsadüfi uuid>.jpg` yüklənir → `set_avatar` → köhnə fayl silinir. RPC rədd etsə (limit, dayandırma) və ya
 * çağırış uğursuz olsa, yeni yüklənmiş fayl silinir. Faylın silinməsi uğursuz olsa yalnız jurnal (yetim fayl qalır).
 */
import { sanitizeJpeg } from '../../../packages/core/src/index.ts'
import { ApiError, unwrap } from './errors.ts'
import type { Db } from './handlers.ts'
import { withAvatarUrls } from './social.ts'
import type { AvatarStore } from './supabase.ts'

export const AVATAR_MAX_BYTES = 262_144
type Log = (msg: string, data: Record<string, unknown>) => void
const noop: Log = () => {}

function need(s: AvatarStore | undefined): AvatarStore {
  if (!s) throw new ApiError('storage_not_configured', 503)
  return s
}
const urls = <T>(v: T, store: AvatarStore | undefined): T => withAvatarUrls(v, (p) => (store ? store.publicUrl(p) : null))

export const get = async (db: Db, store: AvatarStore | undefined, user: string) =>
  urls(unwrap(await db.rpc<Record<string, unknown>>('settings_get', { p_user: user })), store)

/** `username`: undefined = toxunma, null = sil, sətir = təyin et (server kiçik hərfə çevirir). */
export const profile = async (db: Db, store: AvatarStore | undefined, user: string, b: { displayName?: string; username?: string | null }) =>
  urls(unwrap(await db.rpc<Record<string, unknown>>('settings_profile', {
    p_user: user, p_display_name: b.displayName ?? null, p_set_username: b.username !== undefined, p_username: b.username ?? null,
  })), store)

export const privacy = async (db: Db, store: AvatarStore | undefined, user: string, b: { isPrivate?: boolean; showInFeed?: boolean }) =>
  urls(unwrap(await db.rpc<Record<string, unknown>>('settings_privacy', {
    p_user: user, p_is_private: b.isPrivate ?? null, p_show_in_feed: b.showInFeed ?? null,
  })), store)

export interface NotifyBody { likes?: boolean; comments?: boolean; friendRequests?: boolean; streakReminder?: boolean; reminderHour?: number }
export const notify = async (db: Db, store: AvatarStore | undefined, user: string, b: NotifyBody) => {
  const p: Record<string, unknown> = {}
  if (b.likes !== undefined) p.likes = b.likes
  if (b.comments !== undefined) p.comments = b.comments
  if (b.friendRequests !== undefined) p.friend_requests = b.friendRequests
  if (b.streakReminder !== undefined) p.streak_reminder = b.streakReminder
  if (b.reminderHour !== undefined) p.reminder_hour = b.reminderHour
  return urls(unwrap(await db.rpc<Record<string, unknown>>('settings_notify', { p_user: user, p_notify: p })), store)
}

/** Ciddi base64 (boşluq, `data:` prefiksi, URL-safe əlifba yox). Uyğun deyilsə null. */
export function decodeBase64(s: string): Uint8Array | null {
  if (s.length === 0 || s.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null
  let bin: string
  try { bin = atob(s) } catch { return null }
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export async function avatar(db: Db, store: AvatarStore | undefined, user: string, image: string, log: Log = noop) {
  const s = need(store)
  // Ölçü deşifrədən ƏVVƏL hesablanır (böyük sətir yaddaşa açılmasın); gövdə limiti (400 KB) onsuz da index.ts-dədir.
  const pad = image.endsWith('==') ? 2 : image.endsWith('=') ? 1 : 0
  if ((image.length / 4) * 3 - pad > AVATAR_MAX_BYTES) throw new ApiError('too_large', 413)
  const raw = decodeBase64(image)
  if (!raw) throw new ApiError('bad_image')
  const clean = sanitizeJpeg(raw)
  if (!clean.ok) throw new ApiError('bad_image')
  // Təmiz çıxış girişdən ən çox 18 bayt (JFIF başlığı) böyük ola bilər: bucket həddi (256 KB) aşılmasın.
  if (clean.bytes.byteLength > AVATAR_MAX_BYTES) throw new ApiError('too_large', 413)

  const path = `a/${crypto.randomUUID()}.jpg`
  await s.put(path, clean.bytes)
  const drop = (p: string, why: string) => s.remove(p).catch((e) => log('avatar_remove_failed', { why, err: String(e).slice(0, 200) }))
  let r: Record<string, unknown>
  try {
    r = await db.rpc<Record<string, unknown>>('set_avatar', { p_user: user, p_path: path })
  } catch (e) {
    await drop(path, 'rpc_failed')
    throw e
  }
  // Gözlənilməz cavab (null, obyekt deyil): yeni fayl silinir, 500 internal (DB vəziyyəti dəyişməyib sayılır).
  if (!r || typeof r !== 'object') {
    await drop(path, 'bad_rpc_result')
    throw new ApiError('internal', 500)
  }
  if (r.error) {
    await drop(path, 'rejected')
    unwrap(r)
  }
  if (typeof r.old_path === 'string' && r.old_path !== path) await drop(r.old_path, 'replaced')
  return { avatar_url: s.publicUrl(path) }
}

/**
 * Avatarı silmək. DB vəziyyəti həlledicidir: `clear_avatar` yolu sildikdən sonra fayl silinməsi yalnız cəhddir
 * (fayl yoxdursa, Storage xəta verirsə və ya Storage konfiqurasiya olunmayıbsa jurnal yazılır, cavab yenə uğurludur).
 * Yetim faylları S5-in `maintenance_cleanup`-ı süpürür (DATABASE.md).
 */
export async function removeAvatar(db: Db, store: AvatarStore | undefined, user: string, log: Log = noop) {
  const raw = await db.rpc<Record<string, unknown> | null>('clear_avatar', { p_user: user })
  if (!raw || typeof raw !== 'object') throw new ApiError('internal', 500)
  const r = unwrap(raw)
  if (typeof r.old_path === 'string') {
    if (!store) log('avatar_orphan', { why: 'storage_not_configured' })
    else await store.remove(r.old_path).catch((e) => log('avatar_remove_failed', { why: 'cleared', err: String(e).slice(0, 200) }))
  }
  return { avatar_url: null }
}

export const security = async (db: Db, user: string) =>
  unwrap(await db.rpc<Record<string, unknown>>('account_security', { p_user: user }))
