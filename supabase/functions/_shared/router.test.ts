import { describe, expect, it } from 'vitest'
import { ApiError } from './errors.ts'
import type { Db } from './handlers.ts'
import { dispatch, type Ctx } from './router.ts'

function ctx(responses: Record<string, unknown>) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const db: Db = {
    async rpc(fn, args) {
      calls.push({ fn, args })
      return responses[fn] as never
    },
  }
  return { c: { db, userId: 'u1', live: {} as Ctx['live'], admin: {} as Ctx['admin'] } satisfies Ctx, calls }
}

const Q = '11111111-1111-4111-8111-111111111111'

describe('irəliləyiş və sual xətası marşrutları', () => {
  it('progress: tələbənin ID-si tokendən gəlir, gövdədəki ID-yə baxılmır', async () => {
    const rows = [{ topic_id: 't1', subject_id: 'qanun', open: true, total: 10, seen: 4, correct: 3, due: 1 }]
    const { c, calls } = ctx({ my_progress: rows })
    const r = await dispatch('progress', c, { student: 'başqası' })
    expect(r).toEqual({ topics: rows })
    expect(calls[0]).toEqual({ fn: 'my_progress', args: { p_student: 'u1' } })
  })

  it('question/report: səbəb siyahıdan olmalıdır, qeyd istəyə bağlıdır', async () => {
    const { c, calls } = ctx({ report_question: { ok: true } })
    await expect(dispatch('question/report', c, { question: Q, reason: 'pis' })).rejects.toBeInstanceOf(ApiError)
    await expect(dispatch('question/report', c, { question: 'uuid-deyil', reason: 'typo' })).rejects.toBeInstanceOf(ApiError)
    expect(calls).toHaveLength(0)
    expect(await dispatch('question/report', c, { question: Q, reason: 'typo' })).toEqual({ ok: true })
    expect(calls[0]!.args).toEqual({ p_student: 'u1', p_question: Q, p_reason: 'typo', p_note: null })
  })

  it('question/report: bazanın rəddi (göstərilməmiş sual) xəta kimi qayıdır', async () => {
    const { c } = ctx({ report_question: { error: 'not_found' } })
    await expect(dispatch('question/report', c, { question: Q, reason: 'wrong_answer', note: 'Açar səhvdir' })).rejects.toMatchObject({ code: 'not_found' })
  })

  it('staff/reports/resolve: yalnız fixed və rejected qəbul olunur', async () => {
    const { c, calls } = ctx({ staff_resolve_reports: { resolved: 2 } })
    await expect(dispatch('staff/reports/resolve', c, { question: Q, status: 'open' })).rejects.toBeInstanceOf(ApiError)
    expect(await dispatch('staff/reports/resolve', c, { question: Q, status: 'fixed' })).toEqual({ resolved: 2 })
    expect(calls[0]!.args).toEqual({ p_staff: 'u1', p_question: Q, p_status: 'fixed' })
  })
})

describe('session/start marşrutu', () => {
  const device = 'dev-12345678'
  const T2 = '22222222-2222-4222-8222-222222222222'
  const items = [Q, T2].map((t, i) => ({ id: `q${i}`, topic_id: t, subject_id: i ? 'inf' : 'az', level: 2, trap: false, card: null, last_correct: null, last_seen: null }))

  it('subject olmadan mixed + topicIds qəbul olunur', async () => {
    const { c, calls } = ctx({ mixed_candidates: { items }, create_session: { session_id: 's', total: 2, subjects: ['az', 'inf'] } })
    expect(await dispatch('session/start', c, { device, mode: 'mixed', topicIds: [Q, T2], size: 10 })).toEqual({ session_id: 's', total: 2, subjects: ['az', 'inf'] })
    expect(calls[1]!.args.p_subject).toBeNull()
  })
  it('subject yoxdur: digər rejimlər bad_request, boş/pozuq/51 mövzu bad_topicIds; pozuq subject bad_subject', async () => {
    const { c, calls } = ctx({})
    for (const mode of ['topic', 'mistakes', 'exam']) await expect(dispatch('session/start', c, { device, mode, topicIds: [Q] })).rejects.toMatchObject({ code: 'bad_request' })
    for (const topicIds of [undefined, [], ['x'], Array(51).fill(Q)]) await expect(dispatch('session/start', c, { device, mode: 'mixed', topicIds })).rejects.toMatchObject({ code: 'bad_topicIds' })
    for (const subject of ['', 5, ['az']]) await expect(dispatch('session/start', c, { device, subject, mode: 'mixed', topicIds: [Q] })).rejects.toMatchObject({ code: 'bad_subject' })
    expect(calls).toHaveLength(0)
  })
})
