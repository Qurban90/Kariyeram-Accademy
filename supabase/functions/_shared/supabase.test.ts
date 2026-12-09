import { afterEach, describe, expect, it, vi } from 'vitest'
import { getUser, lookupUser, restDb } from './supabase.ts'

afterEach(() => vi.unstubAllGlobals())

describe('restDb', () => {
  it('bağlantı qırılanda bir dəfə təkrar edir', async () => {
    const f = vi.fn()
      .mockRejectedValueOnce(new TypeError('connection reset'))
      .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', f)
    expect(await restDb({ url: 'http://x', serviceKey: 'k' }).rpc('fn', {})).toEqual({ ok: true })
    expect(f).toHaveBeenCalledTimes(2)
  })
  it('HTTP xətası və ikinci qırılma təkrar edilmir', async () => {
    const f = vi.fn().mockResolvedValue(new Response('boom', { status: 500 }))
    vi.stubGlobal('fetch', f)
    await expect(restDb({ url: 'http://x', serviceKey: 'k' }).rpc('fn', {})).rejects.toThrow(/500/)
    expect(f).toHaveBeenCalledTimes(1)
    const g = vi.fn().mockRejectedValue(new TypeError('down'))
    vi.stubGlobal('fetch', g)
    await expect(restDb({ url: 'http://x', serviceKey: 'k' }).rpc('fn', {})).rejects.toThrow(TypeError)
    expect(g).toHaveBeenCalledTimes(2)
  })
})

describe('lookupUser (Gate 3: hesab silmənin itən cavabı)', () => {
  const cfg = { url: 'http://x', serviceKey: 'k' }
  const res = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  it('GoTrue user_not_found (imza düzgün, istifadəçi yoxdur) → gone', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res(403, { code: 403, error_code: 'user_not_found', msg: 'User from sub claim in JWT does not exist' })))
    expect(await lookupUser(cfg, 'a.b.c')).toEqual({ user: null, gone: true })
    expect(await getUser(cfg, 'a.b.c')).toBeNull()
  })
  it('köhnə GoTrue formatı (code sətir) də tanınır', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res(404, { code: 'user_not_found', message: 'User not found' })))
    expect((await lookupUser(cfg, 'a.b.c')).gone).toBe(true)
  })
  it('başqa rədd (müddət, imza, ləğv olunmuş sessiya, 5xx, zədəli gövdə) → gone: false', async () => {
    for (const r of [res(403, { error_code: 'bad_jwt' }), res(403, { error_code: 'session_not_found' }), res(401, { msg: 'invalid JWT' }),
                     res(500, { error_code: 'user_not_found' }), res(403, 'not json')]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(r))
      expect(await lookupUser(cfg, 'a.b.c')).toEqual({ user: null, gone: false })
    }
  })
  it('uğur: istifadəçi və aal', async () => {
    const payload = btoa(JSON.stringify({ aal: 'aal2' })).replace(/=+$/, '')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res(200, { id: 'u1', banned_until: null, factors: [{ status: 'verified' }] })))
    expect(await lookupUser(cfg, `h.${payload}.s`)).toEqual({ user: { id: 'u1', bannedUntil: null, aal: 'aal2', hasMfa: true }, gone: false })
  })
})
