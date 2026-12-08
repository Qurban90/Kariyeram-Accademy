/**
 * Paket nişanı (`premium-badge`, DECISIONS S1/H2). Klientdə yalnız göstərmək üçündür: giriş icazəsini server yoxlayır.
 * Pulsuz mərhələ (`app_config.free_access`) nişan VERMİR: burada yalnız real abunə sətirləri sayılır.
 */
import type { Enrollment } from './queries'

/** Ən azı bir abunənin `access_until` vaxtı `now`-dan sonradırsa true. Bərabər, keçmiş, boş və zədəli tarix: false. */
export function isPremium(enrollments: readonly Enrollment[] | null | undefined, now: Date): boolean {
  const t = now.getTime()
  return (enrollments ?? []).some((e) => typeof e?.access_until === 'string' && Date.parse(e.access_until) > t)
}
