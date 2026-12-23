import { beforeEach, describe, expect, it, vi } from 'vitest'

const { h, step } = vi.hoisted(() => {
  const state = { log: [] as string[], onboarded: null as string | null, readErr: null as { message: string } | null, fail: {} as Record<string, Error> }
  return { h: state, step: (name: string) => async () => { state.log.push(name); if (state.fail[name]) throw state.fail[name] } }
})
vi.mock('./api', () => ({ api: { consent: async (_d: string[], name: string) => { h.log.push(`consent:${name}`); if (h.fail.consent) throw h.fail.consent }, claimDevice: step('device') } }))
vi.mock('./diag', () => ({ crumb: () => {} }))
vi.mock('./errorMsg', () => ({ errorMessage: (e: Error) => e.message }))
vi.mock('./guest', () => ({ finishOnboarding: step('guest') }))
vi.mock('./passwordGate', () => ({ markPasswordPending: step('pending'), markPasswordSet: step('set'), setPasswordReset: (v: boolean) => { h.log.push(`reset:${v}`) } }))
vi.mock('./settings', () => ({ setPassword: step('password') }))
vi.mock('./supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.readErr ? null : { onboarded_at: h.onboarded }, error: h.readErr }) }) }) }) } }))
import { cleanName, completeSignUp, nameOk, takeSignUpIssue } from './signUp'

const draft = { name: '  Ad   Soyad ', password: 'mavi gemi 27', email: 'ad@email.com' }
const run = () => completeSignUp(draft, async () => 'u-1', step('refresh'))
beforeEach(() => { h.log = []; h.onboarded = null; h.readErr = null; h.fail = {}; takeSignUpIssue() })

describe('qeydiyyatın tamamlanması', () => {
  it('ad təmizlənir və yoxlanır', () => {
    expect(cleanName(draft.name)).toBe('Ad Soyad')
    expect([nameOk('A'), nameOk('Ad'), nameOk('x'.repeat(81))]).toEqual([false, true, false])
  })
  it('yeni hesab: parol addımı razılıqdan əvvəl qeyd olunur, sonra hamısı ardıcıl', async () => {
    await run()
    expect(h.log).toEqual(['pending', 'consent:Ad Soyad', 'device', 'password', 'set', 'guest', 'refresh'])
    expect(takeSignUpIssue()).toBeNull()
  })
  it('mövcud hesab: ad və parol dəyişmir, yeni parol təklif olunur', async () => {
    h.onboarded = '2026-12-01'
    await run()
    expect(h.log).toEqual(['reset:true', 'device', 'refresh'])
  })
  it('profil oxunmasa heç nə yazılmır (mövcud hesabın adı dəyişə bilərdi)', async () => {
    h.readErr = { message: 'şəbəkə' }
    await run()
    expect(h.log).toEqual(['refresh'])
    expect(takeSignUpIssue()).toEqual({ name: 'Ad Soyad', message: 'şəbəkə' })
  })
  it('parol yazılmasa "var" sayılmır; səbəb bir dəfə göstərilir', async () => {
    h.fail.password = new Error('sızmış parol')
    await run()
    expect(h.log).not.toContain('set')
    expect(takeSignUpIssue()?.message).toBe('sızmış parol')
    expect(takeSignUpIssue()).toBeNull()
  })
  it('razılıq yazılmasa parol da yazılmır; səhv kod isə ekrana atılır', async () => {
    h.fail.consent = new Error('server')
    await run()
    expect(h.log).toEqual(['pending', 'consent:Ad Soyad', 'refresh'])
    await expect(completeSignUp(draft, async () => { throw new Error('kod') }, step('refresh'))).rejects.toThrow('kod')
  })
})
