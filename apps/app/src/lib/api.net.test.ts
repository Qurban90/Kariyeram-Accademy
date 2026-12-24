import { afterEach, describe, expect, it, vi } from 'vitest'

// D-303, F2: telefonda qlobal `fetch` = `expo/fetch`; vaxt aşımında atdığı xətanın adı `Error`-dur (AbortError yox).
// api.ts-in native asılılıqları saxta modullardır; vaxt limiti testdə qısadır.
vi.mock('expo-router', () => ({ router: { replace: () => {} } }))
vi.mock('../config', () => ({ config: { apiBase: 'http://api', supabaseAnonKey: 'anon', appVersion: '1.0.0', requestTimeoutMs: 20 } }))
vi.mock('./device', () => ({ getDeviceId: async () => 'dev' }))
const auth = vi.hoisted(() => ({ session: null as null | (() => Promise<unknown>) }))
vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => auth.session?.() ?? ({ data: { session: { access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600 } } }),
      refreshSession: async () => ({ data: { session: null }, error: null }),
      signOut: async () => ({ error: null }),
    },
  },
}))

async function load() {
  vi.resetModules()
  const api = await import('./api')
  const online = await import('./online')
  return { ...api, ...online }
}

/** Siqnal ləğv olunanda verilən xəta ilə rədd edən saxta `fetch` (gedən sorğunun ləğvi). */
const abortingFetch = (makeError: () => unknown) => vi.fn((_url: string, init?: { signal?: AbortSignal }) => new Promise<Response>((_res, rej) => {
  init?.signal?.addEventListener('abort', () => rej(makeError()))
}))

afterEach(() => { vi.unstubAllGlobals(); auth.session = null })

describe('api.ts: vaxt aşımı və şəbəkə xətası (F2)', () => {
  it('vaxt aşımı: Android/iOS expo/fetch-in real mətni ("Fetch request has been canceled", ad Error) → timeout', async () => {
    const { callFile, connectivity } = await load()
    vi.stubGlobal('fetch', abortingFetch(() => new Error('fetch failed: Fetch request has been canceled')))
    await expect(callFile('library/pdf', { item: 'x' })).rejects.toMatchObject({ code: 'timeout', status: 0 })
    expect(connectivity.snapshot().state).toBe('online')
  })
  it('vaxt aşımı öz siqnalımızdan tanınır: mətn heç bir ehtiyat qaydasına uyğun gəlməsə də timeout', async () => {
    // Bu test `wasAborted(e, ctrl.signal)`-dakı siqnal yolu silinsə düşür (mətn/ad ehtiyatı bu xətanı tanımır).
    const { callFile, connectivity } = await load()
    vi.stubGlobal('fetch', abortingFetch(() => new Error('x')))
    await expect(callFile('library/pdf', { item: 'x' })).rejects.toMatchObject({ code: 'timeout', status: 0 })
    expect(connectivity.snapshot().state).toBe('online')
  })
  it('real şəbəkə xətası network kimi qaytarılır və şübhə yaradır', async () => {
    const { callFile, connectivity } = await load()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network request failed')))
    await expect(callFile('library/pdf', { item: 'x' })).rejects.toMatchObject({ code: 'network', status: 0 })
    expect(connectivity.snapshot().state).toBe('suspect')
  })
  it('vaxtı keçmiş token internetsiz yenilənmir: "yenidən daxil ol" yox, şəbəkə xətası; sessiya yoxdursa unauthorized', async () => {
    const { AuthRetryableFetchError } = await import('@supabase/supabase-js')
    const { callFile, connectivity } = await load()
    auth.session = async () => ({ data: { session: null }, error: new AuthRetryableFetchError('Network request failed', 0) })
    await expect(callFile('library/pdf', { item: 'x' })).rejects.toMatchObject({ code: 'network', status: 0 })
    expect(connectivity.snapshot().state).toBe('suspect')
    auth.session = async () => ({ data: { session: null }, error: null })
    await expect(callFile('library/pdf', { item: 'x' })).rejects.toMatchObject({ code: 'unauthorized', status: 401 })
  })
})
