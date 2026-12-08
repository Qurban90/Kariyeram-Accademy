import { describe, expect, it, vi } from 'vitest'
import { ApiError } from './errors.ts'
import type { Db } from './handlers.ts'
import { clientIp, handlePublic, ipKey, isGlobal, isPublicRoute, parseIp, rateBucket } from './public.ts'

const Q = '11111111-1111-4111-8111-111111111111'
const SALT = 'x'.repeat(40)
// Qlobal (marşrutlanan) ünvanlar: sənədləşdirmə diapazonları (203.0.113/24, 2001:db8::/32) qlobal sayılmır.
const IP = '81.17.0.10'
const IP2 = '94.20.1.2'
const V6 = '2a02:4780:0:1::5'
const h = (o: Record<string, string>) => new Headers(o)

function deps(responses: Record<string, unknown>, opts: { failLimiter?: boolean; secret?: string; ipHeader?: string; hops?: number } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const log = vi.fn()
  const db: Db = {
    async rpc(fn, args) {
      calls.push({ fn, args })
      if (fn === 'public_rate_take' && opts.failLimiter) throw new Error('rpc public_rate_take: 500')
      return responses[fn] as never
    },
  }
  const d = {
    db, secret: 'secret' in opts ? opts.secret : SALT, ipHeader: opts.ipHeader, hops: opts.hops, log,
    now: new Date('2026-12-08T10:00:00Z'), once: new Set<string>(),
  }
  return { d, calls, log }
}
const req = (body: unknown, headers: Record<string, string> = { 'cf-connecting-ip': IP }) => ({ headers: h(headers), body })
const logged = (log: ReturnType<typeof vi.fn>, event: string) => log.mock.calls.filter((c) => c[0] === event).length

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

describe('yalnız qlobal ünvanlar (isGlobal)', () => {
  const g = (s: string) => isGlobal(parseIp(s)!)
  it('qlobal IPv4 və IPv6 (2000::/3)', () => {
    expect(g(IP)).toBe(true)
    expect(g('8.8.8.8')).toBe(true)
    expect(g(V6)).toBe(true)
  })
  it('xüsusi IPv4 rədd: RFC 1918, loopback, link-local, CGNAT, 0/8, sənədləşdirmə, multicast, reserved', () => {
    for (const s of ['10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '127.0.0.1', '169.254.1.1', '100.64.0.1', '100.127.255.254',
      '0.0.0.0', '192.0.0.8', '192.0.2.1', '198.18.0.1', '198.51.100.1', '203.0.113.9', '224.0.0.1', '240.0.0.1', '255.255.255.255']) {
      expect(g(s), s).toBe(false)
    }
    expect(g('172.32.0.1')).toBe(true)
    expect(g('100.128.0.1')).toBe(true)
  })
  it('xüsusi IPv6 rədd: ::1, ::, link-local, unique-local fc00::/7, multicast, sənədləşdirmə; mapped xüsusi IPv4', () => {
    for (const s of ['::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', 'ff02::1', '2001:db8::1', '::ffff:10.0.0.1']) {
      expect(g(s), s).toBe(false)
    }
  })
})

