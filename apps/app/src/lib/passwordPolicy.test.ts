import { describe, expect, it } from 'vitest'
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH, checkPassword, fold, hasPattern, hasPersonal, isCommon, passwordRules, passwordStrength, utf8Bytes } from './passwordPolicy'

const GOOD = 'sari gemi 27'

describe('uzunluq, hərf, rəqəm', () => {
  it('ən az 10 simvol, latın hərfi və rəqəm', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(10)
    expect(checkPassword(GOOD)).toBeNull()
    expect(passwordRules('')).toMatchObject({ length: false, letter: false, digit: false })
    expect(passwordRules('gemi yel2')).toMatchObject({ length: false, letter: true, digit: true })
    expect(passwordRules('gemi yel 2').length).toBe(true)
    expect(passwordRules('sari gemi ay')).toMatchObject({ length: true, digit: false })
    expect(passwordRules('2705 1983 6')).toMatchObject({ length: true, letter: false, digit: true })
    // Uzunluq kod nöqtəsi ilə sayılır (emoji 1 simvol), GoTrue-dakı kimi.
    expect(passwordRules('a1😀😃😄😁😆😅😂').length).toBe(false)
    expect(passwordRules('a1😀😃😄😁😆😅😂🙂').length).toBe(true)
  })
  it('server yalnız ASCII hərf və rəqəm sayır: "ş" və "ə" ilə yazılan parola latın hərfi lazımdır', () => {
    expect(passwordRules('şəğıöüçş 27').letter).toBe(false)
    expect(passwordRules('şəğıöüçş a7').letter).toBe(true)
    expect(passwordRules('sari gemi ٢٧').digit).toBe(false)
  })
  it('72 BAYT həddi (bcrypt): Azərbaycan hərfi 2 baytdır', () => {
    for (const s of ['a', 'ə', '€', '😀', 'Şifrə 2026 😀']) expect(utf8Bytes(s), s).toBe(new TextEncoder().encode(s).length)
    const base = 'k7w'
    expect(utf8Bytes(base + 'ə'.repeat(34))).toBe(71)
    expect(passwordRules(base + 'ə'.repeat(34)).maxBytes).toBe(true)
    expect(passwordRules(base + 'ə'.repeat(35)).maxBytes).toBe(false) // 38 simvol, 73 bayt
    expect(passwordRules('x'.repeat(PASSWORD_MAX_BYTES)).maxBytes).toBe(true)
    expect(passwordRules('x'.repeat(PASSWORD_MAX_BYTES + 1)).maxBytes).toBe(false)
  })
})

describe('şəxsi məlumat', () => {
  const me = { name: 'Şəmsi Bədəlbəyli', email: 'shems.b1999@mail.az', phone: '994501234567' }
  it('ad, e-poçtun yerli hissəsi, telefon, brend: yazılışından asılı olmayaraq', () => {
    expect(fold('ŞƏMSİ')).toBe('semsi')
    for (const p of ['Semsi yel 27', 'ŞƏMSİ yel 27', '27 bedelbeyli', 'x shems.b1999 x', 'gemi b1999 yel', 'gemi 050 123 45 67', 'gemi+994501234567', 'Karyeram yel 27', 'k4ry3r4m yel 2', 'kariyeram 27 x']) {
      expect(hasPersonal(p, me), p).toBe(true)
      expect(checkPassword(p, me), p).toBe('weak_password')
    }
    expect(hasPersonal(GOOD, me)).toBe(false)
  })
  it('məlumat yoxdursa və ya çox qısadırsa (2 hərf) heç nə qadağan olunmur', () => {
    expect(hasPersonal(GOOD)).toBe(false)
    expect(hasPersonal(GOOD, { name: 'Ay Ge', email: 'sa@mail.az', phone: '' })).toBe(false)
    expect(hasPersonal(GOOD, { name: null, email: null, phone: null })).toBe(false)
  })
})

describe('ardıcıl, təkrar, məşhur', () => {
  it('ardıcıl (irəli və geri, klaviatura) və təkrar', () => {
    for (const p of ['gemi 1234 yel', 'gemi 9876 yel', 'yel abcd 27', 'yel QWER 27', 'yel asdf 27', 'gemiiii 27', 'abc1abc1abc1', 'a1a1a1a1a1', 'a1b1a1b1b1']) expect(hasPattern(p), p).toBe(true)
    for (const p of [GOOD, 'gemi 123 yel', 'tel 2000 gemi', 'Kitab-oxu-85']) expect(hasPattern(p), p).toBe(false)
  })
  it('məşhur parolun kökü: rəqəm, işarə, hərf əvəzi və təkrar gizlətmir', () => {
    for (const p of ['Password2026!', 'p4ssw0rd99!', '2026azərbaycan', 'Azerbaijan#1', 'iloveyou 77', 'salamsalam85', 'Qarabağ1993!', 'trustno1!!!!', 'a1b2c3d4e5']) expect(isCommon(p), p).toBe(true)
    for (const p of [GOOD, 'Kitab-oxu-85']) expect(isCommon(p), p).toBe(false)
  })
})

describe('güc', () => {
  it('qayda pozulubsa həmişə zəif; uzun və qarışıq güclü', () => {
    expect(passwordStrength('')).toBe('weak')
    expect(passwordStrength('Password2026!xx'.slice(0, 13))).toBe('weak')
    expect(passwordStrength('gemi yel 27')).toBe('fair')
    expect(passwordStrength('Gemi yel 27')).toBe('fair') // 11 simvol
    expect(passwordStrength('Gemi-yelk 27')).toBe('strong')
    expect(passwordStrength('gemi yel dovsan 27')).toBe('strong')
  })
})
