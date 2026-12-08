/**
 * Profilin oxunması (saf hissə). Dalğa 2 sütunları istehsala migrasiya ilə gəlir; tətbiq ondan əvvəl yayılsa,
 * yeni sütunlu `select` PostgREST-dən "column does not exist" (42703) alır və giriş pozulardı.
 * Ona görə auth.tsx belə xətada köhnə sütun siyahısı ilə bir dəfə təkrar oxuyur və yeni sahələri buradakı qaydayla doldurur.
 */
import type { DiagnosticSummary, GuestHooks } from './api'

export const LEGACY_PROFILE_COLUMNS = 'id, display_name, student_no, role, onboarded_at, suspended_until, show_on_board'
const W2_COLUMNS = ['onboarding_done_at', 'tour_done_at', 'study_prefs', 'diagnostic_result'] as const
export const PROFILE_COLUMNS = `${LEGACY_PROFILE_COLUMNS}, ${W2_COLUMNS.join(', ')}`

export interface Profile {
  id: string
  display_name: string
  student_no: number
  role: 'student' | 'teacher' | 'admin'
  /** Razılıq (şərtlər) qəbul olunub. */
  onboarded_at: string | null
  suspended_until: string | null
  show_on_board: boolean
  /** `onboarding/complete` yazılıb (Dalğa 2). */
  onboarding_done_at: string | null
  tour_done_at: string | null
  /** Hook cavabları (server yazır; forması `GuestHooks`). */
  study_prefs: GuestHooks | null
  /** Serverin yoxladığı səviyyə testi nəticəsi. */
  diagnostic_result: DiagnosticSummary | null
  /**
   * true: baza köhnədir (Dalğa 2 migrasiyası tətbiq olunmayıb). Bu halda `onboarding_done_at = onboarded_at`
   * (migrasiyanın öz qaydası), qalan yeni sahələr null; qonaq məlumatına toxunulmur (`guest.ts` → `guestAction`).
   */
  legacy_schema: boolean
}

/** Xəta yeni sütunun bazada olmamasından irəli gəlirmi? Şəbəkə, icazə, JWT xətaları üçün false (köhnə siyahıya keçilmir). */
export function isMissingColumn(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false
  if (error.code === '42703' || error.code === 'PGRST204') return true
  const m = error.message ?? ''
  return /does not exist|could not find/i.test(m) && W2_COLUMNS.some((c) => m.includes(c))
}

/** Bazadan gələn sətri tam `Profile`-a çevirir. `legacy`: sətir köhnə sütun siyahısı ilə oxunub. */
export function normalizeProfile(row: Record<string, unknown> | null | undefined, legacy: boolean): Profile | null {
  if (!row) return null
  const base = row as unknown as Omit<Profile, (typeof W2_COLUMNS)[number] | 'legacy_schema'>
  const pick = <T>(k: string): T | null => (legacy ? null : ((row[k] as T | undefined) ?? null))
  return {
    ...base,
    onboarding_done_at: legacy ? base.onboarded_at ?? null : pick<string>('onboarding_done_at'),
    tour_done_at: pick<string>('tour_done_at'),
    study_prefs: pick<GuestHooks>('study_prefs'),
    diagnostic_result: pick<DiagnosticSummary>('diagnostic_result'),
    legacy_schema: legacy,
  }
}
