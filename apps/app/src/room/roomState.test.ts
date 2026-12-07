import { describe, expect, it } from 'vitest'
import { checkState, learnEmpty } from './roomState'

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
