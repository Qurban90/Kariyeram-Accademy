/**
 * Qeydiyyatın bir ekranda bitməsi (ADR 0019): ad, e-poçt və parol əvvəl yazılır, kod təsdiqlənən kimi hesab burada tamamlanır.
 * Sıra: parol addımı "qalıb" qeyd olunur → razılıq və ad → cihaz → parol → qonaq cavabları. Server marşrutları dəyişmir.
 *
 * Hər hansı addım alınmasa axın itmir: Gate köhnə ekranı açır (razılıq yazılmayıbsa `/onboarding`, parol qoyulmayıbsa
 * `/set-password`) və səbəb orada göstərilir (`takeSignUpIssue`). Ad və parol yalnız yaddaşdadır, cihaza yazılmır.
 */
import { useSyncExternalStore } from 'react'
import { api } from './api'
import { crumb } from './diag'
import { errorMessage } from './errorMsg'
import { finishOnboarding } from './guest'
import { markPasswordPending, markPasswordSet, setPasswordReset } from './passwordGate'
import { setPassword } from './settings'
import { supabase } from './supabase'

export interface SignUpDraft { name: string; password: string; email?: string; phone?: string }
export interface SignUpIssue { name: string; message: string }
/** Qonaq cavabları gec yazılsa giriş gözləməsin: lokalda qalır və sonra yenidən göndərilir. */
const GUEST_WAIT_MS = 10_000

let working = false
let issue: SignUpIssue | null = null
const subs = new Set<() => void>()
function setWorking(v: boolean): void { working = v; subs.forEach((f) => f()) }

/** Hesab tamamlanır: Gate bu vaxt heç yerə yönləndirmir. */
export function useSigningUp(): boolean {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => working, () => working)
}
/** Yarımçıq qalmış qeydiyyatın səbəbi və yazılmış ad (bir dəfə oxunur). */
export function takeSignUpIssue(): SignUpIssue | null { const i = issue; issue = null; return i }

export const cleanName = (raw: string): string => raw.trim().replace(/\s+/g, ' ')
export const nameOk = (n: string): boolean => n.length >= 2 && n.length <= 80

/** Bu ünvanla qeydiyyat əvvəl bitibmi. Oxunmasa xəta atılır: mövcud hesabın adı səhvən dəyişməsin. */
async function alreadyOnboarded(uid: string): Promise<boolean> {
  const { data, error } = await supabase.from('profiles').select('onboarded_at').eq('id', uid).maybeSingle()
  if (error) throw new Error(error.message)
  return !!(data as { onboarded_at: string | null } | null)?.onboarded_at
}

/**
 * `verify`: kodu təsdiqləyir və istifadəçi ID-sini qaytarır (xətası olduğu kimi atılır, ekran göstərir).
 * `refresh`: profili yenidən oxuyur. Kod təsdiqlənəndən sonrakı xətalar atılmır, `takeSignUpIssue`-a yazılır.
 */
export async function completeSignUp(draft: SignUpDraft, verify: () => Promise<string>, refresh: () => Promise<void>): Promise<void> {
  issue = null
  // Sessiya hadisəsi `verify`-ın cavabından tez gəlir: Gate əvvəlcədən dayandırılır.
  setWorking(true)
  try {
    const uid = await verify()
    try {
      if (await alreadyOnboarded(uid)) {
        // Hesab onsuz da var: ad və köhnə parol dəyişmir, istəsə yeni parolu növbəti ekranda qoyur.
        crumb('signup_existing')
        setPasswordReset(true)
        await api.claimDevice().catch(() => {})
      } else {
        await markPasswordPending(uid)
        await api.consent(['terms', 'privacy', 'age18'], cleanName(draft.name))
        crumb('consent_ok')
        await api.claimDevice().catch(() => {})
        try {
          await setPassword(draft.password, undefined, { name: draft.name, email: draft.email, phone: draft.phone })
          await markPasswordSet(uid)
          crumb('signup_pw_ok')
        } catch (e) {
          crumb('signup_pw_fail')
          issue = { name: cleanName(draft.name), message: errorMessage(e) }
        }
        await Promise.race([finishOnboarding(), new Promise<null>((r) => setTimeout(() => r(null), GUEST_WAIT_MS))])
      }
    } catch (e) {
      crumb('signup_fail')
      issue = { name: cleanName(draft.name), message: errorMessage(e) }
    }
    await refresh().catch(() => {})
  } finally {
    setWorking(false)
  }
}
