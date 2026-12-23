/** Əsas ekranda axırıncı seçilmiş fənn: tətbiq yenidən açılanda yol həmin fəndən davam edir. Yaddaş xətası axını dayandırmır. */
import { secureStorage } from './storage'

export const HOME_SUBJECT_KEY = 'karyeram.home.subject'

export async function readHomeSubject(): Promise<string | null> {
  try { return await secureStorage.getItem(HOME_SUBJECT_KEY) } catch { return null }
}
export async function saveHomeSubject(id: string): Promise<void> {
  try { await secureStorage.setItem(HOME_SUBJECT_KEY, id) } catch { /* yaddaş bloklanıb */ }
}
