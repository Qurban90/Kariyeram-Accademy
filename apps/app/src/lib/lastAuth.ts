/**
 * Son giriş üsulu (telefon və ya e-poçt): giriş ekranında həmin seçimin üstündə "Son dəfə" nişanı göstərilir və
 * ekran o üsulla açılır. Yalnız cihazda saxlanır; ünvan və nömrənin özü saxlanmır.
 */
import { secureStorage } from './storage'

export type AuthMethod = 'phone' | 'email'
const KEY = 'karyeram.lastAuth'

export function parseMethod(raw: string | null | undefined): AuthMethod | null {
  return raw === 'phone' || raw === 'email' ? raw : null
}

export async function readLastAuth(): Promise<AuthMethod | null> {
  try { return parseMethod(await secureStorage.getItem(KEY)) } catch { return null }
}

export async function saveLastAuth(m: AuthMethod): Promise<void> {
  try { await secureStorage.setItem(KEY, m) } catch { /* yaddaş bloklanıb: nişan sadəcə görünməz */ }
}
