/**
 * Açılışda sessiyanın oxunması (test auditi 2026-12-24, 2.1). Vaxtı keçmiş tokeni kitabxana şəbəkədə yeniləyir: internet
 * yoxdursa və ya server cavab vermirsə `getSession()` sessiyasız, amma `error` ilə qayıdır, sessiya isə yaddaşda qalır.
 * Bu hal çıxış deyil. Server refresh tokeni rədd edəndə kitabxana sessiyanı özü silir: yalnız o, çıxışdır.
 */
import { isAuthRetryableFetchError, type Session, type SupabaseClient } from '@supabase/supabase-js'

type Auth = SupabaseClient['auth']
export type Restored = { session: Session | null; offline: boolean }

/** Şəbəkə səviyyəsində (və ya server müvəqqəti cavab vermədiyi üçün) alınmayan yeniləmə. */
export const isOfflineAuthError = (error: unknown): boolean => isAuthRetryableFetchError(error)

export async function readSession(auth: Auth): Promise<Restored> {
  const { data, error } = await auth.getSession()
  return { session: data.session, offline: !data.session && isOfflineAuthError(error) }
}

/**
 * Kitabxana uğursuz yeniləməni 60 saniyə yadda saxlayır və o müddətdə serverə yenidən müraciət etmir: internet
 * qayıdanda "Yenidən cəhd" işləmirdi. Sahə kitabxananın daxilindədir; adı dəyişsə bu sətir sadəcə təsirsiz qalır
 * (bərpa bir dəqiqəyədək gecikir), `sessionRestore.test.ts` isə bunu göstərir.
 */
export function forgetRefreshFailure(auth: Auth): void {
  const a = auth as unknown as { lastRefreshFailure?: unknown }
  if (a.lastRefreshFailure) a.lastRefreshFailure = null
}
