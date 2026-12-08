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
  // Dalğa 3 (CONTRACTS-WAVE-3, 5.3 və 6). Oxumalar:
  'profile/get', 'profile/search', 'friends/list', 'blocks/list', 'feed/list', 'feed/comments', 'notifications/list',
  'social/summary', 'settings/get', 'account/security', 'admin/moderation/list',
  // Server idempotent sayır (təkrar eyni nəticəni verir): like `liked` vəziyyətidir, şərh `clientId` ilə bir dəfə yazılır,
  // dostluq sorğusu mövcud vəziyyəti qaytarır, ləğv/silmə/blok/ayar eyni dəyəri yenidən qoyur.
  'feed/like', 'feed/comment', 'feed/comment/delete', 'notifications/read', 'settings/privacy', 'settings/notify',
  'settings/avatar/remove', 'friend/request', 'friend/cancel', 'friend/remove', 'block',
  // Bilərəkdən YOXDUR (1 cəhd): `friend/respond` (ikinci çağırış 404 alır), `settings/profile` (dəqiqədə 3 ad limiti),
  // `settings/avatar` (hər cəhd yeni fayl və limit), `report` (dəqiqədə 5), `admin/moderation/act`.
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
