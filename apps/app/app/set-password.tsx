/**
 * Qeydiyyatın parol addımı (ADR 0018). Nə vaxt açıldığını `passwordGate.ts` qərarlaşdırır, bura Gate (`_layout.tsx`) gətirir:
 *   - `required`: yeni hesab, atlanmır; server və ya şəbəkə işləmirsə "İndilik davam et" çıxır (növbəti açılışda soruşulur).
 *   - `optional`: parolu olmayan köhnə hesab, "Sonra" (7 gün).
 *   - `reset`: "Parolu unutmusan?" → kodla giriş → yeni parol.
 */
import { useQueryClient } from '@tanstack/react-query'
import { Redirect, router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Button, ErrorBox, H, P, Screen } from '../src/components/ui'
import { PasswordDone, PasswordForm } from '../src/components/PasswordForm'
import { t } from '../src/i18n/az'
import { useAuth } from '../src/lib/auth'
import { errorMessage } from '../src/lib/errorMsg'
import { checkPasswordOnServer, declinePasswordReset, gateMode, gateState, markPasswordSet, skipPasswordForNow, snoozePassword, usePasswordGate } from '../src/lib/passwordGate'
import { settingsApi, signOutEverywhere } from '../src/lib/settings'
import { takeSignUpIssue } from '../src/lib/signUp'

export default function SetPassword() {
  const { session, profile, signOut } = useAuth()
  const qc = useQueryClient()
  const gate = usePasswordGate()
  // Rejim ekran açılanda tutulur: parol qoyulandan sonra Gate-in vəziyyəti dəyişir, "Hazırdır" ekranı isə qalmalıdır.
  const [mode] = useState(() => gateMode(gateState(), session?.user.created_at, Date.now()))
  const [saved, setSaved] = useState<{ othersSignedOut: boolean } | null>(null)
  const [outage, setOutage] = useState(false)
  const [outErr, setOutErr] = useState<string | null>(null)
  // Qeydiyyatda yazılan parol qəbul olunmayıbsa səbəbi.
  const [issue] = useState(takeSignUpIssue)
  const uid = session?.user.id
  const required = mode === 'required'

  // Parol artıq qoyulub, amma cihazda qeyd qalmayıb (tətbiq arada bağlanıb, başqa cihazda qoyulub): ekran özü bağlanır.
  useEffect(() => { if (required && gateState().server === 'unknown') void checkPasswordOnServer(() => settingsApi.security()) }, [required])
  const leave = required && gate.has
  useEffect(() => { if (leave) router.replace('/') }, [leave])

  if (!mode && !saved) return <Redirect href="/settings/password" />
  if (saved && !required) {
    return (
      <Screen>
        <H>{t.pw.doneTitle}</H>
        <PasswordDone othersSignedOut={saved.othersSignedOut} onDone={() => router.replace('/')} />
      </Screen>
    )
  }

  const user = session?.user
  const stuck = required && (outage || gate.server === 'failed')
  const later = () => {
    if (mode === 'optional' && uid) void snoozePassword(uid)
    else if (mode === 'reset') declinePasswordReset(user?.created_at)
    else skipPasswordForNow()
    router.replace('/')
  }
  const leaveAccount = async () => {
    setOutErr(null)
    try { await signOutEverywhere('local') } catch { await signOut().catch((e: unknown) => setOutErr(errorMessage(e))) }
  }

  return (
    <Screen keyboard>
      <H>{mode === 'reset' ? t.pw.resetTitle : t.pw.gateTitle}</H>
      <P dim>{required ? t.pw.gateLead : mode === 'reset' ? t.pw.resetLead : t.pw.optionalLead}</P>
      <ErrorBox message={issue?.message ?? null} />
      <PasswordForm
        personal={{ name: profile?.display_name, email: user?.email, phone: user?.phone }}
        contact={user?.email || (user?.phone ? `+${user.phone.replace(/^\+/, '')}` : '')}
        onSaved={(r) => {
          setSaved(r)
          if (uid) void markPasswordSet(uid)
          void qc.invalidateQueries({ queryKey: ['account-security'] })
        }}
        onOutage={() => setOutage(true)}
      />
      {stuck ? (
        <>
          <P dim small>{t.pw.outageNote}</P>
          <Button variant="ghost" testID="pw-continue" label={t.pw.continueNow} onPress={later} />
        </>
      ) : null}
      {required ? null : <Button variant="quiet" testID="pw-later" label={mode === 'reset' ? t.pw.notNow : t.pw.later} onPress={later} />}
      <ErrorBox message={outErr} />
      {required ? <Button variant="quiet" testID="pw-sign-out" label={t.profile.signOut} onPress={() => { void leaveAccount() }} /> : null}
    </Screen>
  )
}
