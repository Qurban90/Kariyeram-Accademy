/**
 * API çağırışlarının avtomatik təkrar qaydası (saf; api.ts işlədir).
 * Şəbəkə xətası zamanı təkrar yalnız oxuma tipli (idempotent) marşrutlar üçündür.
 */

/**
 * Bir dəfə təkrar edilə bilən (təkrar zərərsizdir): answer — cavab artıq yazılıbsa server out_of_order qaytarır,
 * klient növbəti suala keçir; session/start — yeni sessiya köhnəni bağlayır.
 */
const RETRY_ONCE = new Set(['answer', 'session/start'])
/**
 * 3 cəhd. `public/diagnostic/answer` bilərəkdən YOXDUR: hər cəhd IP limitindən (dəqiqədə 10) yeyir, cavab ekranı
 * xətada testi ötürür. `public/diagnostic` (bir dəfə, testin əvvəlində) qalır.
 */
const IDEMPOTENT = new Set([
  'public/diagnostic', 'onboarding/complete', 'account/tour',
  'progress', 'question/report', 'staff/reports', 'question/next', 'session/finish', 'session/review', 'live/hands',
  'live/attendance', 'account/export', 'account/consent', 'device/claim', 'board', 'staff/analysis',
])

/** Heç vaxt təkrar olunmayan kodlar: texniki iş (əlavə yük) və girişsiz marşrutların konfiqurasiya xətaları. */
const NEVER = new Set(['maintenance', 'rate_limited', 'ip_unavailable', 'diagnostic_not_configured'])

export function attemptsFor(route: string): number {
  return IDEMPOTENT.has(route) ? 3 : RETRY_ONCE.has(route) ? 2 : 1
}

/**
 * Keçici xəta: şəbəkə, vaxt aşımı, 5xx (Edge Runtime yük altında işçini yeniləyəndə sorğu koda çatmadan 500 ala bilər).
 * 429 (limit) heç vaxt təkrar olunmur.
 */
export function isRetriable(code: string, status: number): boolean {
  if (status === 429 || NEVER.has(code)) return false
  return code === 'network' || code === 'timeout' || status >= 500
}
