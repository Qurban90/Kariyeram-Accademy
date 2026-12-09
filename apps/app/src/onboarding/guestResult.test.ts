import { describe, expect, it } from 'vitest'
import { t } from '../i18n/az'
import type { DiagnosticItem, GuestHooks } from '../lib/api'
import { guestRun, personalLine, resetGuestRun, scoreOf, type GuestVerdict } from './guestResult'

const makeVerdicts = (entries: [string, GuestVerdict][]): Map<string, GuestVerdict> => new Map(entries)

const sampleItem = (id: string, subject: string): DiagnosticItem => ({
  question: id,
  subject,
  subject_name: subject,
  stem: `Sual ${id}`,
  options: ['A', 'B', 'C', 'D'],
})

describe('scoreOf', () => {
  it('boş xəritədə sıfır qaytarır', () => {
    expect(scoreOf(new Map())).toEqual({ correct: 0, answered: 0 })
  })

  it('düzgün, səhv və boş cavabları düzgün sayır', () => {
    const v = makeVerdicts([
      ['q1', { correct: true, chosen: 0 }],
      ['q2', { correct: false, chosen: 2 }],
      ['q3', { correct: false, chosen: null }],
      ['q4', { correct: true, chosen: 1 }],
    ])
    expect(scoreOf(v)).toEqual({ correct: 2, answered: 4 })
  })

  it('yalnız boş cavablarda düz sayı sıfırdır', () => {
    const v = makeVerdicts([
      ['q1', { correct: false, chosen: null }],
      ['q2', { correct: false, chosen: null }],
    ])
    expect(scoreOf(v)).toEqual({ correct: 0, answered: 2 })
  })
})

describe('resetGuestRun', () => {
  it('sualları əvəz edir və əvvəlki nəticələri təmizləyir', () => {
    const first = [sampleItem('q1', 'informatika')]
    const second = [sampleItem('q2', 'mentiq'), sampleItem('q3', 'qanunvericilik')]

    resetGuestRun(first)
    guestRun.verdicts.set('q1', { correct: true, chosen: 1 })
    expect(guestRun.items).toEqual(first)
    expect(guestRun.verdicts.size).toBe(1)

    resetGuestRun(second)
    expect(guestRun.items).toEqual(second)
    expect(guestRun.verdicts.size).toBe(0)
  })
})

describe('personalLine', () => {
  const empty = new Map<string, GuestVerdict>()
  const hooksDq: GuestHooks = { goal: 'dq', dailyMinutes: 10, level: 'new' }
  const hooksBoth: GuestHooks = { goal: 'both', dailyMinutes: 40, level: 'strong' }

  it('seçimlər + bütün cavablar düzdür', () => {
    const v = makeVerdicts([
      ['q1', { correct: true, chosen: 0 }],
      ['q2', { correct: true, chosen: 2 }],
    ])
    const expected = `${t.guest.lineGoal(t.guest.goalPhrase.dq, t.guest.minutesPhrase[10])} ${t.guest.lineAllRight}`
    expect(personalLine(hooksDq, v)).toBe(expected)
  })

  it('seçimlər + qarışıq nəticə', () => {
    const v = makeVerdicts([
      ['q1', { correct: true, chosen: 0 }],
      ['q2', { correct: false, chosen: 1 }],
      ['q3', { correct: false, chosen: null }],
    ])
    const expected = `${t.guest.lineGoal(t.guest.goalPhrase.both, t.guest.minutesPhrase[40])} ${t.guest.lineMixed}`
    expect(personalLine(hooksBoth, v)).toBe(expected)
  })

  it('seçimlər + heç biri düz deyil (səhv və tam boş hallar)', () => {
    const wrongOnly = makeVerdicts([
      ['q1', { correct: false, chosen: 1 }],
      ['q2', { correct: false, chosen: 3 }],
    ])
    const blankOnly = makeVerdicts([
      ['q1', { correct: false, chosen: null }],
      ['q2', { correct: false, chosen: null }],
    ])
    const expected = `${t.guest.lineGoal(t.guest.goalPhrase.dq, t.guest.minutesPhrase[10])} ${t.guest.lineNoneRight}`
    expect(personalLine(hooksDq, wrongOnly)).toBe(expected)
    expect(personalLine(hooksDq, blankOnly)).toBe(expected)
  })

  it('seçimlər + testsiz (new, some, strong səviyyələri üçün)', () => {
    const levels: GuestHooks['level'][] = ['new', 'some', 'strong']
    for (const level of levels) {
      const h: GuestHooks = { goal: 'dq', dailyMinutes: 10, level }
      const line = personalLine(h, empty)
      expect(line).toBe(`${t.guest.lineGoal(t.guest.goalPhrase.dq, t.guest.minutesPhrase[10])} ${t.guest.lineLevel[level]}`)
    }
  })

  it('dəqiq tam cümlə yoxlaması (magistr, 20 dəq, some, testsiz)', () => {
    expect(personalLine({ goal: 'magistr', dailyMinutes: 20, level: 'some' }, empty)).toBe(
      'Magistratura imtahanına hazırlaşırsan, gündə 20 dəqiqə vaxtın var. Bildiklərini testlə yoxla, boşluqları dərslə doldur.',
    )
  })

  it('seçimsiz + test cavabları (yalnız B hissəsi, artıq boşluqsuz)', () => {
    const allRight = makeVerdicts([['q1', { correct: true, chosen: 0 }]])
    const mixed = makeVerdicts([
      ['q1', { correct: true, chosen: 0 }],
      ['q2', { correct: false, chosen: 1 }],
    ])
    const noneRight = makeVerdicts([['q1', { correct: false, chosen: null }]])

    expect(personalLine(null, allRight)).toBe(t.guest.lineAllRight)
    expect(personalLine(null, mixed)).toBe(t.guest.lineMixed)
    expect(personalLine(null, noneRight)).toBe(t.guest.lineNoneRight)
  })

  it('seçimsiz + testsiz: boş sətr qaytarır', () => {
    expect(personalLine(null, empty)).toBe('')
  })
})
