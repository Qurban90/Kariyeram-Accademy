/**
 * Profilin oxunması (saf hissə). Hər dalğanın sütunları istehsala migrasiya ilə gəlir; tətbiq ondan əvvəl yayılsa,
 * yeni sütunlu `select` PostgREST-dən "column does not exist" (42703) alır və giriş pozulardı.
 * Ona görə auth.tsx belə xətada bir pillə köhnə sütun siyahısı ilə təkrar oxuyur (w3 → w2 → legacy) və
 * oxunmayan sahələri buradakı qaydayla doldurur.
 */
import type { DiagnosticSummary, GuestHooks } from './api'

export const LEGACY_PROFILE_COLUMNS = 'id, display_name, student_no, role, onboarded_at, suspended_until, show_on_board'
const W2_COLUMNS = ['onboarding_done_at', 'tour_done_at', 'study_prefs', 'diagnostic_result'] as const
/** Dalğa 3 (CONTRACTS-WAVE-3, 1.1). `notify` burada yoxdur: ayarlar `settings/get` ilə oxunur. */
const W3_COLUMNS = ['username', 'avatar_path', 'is_private', 'show_in_feed'] as const
/** Dalğa 2 bazası üçün siyahı (Dalğa 3 migrasiyası hələ tətbiq olunmayıb). */
export const W2_PROFILE_COLUMNS = `${LEGACY_PROFILE_COLUMNS}, ${W2_COLUMNS.join(', ')}`
/** Tam siyahı (ən yeni baza). */
export const PROFILE_COLUMNS = `${W2_PROFILE_COLUMNS}, ${W3_COLUMNS.join(', ')}`

/** Hansı sütun dəsti ilə oxunub: `w3` tam, `w2` Dalğa 3-süz baza, `legacy` Dalğa 2-siz baza. */
export type ProfileSchema = 'w3' | 'w2' | 'legacy'
/** Oxuma sırası: olmayan sütun xətasında növbəti pilləyə keçilir. */
export const PROFILE_SELECTS: readonly { schema: ProfileSchema; columns: string }[] = [
  { schema: 'w3', columns: PROFILE_COLUMNS },
  { schema: 'w2', columns: W2_PROFILE_COLUMNS },
  { schema: 'legacy', columns: LEGACY_PROFILE_COLUMNS },
]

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
  /** Dalğa 3: `@ad` (kiçik hərf), təyin olunmayıbsa null. */
  username: string | null
  /** Dalğa 3: avatar faylının yolu (`a/<uuid>.jpg`). Ünvan üçün `settings.ts` → `avatarUrl(path)`. */
  avatar_path: string | null
  /** Dalğa 3: qapalı profil. Baza köhnədirsə null (bilinmir; serverdə hələ yoxdur). */
  is_private: boolean | null
  /** Dalğa 3: nailiyyətlər dostların bülletenində görünür. Baza köhnədirsə null. */
  show_in_feed: boolean | null
  /** true: Dalğa 3 sütunları oxunub. false: sosial sahələr null-dur, sosial ekranlar serverdən `not_found`/404 ala bilər. */
  social_schema: boolean
}

/** Xəta yeni sütunun bazada olmamasından irəli gəlirmi? Şəbəkə, icazə, JWT xətaları üçün false (köhnə siyahıya keçilmir). */
export function isMissingColumn(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false
  if (error.code === '42703' || error.code === 'PGRST204') return true
  const m = error.message ?? ''
  return /does not exist|could not find/i.test(m) && [...W2_COLUMNS, ...W3_COLUMNS].some((c) => m.includes(c))
}

/**
 * Bazadan gələn sətri tam `Profile`-a çevirir. `schema`: sətir hansı sütun dəsti ilə oxunub.
 * Köhnə forma da qəbul olunur: `false` = tam siyahı (`w3`), `true` = `legacy`.
 */
export function normalizeProfile(row: Record<string, unknown> | null | undefined, schema: ProfileSchema | boolean): Profile | null {
  if (!row) return null
  const level: ProfileSchema = schema === true ? 'legacy' : schema === false ? 'w3' : schema
  const legacy = level === 'legacy'
  const social = level === 'w3'
  const base = row as unknown as Omit<Profile, (typeof W2_COLUMNS)[number] | (typeof W3_COLUMNS)[number] | 'legacy_schema' | 'social_schema'>
  const pickIf = <T>(on: boolean, k: string): T | null => (on ? ((row[k] as T | undefined) ?? null) : null)
  return {
    ...base,
    onboarding_done_at: legacy ? base.onboarded_at ?? null : pickIf<string>(true, 'onboarding_done_at'),
    tour_done_at: pickIf<string>(!legacy, 'tour_done_at'),
    study_prefs: pickIf<GuestHooks>(!legacy, 'study_prefs'),
    diagnostic_result: pickIf<DiagnosticSummary>(!legacy, 'diagnostic_result'),
    legacy_schema: legacy,
    username: pickIf<string>(social, 'username'),
    avatar_path: pickIf<string>(social, 'avatar_path'),
    is_private: pickIf<boolean>(social, 'is_private'),
    show_in_feed: pickIf<boolean>(social, 'show_in_feed'),
    social_schema: social,
  }
}
