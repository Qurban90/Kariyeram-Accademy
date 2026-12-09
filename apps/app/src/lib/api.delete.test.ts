import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Gate 3, Minor 7: hesab silmənin itən cavabından sonra 401 yalnız sübutla uğurdur. api.ts-in şəbəkə və native
// asılılıqları saxta modullardır; fetch və token yenilənməsi hər ssenaridə ayrıca qurulur.
const m = vi.hoisted(() => ({ refresh: { data: { session: null as unknown }, error: null as unknown } }))
vi.mock('expo-router', () => ({ router: { replace: () => {} } }))
vi.mock('../config', () => ({ config: { apiBase: 'http://api', supabaseAnonKey: 'anon', appVersion: '1.0.0', requestTimeoutMs: 5000 } }))
vi.mock('./device', () => ({ getDeviceId: async () => 'dev' }))
vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600 } } }),
      refreshSession: async () => m.refresh,
      signOut: async () => ({ error: null }),
    },
  },
}))

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

async function load() {
  vi.resetModules()
  return await import('./api')
}

beforeEach(() => { m.refresh = { data: { session: null }, error: null } })
afterEach(() => vi.unstubAllGlobals())

describe('account/delete: itən cavabdan sonra 401 (Gate 3)', () => {
  it('itən cavab + API user_not_found + yenilənmə GoTrue tərəfindən rədd → silinib ({deleted: true})', async () => {
    const { api } = await load()
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new TypeError('connection reset'))
      .mockResolvedValueOnce(json(401, { error: 'unauthorized', reason: 'user_not_found' })))
    m.refresh = { data: { session: null }, error: { code: 'refresh_token_not_found', status: 400 } }
    await expect(api.deleteAccount('SİL')).resolves.toEqual({ deleted: true })
  })

  it('itən cavab + 401, amma token yenilənməsi şəbəkədən düşüb → uğur DEYİL: delete_unconfirmed', async () => {
    const { api } = await load()
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new TypeError('connection reset'))
      .mockResolvedValueOnce(json(401, { error: 'unauthorized', reason: 'user_not_found' })))
    m.refresh = { data: { session: null }, error: { status: 0 } }
    await expect(api.deleteAccount('SİL')).rejects.toMatchObject({ code: 'delete_unconfirmed', status: 401 })
  })

  it('itən cavab + səbəbsiz 401 (token etibarsız, hesab bəlkə yerindədir) → delete_unconfirmed', async () => {
    const { api } = await load()
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new TypeError('connection reset'))
      .mockResolvedValueOnce(json(401, { error: 'unauthorized' })))
    m.refresh = { data: { session: null }, error: { code: 'refresh_token_not_found', status: 400 } }
    await expect(api.deleteAccount('SİL')).rejects.toMatchObject({ code: 'delete_unconfirmed' })
  })

  it('ilk cəhddə sübutsuz 401: unauthorized xətası (dəyişməyib)', async () => {
    const { api } = await load()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json(401, { error: 'unauthorized' })))
    await expect(api.deleteAccount('SİL')).rejects.toMatchObject({ code: 'unauthorized', status: 401, userGone: false })
  })

  it('uğurlu cavab olduğu kimi qaytarılır', async () => {
    const { api } = await load()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json(200, { deleted: true, at: 'x' })))
    await expect(api.deleteAccount('SİL')).resolves.toEqual({ deleted: true, at: 'x' })
  })
})
