import { QueryCache, onlineManager } from '@tanstack/react-query'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'

// Brauzer pəncərəsi (hadisə hədəfi) importlardan ƏVVƏL qurulur: react-query-nin öz dinləyicisi qurulsaydı (yəni
// queryClient.ts-dəki əvəzetmə olmasaydı) `offline` hadisəsi onu oflayn edərdi və aşağıdakı test düşərdi.
const win = vi.hoisted(() => {
  const w = new EventTarget()
  ;(globalThis as { window?: unknown }).window = w
  return w
})
afterAll(() => { delete (globalThis as { window?: unknown }).window })

// queryClient.ts api.ts-i (native modullar) yükləyir: saxta modullar.
vi.mock('expo-router', () => ({ router: { replace: () => {} } }))
vi.mock('../config', () => ({ config: { apiBase: 'http://api', supabaseAnonKey: 'anon', appVersion: '1.0.0', requestTimeoutMs: 5000 } }))
vi.mock('./device', () => ({ getDeviceId: async () => 'dev' }))
vi.mock('./supabase', () => ({ supabase: { auth: {} } }))

import { connectivity } from './online'
import { queryClient } from './queryClient'

describe('react-query ilə bağlantı (D-303, F11)', () => {
  // Tək nüsxəli vəziyyət və casus test düşsə də sızmasın.
  afterEach(() => { vi.restoreAllMocks(); connectivity.report('ok') })

  it('QueryCache.onOnline (react-query-də @internal) mövcuddur: yeniləmədə itsə bu test düşür', () => {
    expect(typeof QueryCache.prototype.onOnline).toBe('function')
    expect(typeof queryClient.getQueryCache().onOnline).toBe('function')
  })
  it('react-query brauzerin offline hadisəsinə qulaq asmır (öz dinləyicisi boş dinləyici ilə əvəz olunub)', () => {
    const unsub = onlineManager.subscribe(() => {})
    try {
      win.dispatchEvent(new Event('offline'))
      expect(onlineManager.isOnline()).toBe(true)
    } finally {
      unsub()
    }
  })
  it('oflayn → onlayn keçidində onOnline bir dəfə çağırılır; şübhə → onlayn keçidində yox', () => {
    const spy = vi.spyOn(queryClient.getQueryCache(), 'onOnline')
    connectivity.browserOffline()
    expect(onlineManager.isOnline()).toBe(true)
    connectivity.report('ok')
    connectivity.report('ok')
    expect(spy).toHaveBeenCalledTimes(1)
    connectivity.report('fail')
    connectivity.report('ok')
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