describe('müştəri IP-si (clientIp)', () => {
  it('defolt: yalnız cf-connecting-ip; x-forwarded-for və x-real-ip oxunmur (TRUSTED_PROXY_HOPS = 0)', () => {
    expect(clientIp(h({ 'cf-connecting-ip': IP, 'x-forwarded-for': IP2 }))).toEqual({ ip: IP, source: 'cf-connecting-ip' })
    expect(clientIp(h({ 'x-forwarded-for': IP2, 'x-real-ip': IP2 }))).toEqual({ ip: null, source: 'cf-connecting-ip' })
  })
  it('defolt rejimdə zədəli, siyahı və ya xüsusi cf-connecting-ip: "IP yoxdur", başqa başlığa keçid YOXDUR', () => {
    expect(clientIp(h({ 'cf-connecting-ip': 'xyz', 'x-forwarded-for': IP2 }))).toEqual({ ip: null, source: 'cf-connecting-ip' })
    expect(clientIp(h({ 'cf-connecting-ip': '10.0.0.1', 'x-forwarded-for': IP2 }))).toEqual({ ip: null, source: 'cf-connecting-ip' })
    expect(clientIp(h({ 'cf-connecting-ip': '', 'x-forwarded-for': IP2 })).ip).toBeNull()
    expect(clientIp(h({ 'cf-connecting-ip': `${IP}, ${IP2}` })).ip).toBeNull()
    expect(clientIp(h({ 'x-forwarded-for': IP2 }))).toEqual({ ip: null, source: 'cf-connecting-ip' })
  })
  it('TRUSTED_PROXY_HOPS = N: YALNIZ x-forwarded-for-un sağdan N-ci elementi; soldakı (klientin) heç vaxt', () => {
    expect(clientIp(h({ 'x-forwarded-for': `1.1.1.1, 2.2.2.2, ${IP}` }), { hops: 1 })).toEqual({ ip: IP, source: 'x-forwarded-for#1' })
    expect(clientIp(h({ 'x-forwarded-for': `1.1.1.1, ${IP}, 10.0.0.5` }), { hops: 2 })).toEqual({ ip: IP, source: 'x-forwarded-for#2' })
    expect(clientIp(h({ 'x-forwarded-for': IP }), { hops: 2 }).ip).toBeNull()
  })
  it('TRUSTED_PROXY_HOPS > 0: klientin göndərdiyi saxta cf-connecting-ip tamamilə nəzərə alınmır', () => {
    // cf-connecting-ip-ni silən platforma yoxdursa, onu klient yazır: limit açarını özü seçərdi (limitdən yan keçmə).
    expect(clientIp(h({ 'cf-connecting-ip': '8.8.8.8', 'x-forwarded-for': `6.6.6.6, ${IP}` }), { hops: 1 })).toEqual({ ip: IP, source: 'x-forwarded-for#1' })
    expect(clientIp(h({ 'cf-connecting-ip': '8.8.8.8' }), { hops: 1 })).toEqual({ ip: null, source: 'x-forwarded-for#1' })
    expect(clientIp(h({ 'cf-connecting-ip': '8.8.8.8', 'x-forwarded-for': 'xyz' }), { hops: 1 })).toEqual({ ip: null, source: 'x-forwarded-for#1' })
    expect(clientIp(h({ 'cf-connecting-ip': '8.8.8.8', 'x-forwarded-for': `${IP}, 10.0.0.1` }), { hops: 1 }).ip).toBeNull()
  })
  it('zəncirdə sonuncu element infrastrukturdursa (xüsusi ünvan) hamını bir açara yığmır: IP yoxdur', () => {
    expect(clientIp(h({ 'x-forwarded-for': `${IP}, 172.18.0.3` }), { hops: 1 }).ip).toBeNull()
  })
  it('port və mötərizəli IPv6 düzgün oxunur', () => {
    expect(clientIp(h({ 'x-forwarded-for': `6.6.6.6, [${V6}]:443` }), { hops: 1 }).ip).toBe('2a02:4780:0000:0001:0000:0000:0000:0005')
    expect(clientIp(h({ 'cf-connecting-ip': `${IP}:8080` })).ip).toBe(IP)
  })
  it('CLIENT_IP_HEADER verilibsə yalnız o başlıq (siyahıdırsa sağdan N-ci, defolt 1); zədəli və ya yoxdursa IP yoxdur', () => {
    const hs = h({ 'cf-connecting-ip': IP, 'x-forwarded-for': `6.6.6.6, ${IP2}`, 'fly-client-ip': '85.132.0.7' })
    expect(clientIp(hs, { header: 'X-Forwarded-For' })).toEqual({ ip: IP2, source: 'x-forwarded-for' })
    expect(clientIp(hs, { header: 'fly-client-ip' }).ip).toBe('85.132.0.7')
    expect(clientIp(h({ 'cf-connecting-ip': IP }), { header: 'x-forwarded-for' }).ip).toBeNull()
    expect(clientIp(h({ 'fly-client-ip': 'xyz', 'cf-connecting-ip': IP }), { header: 'fly-client-ip' }).ip).toBeNull()
    // Başqa başlıqlar (cf-connecting-ip, x-forwarded-for) var, seçilmiş başlıq yoxdur: yenə IP yoxdur, keçid yoxdur.
    expect(clientIp(h({ 'cf-connecting-ip': IP, 'x-forwarded-for': IP2 }), { header: 'fly-client-ip', hops: 1 }))
      .toEqual({ ip: null, source: 'fly-client-ip' })
    expect(clientIp(h({ 'fly-client-ip': '10.1.1.1', 'cf-connecting-ip': IP }), { header: 'fly-client-ip' }).ip).toBeNull()
  })
})

describe('limit açarının mənbəyi (rateBucket)', () => {
  it('IPv4 olduğu kimi', () => {
    expect(rateBucket(IP)).toBe(`v4:${IP}`)
    expect(rateBucket(IP2)).not.toBe(rateBucket(IP))
  })
  it('IPv6 /64-ə yığılır: eyni şəbəkənin bütün ünvanları bir açardır', () => {
    const a = rateBucket('2a02:4780:0000:0001:0000:0000:0000:0001')
    expect(a).toBe('v6:2a02:4780:0000:0001::/64')
    expect(rateBucket('2a02:4780:0000:0001:ffff:ffff:ffff:ffff')).toBe(a)
    expect(rateBucket(clientIp(h({ 'cf-connecting-ip': '2A02:4780:0:1:abcd::9' })).ip!)).toBe(a)
    expect(rateBucket('2a02:4780:0000:0002:0000:0000:0000:0001')).not.toBe(a)
  })
})

