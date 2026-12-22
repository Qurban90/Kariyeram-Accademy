import { describe, expect, it } from 'vitest'
import { lastMistakes, weekOf, weekSummary } from './homeWeek'

const test = (created_at: string, total: number, correct: number, session_id?: string) => ({ kind: 'test', created_at, payload: { total, correct, session_id } })
// 2026-12-22 çərşənbə axşamıdır; Bakı UTC+4.
const NOW = new Date('2026-12-22T10:00:00Z')

describe('weekOf', () => {
  it('son 7 günü qaytarır, bu gün sonuncudur', () => {
    const w = weekOf([], NOW)
    expect(w.map((d) => d.date)).toEqual(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'])
    expect(w.map((d) => d.today)).toEqual([false, false, false, false, false, false, true])
    expect(w[6]!.weekday).toBe(1)
    expect(w[0]!.weekday).toBe(2)
    expect(w[4]!.weekday).toBe(6)
  })

  it('testləri Bakı gününə görə toplayır', () => {
    const w = weekOf([
      test('2026-12-22T05:00:00Z', 10, 7),
      test('2026-12-21T21:30:00Z', 20, 20), // Bakıda artıq 22-si, 01:30
      test('2026-12-20T12:00:00Z', 10, 3),
      test('2026-12-10T12:00:00Z', 50, 50), // pəncərədən kənar
      { kind: 'note', created_at: '2026-12-22T05:00:00Z', payload: { total: 99 } },
    ], NOW)
    expect(w[6]).toMatchObject({ tests: 2, answered: 30 })
    expect(w[5]).toMatchObject({ tests: 0, answered: 0 })
    expect(w[4]).toMatchObject({ tests: 1, answered: 10 })
    expect(weekSummary(w)).toEqual({ activeDays: 2, answered: 40 })
  })

  it('gecəyarısından əvvəl Bakı tarixi ilə hesablayır', () => {
    const w = weekOf([], new Date('2026-12-22T20:30:00Z'))
    expect(w[6]!.date).toBe('2026-12-23')
  })

  it('korlanmış sayı sıfır sayır', () => {
    const w = weekOf([{ kind: 'test', created_at: '2026-12-22T05:00:00Z', payload: { total: 'x' } }], NOW)
    expect(w[6]).toMatchObject({ tests: 1, answered: 0 })
  })
})

describe('boş buraxılan suallar', () => {
  const exam = { kind: 'test', created_at: '2026-12-22T05:00:00Z', payload: { total: 50, correct: 1, wrong: 2, blank: 47, session_id: 's1' } }
  it('həftədə yalnız cavablanan suallar sayılır', () => {
    expect(weekOf([exam], NOW)[6]).toMatchObject({ tests: 1, answered: 3 })
  })
  it('səhv və boş ayrıca sayılır', () => {
    expect(lastMistakes([exam])).toEqual({ session: 's1', wrong: 2, blank: 47 })
    expect(lastMistakes([{ ...exam, payload: { ...exam.payload, correct: 0, wrong: 0, blank: 50 } }])).toEqual({ session: 's1', wrong: 0, blank: 50 })
  })
})

describe('lastMistakes', () => {
  it('son testin səhv və boş cavablarını sayır', () => {
    expect(lastMistakes([test('2026-12-22T05:00:00Z', 10, 7, 's1'), test('2026-12-20T05:00:00Z', 10, 1, 's0')])).toEqual({ session: 's1', wrong: 3, blank: 0 })
  })
  it('son testdə səhv yoxdursa köhnə testə keçmir', () => {
    expect(lastMistakes([test('2026-12-22T05:00:00Z', 10, 10, 's1'), test('2026-12-20T05:00:00Z', 10, 1, 's0')])).toBeNull()
  })
  it('test və ya sessiya yoxdursa null', () => {
    expect(lastMistakes([])).toBeNull()
    expect(lastMistakes([{ kind: 'note', created_at: '2026-12-22T05:00:00Z', payload: {} }])).toBeNull()
    expect(lastMistakes([test('2026-12-22T05:00:00Z', 10, 7)])).toBeNull()
  })
})
