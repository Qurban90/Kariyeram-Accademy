/**
 * Qonaq onboarding məlumatının təkrar sinxronizasiyası üçün saf qərar qaydaları.
 * UI və React-dan asılı deyil; vahid testlərlə yoxlanır.
 */

export type SyncAction = 'clear' | 'sync' | 'wait'

export const SYNC_MIN_GAP_MS = 30_000

/** Avtomatik cəhd (fokus / tətbiq aktivləşəndə): yalnız lokal qonaq məlumatı varsa, gedən sorğu yoxdursa və son cəhddən ən azı 30 s keçibsə. */
export function shouldAutoSync(i: {
  action: SyncAction
  hasLocal: boolean
  busy: boolean
  lastAttemptAt: number | null
  now: number
}): boolean {
  return (
    i.action !== 'wait' &&
    i.hasLocal &&
    !i.busy &&
    (i.lastAttemptAt === null || i.now - i.lastAttemptAt >= SYNC_MIN_GAP_MS)
  )
}

/** "Göndərilmədi" sətri: yalnız 'sync' vəziyyətində, lokal məlumat varkən və son cəhd alınmayıbsa. */
export function showSyncPending(i: { action: SyncAction; hasLocal: boolean; failed: boolean }): boolean {
  return i.action === 'sync' && i.hasLocal && i.failed
}
