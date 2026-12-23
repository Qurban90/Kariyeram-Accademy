import { beforeEach, describe, expect, it, vi } from 'vitest'

const mem = vi.hoisted(() => new Map<string, string>())
vi.mock('./storage', () => ({ secureStorage: {
  getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => { mem.set(k, v) }, removeItem: async (k: string) => { mem.delete(k) },
} }))
import {
  GATE_KEY, GATE_START, PASSWORD_REQUIRED_SINCE, SNOOZE_MS, attachPasswordGate, checkPasswordOnServer, clearPasswordGate, declinePasswordReset, gateMode, gateState, markPasswordPending,
  markPasswordSet, needsCheck, parseGate, setPasswordReset, skipPasswordForNow, snoozePassword, type GateState,
} from './passwordGate'

const U = 'u-1'
const OLD = '2026-11-20T10:00:00Z'
const NEW = new Date(PASSWORD_REQUIRED_SINCE + 1000).toISOString()
const NOW = Date.parse('2027-02-01T00:00:00Z')
const st = (o: Partial<GateState> = {}): GateState => ({ ...GATE_START, uid: U, loaded: true, ...o })
/** Tətbiqin bağlanıb açılması: yaddaş sıfırlanır, cihazdakı qeyd qalır. */
async function restart(uid = U) {
  const kept = new Map(mem)
  await clearPasswordGate()
  kept.forEach((v, k) => mem.set(k, v))
  await attachPasswordGate(uid)
}
beforeEach(async () => { await clearPasswordGate(); mem.clear() })

describe('gateMode (saf qərar)', () => {
  it('yeni hesab: qeydiyyatdan dərhal sonra məcburi, server cavabı gözlənilmir', () => {
    expect(gateMode(st({ pending: true }), NEW, NOW)).toBe('required')
    expect(gateMode(st({ pending: true, server: 'failed' }), NEW, NOW)).toBe('required')
  })
  it('server "yoxdur" deyib: yeni dövrün hesabında məcburi, köhnədə könüllü', () => {
    expect(gateMode(st({ server: 'none' }), NEW, NOW)).toBe('required')
    expect(gateMode(st({ server: 'none' }), OLD, NOW)).toBe('optional')
    expect(gateMode(st({ server: 'none' }), undefined, NOW)).toBe('optional')
  })
  it('parol var, server cavab verməyib, oxunmayıb və ya keçilib: heç nə', () => {
    expect(gateMode(st({ has: true, server: 'none' }), NEW, NOW)).toBeNull()
    for (const server of ['unknown', 'checking', 'failed'] as const) expect(gateMode(st({ server }), NEW, NOW), server).toBeNull()
    expect(gateMode(st({ loaded: false, pending: true }), NEW, NOW)).toBeNull()
    expect(gateMode(st({ skipped: true, pending: true }), NEW, NOW)).toBeNull()
    expect(gateMode(GATE_START, NEW, NOW)).toBeNull()
  })
  it('"Sonra": 7 gün susur, sonra yenə; saat dəyişikliyi sonsuz susdurmur; məcburi hesaba təsir etmir', () => {
    const s = st({ server: 'none', snoozeUntil: NOW + SNOOZE_MS })
    expect(gateMode(s, OLD, NOW)).toBeNull()
    expect(gateMode(s, OLD, NOW + SNOOZE_MS)).toBe('optional')
    expect(gateMode(s, OLD, NOW - SNOOZE_MS)).toBe('optional')
    expect(gateMode(s, NEW, NOW)).toBe('required')
  })
  it('"unutdum": parol olsa da açılır; yeni hesabda məcburi addım üstündür', () => {
    expect(gateMode(st({ reset: true, has: true }), OLD, NOW)).toBe('reset')
    expect(gateMode(st({ reset: true, pending: true }), NEW, NOW)).toBe('required')
  })
})