describe('IP açarı (xam IP saxlanmır)', () => {
  const day1 = new Date('2026-12-08T10:00:00Z')
  it('64 simvollu hex, eyni gün eyni mənbə üçün sabit', async () => {
    const a = await ipKey(`v4:${IP}`, SALT, day1)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(await ipKey(`v4:${IP}`, SALT, new Date('2026-12-08T23:59:00Z'))).toBe(a)
  })
  it('başqa mənbə, başqa gün, başqa sirr: başqa açar', async () => {
    const a = await ipKey(`v4:${IP}`, SALT, day1)
    expect(await ipKey(`v4:${IP2}`, SALT, day1)).not.toBe(a)
    expect(await ipKey(`v4:${IP}`, SALT, new Date('2026-12-09T00:00:01Z'))).not.toBe(a)
    expect(await ipKey(`v4:${IP}`, 'y'.repeat(40), day1)).not.toBe(a)
  })
})

describe('handlePublic: public/diagnostic və public/diagnostic/answer', () => {
  it('naməlum marşrut 404, heç nə çağırılmır', async () => {
    const { d, calls } = deps({})
    await expect(handlePublic('public/x', req({}), d)).rejects.toMatchObject({ code: 'not_found', status: 404 })
    expect(calls).toHaveLength(0)
  })

  it('RATE_LIMIT_SALT yoxdur və ya qısadır: 503, jurnal izolyatda gündə bir dəfə, service_role-a keçid yoxdur', async () => {
    for (const secret of [undefined, '', 'qisa']) {
      const { d, calls, log } = deps({}, { secret })
      await expect(handlePublic('public/diagnostic', req({}), d)).rejects.toMatchObject({ code: 'diagnostic_not_configured', status: 503 })
      await expect(handlePublic('public/diagnostic', req({}), d)).rejects.toMatchObject({ code: 'diagnostic_not_configured' })
      expect(calls).toHaveLength(0)
      expect(logged(log, 'rate_limit_salt_missing')).toBe(1)
    }
  })

  it('IP tapılmırsa rədd (ortaq açar yoxdur): 503 ip_unavailable, jurnal gündə bir dəfə', async () => {
    const { d, calls, log } = deps({})
    const cases: Record<string, string>[] = [{ 'x-forwarded-for': IP }, { 'cf-connecting-ip': '192.168.0.1' }]
    for (const hs of cases) {
      await expect(handlePublic('public/diagnostic', req({}, hs), d)).rejects.toMatchObject({ code: 'ip_unavailable', status: 503 })
    }
    expect(calls).toHaveLength(0)
    expect(logged(log, 'client_ip_missing')).toBe(1)
  })

  it('x-forwarded-for ehtiyat mənbəyi işlədilirsə bunu izolyatda bir dəfə jurnala yazır', async () => {
    const { d, log } = deps({ public_rate_take: { ok: true }, diagnostic_items: { items: [] } }, { hops: 1 })
    await handlePublic('public/diagnostic', req({}, { 'x-forwarded-for': `1.1.1.1, ${IP}` }), d)
    await handlePublic('public/diagnostic', req({}, { 'x-forwarded-for': `2.2.2.2, ${IP}` }), d)
    expect(logged(log, 'client_ip_source')).toBe(1)
    expect(log).toHaveBeenCalledWith('client_ip_source', expect.objectContaining({ source: 'x-forwarded-for#1' }))
  })

  it('limit: açar heşdir (xam IP getmir), aşılıbsa 429 və handler çağırılmır', async () => {
    const { d, calls } = deps({ public_rate_take: { ok: false } })
    await expect(handlePublic('public/diagnostic', req({}), d)).rejects.toMatchObject({ code: 'rate_limited', status: 429 })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.args.p_key).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(calls)).not.toContain(IP)
  })

  it('gündəlik yeni mənbə həddi (capacity): klientə adi 429 rate_limited, jurnalda ayrıca rate_capacity (gündə bir dəfə)', async () => {
    const { d, log } = deps({ public_rate_take: { ok: false, reason: 'capacity' } })
    await expect(handlePublic('public/diagnostic', req({}), d)).rejects.toMatchObject({ code: 'rate_limited', status: 429 })
    await expect(handlePublic('public/diagnostic', req({}, { 'cf-connecting-ip': IP2 }), d)).rejects.toMatchObject({ code: 'rate_limited' })
    expect(logged(log, 'rate_capacity')).toBe(1)
  })

  it('saxta çoxaddımlı x-forwarded-for limit açarını dəyişmir', async () => {
    const { d, calls } = deps({ public_rate_take: { ok: true }, diagnostic_items: { items: [] } }, { hops: 1 })
    await handlePublic('public/diagnostic', req({}, { 'x-forwarded-for': `1.1.1.1, ${IP}` }), d)
    await handlePublic('public/diagnostic', req({}, { 'x-forwarded-for': `2.2.2.2, ${IP}` }), d)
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
