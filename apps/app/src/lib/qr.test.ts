import { describe, expect, it } from 'vitest'
import { QR_MAX_LENGTH, QR_SCAN_MAX_INPUT, buildProfileQr, createScanGate, parseProfileNoParam, parseProfileQr, qrScanTarget } from './qr'

describe('QR məzmunu (buildProfileQr)', () => {
  it('karyeram://u/<no> formatı', () => {
    expect(buildProfileQr(104829)).toBe('karyeram://u/104829')
    expect(buildProfileQr(1)).toBe('karyeram://u/1')
  })
  it('ən böyük nömrə 23 simvoldur (həd)', () => {
    expect(buildProfileQr(9_999_999_999)).toBe('karyeram://u/9999999999')
    expect(buildProfileQr(9_999_999_999)).toHaveLength(QR_MAX_LENGTH)
    expect(QR_MAX_LENGTH).toBe(23)
  })
  it('yanlış nömrə üçün null (atmır)', () => {
    for (const n of [0, -1, 1.5, 10_000_000_000, Number.NaN, Number.POSITIVE_INFINITY]) expect(buildProfileQr(n)).toBeNull()
  })
  it('qurulan məzmun yenidən oxunur', () => {
    expect(parseProfileQr(buildProfileQr(104829)!)).toEqual({ ok: true, no: 104829 })
  })
})

describe('QR oxunuşu (parseProfileQr): heç vaxt atmır, hər uğursuzluq ayrıca növdür', () => {
  it('düzgün kod', () => {
    expect(parseProfileQr('karyeram://u/104829')).toEqual({ ok: true, no: 104829 })
    expect(parseProfileQr('karyeram://u/9999999999')).toEqual({ ok: true, no: 9_999_999_999 })
  })
  it('boş və ya mətn olmayan dəyər: empty', () => {
    expect(parseProfileQr('')).toEqual({ ok: false, reason: 'empty' })
    expect(parseProfileQr(null)).toEqual({ ok: false, reason: 'empty' })
    expect(parseProfileQr(undefined)).toEqual({ ok: false, reason: 'empty' })
    expect(parseProfileQr(42 as unknown)).toEqual({ ok: false, reason: 'empty' })
  })
  it('64 simvoldan uzun mətn yoxlanmadan atılır: too_long', () => {
    expect(QR_SCAN_MAX_INPUT).toBe(64)
    expect(parseProfileQr('karyeram://u/1' + ' '.repeat(51))).toEqual({ ok: false, reason: 'too_long' })
    expect(parseProfileQr('x'.repeat(65))).toEqual({ ok: false, reason: 'too_long' })
    // 64 simvol hələ yoxlanır (və formata uyğun gəlmir)
    expect(parseProfileQr('x'.repeat(64))).toEqual({ ok: false, reason: 'bad_qr' })
  })
  it('regex sərhədləri: 0, öndə sıfır, 11 rəqəm', () => {
    expect(parseProfileQr('karyeram://u/0')).toEqual({ ok: false, reason: 'bad_qr' })
    expect(parseProfileQr('karyeram://u/0123')).toEqual({ ok: false, reason: 'bad_qr' })
    expect(parseProfileQr('karyeram://u/12345678901')).toEqual({ ok: false, reason: 'bad_qr' })
    expect(parseProfileQr('karyeram://u/')).toEqual({ ok: false, reason: 'bad_qr' })
  })
  it('böyük hərf, boşluq, sorğu sətri, #, əlavə yol qəbul edilmir', () => {
    for (const s of [
      'KARYERAM://u/104829', 'karyeram://U/104829', ' karyeram://u/104829', 'karyeram://u/104829 ', 'karyeram://u/104829\n',
      'karyeram://u/104829?x=1', 'karyeram://u/104829#a', 'karyeram://u/104829/', 'karyeram://u/104829/extra',
      'karyeram://u/-5', 'karyeram://u/1e5', 'karyeram://u/１２３', 'karyeram:/u/104829', 'karyeram://user/104829',
    ]) expect(parseProfileQr(s)).toEqual({ ok: false, reason: 'bad_qr' })
  })
  it('başqa QR-lar (URL, mətn, başqa tətbiq): bad_qr, heç bir ünvan qaytarılmır', () => {
    for (const s of ['https://karyeram.az/u/104829', 'https://evil.example/?next=karyeram://u/1', 'salam', 'WIFI:S:x;T:WPA;P:y;;', 'tel:+994500000001', 'exp://u/104829']) {
      expect(parseProfileQr(s)).toEqual({ ok: false, reason: 'bad_qr' })
    }
  })
})

describe('skan nəticəsi (qrScanTarget)', () => {
  it('öz nömrəsi: self', () => {
    expect(qrScanTarget('karyeram://u/7', 7)).toEqual({ kind: 'self', no: 7 })
  })
  it('başqa nömrə: profile', () => {
    expect(qrScanTarget('karyeram://u/8', 7)).toEqual({ kind: 'profile', no: 8 })
    expect(qrScanTarget('karyeram://u/8', null)).toEqual({ kind: 'profile', no: 8 })
  })
  it('uyğun gəlməyən QR: bad_qr (mətn göstərilir)', () => {
    expect(qrScanTarget('https://x.az', 7)).toEqual({ kind: 'bad_qr' })
  })
  it('boş və ya çox uzun mətn: ignore (səssiz, skan davam edir)', () => {
    expect(qrScanTarget('', 7)).toEqual({ kind: 'ignore' })
    expect(qrScanTarget('a'.repeat(200), 7)).toEqual({ kind: 'ignore' })
  })
})

describe('təkrar emal qapısı (createScanGate)', () => {
  it('eyni kod 2 s ərzində ikinci dəfə buraxılmır, sonra yenə buraxılır', () => {
    const gate = createScanGate()
    expect(gate('a', 1000)).toBe(true)
    expect(gate('a', 1500)).toBe(false)
    expect(gate('a', 2999)).toBe(false)
    expect(gate('a', 3000)).toBe(true)
  })
  it('fərqli kod dərhal buraxılır', () => {
    const gate = createScanGate(2000)
    expect(gate('a', 1000)).toBe(true)
    expect(gate('b', 1001)).toBe(true)
    expect(gate('a', 1002)).toBe(true)
  })
})

describe('deep link parametri (parseProfileNoParam, app/u/[no].tsx)', () => {
  it('eyni qayda: [1-9][0-9]{0,9}', () => {
    expect(parseProfileNoParam('104829')).toBe(104829)
    expect(parseProfileNoParam(['55'])).toBe(55)
    for (const v of [undefined, '', '0', '012', '12345678901', '12a', ' 12', '1.5', ['1', '2'], []]) {
      expect(parseProfileNoParam(v as string | string[] | undefined)).toBeNull()
    }
  })
})
