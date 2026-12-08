import { describe, expect, it, vi } from 'vitest'
import { ApiError } from './errors.ts'
import type { Db } from './handlers.ts'
import { clientIp, handlePublic, ipKey, isPublicRoute, parseIp, rateBucket } from './public.ts'

const Q = '11111111-1111-4111-8111-111111111111'
const SALT = 'x'.repeat(40)
const h = (o: Record<string, string>) => new Headers(o)

function deps(responses: Record<string, unknown>, opts: { failLimiter?: boolean; secret?: string; ipHeader?: string } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const log = vi.fn()
  const db: Db = {
    async rpc(fn, args) {
      calls.push({ fn, args })
      if (fn === 'public_rate_take' && opts.failLimiter) throw new Error('rpc public_rate_take: 500')
      return responses[fn] as never
    },
  }
  const d = { db, secret: 'secret' in opts ? opts.secret : SALT, ipHeader: opts.ipHeader, log, now: new Date('2026-12-08T10:00:00Z') }
  return { d, calls, log }
}
const req = (body: unknown, headers: Record<string, string> = { 'cf-connecting-ip': '203.0.113.9' }) => ({ headers: h(headers), body })

describe('girişsiz marşrutlar: marşrutun tanınması', () => {
  it('yalnız public/ prefiksi', () => {
    expect(isPublicRoute('public/diagnostic')).toBe(true)
    expect(isPublicRoute('public/diagnostic/answer')).toBe(true)
    expect(isPublicRoute('progress')).toBe(false)
    expect(isPublicRoute('xpublic/diagnostic')).toBe(false)
  })
})

describe('IP ünvanının oxunması (parseIp)', () => {
  it('IPv4, IPv4:port', () => {
    expect(parseIp('203.0.113.9')).toEqual({ v: 4, addr: '203.0.113.9' })
    expect(parseIp(' 203.0.113.9:51234 ')).toEqual({ v: 4, addr: '203.0.113.9' })
    expect(parseIp('256.1.1.1')).toBeNull()
    expect(parseIp('1.2.3')).toBeNull()
  })
  it('IPv6: sıxılmış, böyük hərf, mötərizəli, port ilə; kanonik forma', () => {
    const full = '2001:0db8:0000:0000:0000:0000:0000:0001'
    expect(parseIp('2001:db8::1')).toEqual({ v: 6, addr: full })
    expect(parseIp('2001:DB8:0:0::1')).toEqual({ v: 6, addr: full })
    expect(parseIp('[2001:db8::1]')).toEqual({ v: 6, addr: full })
    expect(parseIp('[2001:db8::1]:443')).toEqual({ v: 6, addr: full })
    expect(parseIp('::1')).toEqual({ v: 6, addr: '0000:0000:0000:0000:0000:0000:0000:0001' })
  })
  it('IPv4-mapped IPv6 IPv4 sayılır', () => {
    expect(parseIp('::ffff:203.0.113.9')).toEqual({ v: 4, addr: '203.0.113.9' })
    expect(parseIp('[::ffff:cb00:7109]:80')).toEqual({ v: 4, addr: '203.0.113.9' })
  })
  it('zədəli dəyərlər', () => {
    for (const bad of ['', 'unknown', '<script>', '2001:db8::1::2', '1:2:3:4:5:6:7:8:9', 'fe80::1%eth0', '[2001:db8::1', 'gggg::1', '12345::1']) {
      expect(parseIp(bad), bad).toBeNull()
    }
  })
})

