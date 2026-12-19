import { describe, expect, it } from 'vitest'
import { findKonspekt, normTitle } from './konspekt'
import { cells, examLog, recordAnswer, tally, toggleMark } from './examLog'

const items = [
  { id: 'a', topic_id: null, title: '10. Kompüter şəbəkələri (lokal şəbəkələr)', kind: 'pdf' as const, free: true },
  { id: 'b', topic_id: null, title: 'Əlavə: EHM tarixi və təsnifatı', kind: 'pdf' as const, free: true },
  { id: 'c', topic_id: 'T9', title: 'Başqa ad', kind: 'pdf' as const, free: true },
  { id: 'd', topic_id: null, title: '2. Hardware (aparat təminatı)', kind: 'pdf' as const, free: true },
]

describe('konspekt', () => {
  it('normTitle nömrəni, "Əlavə:" sözünü və mötərizəni atır', () => {
    expect(normTitle('10. Kompüter şəbəkələri (lokal şəbəkələr)')).toBe('kompüter şəbəkələri')
    expect(normTitle('Əlavə: EHM tarixi')).toBe('ehm tarixi')
  })
  it('əvvəl topic_id, sonra ad', () => {
    expect(findKonspekt(items, { id: 'T9', name: 'Hardware' })?.id).toBe('c')
    expect(findKonspekt(items, { id: 'x', name: 'Hardware' })?.id).toBe('d')
    expect(findKonspekt(items, { name: 'Kompüter şəbəkələri' })?.id).toBe('a')
    expect(findKonspekt(items, { name: 'EHM tarixi və təsnifatı' })?.id).toBe('b')
  })
  it('tapılmayanda null', () => {
    expect(findKonspekt(items, { name: 'Bayraq' })).toBeNull()
    expect(findKonspekt(items, { name: '' })).toBeNull()
  })
})

describe('examLog', () => {
  it('palet xanaları və bitirmə sayları', () => {
    const s = 'sess-1'
    recordAnswer(s, 1, 2); recordAnswer(s, 2, null); recordAnswer(s, 3, 0)
    expect(toggleMark(s, 3)).toBe(true)
    const log = examLog(s)
    expect(cells(log, 6, 4)).toEqual(['answered', 'blank', 'marked', 'current', 'ahead', 'ahead'])
    expect(tally(log, 6, 4, true)).toEqual({ answered: 3, blank: 3, marked: [3], blankList: [2, 5, 6] })
    expect(toggleMark(s, 3)).toBe(false)
  })
  it('jurnalda olmayan keçmiş mövqe "passed" sayılır və cavablı hesablanır', () => {
    const log = examLog('sess-2')
    expect(cells(log, 3, 3)).toEqual(['passed', 'passed', 'current'])
    expect(tally(log, 3, 3, false).answered).toBe(2)
  })
})
