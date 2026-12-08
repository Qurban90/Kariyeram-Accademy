import { describe, expect, it } from 'vitest'
import { t } from '../i18n/az'
import { fmtDate, fmtDateTime, fmtInt, fmtStudy, fmtWhen, relTime } from './dates'

describe('tarix formatı (az)', () => {
  const d = new Date(2026, 10, 5, 17, 9) // yerli vaxt: 5 noyabr 2026, cümə axşamı
  it('ay adları ilə', () => {
    expect(fmtDate(d)).toBe('5 noyabr 2026')
    expect(fmtDateTime(d)).toBe('5 noyabr 2026, 17:09')
    expect(fmtWhen(d)).toBe('cümə axşamı, 5 noyabr, 17:09')
  })
  it('ISO sətri və yanlış dəyər', () => {
    expect(fmtDate(d.toISOString())).toBe('5 noyabr 2026')
    expect(fmtDate('zibil')).toBe('—')
  })
})

describe('nisbi vaxt (relTime)', () => {
  // 5 noyabr 2026, 10:00 (yerli vaxt) — yay vaxtı keçidi olmayan sabit gün
  const now = new Date(2026, 10, 5, 10, 0, 0).getTime()
  const iso = (y: number, m: number, day: number, h: number, min = 0, sec = 0) => new Date(y, m, day, h, min, sec).toISOString()

  it('indicə və gələcək vaxt', () => {
    expect(relTime(iso(2026, 10, 5, 10, 0, 0), now)).toBe(t.time.now)
    expect(relTime(iso(2026, 10, 5, 9, 59, 1), now)).toBe(t.time.now)
    expect(relTime(iso(2026, 10, 5, 10, 5, 0), now)).toBe(t.time.now)
  })

  it('dəqiqə və saat', () => {
    expect(relTime(iso(2026, 10, 5, 9, 59, 0), now)).toBe(t.time.min(1))
    expect(relTime(iso(2026, 10, 5, 9, 0, 1), now)).toBe(t.time.min(59))
    expect(relTime(iso(2026, 10, 5, 9, 0, 0), now)).toBe(t.time.hour(1))
    // 4 noyabr 23:00 → 5 noyabr 10:00 (11 saat): hələ 24 saat keçmədiyi üçün saat qaytarır, "dünən" deyil
    expect(relTime(iso(2026, 10, 4, 23, 0, 0), now)).toBe(t.time.hour(11))
    expect(relTime(iso(2026, 10, 4, 10, 0, 1), now)).toBe(t.time.hour(23))
  })

  it('yerli təqvim gününə görə dünən', () => {
    // 4 noyabr 08:00 → 5 noyabr 10:00 (26 saat əvvəl, əvvəlki təqvim günü)
    expect(relTime(iso(2026, 10, 4, 8, 0, 0), now)).toBe(t.time.yesterday)
    // Ay sərhədi: 31 may 08:00 → 1 iyun 10:00
    const june1 = new Date(2026, 5, 1, 10, 0, 0).getTime()
    expect(relTime(iso(2026, 4, 31, 8, 0, 0), june1)).toBe(t.time.yesterday)
  })

  it('günlər və 7 gündən köhnə (tam tarix)', () => {
    // 3 noyabr 08:00 → 5 noyabr 10:00 (50 saat → 2 gün)
    expect(relTime(iso(2026, 10, 3, 8, 0, 0), now)).toBe(t.time.days(2))
    const midNov = new Date(2026, 10, 15, 10, 0, 0).getTime()
    expect(relTime(iso(2026, 10, 9, 10, 0, 0), midNov)).toBe(t.time.days(6))
    const older = iso(2026, 10, 8, 10, 0, 0)
    expect(relTime(older, midNov)).toBe(fmtDate(older))
    expect(relTime(older, midNov)).toBe('8 noyabr 2026')
  })

  it('yanlış tarix', () => {
    expect(relTime('zibil', now)).toBe('—')
    expect(relTime('', now)).toBe('—')
  })
})

describe('tam ədəd formatı (fmtInt)', () => {
  it('minliklər adi boşluqla bölünür, kəsr yuvarlaqlaşır', () => {
    expect(fmtInt(0)).toBe('0')
    expect(fmtInt(999)).toBe('999')
    expect(fmtInt(1250)).toBe('1 250')
    expect(fmtInt(1234567)).toBe('1 234 567')
    expect(fmtInt(-1250)).toBe('-1 250')
    expect(fmtInt(1250.6)).toBe('1 251')
    expect(fmtInt(-0.2)).toBe('0')
  })
})

describe('oxuma vaxtı (fmtStudy)', () => {
  it('dəqiqə, tam saat və saat+dəqiqə', () => {
    expect(fmtStudy(0)).toBe('0 dəq')
    expect(fmtStudy(-5)).toBe('0 dəq')
    expect(fmtStudy(45)).toBe(t.fmt.min(45))
    expect(fmtStudy(60)).toBe(t.fmt.hours(1))
    expect(fmtStudy(120)).toBe(t.fmt.hours(2))
    expect(fmtStudy(135)).toBe(t.fmt.hoursMin(2, 15))
    expect(fmtStudy(59.6)).toBe(t.fmt.hours(1))
  })
})
