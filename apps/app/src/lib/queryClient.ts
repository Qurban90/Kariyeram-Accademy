/** Paylaşılan sorğu keşi. AuthProvider çıxış zamanı təmizləyir ki, növbəti istifadəçi köhnə məlumat görməsin. */
import { QueryClient } from '@tanstack/react-query'
import { ApiFailure } from './api'

/**
 * Sorğunun təkrar qaydası (saf). İcazə/razılıq xətalarını (4xx) təkrar etmək mənasızdır. Şəbəkə və vaxt aşımı da
 * burada təkrarlanmır: alt qat özü artıq təkrar edib (Edge `call` 3 cəhd, Supabase oxuması 1+2+4 saniyə). Əks halda
 * oflayn ekran ~25 saniyə skelet göstərirdi (D-302); indi xəta ~7 saniyəyə görünür.
 */
export function queryRetry(n: number, e: unknown): boolean {
  if (e instanceof ApiFailure) {
    if (e.status >= 400 && e.status < 500) return false
    if (e.code === 'network' || e.code === 'timeout') return false
  }
  return n < 2
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: queryRetry,
    },
  },
})