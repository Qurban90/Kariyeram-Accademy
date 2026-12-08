/**
 * Qonaq mini səviyyə testində server xəta kodlarının təsnifatı (saf məntiq).
 */

export type GuestFailureKind = 'offline' | 'busy' | 'unavailable'

/** Xəta kodundan (ApiFailure.code) qonaq ekranı üçün növ və "yenidən cəhd" mənalı olub-olmadığı. Mətnə baxılmır, yalnız koda. */
export function guestFailure(code: string): { kind: GuestFailureKind; retry: boolean } {
  if (code === 'network' || code === 'timeout') return { kind: 'offline', retry: true }
  if (code === 'rate_limited' || code === 'capacity') return { kind: 'busy', retry: true }
  return { kind: 'unavailable', retry: false }
}
