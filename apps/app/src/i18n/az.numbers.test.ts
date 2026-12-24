/** Rəqəmli mətnlər: mənsubiyyət şəkilçisi rəqəmin son oxunan sözünə uyğundur, sualın nömrəsi mövzu nömrəsinə oxşamır. */
import { describe, expect, it } from 'vitest'
import { t, withPoss } from './az'

describe('withPoss: mənsubiyyət şəkilçisi son oxunan sözə görədir', () => {
  it.each([
    [0, '0-ı'], [1, '1-i'], [2, '2-si'], [3, '3-ü'], [4, '4-ü'], [5, '5-i'], [6, '6-sı'], [7, '7-si'], [8, '8-i'], [9, '9-u'],
  ])('təklik: %i → %s', (n, out) => expect(withPoss(n)).toBe(out))
  it.each([
    [10, '10-u'], [20, '20-si'], [30, '30-u'], [40, '40-ı'], [50, '50-si'], [60, '60-ı'], [70, '70-i'], [80, '80-i'], [90, '90-ı'],
  ])('onluq: %i → %s', (n, out) => expect(withPoss(n)).toBe(out))
  it.each([
    [100, '100-ü'], [200, '200-ü'], [1000, '1000-i'], [5000, '5000-i'], [10000, '10000-i'], [100000, '100000-i'],
  ])('yüz və min: %i → %s', (n, out) => expect(withPoss(n)).toBe(out))
  it.each([
    [13, '13-ü'], [26, '26-sı'], [33, '33-ü'], [110, '110-u'], [106, '106-sı'], [1100, '1100-ü'], [1040, '1040-ı'], [2009, '2009-u'],
  ])('mürəkkəb rəqəm: %i → %s', (n, out) => expect(withPoss(n)).toBe(out))
})

describe('rəqəmdən sonrakı şəkilçi', () => {
  it('mənimsənilmiş mövzuların sayı', () => {
    expect(t.map.mastered(3, 33)).toBe('33 mövzudan 3-ü mənimsənib')
    expect(t.map.mastered(2, 20)).toBe('20 mövzudan 2-si mənimsənib')
    expect(t.map.mastered(0, 20)).toBe('20 mövzudan 0-ı mənimsənib')
  })
  it('açıq mövzuların sayı', () => {
    expect(t.subjects.openTopics(6, 33)).toBe('33 mövzudan 6-sı açıqdır')
    expect(t.subjects.openTopics(33, 33)).toBe('33 mövzu, hamısı açıqdır')
  })
})

describe('səhvlərə baxış: sualın başlığı', () => {
  it('nömrənin sualın nömrəsi olduğu yazılır ("1. Dövlət rəmzləri" mövzu nömrəsi kimi oxunurdu)', () => {
    expect(t.mistakes.head(1, 'Dövlət rəmzləri')).toBe('Sual 1 · Dövlət rəmzləri')
  })
})
