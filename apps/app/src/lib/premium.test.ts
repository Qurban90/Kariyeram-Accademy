import { describe, expect, it } from 'vitest'
import { isPremium } from './premium'
import type { Enrollment } from './queries'

const now = new Date('2026-12-08T12:00:00.000Z')
const e = (access_until: string, subject_id = 'qanun'): Enrollment => ({ subject_id, access_until })

describe('paket nişanı (isPremium)', () => {
  it('vaxtı gələcəkdə olan bir abunə kifayətdir', () => {
    expect(isPremium([e('2026-12-09T00:00:00Z')], now)).toBe(true)
    expect(isPremium([e('2026-01-01T00:00:00Z'), e('2027-01-01T00:00:00Z', 'informatika')], now)).toBe(true)
  })

  it('vaxtı keçmiş abunə nişan vermir', () => {
    expect(isPremium([e('2026-12-08T11:59:59Z')], now)).toBe(false)
  })

  it('sərhəd: access_until indiki ana bərabərdirsə aktiv deyil', () => {
    expect(isPremium([e('2026-12-08T12:00:00.000Z')], now)).toBe(false)
    expect(isPremium([e('2026-12-08T12:00:00.001Z')], now)).toBe(true)
  })

  it('boş, null, undefined siyahı və zədəli tarix nişan vermir', () => {
    expect(isPremium([], now)).toBe(false)
    expect(isPremium(null, now)).toBe(false)
    expect(isPremium(undefined, now)).toBe(false)
    expect(isPremium([e('tarix-deyil')], now)).toBe(false)
    expect(isPremium([{ subject_id: 'qanun', access_until: null } as unknown as Enrollment], now)).toBe(false)
  })
})
