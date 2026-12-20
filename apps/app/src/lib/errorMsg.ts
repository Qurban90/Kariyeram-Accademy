/** Naməlum xəta dəyərindən istifadəçiyə göstəriləcək mətni çıxarır (D-302: ingiliscə xam mətn ekrana çıxmır). */
import { ApiFailure } from './api'

/** Brauzer və RN-in şəbəkə xətası mətnləri ("TypeError: Failed to fetch", "Network request failed", "Load failed"...). */
const NETWORK_RE = /failed to fetch|network|load failed|fetch ?error|connection|offline|internet/i

/**
 * Birbaşa (PostgREST/Storage) oxumanın xətasını `ApiFailure`-a çevirir ki, mətn `errorText()` ilə Azərbaycan dilində
 * gəlsin: şəbəkə → `network`, 401 və ya vaxtı bitmiş JWT → `unauthorized`, qalanı → `internal`.
 */
export function dbFailure(error: { message?: string; code?: string; status?: number } | null | undefined): ApiFailure {
  const status = typeof error?.status === 'number' ? error.status : undefined
  const message = error?.message ?? ''
  if (status === 0 || (!status && !error?.code && NETWORK_RE.test(message))) return new ApiFailure('network', 0)
  if (status === 401 || error?.code === 'PGRST301' || error?.code === 'PGRST303') return new ApiFailure('unauthorized', 401)
  return new ApiFailure('internal', status && status >= 400 ? status : 500)
}

/**
 * `ApiFailure` → onun Azərbaycan dilindəki mətni. Qalan xətalar (`TypeError`, kitabxana xətası) üçün xam `message`
 * göstərilmir: şəbəkə xətası → "İnternet bağlantısı yoxdur…", digəri → ümumi server xətası mətni.
 */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiFailure) return e.message
  const raw = e instanceof Error ? `${e.name}: ${e.message}` : typeof e === 'string' ? e : ''
  return dbFailure({ message: raw }).message
}
