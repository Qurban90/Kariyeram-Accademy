import { beforeEach, describe, expect, it } from 'vitest'
import { METRICS_BATCH, METRICS_KEEP, cleanDetail, onMetricError, pendingMetrics, putBack, record, resetMetrics, takeBatch, trackScreen, trackStart } from './metrics'

beforeEach(() => { resetMetrics(); onMetricError(null) })

describe('adsız sayğaclar', () => {
  it('eyni ad toplanır, dəstə yaddaşdan çıxır, göndərilməyən geri qayıdır', () => {
    trackScreen(['test', '[session]']); trackScreen(['test', '[session]'])
    record('api', 'progress', 120); record('api', 'progress', 300)
    const b = takeBatch()
    expect(b).toEqual([{ kind: 'screen', name: 'test/[session]', n: 2, ms: 0, max: 0 }, { kind: 'api', name: 'progress', n: 2, ms: 420, max: 300 }])
    expect(pendingMetrics()).toBe(0)
    record('api', 'progress', 10)
    putBack(b)
    expect(takeBatch().find((x) => x.kind === 'api')).toMatchObject({ n: 3, ms: 430, max: 300 })
  })
  it('şəxsi məlumat təmizlənir, ad serverin formasındadır', () => {
    expect(cleanDetail('ad@email.com 0501234567 11111111-1111-4111-8111-111111111111 https://x.az/a?token=abc eyJhbGci.eyJzdWIi.sig'))
      .toBe('<email> <num> <uuid> https://x.az/a?token=* <jwt>')
    record('error', 'js:Xəta adı', 0, 'x'.repeat(900))
    const [i] = takeBatch()
    expect(i!.name).toMatch(/^[A-Za-z0-9_()[\]/:.+-]{1,80}$/)
    expect(i!.detail).toHaveLength(300)
  })
  it('yaddaş və dəstə həddi; xəta dərhal xəbər verir', () => {
    for (let i = 0; i < 200; i++) record('screen', `s${i}`)
    expect(pendingMetrics()).toBe(METRICS_KEEP)
    expect(takeBatch()).toHaveLength(METRICS_BATCH)
    let n = 0
    onMetricError(() => { n++ })
    record('error', 'js:TypeError'); record('screen', 'a')
    expect(n).toBe(1)
  })
  it('açılış vaxtı bir dəfə yazılır, 2 dəqiqədən uzunu atılır', () => {
    trackStart(); trackStart()
    expect(takeBatch()).toHaveLength(1)
    resetMetrics(); trackStart(Date.now() + 500_000)
    expect(pendingMetrics()).toBe(0)
  })
})
