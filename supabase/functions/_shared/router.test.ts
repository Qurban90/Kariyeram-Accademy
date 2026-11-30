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
