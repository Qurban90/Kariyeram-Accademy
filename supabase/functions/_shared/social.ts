import { unwrap } from './errors.ts'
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

/**
 * profile/get (ProfileView). `no` yoxdursa özü. S2-də yalnız özü; başqasının nömrəsi `404 not_found` (S3 genişləndirir).
 * Baxan həmişə tokendəndir; daxili UUID cavabda yoxdur (kart `no` ilə).
 */
export const profile = async (db: Db, store: AvatarStore | undefined, viewer: string, no: number | undefined) =>
  urls(unwrap(await db.rpc<Record<string, unknown>>('profile_view', { p_viewer: viewer, p_no: no ?? null })), store)
