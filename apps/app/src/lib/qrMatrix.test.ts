import { describe, expect, it } from 'vitest'
import { QR_QUIET, qrModules, qrPath } from './qrMatrix'

describe('QR matrisi və SVG yolu (qrMatrix)', () => {
  it('profil QR mətni üçün yol və viewBox qurur, M əmrləri tünd modulların sayına bərabərdir', () => {
    const text = 'karyeram://u/104829'
    const mods = qrModules(text)
    const res = qrPath(text)
    expect(mods).not.toBeNull()
    expect(res).not.toBeNull()
    if (!mods || !res) return

    expect(QR_QUIET).toBe(4)
    expect(res.viewBox).toBe(mods.size + 8)

    let darkCount = 0
    for (let r = 0; r < mods.size; r++) {
      for (let c = 0; c < mods.size; c++) {
        if (mods.dark(r, c)) darkCount++
      }
    }
    const moves = res.path.match(/M\d+ \d+/g) ?? []
    expect(moves.length).toBe(darkCount)
    expect(res.path.split('M').length - 1).toBe(darkCount)
    expect(darkCount).toBeGreaterThan(0)
  })

  it('üç küncdəki tapıcı naxışlar (finder patterns) tünddür', () => {
    const mods = qrModules('karyeram://u/104829')
    expect(mods).not.toBeNull()
    if (!mods) return

    expect(mods.dark(0, 0)).toBe(true)
    expect(mods.dark(0, mods.size - 1)).toBe(true)
    expect(mods.dark(mods.size - 1, 0)).toBe(true)
  })

  it('boş mətn üçün null qaytarır', () => {
    expect(qrPath('')).toBeNull()
    expect(qrModules('')).toBeNull()
  })

  it('sakit zona boş qalır: yoldakı ən kiçik x və y koordinatı 4-dən kiçik deyil', () => {
    const res = qrPath('karyeram://u/104829')
    expect(res).not.toBeNull()
    if (!res) return

    let minX = Infinity
    let minY = Infinity
    let count = 0
    for (const m of res.path.matchAll(/M(-?\d+) (-?\d+)/g)) {
      const xs = m[1]
      const ys = m[2]
      expect(xs).toBeDefined()
      expect(ys).toBeDefined()
      const x = Number(xs)
      const y = Number(ys)
      if (x < minX) minX = x
      if (y < minY) minY = y
      count++
    }
    expect(count).toBeGreaterThan(0)
    expect(minX).toBeGreaterThanOrEqual(4)
    expect(minY).toBeGreaterThanOrEqual(4)
  })
})
