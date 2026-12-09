/**
 * Tətbiq turunun statusu (T5). İki mənbə: profildəki `tour_done_at` (server) və lokal açar `karyeram.tour.done`.
 * Lokal açar əvvəl yazılır: şəbəkə olmasa da tur ikinci dəfə avtomatik açılmır.
 *
 * Lokal açar hesaba bağlıdır: dəyəri `u:<istifadəçi id>`-dir. Eyni telefonda ikinci hesab birincinin açarını
 * "yoxdur" sayır (onun turu öz server bayrağına görə açılır). Köhnə yığımların ümumi dəyəri `'1'` bir dəfə cari
 * istifadəçi üçün keçərli sayılır və onun adına yenidən yazılır. Çıxışda (`signOutEverywhere`) açar silinir.
 */
import { setTourDone } from './api'
import { secureStorage } from './storage'
import { supabase } from './supabase'

export const TOUR_KEY = 'karyeram.tour.done'
/** Köhnə (hesaba bağlı olmayan) dəyər. */
const LEGACY_VALUE = '1'
const SCOPE_PREFIX = 'u:'

/** Tur yalnız hər ikisi boşdursa avtomatik açılır. "Təkrar izlə" bu funksiyadan asılı deyil (UI turu özü açır). */
export function shouldShowTour(profileTourDoneAt: string | null | undefined, localFlag: string | null): boolean {
  return !profileTourDoneAt && !localFlag
}

/** Hesaba bağlı lokal dəyər. */
export function scopedTourValue(userId: string): string {
  return `${SCOPE_PREFIX}${userId}`
}

/**
 * Saxlanan dəyərin cari istifadəçi üçün mənası (saf). `flag`: `shouldShowTour`-a gedən dəyər (`'1'` və ya null).
 * `rewrite`: köhnə `'1'` dəyəri cari istifadəçinin adına yenidən yazılmalıdır.
 */
export function tourFlagFor(stored: string | null, userId: string | null): { flag: string | null; rewrite: boolean } {
  if (!stored) return { flag: null, rewrite: false }
  if (stored === LEGACY_VALUE) return { flag: LEGACY_VALUE, rewrite: userId !== null }
  if (stored.startsWith(SCOPE_PREFIX) && stored.length > SCOPE_PREFIX.length && userId !== null && stored.slice(SCOPE_PREFIX.length) === userId) {
    return { flag: LEGACY_VALUE, rewrite: false }
  }
  return { flag: null, rewrite: false }
}

/** Cari istifadəçinin ID-si (sessiya yoxdursa və ya oxunmursa null). */
async function currentUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession()
    return data.session?.user.id ?? null
  } catch {
    return null
  }
}

/** Lokal açarı oxuyur (`shouldShowTour`-un ikinci arqumenti): bu istifadəçi üçün yazılıbsa `'1'`, yoxsa null. */
export async function readTourFlag(): Promise<string | null> {
  try {
    const stored = await secureStorage.getItem(TOUR_KEY)
    const userId = await currentUserId()
    const r = tourFlagFor(stored, userId)
    if (r.rewrite && userId) {
      try { await secureStorage.setItem(TOUR_KEY, scopedTourValue(userId)) } catch { /* növbəti oxunuşda yenə cəhd */ }
    }
    return r.flag
  } catch {
    return null
  }
}

/** Tur bitdi və ya "Keç": əvvəl lokal açar (hesaba bağlı), sonra server (`account/tour`, done=true). Heç vaxt atmır. */
export async function markTourDone(): Promise<void> {
  const userId = await currentUserId()
  try { await secureStorage.setItem(TOUR_KEY, userId ? scopedTourValue(userId) : LEGACY_VALUE) } catch { /* yaddaş bloklanıb: server yenə yazılır */ }
  try { await setTourDone(true) } catch { /* şəbəkə: lokal açar kifayətdir, növbəti dəfə tur açılmır */ }
}

/** "Təkrar izlə": lokal açar silinir, serverə done=false gedir. Heç vaxt atmır. */
export async function resetTour(): Promise<void> {
  try { await secureStorage.removeItem(TOUR_KEY) } catch { /* yaddaş bloklanıb */ }
  try { await setTourDone(false) } catch { /* şəbəkə: profil köhnə qalır, UI turu yenə də açır */ }
}

/**
 * `resetTour` kimi, amma server xətasını UI-ya ötürür: lokal açar yenə də silinir, sonra `setTourDone(false)`-un
 * xətası (`ApiFailure`) atılır ki, UI "alınmadı" göstərə bilsin.
 */
export async function resetTourStrict(): Promise<void> {
  try { await secureStorage.removeItem(TOUR_KEY) } catch { /* yaddaş bloklanıb */ }
  await setTourDone(false)
}
