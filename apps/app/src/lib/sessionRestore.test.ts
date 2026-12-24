/**
 * İnternetsiz açılış (test auditi 2026-12-24, 2.1): real supabase-js klienti, saxta şəbəkə. Vaxtı keçmiş token oflayn
 * yenilənə bilmir; bu, çıxış deyil. İnternet qayıdanda kitabxananın 60 saniyəlik "uğursuz yeniləmə" keşi gözlənilmir.
 */
import { createClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetRefreshFailure, readSession } from './sessionRestore'

const KEY = 'test.auth'
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
const nowS = () => Math.floor(Date.now() / 1000)
const token = (exp: number) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp })}.eA`
const session = (exp: number, refresh: string) => ({ access_token: token(exp), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: refresh, user: { id: 'u1', aud: 'authenticated' } })

function make(stored: unknown) {
  const store = new Map<string, string>(stored ? [[KEY, JSON.stringify(stored)]] : [])
  const net = { mode: 'offline' as 'offline' | 'ok' | 'revoked' | 'down', calls: 0 }
  const client = createClient('http://auth.test', 'anon', {
    auth: {
      storageKey: KEY, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false,
      storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v) }, removeItem: (k) => { store.delete(k) } },
    },
    global: {
      fetch: async () => {
        net.calls++
        if (net.mode === 'offline') throw new TypeError('Network request failed')
        const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
        if (net.mode === 'down') return json(503, { msg: 'unavailable' })
        if (net.mode === 'revoked') return json(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' })
        return json(200, session(nowS() + 3600, 'r2'))
      },
    },
  })
  return { store, net, auth: client.auth }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })
/** Kitabxana təkrarlar arasında gözləyir (təxminən 25 s): saxta saat irəli aparılır. */
async function run<T>(p: Promise<T>): Promise<T> { await vi.advanceTimersByTimeAsync(60_000); return p }

describe('readSession', () => {
  it('saxlanmış sessiya yoxdursa: çıxış vəziyyəti, oflayn deyil', async () => {
    const { auth } = make(null)
    expect(await run(readSession(auth))).toEqual({ session: null, offline: false })
  })
  it('vaxtı keçmiş token, internet yoxdur və ya server cavab vermir: oflayn, sessiya yaddaşda qalır', async () => {
    for (const mode of ['offline', 'down'] as const) {
      const x = make(session(nowS() - 7200, 'r1'))
      x.net.mode = mode
      expect(await run(readSession(x.auth)), mode).toEqual({ session: null, offline: true })
      expect(JSON.parse(x.store.get(KEY)!).refresh_token, mode).toBe('r1')
    }
  })
  it('server refresh tokeni rədd edir: əsl çıxış', async () => {
    const x = make(session(nowS() - 7200, 'r1'))
    x.net.mode = 'revoked'
    expect(await run(readSession(x.auth))).toEqual({ session: null, offline: false })
    expect(x.store.has(KEY)).toBe(false)
  })
  it('token etibarlıdırsa internetsiz də sessiya var', async () => {
    const x = make(session(nowS() + 3600, 'r1'))
    const r = await run(readSession(x.auth))
    expect(r.session?.user.id).toBe('u1')
    expect(r.offline).toBe(false)
  })
  it('internet qayıdanda dərhal bərpa olunur (60 saniyəlik keş gözlənilmir)', async () => {
    const x = make(session(nowS() - 7200, 'r1'))
    const first = readSession(x.auth)
    await vi.advanceTimersByTimeAsync(30_000)
    expect((await first).offline).toBe(true)
    x.net.mode = 'ok'
    forgetRefreshFailure(x.auth)
    const again = readSession(x.auth)
    await vi.advanceTimersByTimeAsync(100)
    expect((await again).session?.user.id).toBe('u1')
  })
})
