import { describe, expect, it, vi } from 'vitest'
import { ApiError } from './errors.ts'
import type { Db } from './handlers.ts'
import { clientIp, dispatchPublic, ipKey, isPublicRoute } from './public.ts'

const Q = '11111111-1111-4111-8111-111111111111'
const KEY = 'a'.repeat(64)

function deps(responses: Record<string, unknown>, opts: { failLimiter?: boolean } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const log = vi.fn()
  const db: Db = {
    async rpc(fn, args) {
      calls.push({ fn, args })
      if (fn === 'public_rate_take' && opts.failLimiter) throw new Error('rpc public_rate_take: 500')
      return responses[fn] as never
    },
  }
  return { d: { db, key: KEY, log }, calls, log }
}

describe('girişsiz marşrutlar: marşrutun tanınması', () => {
  it('yalnız public/ prefiksi', () => {
    expect(isPublicRoute('public/diagnostic')).toBe(true)
    expect(isPublicRoute('public/diagnostic/answer')).toBe(true)
    expect(isPublicRoute('progress')).toBe(false)
    expect(isPublicRoute('xpublic/diagnostic')).toBe(false)
  })
})

describe('müştəri IP-si', () => {
  const h = (o: Record<string, string>) => new Headers(o)
  it('cf-connecting-ip, sonra x-forwarded-for-un birinci elementi, sonra x-real-ip', () => {
    expect(clientIp(h({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '198.51.100.1' }))).toBe('203.0.113.9')
    expect(clientIp(h({ 'x-forwarded-for': '198.51.100.1, 10.0.0.1' }))).toBe('198.51.100.1')
    expect(clientIp(h({ 'x-real-ip': '2001:db8::1' }))).toBe('2001:db8::1')
    expect(clientIp(h({}))).toBeNull()
  })
  it('IP formasında olmayan dəyər nəzərə alınmır', () => {
    expect(clientIp(h({ 'x-forwarded-for': 'unknown' }))).toBeNull()
    expect(clientIp(h({ 'cf-connecting-ip': '<script>', 'x-real-ip': '198.51.100.7' }))).toBe('198.51.100.7')
  })
  it('CLIENT_IP_HEADER verilibsə yalnız o başlıq oxunur', () => {
    expect(clientIp(h({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '198.51.100.1' }), 'x-forwarded-for')).toBe('198.51.100.1')
    expect(clientIp(h({ 'cf-connecting-ip': '203.0.113.9' }), 'x-forwarded-for')).toBeNull()
  })
})

describe('IP açarı (xam IP saxlanmır)', () => {
  const day1 = new Date('2026-12-08T10:00:00Z')
  it('64 simvollu hex, eyni gün eyni IP üçün sabit', async () => {
    const a = await ipKey('203.0.113.9', 's3cret', day1)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(await ipKey('203.0.113.9', 's3cret', new Date('2026-12-08T23:59:00Z'))).toBe(a)
    expect(a).not.toContain('203')
  })
  it('başqa IP, başqa gün, başqa sirr: başqa açar', async () => {
    const a = await ipKey('203.0.113.9', 's3cret', day1)
    expect(await ipKey('203.0.113.10', 's3cret', day1)).not.toBe(a)
    expect(await ipKey('203.0.113.9', 's3cret', new Date('2026-12-09T00:00:01Z'))).not.toBe(a)
    expect(await ipKey('203.0.113.9', 'başqa', day1)).not.toBe(a)
  })
  it('IP bilinmirsə ümumi "unknown" açarı (fail-closed)', async () => {
    expect(await ipKey(null, 's3cret', day1)).toBe(await ipKey(null, 's3cret', day1))
  })
})

describe('public/diagnostic və public/diagnostic/answer', () => {
  it('naməlum marşrut 404, limit sayılmır', async () => {
    const { d, calls } = deps({})
    await expect(dispatchPublic('public/x', d, {})).rejects.toMatchObject({ code: 'not_found', status: 404 })
    expect(calls).toHaveLength(0)
  })

  it('limit: hər sorğu açarla yoxlanır, aşılıbsa 429 və handler çağırılmır', async () => {
    const { d, calls } = deps({ public_rate_take: { ok: false, minute: 11, day: 11 } })
    await expect(dispatchPublic('public/diagnostic', d, {})).rejects.toMatchObject({ code: 'rate_limited', status: 429 })
    expect(calls).toEqual([{ fn: 'public_rate_take', args: { p_key: KEY } }])
  })

  it('limit funksiyası xəta verirsə sorğu keçir (fail-open) və jurnala yazılır', async () => {
    const items = { items: [] }
    const { d, log } = deps({ diagnostic_items: items }, { failLimiter: true })
    expect(await dispatchPublic('public/diagnostic', d, {})).toEqual(items)
    expect(log).toHaveBeenCalledWith('rate_limiter_error', expect.any(Object))
  })

  it('limitin gözlənilməz cavabı (məs. bad_key) da fail-open + jurnal', async () => {
    const { d, log } = deps({ public_rate_take: { error: 'bad_key' }, diagnostic_items: { items: [] } })
    expect(await dispatchPublic('public/diagnostic', d, {})).toEqual({ items: [] })
    expect(log).toHaveBeenCalledWith('rate_limiter_error', expect.any(Object))
  })

  it('public/diagnostic: sualları olduğu kimi qaytarır', async () => {
    const items = { items: [{ question: Q, subject: 'qanun', subject_name: 'Qanunvericilik', stem: 'S', options: ['a', 'b'] }] }
    const { d, calls } = deps({ public_rate_take: { ok: true }, diagnostic_items: items })
    expect(await dispatchPublic('public/diagnostic', d, {})).toEqual(items)
    expect(calls.map((c) => c.fn)).toEqual(['public_rate_take', 'diagnostic_items'])
  })

  it('public/diagnostic/answer: gövdə yoxlanır (uuid, 0..5 və ya null)', async () => {
    const res = { correct: true, correct_index: 1, explanation: 'İzah' }
    const { d, calls } = deps({ public_rate_take: { ok: true }, diagnostic_check: res })
    await expect(dispatchPublic('public/diagnostic/answer', d, { question: 'x', chosen: 1 })).rejects.toBeInstanceOf(ApiError)
    await expect(dispatchPublic('public/diagnostic/answer', d, { question: Q, chosen: 6 })).rejects.toMatchObject({ code: 'bad_chosen' })
    await expect(dispatchPublic('public/diagnostic/answer', d, { question: Q, chosen: 1.5 })).rejects.toMatchObject({ code: 'bad_chosen' })
    await expect(dispatchPublic('public/diagnostic/answer', d, { question: Q })).rejects.toMatchObject({ code: 'bad_chosen' })
    expect(await dispatchPublic('public/diagnostic/answer', d, { question: Q, chosen: 1 })).toEqual(res)
    expect(await dispatchPublic('public/diagnostic/answer', d, { question: Q, chosen: null })).toEqual(res)
    expect(calls.filter((c) => c.fn === 'diagnostic_check').map((c) => c.args)).toEqual([
      { p_question: Q, p_chosen: 1 }, { p_question: Q, p_chosen: null },
    ])
  })

  it('public/diagnostic/answer: hovuzda olmayan sual 404 not_found', async () => {
    const { d } = deps({ public_rate_take: { ok: true }, diagnostic_check: { error: 'not_found' } })
    await expect(dispatchPublic('public/diagnostic/answer', d, { question: Q, chosen: 0 })).rejects.toMatchObject({ code: 'not_found', status: 404 })
  })
})
