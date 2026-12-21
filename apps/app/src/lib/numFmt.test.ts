import { describe, expect, it } from 'vitest'
import { fmtDec } from './numFmt'

describe('onluq kəsr formatı (fmtDec)', () => {
  it('ayırıcı vergüldür, iki rəqəm saxlanır', () => {
    expect(fmtDec(0.35)).toBe('0,35')
    expect(fmtDec(0.3)).toBe('0,30')
    expect(fmtDec(1)).toBe('1,00')
    expect(fmtDec(0.456)).toBe('0,46')
  })
  it('mənfi dəyər işarəsini saxlayır, mənfi sıfır isə sıfırdır', () => {
    expect(fmtDec(-0.12)).toBe('-0,12')
    expect(fmtDec(-0.001)).toBe('0,00')
  })
  it('rəqəm sayı dəyişə bilər; ədəd olmayanda tire', () => {
    expect(fmtDec(2.5, 1)).toBe('2,5')
    expect(fmtDec(3, 0)).toBe('3')
    expect(fmtDec(Number.NaN)).toBe('—')
    expect(fmtDec(Number.POSITIVE_INFINITY)).toBe('—')
  })
})
