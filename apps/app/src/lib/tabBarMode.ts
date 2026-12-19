/**
 * Sürüşdürəndə kiçilən tab bar (Instagram analizi 2, P2): yalnız uzun siyahılarda (Bülleten). Aşağı sürüşəndə tab bar
 * yığcam olur (etiketlər gizlənir, hündürlük azalır), yuxarı sürüşəndə və ekrandan çıxanda adi halına qayıdır.
 */
import { useSyncExternalStore } from 'react'

let compact = false
const subs = new Set<() => void>()

export function setTabCompact(v: boolean): void {
  if (compact === v) return
  compact = v
  subs.forEach((f) => f())
}

export function useTabCompact(): boolean {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => compact, () => false)
}

/** Sürüşmə istiqamətindən qərar: 12 px-dən az titrəmə sayılmır, ən yuxarıda (80 px) həmişə adi hal. */
export function nextCompact(prevY: number, y: number, now: boolean): boolean {
  if (y < 80) return false
  if (y - prevY > 12) return true
  if (prevY - y > 12) return false
  return now
}
