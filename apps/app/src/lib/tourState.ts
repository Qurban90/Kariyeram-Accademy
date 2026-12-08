/**
 * Tətbiq turunun statusu (T5). İki mənbə: profildəki `tour_done_at` (server) və lokal açar `karyeram.tour.done`.
 * Lokal açar əvvəl yazılır: şəbəkə olmasa da tur ikinci dəfə avtomatik açılmır.
 */
import { setTourDone } from './api'
import { secureStorage } from './storage'

export const TOUR_KEY = 'karyeram.tour.done'

/** Tur yalnız hər ikisi boşdursa avtomatik açılır. "Təkrar izlə" bu funksiyadan asılı deyil (UI turu özü açır). */
export function shouldShowTour(profileTourDoneAt: string | null | undefined, localFlag: string | null): boolean {
  return !profileTourDoneAt && !localFlag
}

/** Lokal açarı oxuyur (`shouldShowTour`-un ikinci arqumenti). Yaddaş oxunmasa null. */
export async function readTourFlag(): Promise<string | null> {
  try { return await secureStorage.getItem(TOUR_KEY) } catch { return null }
}

/** Tur bitdi və ya "Keç": əvvəl lokal açar '1', sonra server (`account/tour`, done=true). Heç vaxt atmır. */
export async function markTourDone(): Promise<void> {
  try { await secureStorage.setItem(TOUR_KEY, '1') } catch { /* yaddaş bloklanıb: server yenə yazılır */ }
  try { await setTourDone(true) } catch { /* şəbəkə: lokal açar kifayətdir, növbəti dəfə tur açılmır */ }
}

/** "Təkrar izlə": lokal açar silinir, serverə done=false gedir. Heç vaxt atmır. */
export async function resetTour(): Promise<void> {
  try { await secureStorage.removeItem(TOUR_KEY) } catch { /* yaddaş bloklanıb */ }
  try { await setTourDone(false) } catch { /* şəbəkə: profil köhnə qalır, UI turu yenə də açır */ }
}