describe('serverə sorğu', () => {
  it('yalnız bilinməyəndə; "var" cihazda qalır, növbəti açılışlarda sorğu yoxdur', async () => {
    await attachPasswordGate(U)
    expect(needsCheck(gateState(), NOW)).toBe(true)
    await checkPasswordOnServer(async () => ({ has_password: true }))
    expect(gateState()).toMatchObject({ has: true })
    expect(needsCheck(gateState(), NOW)).toBe(false)
    await restart()
    expect(gateState()).toMatchObject({ has: true, loaded: true })
    expect(needsCheck(gateState(), NOW)).toBe(false)
  })
  it('bir işə salmada bir dəfə: cavab "yox" və ya xəta olsa da təkrarlanmır; növbəti açılışda yenə', async () => {
    await attachPasswordGate(U)
    await checkPasswordOnServer(async () => { throw new Error('oflayn') })
    expect(gateState().server).toBe('failed')
    expect(gateMode(gateState(), NEW, NOW)).toBeNull()
    expect(needsCheck(gateState(), NOW)).toBe(false)
    await restart()
    expect(needsCheck(gateState(), NOW)).toBe(true)
  })
  it('gözlənilməz cavab forması "yox" sayılmır', async () => {
    await attachPasswordGate(U)
    await checkPasswordOnServer(async () => ({}) as { has_password: boolean })
    expect(gateState().server).toBe('failed')
  })
  it('susdurulanda, keçiləndə, məcburi addımda və "unutdum"da sorğu yoxdur', () => {
    for (const o of [{ snoozeUntil: NOW + 1000 }, { skipped: true }, { pending: true }, { reset: true }, { has: true }]) expect(needsCheck(st(o), NOW)).toBe(false)
  })
  it('sorğu gedərkən "yeni parol" istənibsə, "var" cavabı onu silmir', async () => {
    await attachPasswordGate(U)
    let done!: (r: { has_password: boolean }) => void
    const p = checkPasswordOnServer(() => new Promise((r) => { done = r }))
    setPasswordReset(true)
    done({ has_password: true })
    await p
    expect(gateState()).toMatchObject({ has: true, reset: true })
    expect(gateMode(gateState(), OLD, NOW)).toBe('reset')
  })
  it('cavab gələnə qədər hesab dəyişibsə nəticə atılır', async () => {
    await attachPasswordGate(U)
    let done!: (r: { has_password: boolean }) => void
    const p = checkPasswordOnServer(() => new Promise((r) => { done = r }))
    await clearPasswordGate()
    await attachPasswordGate('u-2')
    done({ has_password: true })
    await p
    expect(gateState()).toMatchObject({ uid: 'u-2', has: false, server: 'unknown' })
  })
})

describe('cihazdakı vəziyyət', () => {
  it('yarımçıq qeydiyyat: bağlayıb açanda eyni addım; parol qoyulanda bitir', async () => {
    await attachPasswordGate(U)
    await markPasswordPending(U)
    await restart()
    expect(gateMode(gateState(), NEW, NOW)).toBe('required')
    await markPasswordSet(U)
    expect(gateMode(gateState(), NEW, NOW)).toBeNull()
    await restart()
    expect(gateState()).toMatchObject({ has: true, pending: false })
  })
  it('server işləmirsə "indilik davam et" yalnız bu işə salma üçündür', async () => {
    await attachPasswordGate(U)
    await markPasswordPending(U)
    skipPasswordForNow()
    expect(gateMode(gateState(), NEW, NOW)).toBeNull()
    await restart()
    expect(gateMode(gateState(), NEW, NOW)).toBe('required')
  })
  it('"Sonra" cihazda 7 gün qalır', async () => {
    await attachPasswordGate(U)
    await snoozePassword(U, NOW)
    await restart()
    expect(needsCheck(gateState(), NOW + SNOOZE_MS - 1)).toBe(false)
    expect(needsCheck(gateState(), NOW + SNOOZE_MS)).toBe(true)
  })
  it('hesab ID-si ilədir: başqa hesab görmür; çıxışda silinir', async () => {
    await attachPasswordGate(U)
    await markPasswordSet(U)
    expect(parseGate(mem.get(GATE_KEY)!, 'u-2')).toEqual({ has: false, pending: false, snoozeUntil: 0 })
    await clearPasswordGate()
    expect(mem.has(GATE_KEY)).toBe(false)
    expect(gateState()).toEqual(GATE_START)
    for (const raw of [null, '{', 'null', '[]', '{"uid":"u-1","has":"true"}']) expect(parseGate(raw, U)).toMatchObject({ has: false, pending: false })
  })
  it('oxunuş bitməmiş yazılan dəyər itmir; "unutdum" niyyəti sessiya gələnə qədər qalır', async () => {
    setPasswordReset(true)
    const p = attachPasswordGate(U)
    void markPasswordSet(U)
    await p
    expect(gateState()).toMatchObject({ has: true })
    await clearPasswordGate()
    setPasswordReset(true)
    await attachPasswordGate(U)
    expect(gateMode(gateState(), OLD, NOW)).toBe('reset')
  })
  it('"unutdum" axınından imtina: köhnə hesab keçir, yeni hesab parolsuz keçə bilmir', async () => {
    setPasswordReset(true)
    await attachPasswordGate(U)
    declinePasswordReset(OLD)
    expect(gateMode(gateState(), OLD, NOW)).toBeNull()
    expect(needsCheck(gateState(), NOW)).toBe(false)

    await clearPasswordGate()
    setPasswordReset(true)
    await attachPasswordGate(U)
    declinePasswordReset(NEW)
    expect(needsCheck(gateState(), NOW)).toBe(true)
    await checkPasswordOnServer(async () => ({ has_password: false }))
    expect(gateMode(gateState(), NEW, NOW)).toBe('required')

    // Parolu olan yeni hesab narahat edilmir.
    await clearPasswordGate()
    setPasswordReset(true)
    await attachPasswordGate(U)
    declinePasswordReset(NEW)
    await checkPasswordOnServer(async () => ({ has_password: true }))
    expect(gateMode(gateState(), NEW, NOW)).toBeNull()
  })
})
