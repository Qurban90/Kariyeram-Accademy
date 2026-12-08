import { describe, expect, it } from 'vitest'
import { ApiError } from './errors.ts'
import type { Db } from './handlers.ts'
import { dispatch, type Ctx } from './router.ts'
import { parseDiagnostic, parseHooks } from './onboarding.ts'

const Q1 = '11111111-1111-4111-8111-111111111111'
const Q2 = '22222222-2222-4222-8222-222222222222'
const qid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`

function ctx(responses: Record<string, unknown>) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const db: Db = { async rpc(fn, args) { calls.push({ fn, args }); return responses[fn] as never } }
  return { c: { db, userId: 'u1', live: {} as Ctx['live'], admin: {} as Ctx['admin'] } satisfies Ctx, calls }
}

describe('hook cavablarının yoxlanması', () => {
  it('null və ya düzgün obyekt; artıq sahələr atılır', () => {
    expect(parseHooks(null)).toBeNull()
    expect(parseHooks(undefined)).toBeNull()
    expect(parseHooks({ goal: 'dq', dailyMinutes: 20, level: 'new', at: 'x' })).toEqual({ goal: 'dq', dailyMinutes: 20, level: 'new' })
  })
  it('naməlum dəyər və ya forma: bad_hooks', () => {
    for (const bad of [{ goal: 'phd', dailyMinutes: 20, level: 'new' }, { goal: 'dq', dailyMinutes: '20', level: 'new' },
      { goal: 'dq', dailyMinutes: 15, level: 'new' }, { goal: 'dq', dailyMinutes: 20, level: 'pro' }, 'dq', [1]]) {
      expect(() => parseHooks(bad)).toThrowError(expect.objectContaining({ code: 'bad_hooks' }))
    }
  })
})

describe('test cavablarının yoxlanması', () => {
  const item = (question: string, chosen: unknown = 1, ms: unknown = 1000) => ({ question, chosen, ms })
  it('null, boş massiv və düzgün massiv', () => {
    expect(parseDiagnostic(null)).toBeNull()
    expect(parseDiagnostic([])).toEqual([])
    expect(parseDiagnostic([item(Q1, null), item(Q2.toUpperCase(), 5)])).toEqual([
      { question: Q1, chosen: null, ms: 1000 }, { question: Q2, chosen: 5, ms: 1000 },
    ])
  })
  it('massiv deyil, 10-dan çox, təkrar, zədəli element: bad_diagnostic', () => {
    const bads: unknown[] = [
      { a: 1 }, 'x',
      Array.from({ length: 11 }, (_, i) => item(qid(i))),
      [item(Q1), item(Q1.toUpperCase())],
      [item('sual')], [item(Q1, 6)], [item(Q1, -1)], [item(Q1, 1.5)], [item(Q1, '1')], [{ question: Q1, ms: 1 }],
      [item(Q1, 1, -1)], [item(Q1, 1, 1.5)], [item(Q1, 1, 10_000_000)], [null],
    ]
    for (const bad of bads) expect(() => parseDiagnostic(bad)).toThrowError(expect.objectContaining({ code: 'bad_diagnostic' }))
  })
})

describe('onboarding/complete, account/tour, staff/question/diagnostic marşrutları', () => {
  it('onboarding/complete: istifadəçi tokendən, gövdə yoxlanmış formada RPC-yə gedir', async () => {
    const res = { onboarding_done_at: '2026-12-08T10:00:00Z', diagnostic: { total: 1, correct: 1, bySubject: [{ subject: 'qanun', correct: true }] } }
    const { c, calls } = ctx({ complete_onboarding: res })
    expect(await dispatch('onboarding/complete', c, { hooks: { goal: 'both', dailyMinutes: 40, level: 'strong' }, diagnostic: [{ question: Q1, chosen: 0, ms: 10 }], user: 'başqası' })).toEqual(res)
    expect(calls[0]).toEqual({ fn: 'complete_onboarding', args: {
      p_user: 'u1', p_hooks: { goal: 'both', dailyMinutes: 40, level: 'strong' }, p_diagnostic: [{ question: Q1, chosen: 0, ms: 10 }],
    } })
  })

  it('onboarding/complete: atlanıb (null-lar və ya sahə yoxdur)', async () => {
    const { c, calls } = ctx({ complete_onboarding: { onboarding_done_at: 'x', diagnostic: null } })
    await dispatch('onboarding/complete', c, { hooks: null, diagnostic: null })
    await dispatch('onboarding/complete', c, {})
    expect(calls.map((x) => x.args)).toEqual([
      { p_user: 'u1', p_hooks: null, p_diagnostic: null }, { p_user: 'u1', p_hooks: null, p_diagnostic: null },
    ])
  })

  it('onboarding/complete: yanlış gövdə RPC-yə çatmır; bazanın rəddi xəta kimi qayıdır', async () => {
    const { c, calls } = ctx({ complete_onboarding: { error: 'bad_diagnostic' } })
    await expect(dispatch('onboarding/complete', c, { hooks: { goal: 'x' } })).rejects.toMatchObject({ code: 'bad_hooks', status: 400 })
    expect(calls).toHaveLength(0)
    await expect(dispatch('onboarding/complete', c, { diagnostic: [{ question: Q1, chosen: 0, ms: 1 }] })).rejects.toMatchObject({ code: 'bad_diagnostic', status: 400 })
    const { c: c2 } = ctx({ complete_onboarding: { error: 'consent_required' } })
    await expect(dispatch('onboarding/complete', c2, {})).rejects.toMatchObject({ code: 'consent_required', status: 403 })
  })

  it('account/tour: done boolean olmalıdır', async () => {
    const { c, calls } = ctx({ set_tour_done: { tour_done_at: null } })
    await expect(dispatch('account/tour', c, { done: 'yes' })).rejects.toBeInstanceOf(ApiError)
    expect(await dispatch('account/tour', c, { done: false })).toEqual({ tour_done_at: null })
    expect(calls[0]).toEqual({ fn: 'set_tour_done', args: { p_user: 'u1', p_done: false } })
  })

  it('staff/question/diagnostic: sual və on; dolu hovuz 409', async () => {
    const { c, calls } = ctx({ staff_set_question_diagnostic: { id: Q1, diagnostic: true, changed: true } })
    await expect(dispatch('staff/question/diagnostic', c, { question: Q1 })).rejects.toBeInstanceOf(ApiError)
    expect(await dispatch('staff/question/diagnostic', c, { question: Q1, on: true })).toMatchObject({ changed: true })
    expect(calls[0]).toEqual({ fn: 'staff_set_question_diagnostic', args: { p_staff: 'u1', p_question: Q1, p_on: true } })
    const { c: full } = ctx({ staff_set_question_diagnostic: { error: 'diagnostic_pool_full' } })
    await expect(dispatch('staff/question/diagnostic', full, { question: Q1, on: true })).rejects.toMatchObject({ code: 'diagnostic_pool_full', status: 409 })
    const { c: draft } = ctx({ staff_set_question_diagnostic: { error: 'not_published' } })
    await expect(dispatch('staff/question/diagnostic', draft, { question: Q1, on: true })).rejects.toMatchObject({ code: 'not_published', status: 409 })
  })

  it('girişsiz marşrutlar girişli dispatch-də yoxdur', async () => {
    const { c } = ctx({})
    await expect(dispatch('public/diagnostic', c, {})).rejects.toMatchObject({ code: 'not_found', status: 404 })
  })
})
