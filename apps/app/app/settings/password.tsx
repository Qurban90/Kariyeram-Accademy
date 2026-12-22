/**
 * Ayarlar → parol (ADR 0018). Parol varsa: əvvəl təsdiq kodu, sonra yeni parol. Yoxdursa forma birbaşa açılır; sessiya köhnədirsə
 * kodu forma özü istəyir.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { PasswordDone, PasswordForm, passwordErrorText } from '../../src/components/PasswordForm'
import { Button, ErrorBox, H, Loading, P, Screen } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { errorMessage } from '../../src/lib/errorMsg'
import { markPasswordSet } from '../../src/lib/passwordGate'
import { requestReauth, settingsApi } from '../../src/lib/settings'

export default function PasswordSettings() {
  const { session, profile } = useAuth()
  const qc = useQueryClient()
  const sec = useQuery({ queryKey: ['account-security'], queryFn: () => settingsApi.security() })
  // Başlıq yadda saxladıqdan sonra dəyişməsin deyə ilkin vəziyyət bir dəfə tutulur.
  const [had, setHad] = useState<boolean | null>(() => sec.data?.has_password ?? null)
  const [sent, setSent] = useState(false)
  const [saved, setSaved] = useState<{ othersSignedOut: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => { if (had === null && sec.data) setHad(sec.data.has_password) }, [had, sec.data])

  const user = session?.user
  const contact = sec.data?.email ?? sec.data?.phone ?? ''

  const send = async () => {
    // Sinxron qoruma: tez iki toxunuş iki kod göndərməsin (ikincisi birincini etibarsız edir).
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true); setErr(null)
    try {
      await requestReauth()
      if (mounted.current) setSent(true)
    } catch (e) {
      if (mounted.current) setErr(passwordErrorText(e))
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <Screen back keyboard title={had ? t.pw.change : t.pw.set}>
      {saved ? (
        <>
          <H level={2}>{t.pw.doneTitle}</H>
          <PasswordDone othersSignedOut={saved.othersSignedOut} onDone={() => (router.canGoBack() ? router.back() : router.replace('/settings/account'))} />
        </>
      ) : sec.error && !sec.data ? (
        <ErrorBox message={errorMessage(sec.error)} onRetry={() => { void sec.refetch() }} />
      ) : !sec.data || had === null ? (
        <Loading />
      ) : had && !sent ? (
        <>
          <P>{t.pw.lead}</P>
          <P dim small>{t.pw.reauthNote(contact)}</P>
          <ErrorBox message={err} />
          <Button testID="pw-send" label={t.auth.sendCode} style={{ minHeight: 54 }} loading={busy} onPress={() => { void send() }} />
        </>
      ) : (
        <>
          {had ? null : <P dim>{t.pw.lead}</P>}
          <PasswordForm
            personal={{ name: profile?.display_name, email: user?.email, phone: user?.phone }}
            contact={contact}
            codeFirst={had}
            onSaved={(r) => {
              setSaved(r)
              if (user) void markPasswordSet(user.id)
              void qc.invalidateQueries({ queryKey: ['account-security'] })
            }}
          />
        </>
      )}
    </Screen>
  )
}
