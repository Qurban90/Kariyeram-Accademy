import { describe, expect, it } from 'vitest'
import { checkState, defaultTab, learnEmpty, learnState } from './roomState'

describe('yoxlama bölməsinin vəziyyəti (checkState)', () => {
  it('mövzu varsa və xəta yoxdursa: hazır (ready)', () => {
    expect(checkState(3, false)).toBe('ready')
  })

  it('mövzu varsa, arxa plan yenilənməsi xəta versə belə: hazır (ready)', () => {
    expect(checkState(5, true)).toBe('ready')
  })

  it('mövzu yoxdursa və xəta yoxdursa: boş (empty)', () => {
    expect(checkState(0, false)).toBe('empty')
  })

  it('mövzu yoxdursa və xəta varsa: uğursuz (failed)', () => {
    expect(checkState(0, true)).toBe('failed')
  })
})

describe('öyrən bölməsinin boş halı (learnEmpty)', () => {
  it('mövzu varsa: testə yönləndirir (toCheck)', () => {
    expect(learnEmpty(3, false)).toBe('toCheck')
    expect(learnEmpty(3, true)).toBe('toCheck')
  })

  it('mövzu yoxdursa və mövzu sorğusu xəta veribsə: əməlsiz və izahsız (none)', () => {
    expect(learnEmpty(0, true)).toBe('none')
  })

  it('mövzu yoxdursa və xəta yoxdursa: digər fənlərə yönləndirir (toSubjects)', () => {
    expect(learnEmpty(0, false)).toBe('toSubjects')
  })
})

describe('açılışda göstərilən bölmə (defaultTab)', () => {
  it('konspekt və ya səsli dərs varsa: Öyrən', () => {
    expect(defaultTab(2, 0)).toBe('learn')
    expect(defaultTab(0, 3)).toBe('learn')
    expect(defaultTab(1, 1)).toBe('learn')
  })
  it('heç biri yoxdursa: Özünü yoxla', () => {
    expect(defaultTab(0, 0)).toBe('check')
  })
})

describe('öyrən bölməsinin vəziyyəti (learnState)', () => {
  it('hər hansı material varsa: hazır (yalnız səsli dərs olsa da "tezliklə" yazılmır)', () => {
    expect(learnState(3, false, false)).toBe('ready')
    expect(learnState(2, true, true)).toBe('ready')
  })
  it('material yoxdur: yüklənir, xəta, boş', () => {
    expect(learnState(0, true, false)).toBe('loading')
    expect(learnState(0, false, true)).toBe('failed')
    expect(learnState(0, false, false)).toBe('empty')
  })
})
