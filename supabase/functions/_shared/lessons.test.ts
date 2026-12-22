import { describe, expect, it, vi } from 'vitest'
import { configGate, OPEN } from './config.ts'
import type { Db } from './handlers.ts'
import { suspendedGate } from './admin.ts'
import * as lessons from './lessons.ts'
import { handlePublic, isPublicRoute } from './public.ts'
import { dispatch, type Ctx } from './router.ts'

const U1 = '11111111-1111-4111-8111-111111111111'
const T = 'A'.repeat(43)
// sha256('AAA…A' × 43), hex: müstəqil hesablanıb (node crypto aşağıda da yoxlayır).
const hex = async (s: string) => (await import('node:crypto')).createHash('sha256').update(s).digest('hex')

function fake(responses: Record<string, unknown>) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const db: Db = { async rpc(fn, args) { calls.push({ fn, args }); return responses[fn] as never } }
  return { db, calls }
}
const ctx = (db: Db, lessonSite?: string): Ctx => ({ db, userId: U1, live: {} as Ctx['live'], admin: {} as Ctx['admin'], lessonSite })

describe('lesson/ticket', () => {
  it('bilet 32 təsadüfi bayt (43 simvol base64url); bazaya yalnız SHA-256 heşi gedir; istifadəçi tokendən', async () => {
    const { db, calls } = fake({ lesson_ticket_create: { lesson: 'hw', expires_in: 120 } })
    const r = await dispatch('lesson/ticket', ctx(db), { lesson: 'hw', user: 'başqası' }) as Record<string, unknown>
    expect(r.ticket).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(r).toEqual({
      ticket: r.ticket, lesson: 'hw', expires_in: 120,
      url: `https://karyeram-ders.karyeram.workers.dev/app#t=${r.ticket}&l=hw`,
    })
    expect(calls).toEqual([{ fn: 'lesson_ticket_create', args: { p_user: U1, p_lesson: 'hw', p_hash: await hex(String(r.ticket)) } }])
    expect(JSON.stringify(calls)).not.toContain(String(r.ticket))
  })

  it('hər çağırış yeni bilet verir', () => {
    const seen = new Set(Array.from({ length: 200 }, () => lessons.newTicket()))
    expect(seen.size).toBe(200)
    for (const t of seen) expect(t).toMatch(lessons.TICKET)
  })

  it('LESSON_SITE_URL ünvanı dəyişir; sondakı / təkrarlanmır; boş dəyər defoltdur', async () => {
    const { db } = fake({ lesson_ticket_create: { lesson: 'w11', expires_in: 120 } })
    const url = async (site?: string) => (await dispatch('lesson/ticket', ctx(db, site), { lesson: 'w11' }) as { url: string }).url
    expect(await url('http://127.0.0.1:8787//')).toMatch(/^http:\/\/127\.0\.0\.1:8787\/app#t=[\w-]{43}&l=w11$/)
    expect(await url('')).toMatch(/^https:\/\/karyeram-ders\.karyeram\.workers\.dev\/app#t=/)
  })

  it('gövdə: lesson 1..16 simvollu sətirdir, əks halda baza çağırılmır', async () => {
    const { db, calls } = fake({})
    for (const lesson of [undefined, null, 5, '', 'x'.repeat(17)]) {
      await expect(dispatch('lesson/ticket', ctx(db), { lesson })).rejects.toMatchObject({ code: 'bad_lesson', status: 400 })
    }
    expect(calls).toHaveLength(0)
  })

  it.each([
    ['lesson_not_found', 404], ['forbidden', 403], ['suspended', 403], ['consent_required', 403], ['no_profile', 404], ['rate_limited', 429],
  ])('bazanın rəddi: %s → %i', async (code, status) => {
    const { db } = fake({ lesson_ticket_create: { error: code } })
    await expect(dispatch('lesson/ticket', ctx(db), { lesson: 'hw' })).rejects.toMatchObject({ code, status })
  })

  it('dayandırılmış hesab birinci qatda da bloklanır', () => {
    expect(suspendedGate('lesson/ticket', new Date(Date.now() + 60_000).toISOString())).toBe(true)
  })
})

describe('public/lesson/redeem (saytın Worker-i çağırır)', () => {
  const NOW = new Date('2026-12-22T10:00:30Z')
  const deps = (responses: Record<string, unknown>) => {
    const { db, calls } = fake(responses)
    const log = vi.fn()
    return { calls, log, d: { db, secret: undefined as string | undefined, log, now: NOW, once: new Set<string>(), lessonMisses: { min: 0, n: 0 } } }
  }
  const req = (body: unknown, headers: Record<string, string> = {}) => ({ headers: new Headers(headers), body })
  const OK = { lesson: 'hw', student_no: 17, name: 'Aysel' }

  it('girişsiz marşrutdur; girişli cədvəldə yoxdur', async () => {
    expect(isPublicRoute('public/lesson/redeem')).toBe(true)
    await expect(dispatch('public/lesson/redeem', ctx(fake({}).db), { ticket: T })).rejects.toMatchObject({ code: 'not_found' })
  })

  it('uğur: yalnız lesson, student_no, name; bazaya bilet yox, heş gedir', async () => {
    const { d, calls } = deps({ lesson_ticket_redeem: { ...OK, user_id: U1 } })
    expect(await handlePublic('public/lesson/redeem', req({ ticket: T }), d)).toEqual(OK)
    expect(calls).toEqual([{ fn: 'lesson_ticket_redeem', args: { p_hash: await hex(T) } }])
  })

  it('IP başlığı və RATE_LIMIT_SALT tələb olunmur, IP limiti işləmir (bütün sorğular Worker-dən gəlir)', async () => {
    const { d, calls } = deps({ lesson_ticket_redeem: OK })
    for (let i = 0; i < 50; i++) await handlePublic('public/lesson/redeem', req({ ticket: T }, { 'cf-connecting-ip': '81.17.0.10' }), d)
    expect(calls.every((c) => c.fn === 'lesson_ticket_redeem')).toBe(true)
  })

  it('yanlış formalı bilet: 404 ticket_invalid, bazaya getmir', async () => {
    const { d, calls } = deps({ lesson_ticket_redeem: OK })
    for (const ticket of [undefined, null, 1, '', 'A'.repeat(42), 'A'.repeat(44), `${'A'.repeat(42)}+`, ` ${'A'.repeat(43)}`, `${T}\n`]) {
      await expect(handlePublic('public/lesson/redeem', req({ ticket }), d)).rejects.toMatchObject({ code: 'ticket_invalid', status: 404 })
    }
    expect(calls).toHaveLength(0)
    await expect(handlePublic('public/lesson/redeem', req([]), d)).rejects.toMatchObject({ code: 'bad_request', status: 400 })
  })

  it('istifadə olunmuş / köhnə / tanınmayan bilet: 404 ticket_invalid; bilet jurnala düşmür', async () => {
    const { d, log } = deps({ lesson_ticket_redeem: { error: 'ticket_invalid' } })
    const e = await handlePublic('public/lesson/redeem', req({ ticket: T }), d).then(() => null, (x: unknown) => x as Error)
    expect(e).toMatchObject({ code: 'ticket_invalid', status: 404 })
    expect(String(e?.message) + JSON.stringify(log.mock.calls)).not.toContain(T)
  })

  it('qlobal hədd yalnız uğursuz cəhdləri sayır: aşılanda 429 və bir jurnal sətri, növbəti dəqiqə açılır', async () => {
    const { d, calls, log } = deps({ lesson_ticket_redeem: { error: 'ticket_invalid' } })
    d.lessonMisses = { min: Math.floor(NOW.getTime() / 60_000), n: lessons.MISS_LIMIT - 1 }
    await expect(handlePublic('public/lesson/redeem', req({ ticket: T }), d)).rejects.toMatchObject({ code: 'ticket_invalid' })
    for (let i = 0; i < 3; i++) await expect(handlePublic('public/lesson/redeem', req({ ticket: T }), d)).rejects.toMatchObject({ code: 'rate_limited', status: 429 })
    expect(calls).toHaveLength(1)
    expect(log.mock.calls.map((c) => c[0])).toEqual(['lesson_redeem_flood'])
    d.now = new Date(NOW.getTime() + 60_000)
    await expect(handlePublic('public/lesson/redeem', req({ ticket: T }), d)).rejects.toMatchObject({ code: 'ticket_invalid' })
  })

  it('uğurlu istifadə həddə sayılmır', async () => {
    const { d } = deps({ lesson_ticket_redeem: OK })
    await handlePublic('public/lesson/redeem', req({ ticket: T }), d)
    expect(d.lessonMisses.n).toBe(0)
  })

  it('minimum versiya: server-server sorğusunda x-app-version yoxdur, buraxılır; texniki iş isə bağlayır', () => {
    const cfg = { ...OPEN, minVersion: '1.2.0' }
    expect(configGate('public/lesson/redeem', cfg, null)).toBeNull()
    expect(configGate('lesson/ticket', cfg, null)).toMatchObject({ code: 'upgrade_required' })
    expect(configGate('public/diagnostic', cfg, null)).toMatchObject({ code: 'upgrade_required' })
    expect(configGate('public/lesson/redeem', { ...OPEN, maintenance: true }, null)).toMatchObject({ code: 'maintenance', status: 503 })
  })
})
