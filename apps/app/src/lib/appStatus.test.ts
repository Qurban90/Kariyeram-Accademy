import { afterEach, describe, expect, it, vi } from 'vitest'

// F9: açılışdakı `app_config` oxuması bağlantı göstəricisinə bildirilir. supabase və config saxtadır.
const m = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown, status: 200 as number | undefined } }))
vi.mock('../config', () => ({ config: { appVersion: '1.2.0' } }))
vi.mock('./supabase', () => ({
  supabase: { from: () => ({ select: () => ({ limit: () => ({ maybeSingle: async () => m.result }) }) }) },
}))

import { checkAppConfig, setAppStatus } from './appStatus'
import { connectivity } from './online'

afterEach(() => { vi.restoreAllMocks(); connectivity.report('ok'); setAppStatus({ kind: 'ok' }) })

describe('checkAppConfig → bağlantı göstəricisi (F9)', () => {
  it('şəbəkə xətası (postgrest status 0): şübhə bildirilir, tətbiq vəziyyəti dəyişmir', async () => {
    const report = vi.spyOn(connectivity, 'report')
    m.result = { data: null, error: { message: 'TypeError: Network request failed', code: '' }, status: 0 }
    await checkAppConfig()
    expect(report).toHaveBeenCalledWith('fail')
    expect(connectivity.snapshot().state).toBe('suspect')
  })
  it('HTTP cavabı: onlayn bildirilir (şübhə götürülür)', async () => {
    connectivity.report('fail')
    expect(connectivity.snapshot().state).toBe('suspect')
    m.result = { data: { min_version: '1.0.0', maintenance: false, message: null }, error: null, status: 200 }
    await checkAppConfig()
    expect(connectivity.snapshot().state).toBe('online')
  })
  it('ləğv olunmuş oxuma (telefon mətni) heç nə bildirmir', async () => {
    const report = vi.spyOn(connectivity, 'report')
    m.result = { data: null, error: { message: 'Error: fetch failed: Fetch request has been canceled', code: '' }, status: 0 }
    await checkAppConfig()
    expect(report).toHaveBeenCalledWith(null)
    expect(report).not.toHaveBeenCalledWith('fail')
  })
})
