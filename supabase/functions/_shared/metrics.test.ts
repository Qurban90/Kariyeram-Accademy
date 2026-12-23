import { describe, expect, it } from 'vitest'
import type { Db } from './handlers.ts'
import { dispatch, type Ctx } from './router.ts'

const ME = '11111111-1111-4111-8111-111111111111'
function harness(reply: unknown = { ok: true, recorded: 1 }) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const db: Db = { async rpc(fn, args) { calls.push({ fn, args }); return reply as never } }
  return { calls, c: { db, userId: ME } as unknown as Ctx }
}
const base = { platform: 'web', version: '0.1.0' }

describe('client/metrics: adsız saylar', () => {
  it('istifadəçi ID-si bazaya getmir, xəta mətni maskalanır, naməlum sahələr atılır', async () => {
    const { c, calls } = harness()
    await dispatch('client/metrics', c, { ...base, user: ME, items: [
      { kind: 'screen', name: 'test/[session]', n: 2, detail: 'olmaz', user: ME },
      { kind: 'error', name: 'js:TypeError', n: 1, detail: `x ad@email.com ${ME} 0501234567` },
    ] })
    expect(calls).toHaveLength(1)
    expect(JSON.stringify(calls)).not.toContain(ME)
    expect(calls[0]!.args).toEqual({ p_platform: 'web', p_version: '0.1.0', p_items: [
      { kind: 'screen', name: 'test/[session]', n: 2, ms: 0, max: 0 },
      { kind: 'error', name: 'js:TypeError', n: 1, ms: 0, max: 0, detail: 'x <email> <uuid> <num>' },
    ] })
  })
  it('hədlər: boş və 60-dan çox element, yad növ, boşluqlu ad, yad platforma', async () => {
    const { c, calls } = harness()
    const one = { kind: 'screen', name: 'a', n: 1 }
    for (const bad of [{ items: [] }, { items: Array(61).fill(one) }, { items: [{ ...one, kind: 'x' }] }, { items: [{ ...one, name: 'a b' }] }, { items: [{ ...one, n: 0 }] }, { items: [one], platform: 'pc' }]) {
      await expect((async () => dispatch('client/metrics', c, { ...base, ...bad }))()).rejects.toMatchObject({ status: 400 })
    }
    expect(calls).toEqual([])
  })
})

describe('stats/motivation və admin/metrics', () => {
  it('istifadəçi tokendən gəlir, gövdədən yox', async () => {
    const { c, calls } = harness({ solved: 0, name: null })
    await dispatch('stats/motivation', c, { p_student: 'x' })
    await dispatch('admin/metrics', c, { days: 30, p_admin: 'x' })
    expect(calls.map((x) => [x.fn, x.args])).toEqual([['motivation_today', { p_student: ME }], ['admin_app_metrics', { p_admin: ME, p_days: 30 }]])
  })
  it('admin deyilsə xəta', async () => {
    const { c } = harness({ error: 'forbidden' })
    await expect(dispatch('admin/metrics', c, {})).rejects.toMatchObject({ code: 'forbidden', status: 403 })
  })
})
