/**
 * Şərh ekranı (`/feed/[event]`) üçün hadisənin növ və səviyyəsinin yoxlanması (saf funksiyalar).
 * URL parametrlərinə etibar edilmir: əvvəl bildiriş keşindəki server məlumatı, əks halda yalnız
 * serverin icazə verdiyi səviyyələr qəbul olunur.
 */
import type { InfiniteData } from '@tanstack/react-query'
import type { MilestoneKind, NotificationPage } from './social'

/** Hər nailiyyət növünün icazə verilən səviyyələri — serverdəki `_ms_levels` ilə eynidir. */
export const MILESTONE_LEVELS: Readonly<Record<MilestoneKind, readonly number[]>> = {
  solved: [50, 200, 500, 1000, 2500, 5000],
  streak: [7, 30, 100],
  exam: [80, 90, 100],
  topic_done: [1],
}

const LEVEL_RE = /^[1-9][0-9]{0,4}$/

function isMilestoneKind(v: unknown): v is MilestoneKind {
  return v === 'solved' || v === 'streak' || v === 'exam' || v === 'topic_done'
}

/** Növ və səviyyənin server qaydalarına uyğunluğunu yoxlayır; uyğun deyilsə `null` qaytarır. */
export function validAbout(kind: unknown, level: unknown): { kind: MilestoneKind; level: number } | null {
  if (!isMilestoneKind(kind)) return null
  let n: number
  if (typeof level === 'number') {
    n = level
  } else if (typeof level === 'string') {
    if (!LEVEL_RE.test(level)) return null
    n = Number(level)
  } else {
    return null
  }
  if (!Number.isInteger(n) || !MILESTONE_LEVELS[kind].includes(n)) return null
  return { kind, level: n }
}

/**
 * Hadisənin qısa xülasəsi üçün növ/səviyyəni seçir: əvvəl bildiriş keşindəki server məlumatı,
 * tapılmazsa və ya etibarsızdırsa yoxlanmış URL parametrləri, əks halda `null`.
 */
export function eventAbout(
  event: number,
  notifications: InfiniteData<NotificationPage, unknown> | undefined,
  kindParam: string | undefined,
  levelParam: string | undefined,
): { kind: MilestoneKind; level: number } | null {
  for (const page of notifications?.pages ?? []) {
    for (const n of page.items) {
      const ev = n.event
      if (!ev || ev.id !== event) continue
      const cached = validAbout(ev.kind, ev.level)
      if (cached !== null) return cached
    }
  }
  return validAbout(kindParam, levelParam)
}
