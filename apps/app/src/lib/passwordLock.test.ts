import { beforeEach, describe, expect, it, vi } from 'vitest'

const mem = vi.hoisted(() => new Map<string, string>())
vi.mock('./storage', () => ({ secureStorage: {
  getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => { mem.set(k, v) }, removeItem: async (k: string) => { mem.delete(k) },
} }))
import { LOCK_KEY, NO_LOCK, afterFailure, lockSeconds, parseLock, readLock, saveLock, secondsLeft } from './passwordLock'

beforeEach(() => mem.clear())
const T = 1_800_000_000_000

describe('parolla girişdə artan gözləmə', () => {
  it('5-ci uğursuzluqdan: 30, 60, 120… ən çox 15 dəqiqə', () => {
    expect([1, 4, 5, 6, 7, 8, 9, 10, 50].map(lockSeconds)).toEqual([0, 0, 30, 60, 120, 240, 480, 900, 900])
  })
  it('sayır, geri sayır, bir saatdan sonra unudur', () => {
    let s = NO_LOCK
    for (let i = 0; i < 4; i++) s = afterFailure(s, T)
    expect(secondsLeft(s, T)).toBe(0)
    s = afterFailure(s, T)
    expect(secondsLeft(s, T)).toBe(30)
    expect(secondsLeft(s, T + 29_500)).toBe(1)
    expect(secondsLeft(s, T + 30_000)).toBe(0)
    expect(secondsLeft(afterFailure(s, T + 31_000), T + 31_000)).toBe(60)
    expect(afterFailure(s, T + 3_700_000).fails).toBe(1)
  })
  it('saat geri çəkilsə gözləmə uzanmır', () => {
    const s = { fails: 5, at: T, until: T + 30_000 }
    expect(secondsLeft(s, T - 86_400_000)).toBe(30)
  })
  it('cihazda yalnız say və vaxt; zədəli dəyər sıfır sayılır; uğurda silinir', async () => {
    const s = afterFailure(NO_LOCK, T)
    await saveLock(s)
    expect(Object.keys(JSON.parse(mem.get(LOCK_KEY)!)).sort()).toEqual(['at', 'fails', 'until'])
    expect(await readLock()).toEqual(s)
    await saveLock(NO_LOCK)
    expect(mem.has(LOCK_KEY)).toBe(false)
    for (const raw of [null, '', '{', 'null', '{"fails":"9"}', '{"fails":-1,"until":1,"at":1}']) expect(parseLock(raw)).toEqual(NO_LOCK)
  })
})
