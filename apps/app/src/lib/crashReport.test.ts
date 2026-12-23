import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sentry = vi.hoisted(() => ({
  init: vi.fn(), captureException: vi.fn(),
  reactNativeErrorHandlersIntegration: vi.fn((o: unknown) => ({ name: 'ReactNativeErrorHandlers', o })),
}))
vi.mock('@sentry/react-native', () => sentry)

const load = async (dsn: string, dev = false) => {
  vi.stubEnv('EXPO_PUBLIC_SENTRY_DSN', dsn)
  vi.stubGlobal('__DEV__', dev)
  vi.resetModules()
  return import('./crashReport.native')
}
beforeEach(() => { vi.clearAllMocks(); sentry.init.mockImplementation(() => undefined) })
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('çökmə hesabatının qoşulması', () => {
  it('DSN yoxdursa və ya inkişaf rejimidirsə SDK işə düşmür, xəta göndərilmir', async () => {
    for (const [dsn, dev] of [['', false], ['  ', false], ['https://k@o1.ingest.de.sentry.io/1', true]] as const) {
      const m = await load(dsn, dev)
      expect(m.initCrashReport()).toBe(false)
      m.reportCrash(new Error('x'), 'js_fatal')
    }
    expect(sentry.init).not.toHaveBeenCalled()
    expect(sentry.captureException).not.toHaveBeenCalled()
  })

  it('DSN varsa bir dəfə, şəxsi məlumatsız qoşulur', async () => {
    const m = await load('https://k@o1.ingest.de.sentry.io/1')
    expect(m.initCrashReport()).toBe(true)
    m.initCrashReport()
    expect(sentry.init).toHaveBeenCalledTimes(1)
    const o = sentry.init.mock.calls[0]![0]
    expect(o).toMatchObject({ sendDefaultPii: false, attachScreenshot: false, enableAutoSessionTracking: false, enableAutoPerformanceTracing: false, maxBreadcrumbs: 0 })
    expect(o.beforeBreadcrumb()).toBeNull()
    expect(o.beforeSend({ event_id: 'e', user: { email: 'a@b.az' } })).toEqual({ event_id: 'e', contexts: {} })
    // Qlobal xəta tutucusu bir dənədir (diag.ts): SDK-nınkı söndürülüb.
    const list = o.integrations([{ name: 'ReactNativeErrorHandlers' }, { name: 'DebugSymbolicator' }])
    expect(list.map((i: { name: string }) => i.name)).toEqual(['DebugSymbolicator', 'ReactNativeErrorHandlers'])
    expect(list[1].o).toMatchObject({ onerror: false, onunhandledrejection: true })
    m.reportCrash(new Error('x'), 'render')
    expect(sentry.captureException).toHaveBeenCalledTimes(1)
  })

  it('SDK xəta atsa tətbiq dayanmır', async () => {
    sentry.init.mockImplementation(() => { throw new Error('native modul yoxdur') })
    const m = await load('https://k@o1.ingest.de.sentry.io/1')
    expect(m.initCrashReport()).toBe(false)
    expect(() => m.reportCrash(new Error('x'), 'render')).not.toThrow()
  })
})
