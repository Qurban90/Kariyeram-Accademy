import { beforeEach, describe, expect, it, vi } from 'vitest'

const mem = vi.hoisted(() => new Map<string, string>())
vi.mock('./storage', () => ({ secureStorage: { getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => { mem.set(k, v) } } }))
import { t } from '../i18n/az'
import { dayIndex, markNudgeDay, nudgeDecision, nudgeText, readNudge, setNudgeOff, textOfDay } from './motivation'

beforeEach(() => mem.clear())
const D = new Date('2026-12-23T10:00:00Z')

describe('motivasiya pəncərəsi', () => {
  it('gündə bir dəfə; ilk açılışda yalnız gün yazılır; bu gün test varsa və ya söndürülübsə çıxmır', () => {
    const i = { last: '2026-12-22', off: false, today: '2026-12-23', doneToday: false }
    expect(nudgeDecision(i)).toBe('show')
    expect(nudgeDecision({ ...i, last: '2026-12-23' })).toBe('skip')
    expect(nudgeDecision({ ...i, last: null })).toBe('mark')
    expect(nudgeDecision({ ...i, doneToday: true })).toBe('skip')
    expect(nudgeDecision({ ...i, off: true, last: null })).toBe('skip')
  })
  it('başqasının nəticəsi yalnız real və kifayət qədər sayla; ad yoxdursa "Bir tələbə"', () => {
    expect(nudgeText({ solved: 34, name: null }, D)).toBe(t.nudge.social(t.nudge.someone, 34))
    expect(nudgeText({ solved: 34, name: 'Ad S.' }, D)).toContain('Ad S. bu gün 34 sual')
    for (const top of [null, { solved: 9, name: 'Ad S.' }, { solved: NaN, name: null }, {} as never]) expect(t.nudge.daily).toContain(nudgeText(top, D))
  })
  it('mətn hər gün növbəti, Bakı gecəyarısında dəyişir', () => {
    const list = t.nudge.daily
    const day = (i: number) => textOfDay(list, new Date(D.getTime() + i * 86_400_000))
    expect(new Set(list.map((_, i) => day(i))).size).toBe(list.length)
    expect(dayIndex(new Date('2026-12-23T19:59:59Z')) + 1).toBe(dayIndex(new Date('2026-12-23T20:00:00Z')))
  })
  it('ümumi mətnlərdə uydurma statistika və imtahana qalan gün yoxdur', () => {
    for (const x of t.nudge.daily) expect(x).not.toMatch(/imtahana \d|faiz|%|tələbə/i)
  })
  it('seçim cihazda qalır', async () => {
    expect(await readNudge()).toEqual({ last: null, off: false })
    await markNudgeDay('2026-12-23'); await setNudgeOff(true)
    expect(await readNudge()).toEqual({ last: '2026-12-23', off: true })
    await setNudgeOff(false)
    expect((await readNudge()).off).toBe(false)
  })
})
