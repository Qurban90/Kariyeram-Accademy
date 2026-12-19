/**
 * Tələbənin öz imtahan tarixi (ilk açılışda və ya Əsas ekranda seçilir). Yalnız telefonda saxlanır (`secureStorage`):
 * serverə yazılmır, "İmtahana N gün" nişanı üçündür. Tarix "İİİİ-AA-GG" formatındadır.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { secureStorage } from './storage'

const KEY = 'karyeram.examDate'

/** "GG.AA.İİİİ" (və ya rəqəmlər, nöqtəsiz) → "İİİİ-AA-GG"; səhv və ya keçmiş tarix → null. */
export function parseDate(input: string, today = new Date()): string | null {
  const d = input.replace(/\D/gu, '')
  if (d.length !== 8) return null
  const day = Number(d.slice(0, 2)), mon = Number(d.slice(2, 4)), year = Number(d.slice(4))
  const dt = new Date(Date.UTC(year, mon - 1, day))
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== mon - 1 || dt.getUTCDate() !== day) return null
  const iso = dt.toISOString().slice(0, 10)
  if (daysUntil(iso, today) < 0 || year > today.getFullYear() + 3) return null
  return iso
}

/** Yazılan rəqəmlərə nöqtə qoyur: "2401" → "24.01", "24012027" → "24.01.2027". */
export function maskDate(input: string): string {
  const d = input.replace(/\D/gu, '').slice(0, 8)
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('.')
}

/** Bu gündən imtahan gününə qədər tam gün (yerli tarixlə; imtahan günü = 0). */
export function daysUntil(iso: string, today = new Date()): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  const a = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((Date.UTC(y, m - 1, d) - a) / 86_400_000)
}

export async function readExamDate(): Promise<string | null> {
  try { return await secureStorage.getItem(KEY) } catch { return null }
}

export async function saveExamDate(iso: string | null): Promise<void> {
  try { if (iso) await secureStorage.setItem(KEY, iso); else await secureStorage.removeItem(KEY) } catch { /* yaddaş bloklanıb */ }
}

export function useExamDate() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['examDate'], queryFn: readExamDate, staleTime: Infinity })
  const set = async (iso: string | null) => { await saveExamDate(iso); qc.setQueryData(['examDate'], iso) }
  return { date: q.data ?? null, set }
}
