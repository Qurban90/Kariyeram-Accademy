/**
 * Sayğacların göndərilməsi (ADR 0020): 5 dəqiqədən bir, tətbiq arxa plana keçəndə və xətadan 5 saniyə sonra. Yalnız sessiya varsa
 * (marşrut giriş tələb edir; serverdə istifadəçi yazılmır). Heç vaxt atmır və ekranı gözlətmir. Vebdə tutulmayan xətaları da tutur.
 */
import { AppState, Platform } from 'react-native'
import { config, configError } from '../config'
import { ApiFailure, call } from './api'
import { onMetricError, pendingMetrics, putBack, takeBatch, trackError } from './metrics'
import { supabase } from './supabase'

const EVERY_MS = 5 * 60_000
const ERROR_DELAY_MS = 5_000
let installed = false
let sending = false
/** Server marşrutu tanımır (köhnə server): bu işə salmada bir də cəhd edilmir. */
let off = false

export async function flushMetrics(): Promise<void> {
  if (sending || off || pendingMetrics() === 0) return
  sending = true
  try {
    const { data } = await supabase.auth.getSession()
    if (!data.session) return
    const items = takeBatch()
    try {
      await call('client/metrics', { platform: Platform.OS, version: config.appVersion, items })
    } catch (e) {
      if (e instanceof ApiFailure && e.status >= 400 && e.status < 500) off = e.code === 'not_found'
      else putBack(items)
    }
  } catch { /* sessiya oxunmadı: növbəti dəfə */ } finally { sending = false }
}

export function installMetrics(): void {
  if (installed || configError) return
  installed = true
  let soon: ReturnType<typeof setTimeout> | null = null
  setInterval(() => { void flushMetrics() }, EVERY_MS)
  onMetricError(() => { soon ??= setTimeout(() => { soon = null; void flushMetrics() }, ERROR_DELAY_MS) })
  AppState.addEventListener('change', (s) => { if (s !== 'active') void flushMetrics() })
  if (Platform.OS !== 'web' || typeof window === 'undefined') return
  const seen = (e: unknown, fallback: unknown) => {
    const err = e as { name?: unknown; message?: unknown; code?: unknown } | null
    trackError(`js:${typeof err?.name === 'string' ? err.name : 'Error'}`, err?.message ?? err?.code ?? fallback)
  }
  window.addEventListener('error', (ev) => seen(ev.error, ev.message))
  window.addEventListener('unhandledrejection', (ev) => seen(ev.reason, 'rejection'))
}
