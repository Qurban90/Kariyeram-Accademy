/** Paylaşılan sorğu keşi. AuthProvider çıxış zamanı təmizləyir ki, növbəti istifadəçi köhnə məlumat görməsin. */
import { QueryClient, onlineManager } from '@tanstack/react-query'
import { ApiFailure } from './api'
import { connectivity, onReconnect } from './online'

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

/**
 * Bağlantı (D-303). react-query heç vaxt "oflayn" sayılmır: öz brauzer dinləyicisi boş dinləyici ilə əvəz olunur və
 * `setOnline(false)` heç yerdə çağırılmır. Səbəb: oflayn rejimdə react-query sorğuları dayandırır (`paused`), bizim
 * vəziyyət isə təxmindir; səhv təxmin tətbiqi dondurmamalıdır. Sorğu oflaynda adi qaydada düşür və xəta qutusu görünür.
 * İnternet qayıdanda (`online.ts`: oflayn → onlayn) react-query-nin öz "yenidən qoşulma" addımı əl ilə çağırılır:
 * aktiv və köhnəlmiş sorğular `refetchOnReconnect` qaydası ilə yenilənir.
 */
// Boş dinləyici react-query-nin öz brauzer `online`/`offline` dinləyicisini əvəz edir (query-core 5 `OnlineManager`:
// `setEventListener` öz qurulmasını saxlayır, sonrakı abunələr də onu işlədir). Təmizləmə funksiyası qaytarılır ki,
// hər abunədə qurulma təkrar çağırılmasın (`#cleanup` boş qalsa `onSubscribe` onu yenidən çağırır; zərərsizdir).
onlineManager.setEventListener(() => () => undefined)
// `QueryCache.onOnline` react-query-də `@internal` işarəlidir: `queryClient.test.ts` onun varlığını yoxlayır ki,
// yeniləmədə itsə CI dərhal düşsün.
onReconnect(connectivity, () => { queryClient.getQueryCache().onOnline() })