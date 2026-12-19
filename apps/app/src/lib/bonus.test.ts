import { describe, expect, it } from 'vitest'
import type { ReviewItem } from './api'
import { clip, pickBonus } from './bonus'
import { wrap } from './story'

const item = (p: Partial<ReviewItem>): ReviewItem => ({
  position: 1, question_id: 'q', topic: 'Konstitusiya', stem: 's', options: ['a', 'b'], chosen_display: 0, correct_display: 0,
  correct: true, explanation: 'Azərbaycan Respublikasının Konstitusiyası 12 noyabr 1995-ci ildə qəbul edilib.', option_explanations: [],
  trap: false, law_ref: 'Maddə 1', ...p,
})

describe('bonus kart', () => {
  it('təxminən yarı sessiyada çıxır və eyni sessiyada həmişə eynidir', () => {
    const items = [item({}), item({ position: 2 })]
    const ids = Array.from({ length: 200 }, (_, i) => `s-${i}`)
    const shown = ids.filter((id) => pickBonus(items, id)).length
    expect(shown).toBeGreaterThan(60)
    expect(shown).toBeLessThan(140)
    for (const id of ids.slice(0, 20)) expect(pickBonus(items, id)).toEqual(pickBonus(items, id))
  })
  it('yalnız düz cavablanan və izahı olan sual seçilir', () => {
    const items = [item({ correct: false }), item({ explanation: 'qısa' })]
    for (let i = 0; i < 50; i++) expect(pickBonus(items, `x${i}`)).toBeNull()
  })
  it('uzun izah cümlə sonunda və ya söz sərhədində kəsilir', () => {
    expect(clip('a'.repeat(10))).toBe('a'.repeat(10))
    const long = `${'Birinci cümlə uzun mətndir. '.repeat(8)}son`
    expect(clip(long, 100).endsWith('.')).toBe(true)
    expect(clip('söz '.repeat(100), 50).endsWith('…')).toBe(true)
  })
})

describe('story kartı', () => {
  it('başlıq ən çox iki sətrə bölünür', () => {
    expect(wrap('Kompüter şəbəkələri bitdi')).toEqual(['Kompüter şəbəkələri bitdi'])
    const w = wrap('Azərbaycan Respublikasının Konstitusiyası: əsas hüquq və azadlıqlar mövzusu bitdi', 26)
    expect(w).toHaveLength(2)
    expect(w[1]!.length).toBeLessThanOrEqual(26)
  })
})