describe('müştəri IP-si (clientIp): yalnız platformanın qoyduğu başlıq', () => {
  it('defolt: cf-connecting-ip', () => {
    expect(clientIp(h({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '198.51.100.1' }))).toBe('203.0.113.9')
  })
  it('cf yoxdursa x-forwarded-for-un SONUNCU (proksinin əlavə etdiyi) elementi; birinci (klientin yazdığı) heç vaxt', () => {
    expect(clientIp(h({ 'x-forwarded-for': '6.6.6.6, 7.7.7.7, 203.0.113.9' }))).toBe('203.0.113.9')
    expect(clientIp(h({ 'x-forwarded-for': '203.0.113.9' }))).toBe('203.0.113.9')
    expect(clientIp(h({ 'x-forwarded-for': '203.0.113.9, garbage' }))).toBeNull()
  })
  it('x-real-ip və digər başlıqlar oxunmur', () => {
    expect(clientIp(h({ 'x-real-ip': '198.51.100.7' }))).toBeNull()
    expect(clientIp(h({}))).toBeNull()
  })
  it('port və mötərizəli IPv6 düzgün oxunur', () => {
    expect(clientIp(h({ 'x-forwarded-for': '6.6.6.6, [2001:db8::5]:443' }))).toBe('2001:0db8:0000:0000:0000:0000:0000:0005')
    expect(clientIp(h({ 'cf-connecting-ip': '203.0.113.9:8080' }))).toBe('203.0.113.9')
  })
  it('cf-connecting-ip zədəlidirsə x-forwarded-for-un sonuncusu', () => {
    expect(clientIp(h({ 'cf-connecting-ip': 'xyz', 'x-forwarded-for': '6.6.6.6, 203.0.113.9' }))).toBe('203.0.113.9')
  })
  it('CLIENT_IP_HEADER verilibsə yalnız o başlıq (siyahıdırsa sonuncu element)', () => {
    const hs = h({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '6.6.6.6, 198.51.100.1', 'fly-client-ip': '192.0.2.4' })
    expect(clientIp(hs, 'X-Forwarded-For')).toBe('198.51.100.1')
    expect(clientIp(hs, 'fly-client-ip')).toBe('192.0.2.4')
    expect(clientIp(h({ 'cf-connecting-ip': '203.0.113.9' }), 'x-forwarded-for')).toBeNull()
  })
})

describe('limit açarının mənbəyi (rateBucket)', () => {
  it('IPv4 olduğu kimi', () => {
    expect(rateBucket('203.0.113.9')).toBe('v4:203.0.113.9')
    expect(rateBucket('203.0.113.10')).not.toBe(rateBucket('203.0.113.9'))
  })
  it('IPv6 /64-ə yığılır: eyni şəbəkənin bütün ünvanları bir açardır', () => {
    const a = rateBucket('2001:0db8:0000:0001:0000:0000:0000:0001')
    expect(a).toBe('v6:2001:0db8:0000:0001::/64')
    expect(rateBucket('2001:0db8:0000:0001:ffff:ffff:ffff:ffff')).toBe(a)
    expect(rateBucket(clientIp(h({ 'cf-connecting-ip': '2001:DB8:0:1:abcd::9' }))!)).toBe(a)
    expect(rateBucket('2001:0db8:0000:0002:0000:0000:0000:0001')).not.toBe(a)
  })
})

describe('IP açarı (xam IP saxlanmır)', () => {
  const day1 = new Date('2026-12-08T10:00:00Z')
  it('64 simvollu hex, eyni gün eyni mənbə üçün sabit', async () => {
    const a = await ipKey('v4:203.0.113.9', SALT, day1)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(await ipKey('v4:203.0.113.9', SALT, new Date('2026-12-08T23:59:00Z'))).toBe(a)
  })
  it('başqa mənbə, başqa gün, başqa sirr: başqa açar', async () => {
    const a = await ipKey('v4:203.0.113.9', SALT, day1)
    expect(await ipKey('v4:203.0.113.10', SALT, day1)).not.toBe(a)
    expect(await ipKey('v4:203.0.113.9', SALT, new Date('2026-12-09T00:00:01Z'))).not.toBe(a)
    expect(await ipKey('v4:203.0.113.9', 'y'.repeat(40), day1)).not.toBe(a)
  })
})

