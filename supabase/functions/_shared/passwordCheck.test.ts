import { afterEach, describe, expect, it, vi } from 'vitest'
import { passwordRange } from './account.ts'
import type { Db } from './handlers.ts'
import { suspendedGate } from './admin.ts'
import { dispatch, type Ctx } from './router.ts'

const U = '00000000-0000-4000-8000-000000000001'
const ROWS = `${'0'.repeat(34)}A:3\r\n${'F'.repeat(35)}:0`

function setup(rate: unknown = true) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const db: Db = { async rpc(fn, args) { calls.push({ fn, args }); return rate as never } }
  const log = vi.fn()
  return { db, calls, log, c: { db, userId: U, live: {} as Ctx['live'], admin: {} as Ctx['admin'], log } satisfies Ctx }
}
const stub = (fn: (url: string, init: RequestInit) => Promise<Response>) => { const f = vi.fn(fn); vi.stubGlobal('fetch', f); return f }
afterEach(() => vi.unstubAllGlobals())

describe('account/password-check (sızmış parol, k-anonimlik)', () => {
  it('HIBP-yə yalnız 5 simvol gedir (doldurma ilə), cavab olduğu kimi qayıdır, jurnal boşdur', async () => {
    const f = stub(async () => new Response(ROWS))
    const { c, calls, log } = setup()
    expect(await dispatch('account/password-check', c, { prefix: 'abc1f' })).toEqual({ range: ROWS })
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0]!
    expect(url).toBe('https://api.pwnedpasswords.com/range/ABC1F')
    expect(init.headers).toEqual({ 'Add-Padding': 'true' })
    expect(init.body).toBeUndefined()
    expect(calls).toEqual([{ fn: '_user_rate', args: { p_user: U, p_bucket: 'pw_check', p_per_min: 10, p_per_day: 200 } }])
    expect(log).not.toHaveBeenCalled()
  })
  it('tam heş, parol, əlavə sahə və zədəli başlıq rədd olunur: nə baza, nə xidmət çağırılır', async () => {
    const f = stub(async () => new Response(ROWS))
    const { c, calls } = setup()
    for (const b of [{}, { prefix: '' }, { prefix: 'ABCD' }, { prefix: 'ABCDEF' }, { prefix: 'A'.repeat(40) }, { prefix: 'ABCDG' }, { prefix: 'ABCDE\n' }, { prefix: 12345 }, { prefix: '../..' },
      { prefix: 'ABCDE', password: 'x' }]) {
      await expect(dispatch('account/password-check', c, b), JSON.stringify(b)).rejects.toMatchObject({ code: 'bad_prefix', status: 400 })
    }
    expect(calls).toHaveLength(0)
    expect(f).not.toHaveBeenCalled()
  })
  it('limit dolub (və ya baza gözlənilməz cavab verib): 429, xidmət çağırılmır', async () => {
    const f = stub(async () => new Response(ROWS))
    for (const rate of [false, null]) await expect(dispatch('account/password-check', setup(rate).c, { prefix: 'ABCDE' })).rejects.toMatchObject({ code: 'rate_limited', status: 429 })
    expect(f).not.toHaveBeenCalled()
  })
  it('xidmət xətası, yad gövdə, şəbəkə: range null; jurnalda nə başlıq, nə istifadəçi', async () => {
    for (const reply of [async () => new Response('x', { status: 503 }), async () => new Response('<html>'), async () => new Response(''),
      async () => { throw new TypeError('https://api.pwnedpasswords.com/range/ABCDE failed') }]) {
      stub(reply)
      const { c, log } = setup()
      expect(await dispatch('account/password-check', c, { prefix: 'ABCDE' })).toEqual({ range: null })
      expect(log).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/ABCDE|0000-4000/)
    }
  })
  it('vaxt həddi: cavab gəlməsə sorğu kəsilir və null qayıdır', async () => {
    const { db, log } = setup()
    const hang = ((_u: string, i: RequestInit) => new Promise((_r, reject) => { i.signal!.addEventListener('abort', () => reject(i.signal!.reason)) })) as unknown as typeof fetch
    expect(await passwordRange(db, U, { prefix: 'ABCDE' }, log, { fetch: hang, timeoutMs: 10 })).toEqual({ range: null })
    expect(log).toHaveBeenCalledWith('password_range_unavailable', { why: 'TimeoutError' })
  })
  it('dayandırılmış hesab üçün bağlıdır (yalnız ixrac və silmə açıqdır)', () => {
    expect(suspendedGate('account/password-check', new Date(Date.now() + 3_600_000).toISOString())).toBeTruthy()
  })
})
