import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isBreached, rangeHas, setCryptoLoader, sha1Hex } from './passwordBreach'

const PW = 'demo-sinaq-parolu'
const HASH = createHash('sha1').update(PW).digest('hex').toUpperCase()
const lib = { digestStringAsync: vi.fn(async (_a: string, d: string) => createHash('sha1').update(d).digest('hex')) }
beforeEach(() => { lib.digestStringAsync.mockClear(); setCryptoLoader(() => lib) })

describe('sızmış parol yoxlaması (k-anonimlik)', () => {
  it('serverə yalnız ilk 5 simvol gedir; parol və qalan heş getmir', async () => {
    const fetchRange = vi.fn(async (_p: string) => ({ range: `${HASH.slice(5)}:3` as string | null }))
    expect(await isBreached(PW, fetchRange)).toBe(true)
    expect(fetchRange.mock.calls).toEqual([[HASH.slice(0, 5)]])
    expect(lib.digestStringAsync).toHaveBeenCalledWith('SHA-1', PW)
  })
  it('siyahıda yoxdursa və ya sayı 0-dırsa (doldurma) sızmış sayılmır', async () => {
    expect(await isBreached(PW, async () => ({ range: `${'0'.repeat(35)}:9\r\n${HASH.slice(5)}:0` }))).toBe(false)
    expect(rangeHas(`${'A'.repeat(35)}:1\r\n${HASH.slice(5).toLowerCase()}:7`, HASH.slice(5))).toBe(true)
    expect(rangeHas('', HASH.slice(5))).toBe(false)
  })
  it('fail-open: modul yoxdur, modul xəta atır, xidmət xəta verir, null, gec cavab', async () => {
    const never = vi.fn(async () => { throw new Error('şəbəkə') })
    expect(await isBreached(PW, never)).toBe(false)
    expect(await isBreached(PW, async () => ({ range: null }))).toBe(false)
    expect(await isBreached(PW, () => new Promise(() => {}), 10)).toBe(false)
    never.mockClear()
    setCryptoLoader(() => null)
    expect(await sha1Hex(PW)).toBeNull()
    expect(await isBreached(PW, never)).toBe(false)
    setCryptoLoader(() => { throw new Error('binarda yoxdur') })
    expect(await isBreached(PW, never)).toBe(false)
    expect(never).not.toHaveBeenCalled()
  })
})
