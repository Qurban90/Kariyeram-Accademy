import { describe, expect, it } from 'vitest'
import type { TopicProgress } from './learning'
import { shortcutsFor } from './shortcuts'
import { parseMethod } from './lastAuth'

const row = (p: Partial<TopicProgress> & { topic_id: string; subject_id: string }): TopicProgress =>
  ({ open: true, total: 0, seen: 0, correct: 0, due: 0, ...p })

describe('tab qısayolları', () => {
  const rows = [
    row({ topic_id: 'a', subject_id: 'qanun', total: 100, seen: 40, correct: 38, due: 2 }),
    row({ topic_id: 'b', subject_id: 'informatika', total: 6, seen: 10, correct: 4, due: 9 }),
    row({ topic_id: 'c', subject_id: 'mentiq', total: 50, seen: 50, correct: 0, due: 99, open: false }),
  ]
  const order = ['qanun', 'informatika', 'mentiq']

  it('Sınaq: sürətli 10 sual ilk açıq fəndən, son səhvlər ən çox səhvi olan fəndən', () => {
    expect(shortcutsFor('exam', rows, order)).toEqual([
      { kind: 'quick', subject: 'qanun', mode: 'mixed', size: 10, count: 10 },
      { kind: 'mistakes', subject: 'informatika', mode: 'mistakes', size: 20, count: 6 },
    ])
  })
  it('Təkrar: bugünkü təkrar ən çox vaxtı çatan açıq fəndən (bağlı fənn sayılmır)', () => {
    expect(shortcutsFor('review', rows, order)[0]).toEqual({ kind: 'today', subject: 'informatika', mode: 'mixed', size: 10, count: 9 })
  })
  it('heç nə yoxdursa qısayol da yoxdur; başqa tablarda qısayol yoxdur', () => {
    expect(shortcutsFor('review', [], order)).toEqual([])
    expect(shortcutsFor('exam', [row({ topic_id: 'x', subject_id: 'qanun' })], order)).toEqual([])
    expect(shortcutsFor('subjects', rows, order)).toEqual([])
  })
})

describe('son giriş üsulu', () => {
  it('yalnız phone və email qəbul olunur', () => {
    expect(parseMethod('phone')).toBe('phone')
    expect(parseMethod('email')).toBe('email')
    expect(parseMethod('google')).toBeNull()
    expect(parseMethod(null)).toBeNull()
  })
})

import { fadeOf } from './learning'
import { nextCompact } from './tabBarMode'

describe('solan bilik xəritəsi', () => {
  it('solma = təkrar vaxtı çatan / işlənmiş sual (0..1)', () => {
    expect(fadeOf(undefined)).toBe(0)
    expect(fadeOf({ seen: 0, due: 5 })).toBe(0)
    expect(fadeOf({ seen: 40, due: 10 })).toBe(0.25)
    expect(fadeOf({ seen: 4, due: 9 })).toBe(1)
  })
})

describe('yığcam tab bar', () => {
  it('aşağı sürüşəndə yığcam, yuxarıda və ya geri sürüşəndə adi', () => {
    expect(nextCompact(100, 130, false)).toBe(true)
    expect(nextCompact(130, 100, true)).toBe(false)
    expect(nextCompact(100, 105, true)).toBe(true)
    expect(nextCompact(200, 50, true)).toBe(false)
  })
})
