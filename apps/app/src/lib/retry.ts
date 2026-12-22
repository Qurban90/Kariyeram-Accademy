/**
 * API çağırışlarının avtomatik təkrar qaydası (saf; api.ts işlədir).
 * Şəbəkə xətası zamanı təkrar yalnız oxuma tipli (idempotent) marşrutlar üçündür.
 */

/**
 * Bir dəfə təkrar edilə bilən (təkrar zərərsizdir): answer — cavab artıq yazılıbsa server out_of_order qaytarır,
 * klient növbəti suala keçir; session/start — yeni sessiya köhnəni bağlayır; lesson/ticket — itən bilet işlənmədən köhnəlir.
 */
const RETRY_ONCE = new Set(['answer', 'session/start', 'lesson/ticket'])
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

/** `account/delete` üçün ən çox cəhd (bir çağırış daxilində). Server hazırlığı idempotentdir (S5). */
export const DELETE_ATTEMPTS = 3

/**
 * `account/delete` cəhdinin nəticəsi (saf). `error` null = uğur. `maybeDeleted`: əvvəlki cəhd serverə çatmış ola bilər
 * (şəbəkə, vaxt aşımı, 5xx: hesab silinib, cavab itib). Digər 4xx (`mfa_required`, `last_admin`, 429...) server
 * cavabıdır, hesab yerindədir: xəta, kod dəyişmir. `attempt`: bu çağırışdakı cəhdin nömrəsi (0-dan).
 *
 * 401 (Gate 3): 401 özü silinmənin sübutu DEYİL (token yenilənməsi şəbəkədən düşə, sessiya başqa yerdən ləğv oluna bilər).
 * `userGone` = hesabın yox olduğuna sübut: API-nin istifadəçi yoxlaması `reason: user_not_found` qaytarıb VƏ token
 * yenilənməsi də GoTrue tərəfindən 4xx ilə rədd olunub (api.ts `request`). Qayda:
 *   - `userGone` → `done` (hesab yoxdur; əvvəlki cəhd çatıb və ya başqa yolla silinib).
 *   - sübut yoxdur, əvvəlki cəhd serverə çatmış ola bilər → `unknown` (silinib-silinmədiyi bilinmir; iz qalır ki, sonrakı
 *     əl ilə təkrar sübutla `done` ola bilsin). UI: "nəticə təsdiqlənmədi, yenidən yoxla".
 *   - sübut yoxdur, əvvəl belə cəhd olmayıb → `fail` (həqiqətən girişsiz).
 */
export function deleteAccountStep(
  error: { code: string; status: number; userGone?: boolean } | null,
  maybeDeleted: boolean,
  attempt: number,
): { outcome: 'done' | 'retry' | 'fail' | 'unknown'; maybeDeleted: boolean } {
  if (!error) return { outcome: 'done', maybeDeleted: false }
  if (error.status === 401) {
    if (error.userGone === true) return { outcome: 'done', maybeDeleted: false }
    return maybeDeleted ? { outcome: 'unknown', maybeDeleted: true } : { outcome: 'fail', maybeDeleted: false }
  }
  if (isRetriable(error.code, error.status)) return { outcome: attempt + 1 < DELETE_ATTEMPTS ? 'retry' : 'fail', maybeDeleted: true }
  return { outcome: 'fail', maybeDeleted: false }
}

/** GoTrue-nun "istifadəçi/sessiya yoxdur" sinfi rədd kodları (token yenilənməsi). Şəbəkə/5xx və lokal "sessiya yoxdur" bura düşmür. */
const GONE_REFRESH_CODES = new Set(['refresh_token_not_found', 'user_not_found', 'session_not_found'])

/**
 * 401-dən sonra hesabın həqiqətən yox olduğuna sübut (saf; api.ts `request` hesablayır, `deleteAccountStep` işlədir):
 * API-nin istifadəçi yoxlaması `reason: user_not_found` (imza düzgün, istifadəçi yoxdur) VƏ token yenilənməsi GoTrue
 * tərəfindən bu sinif kodla rədd olunub. Yenilənmə şəbəkədən düşübsə (kod yoxdur, status 0/5xx) sübut yoxdur.
 */
export function authGoneEvidence(apiReason: unknown, refreshError: { code?: string | null; status?: number } | null | undefined): boolean {
  return apiReason === 'user_not_found' && !!refreshError && typeof refreshError.code === 'string' && GONE_REFRESH_CODES.has(refreshError.code)
}
