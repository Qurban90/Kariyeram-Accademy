import { describe, expect, it, vi } from 'vitest'

vi.mock('./storage', () => ({ secureStorage: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }))
const { daysUntil, maskDate, parseDate } = await import('./examDate')

const today = new Date(2026, 11, 19) // 19 dekabr 2026

describe('examDate', () => {
  it('maskDate nöqtə qoyur', () => {
    expect(maskDate('2401')).toBe('24.01')
    expect(maskDate('24012027')).toBe('24.01.2027')
    expect(maskDate('24.01.20279')).toBe('24.01.2027')
  })
  it('parseDate düzgün tarixi qəbul edir, səhvi rədd edir', () => {
    expect(parseDate('24.01.2027', today)).toBe('2027-01-24')
    expect(parseDate('31.02.2027', today)).toBeNull()
    expect(parseDate('01.12.2026', today)).toBeNull() // keçmiş
    expect(parseDate('24.01', today)).toBeNull()
    expect(parseDate('01.01.2035', today)).toBeNull() // çox uzaq
  })
  it('daysUntil', () => {
    expect(daysUntil('2027-01-29', today)).toBe(41)
    expect(daysUntil('2026-12-19', today)).toBe(0)
  })
})