describe('handlePublic: public/diagnostic və public/diagnostic/answer', () => {
  it('naməlum marşrut 404, heç nə çağırılmır', async () => {
    const { d, calls } = deps({})
    await expect(handlePublic('public/x', req({}), d)).rejects.toMatchObject({ code: 'not_found', status: 404 })
    expect(calls).toHaveLength(0)
  })

  it('RATE_LIMIT_SALT yoxdur və ya qısadır: 503, aydın jurnal, service_role-a keçid yoxdur', async () => {
    for (const secret of [undefined, '', 'qisa']) {
      const { d, calls, log } = deps({}, { secret })
      await expect(handlePublic('public/diagnostic', req({}), d)).rejects.toMatchObject({ code: 'diagnostic_not_configured', status: 503 })
      expect(calls).toHaveLength(0)
      expect(log).toHaveBeenCalledWith('rate_limit_salt_missing', expect.any(Object))
    }
  })

  it('istifadəçinin IP-si tapılmırsa rədd (ümumi açar yoxdur): 503 ip_unavailable + jurnal', async () => {
    const { d, calls, log } = deps({})
    await expect(handlePublic('public/diagnostic', req({}, { 'x-forwarded-for': 'unknown' }), d)).rejects.toMatchObject({ code: 'ip_unavailable', status: 503 })
    expect(calls).toHaveLength(0)
    expect(log).toHaveBeenCalledWith('client_ip_missing', expect.any(Object))
  })

  it('limit: açar heşdir (xam IP getmir), aşılıbsa 429 və handler çağırılmır', async () => {
    const { d, calls } = deps({ public_rate_take: { ok: false } })
    await expect(handlePublic('public/diagnostic', req({}), d)).rejects.toMatchObject({ code: 'rate_limited', status: 429 })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.fn).toBe('public_rate_take')
    expect(calls[0]!.args.p_key).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(calls)).not.toContain('203.0.113')
  })

  it('saxta çoxaddımlı x-forwarded-for limit açarını dəyişmir', async () => {
    const { d, calls } = deps({ public_rate_take: { ok: true }, diagnostic_items: { items: [] } })
    await handlePublic('public/diagnostic', req({}, { 'x-forwarded-for': '1.1.1.1, 203.0.113.9' }), d)
    await handlePublic('public/diagnostic', req({}, { 'x-forwarded-for': '2.2.2.2, 203.0.113.9' }), d)
    const keys = calls.filter((c) => c.fn === 'public_rate_take').map((c) => c.args.p_key)
    expect(keys[0]).toBe(keys[1])
  })

  it('limit funksiyası xəta verirsə və ya gözlənilməz cavab verirsə: fail-open + jurnal', async () => {
    const a = deps({ diagnostic_items: { items: [] } }, { failLimiter: true })
    expect(await handlePublic('public/diagnostic', req({}), a.d)).toEqual({ items: [] })
    expect(a.log).toHaveBeenCalledWith('rate_limiter_error', expect.any(Object))
    const b = deps({ public_rate_take: { error: 'bad_key' }, diagnostic_items: { items: [] } })
    expect(await handlePublic('public/diagnostic', req({}), b.d)).toEqual({ items: [] })
    expect(b.log).toHaveBeenCalledWith('rate_limiter_error', expect.any(Object))
  })

  it('public/diagnostic: sualları olduğu kimi qaytarır', async () => {
    const items = { items: [{ question: Q, subject: 'qanun', subject_name: 'Qanunvericilik', stem: 'S', options: ['a', 'b'] }] }
    const { d, calls } = deps({ public_rate_take: { ok: true }, diagnostic_items: items })
    expect(await handlePublic('public/diagnostic', req({}), d)).toEqual(items)
    expect(calls.map((c) => c.fn)).toEqual(['public_rate_take', 'diagnostic_items'])
  })

  it('public/diagnostic/answer: gövdə yoxlanır (uuid, 0..5 və ya null)', async () => {
    const res = { correct: true, correct_index: 1, explanation: 'İzah' }
    const { d, calls } = deps({ public_rate_take: { ok: true }, diagnostic_check: res })
    await expect(handlePublic('public/diagnostic/answer', req({ question: 'x', chosen: 1 }), d)).rejects.toBeInstanceOf(ApiError)
    await expect(handlePublic('public/diagnostic/answer', req({ question: Q, chosen: 6 }), d)).rejects.toMatchObject({ code: 'bad_chosen' })
    await expect(handlePublic('public/diagnostic/answer', req({ question: Q, chosen: 1.5 }), d)).rejects.toMatchObject({ code: 'bad_chosen' })
    await expect(handlePublic('public/diagnostic/answer', req({ question: Q }), d)).rejects.toMatchObject({ code: 'bad_chosen' })
    expect(await handlePublic('public/diagnostic/answer', req({ question: Q, chosen: 1 }), d)).toEqual(res)
    expect(await handlePublic('public/diagnostic/answer', req({ question: Q, chosen: null }), d)).toEqual(res)
    expect(calls.filter((c) => c.fn === 'diagnostic_check').map((c) => c.args)).toEqual([
      { p_question: Q, p_chosen: 1 }, { p_question: Q, p_chosen: null },
    ])
  })

  it('public/diagnostic/answer: hovuzda olmayan sual 404 not_found', async () => {
    const { d } = deps({ public_rate_take: { ok: true }, diagnostic_check: { error: 'not_found' } })
    await expect(handlePublic('public/diagnostic/answer', req({ question: Q, chosen: 0 }), d)).rejects.toMatchObject({ code: 'not_found', status: 404 })
  })
})
