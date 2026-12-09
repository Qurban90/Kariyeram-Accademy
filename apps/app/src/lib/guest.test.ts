import { beforeEach, describe, expect, it, vi } from 'vitest'

// api.ts expo-router və supabase yükləyir: testdə yalnız lazım olan hissə saxta modulla əvəz olunur.
const { FakeFailure, completeOnboarding } = vi.hoisted(() => {
  class FakeFailure extends Error {
    constructor(public code: string, public status: number) { super(code) }
  }
  return { FakeFailure, completeOnboarding: vi.fn() }
})
vi.mock('./api', () => ({
  ApiFailure: FakeFailure,
  completeOnboarding: (input: unknown) => completeOnboarding(input),
}))

import { secureStorage } from './storage'
import {
  DIAG_KEY, HOOKS_KEY, WELCOME_KEY,
  clearGuest, finishOnboarding, guestAction, isWelcomeSeen, markWelcomeSeen, parseDiag, parseHooks,
  readGuest, reconcileGuest, resetDiag, saveDiagAnswer, saveHooks, syncGuest, toOnboardingInput, withAnswer,
} from './guest'

const Q1 = '11111111-1111-4111-8111-111111111111'
const Q2 = '22222222-2222-4222-8222-222222222222'
const AT = '2026-12-08T10:00:00.000Z'
const qid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`

describe('parseHooks', () => {
  const ok = { goal: 'dq', dailyMinutes: 20, level: 'some', at: AT }

  it('düzgün dəyəri qəbul edir', () => {
    expect(parseHooks(JSON.stringify(ok))).toEqual(ok)
    expect(parseHooks(JSON.stringify({ ...ok, goal: 'both', dailyMinutes: 40, level: 'strong' }))).not.toBeNull()
  })

  it('boş, zədəli və yad JSON-u rədd edir, heç vaxt atmır', () => {
    expect(parseHooks(null)).toBeNull()
    expect(parseHooks('')).toBeNull()
    expect(parseHooks('{zədəli')).toBeNull()
    expect(parseHooks('null')).toBeNull()
    expect(parseHooks('[]')).toBeNull()
    expect(parseHooks('"dq"')).toBeNull()
    expect(parseHooks(JSON.stringify({ items: [] }))).toBeNull()
  })

  it('naməlum enum dəyərlərini rədd edir', () => {
    expect(parseHooks(JSON.stringify({ ...ok, goal: 'phd' }))).toBeNull()
    expect(parseHooks(JSON.stringify({ ...ok, dailyMinutes: 15 }))).toBeNull()
    expect(parseHooks(JSON.stringify({ ...ok, dailyMinutes: '20' }))).toBeNull()
    expect(parseHooks(JSON.stringify({ ...ok, level: 'expert' }))).toBeNull()
  })

  it('tarixi olmayan və ya zədəli tarixli dəyəri rədd edir', () => {
    expect(parseHooks(JSON.stringify({ goal: 'dq', dailyMinutes: 20, level: 'some' }))).toBeNull()
    expect(parseHooks(JSON.stringify({ ...ok, at: 'dünən' }))).toBeNull()
  })

  it('artıq sahələri saxlamır', () => {
    expect(parseHooks(JSON.stringify({ ...ok, extra: 1 }))).toEqual(ok)
  })
})

describe('parseDiag', () => {
  const item = (question: string, chosen: number | null = 1, ms = 4200) => ({ question, chosen, ms })

  it('düzgün dəyəri qəbul edir (chosen null da ola bilər)', () => {
    const v = { items: [item(Q1, 0), item(Q2, null)], at: AT }
    expect(parseDiag(JSON.stringify(v))).toEqual(v)
    expect(parseDiag(JSON.stringify({ items: [], at: AT }))).toEqual({ items: [], at: AT })
  })

  it('zədəli və yad JSON-u rədd edir', () => {
    expect(parseDiag(null)).toBeNull()
    expect(parseDiag('xyz')).toBeNull()
    expect(parseDiag(JSON.stringify({ goal: 'dq' }))).toBeNull()
    expect(parseDiag(JSON.stringify({ items: 'a', at: AT }))).toBeNull()
    expect(parseDiag(JSON.stringify({ items: [item(Q1)] }))).toBeNull()
  })

  it('yanlış elementi rədd edir: uuid deyil, chosen 0..5 tam deyil, ms mənfi', () => {
    expect(parseDiag(JSON.stringify({ items: [item('sual-1')], at: AT }))).toBeNull()
    expect(parseDiag(JSON.stringify({ items: [item(Q1, 6)], at: AT }))).toBeNull()
    expect(parseDiag(JSON.stringify({ items: [item(Q1, -1)], at: AT }))).toBeNull()
    expect(parseDiag(JSON.stringify({ items: [item(Q1, 1.5)], at: AT }))).toBeNull()
    expect(parseDiag(JSON.stringify({ items: [item(Q1, 1, -5)], at: AT }))).toBeNull()
    expect(parseDiag(JSON.stringify({ items: [{ question: Q1, ms: 10 }], at: AT }))).toBeNull()
    expect(parseDiag(JSON.stringify({ items: [null], at: AT }))).toBeNull()
  })

  it('10-dan çox cavabı və təkrarlanan sualı rədd edir', () => {
    const ten = Array.from({ length: 10 }, (_, i) => item(qid(i)))
    expect(parseDiag(JSON.stringify({ items: ten, at: AT }))).not.toBeNull()
    expect(parseDiag(JSON.stringify({ items: [...ten, item(qid(10))], at: AT }))).toBeNull()
    expect(parseDiag(JSON.stringify({ items: [item(Q1), item(Q1, 2)], at: AT }))).toBeNull()
  })
})

describe('withAnswer', () => {
  it('yeni cavabı əlavə edir, eyni sualı əvəz edir', () => {
    const now = new Date(AT)
    const a = withAnswer(null, { question: Q1, chosen: 1, ms: 100 }, now)
    expect(a).toEqual({ items: [{ question: Q1, chosen: 1, ms: 100 }], at: AT })
    const b = withAnswer(a, { question: Q2, chosen: null, ms: 50 }, now)
    expect(b.items.map((x) => x.question)).toEqual([Q1, Q2])
    const c = withAnswer(b, { question: Q1, chosen: 3, ms: 70 }, now)
    expect(c.items).toEqual([{ question: Q1, chosen: 3, ms: 70 }, { question: Q2, chosen: null, ms: 50 }])
  })

  it('10 cavab dolubsa yeni sual əlavə olunmur, yanlış cavab nəzərə alınmır', () => {
    const now = new Date(AT)
    let d = withAnswer(null, { question: qid(0), chosen: 0, ms: 1 }, now)
    for (let i = 1; i < 12; i++) d = withAnswer(d, { question: qid(i), chosen: 0, ms: 1 }, now)
    expect(d.items).toHaveLength(10)
    expect(withAnswer(d, { question: qid(3), chosen: 2, ms: 1 }, now).items[3]!.chosen).toBe(2)
    expect(withAnswer(null, { question: 'x', chosen: 9, ms: 1 }, now).items).toEqual([])
  })
})

describe('toOnboardingInput', () => {
  it('saxlanmış dəyərləri marşrut gövdəsinə çevirir (at çıxarılır, ms tam ədəd)', () => {
    expect(toOnboardingInput(
      { goal: 'magistr', dailyMinutes: 10, level: 'new', at: AT },
      { items: [{ question: Q1, chosen: 2, ms: 1234.6 }], at: AT },
    )).toEqual({
      hooks: { goal: 'magistr', dailyMinutes: 10, level: 'new' },
      diagnostic: [{ question: Q1, chosen: 2, ms: 1235 }],
    })
  })

  it('vaxt serverin həddinə (9 999 999 ms) sıxılır', () => {
    expect(toOnboardingInput(null, { items: [{ question: Q1, chosen: 0, ms: 12_000_000 }], at: AT }).diagnostic).toEqual([{ question: Q1, chosen: 0, ms: 9_999_999 }])
  })

  it('atlanıbsa null göndərir; boş test də null-dur', () => {
    expect(toOnboardingInput(null, null)).toEqual({ hooks: null, diagnostic: null })
    expect(toOnboardingInput(null, { items: [], at: AT })).toEqual({ hooks: null, diagnostic: null })
  })
})

describe('guestAction', () => {
  it('onboarding artıq yazılıbsa lokal məlumat atılır', () => {
    expect(guestAction({ onboarded_at: AT, onboarding_done_at: AT, legacy_schema: false })).toBe('clear')
  })
  it('razılıq var, onboarding yoxdursa sinxronizasiya', () => {
    expect(guestAction({ onboarded_at: AT, onboarding_done_at: null, legacy_schema: false })).toBe('sync')
  })
  it('razılıq yoxdursa gözlənilir (marşrut razılıq tələb edir)', () => {
    expect(guestAction({ onboarded_at: null, onboarding_done_at: null, legacy_schema: false })).toBe('wait')
  })
  it('köhnə baza (sütunlar yoxdur) və profil yoxdur: heç nə edilmir', () => {
    expect(guestAction({ onboarded_at: AT, onboarding_done_at: AT, legacy_schema: true })).toBe('wait')
    expect(guestAction(null)).toBe('wait')
  })
})

describe('lokal qonaq vəziyyəti və sinxronizasiya', () => {
  const result = { onboarding_done_at: AT, diagnostic: { total: 2, correct: 1, bySubject: [] } }

  beforeEach(async () => {
    completeOnboarding.mockReset()
    for (const k of [HOOKS_KEY, DIAG_KEY, WELCOME_KEY]) await secureStorage.removeItem(k)
  })

  it('açarlar kontraktdakı kimidir', () => {
    expect([HOOKS_KEY, DIAG_KEY, WELCOME_KEY]).toEqual(['karyeram.hooks', 'karyeram.diag', 'karyeram.welcome.seen'])
  })

  it('saveHooks, saveDiagAnswer, readGuest, qarşılama bayrağı', async () => {
    expect(await readGuest()).toEqual({ hooks: null, diag: null, welcomeSeen: false })
    await saveHooks({ goal: 'dq', dailyMinutes: 20, level: 'new' })
    await saveDiagAnswer({ question: Q1, chosen: 1, ms: 10 })
    await saveDiagAnswer({ question: Q1, chosen: 2, ms: 20 })
    await markWelcomeSeen()
    const g = await readGuest()
    expect(g.hooks).toMatchObject({ goal: 'dq', dailyMinutes: 20, level: 'new' })
    expect(g.diag?.items).toEqual([{ question: Q1, chosen: 2, ms: 20 }])
    expect(g.welcomeSeen).toBe(true)
    expect(await isWelcomeSeen()).toBe(true)
    await clearGuest()
    expect(await readGuest()).toEqual({ hooks: null, diag: null, welcomeSeen: true })
  })

  it('resetDiag: yalnız test cavabları silinir; hook cavabları və qarşılama bayrağı qalır', async () => {
    await saveHooks({ goal: 'magistr', dailyMinutes: 10, level: 'some' })
    await saveDiagAnswer({ question: Q1, chosen: 3, ms: 40 })
    await markWelcomeSeen()
    await resetDiag()
    const g = await readGuest()
    expect(g.diag).toBeNull()
    expect(g.hooks).toMatchObject({ goal: 'magistr', dailyMinutes: 10, level: 'some' })
    expect(g.welcomeSeen).toBe(true)
    expect(await secureStorage.getItem(DIAG_KEY)).toBeNull()
    await resetDiag() // boş vəziyyətdə də atmır
    expect((await readGuest()).hooks).not.toBeNull()
  })

  it('syncGuest: uğurda hooks/diag silinir, qarşılama bayrağı qalır', async () => {
    await saveHooks({ goal: 'both', dailyMinutes: 40, level: 'strong' })
    await saveDiagAnswer({ question: Q1, chosen: 0, ms: 5 })
    await markWelcomeSeen()
    completeOnboarding.mockResolvedValue(result)
    expect(await syncGuest()).toEqual(result)
    expect(completeOnboarding).toHaveBeenCalledWith({
      hooks: { goal: 'both', dailyMinutes: 40, level: 'strong' },
      diagnostic: [{ question: Q1, chosen: 0, ms: 5 }],
    })
    expect(await secureStorage.getItem(HOOKS_KEY)).toBeNull()
    expect(await secureStorage.getItem(DIAG_KEY)).toBeNull()
    expect(await isWelcomeSeen()).toBe(true)
  })

  it('syncGuest: atlamış istifadəçi üçün null-larla çağırılır', async () => {
    completeOnboarding.mockResolvedValue({ onboarding_done_at: AT, diagnostic: null })
    await syncGuest()
    expect(completeOnboarding).toHaveBeenCalledWith({ hooks: null, diagnostic: null })
  })

  it('syncGuest: şəbəkə xətasında açarlar qalır, null qaytarır, atmır', async () => {
    await saveHooks({ goal: 'dq', dailyMinutes: 10, level: 'new' })
    completeOnboarding.mockRejectedValue(new FakeFailure('network', 0))
    await expect(syncGuest()).resolves.toBeNull()
    expect(completeOnboarding).toHaveBeenCalledTimes(1)
    expect(await secureStorage.getItem(HOOKS_KEY)).not.toBeNull()
  })

  it('syncGuest: bad_diagnostic olduqda test cavabsız bir dəfə təkrar göndərilir', async () => {
    await saveHooks({ goal: 'dq', dailyMinutes: 10, level: 'new' })
    await saveDiagAnswer({ question: Q1, chosen: 0, ms: 5 })
    completeOnboarding
      .mockRejectedValueOnce(new FakeFailure('bad_diagnostic', 400))
      .mockResolvedValueOnce({ onboarding_done_at: AT, diagnostic: null })
    expect(await syncGuest()).toEqual({ onboarding_done_at: AT, diagnostic: null })
    expect(completeOnboarding).toHaveBeenCalledTimes(2)
    expect(completeOnboarding.mock.calls[1]![0]).toEqual({ hooks: { goal: 'dq', dailyMinutes: 10, level: 'new' }, diagnostic: null })
    expect(await secureStorage.getItem(DIAG_KEY)).toBeNull()
  })

  it('syncGuest: zədəli lokal dəyər null kimi göndərilir', async () => {
    await secureStorage.setItem(HOOKS_KEY, '{zədəli')
    completeOnboarding.mockResolvedValue({ onboarding_done_at: AT, diagnostic: null })
    await syncGuest()
    expect(completeOnboarding).toHaveBeenCalledWith({ hooks: null, diagnostic: null })
  })

  it('syncGuest: paralel çağırışlar bir sorğuya birləşir', async () => {
    let release: (v: unknown) => void = () => {}
    completeOnboarding.mockReturnValue(new Promise((r) => { release = r }))
    const a = syncGuest()
    const b = finishOnboarding()
    release(result)
    expect(await a).toEqual(result)
    expect(await b).toEqual(result)
    expect(completeOnboarding).toHaveBeenCalledTimes(1)
  })

  it('reconcileGuest: onboarding yazılıbsa yalnız silir, çağırmır', async () => {
    await saveHooks({ goal: 'dq', dailyMinutes: 10, level: 'new' })
    expect(await reconcileGuest({ onboarded_at: AT, onboarding_done_at: AT, legacy_schema: false })).toBeNull()
    expect(completeOnboarding).not.toHaveBeenCalled()
    expect(await secureStorage.getItem(HOOKS_KEY)).toBeNull()
  })

  it('reconcileGuest: köhnə bazada məlumata toxunmur', async () => {
    await saveHooks({ goal: 'dq', dailyMinutes: 10, level: 'new' })
    expect(await reconcileGuest({ onboarded_at: AT, onboarding_done_at: AT, legacy_schema: true })).toBeNull()
    expect(completeOnboarding).not.toHaveBeenCalled()
    expect(await secureStorage.getItem(HOOKS_KEY)).not.toBeNull()
  })

  it('reconcileGuest: razılıqdan sonra onboarding yoxdursa sinxronizasiya edir', async () => {
    completeOnboarding.mockResolvedValue(result)
    expect(await reconcileGuest({ onboarded_at: AT, onboarding_done_at: null, legacy_schema: false })).toEqual(result)
  })
})
