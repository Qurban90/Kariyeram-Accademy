/**
 * Parolsuz giriş: telefon (SMS OTP) və ya e-poçt (6 rəqəmli kod). Hər ikisi Supabase Auth (GoTrue) ilə.
 * Yeni istifadəçi avtomatik yaradılır; profil DB trigger-i ilə qurulur.
 * Parolla giriş ikinci variantdır (H4); yeni hesab yalnız kodla açılır.
 */
import { LegalLinks } from '../src/components/LegalLinks'
import { isEmail, normalizeAzPhone } from '@karyeram/core/src/phone.ts'
import { useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Lockup } from '../src/components/Brand'
import { Button, ErrorBox, Field, H, OtpInput, P, Screen, Segmented } from '../src/components/ui'
import { crumb } from '../src/lib/diag'
import { t } from '../src/i18n/az'
import { config } from '../src/config'
import { ApiFailure, api } from '../src/lib/api'
import { markWelcomeSeen } from '../src/lib/guest'
import { readLastAuth, saveLastAuth } from '../src/lib/lastAuth'
import { passwordSignIn } from '../src/lib/settings'
import { supabase } from '../src/lib/supabase'
import { font, space } from '../src/theme'

type Method = 'phone' | 'email'
type AuthMode = 'code' | 'password'
const RESEND_S = 60

function authErrorText(e: { status?: number; code?: string; message?: string }): string {
  const code = e.code ?? ''
  if (code === 'user_banned') return t.auth.banned
  if (e.status === 429 || code.startsWith('over_')) return t.auth.tooMany
  if (code === 'phone_provider_disabled' || code === 'sms_send_failed') return t.auth.smsDisabled
  if (code === 'otp_expired' || code === 'invalid_credentials' || code === 'otp_disabled') return t.auth.badCode
  if (code === 'validation_failed') return t.auth.phoneFormat
  if (e.message?.toLowerCase().includes('network') || e.message?.toLowerCase().includes('fetch')) return t.system.noInternet
  return e.message || t.system.genericError
}

export default function SignIn() {
  const { intent } = useLocalSearchParams<{ intent?: string }>()
  const [method, setMethod] = useState<Method>(config.authPhone ? 'phone' : 'email')
  const [mode, setMode] = useState<AuthMode>('code')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErr, setFieldErr] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [left, setLeft] = useState(0)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const [last, setLast] = useState<Method | null>(null)
  const touched = useRef(false)

  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])
  // Son giriş üsulu: nişan göstərilir və tələbə hələ seçməyibsə ekran o üsulla açılır.
  useEffect(() => {
    let alive = true
    void readLastAuth().then((m) => {
      if (!alive || !m) return
      const allowed = m === 'phone' ? config.authPhone : config.authEmail
      if (!allowed) return
      setLast(m)
      if (!touched.current) setMethod(m)
    })
    return () => { alive = false }
  }, [])
  const startCountdown = () => {
    setLeft(RESEND_S)
    if (timer.current) clearInterval(timer.current)
    timer.current = setInterval(() => setLeft((s) => { if (s <= 1 && timer.current) clearInterval(timer.current); return Math.max(0, s - 1) }), 1000)
  }

  const target = (): { phone: string } | { email: string } | null => {
    setFieldErr(null)
    if (method === 'phone') {
      const r = normalizeAzPhone(phone)
      if (!r.ok) { setFieldErr(r.reason === 'empty' ? t.auth.phoneEmpty : r.reason === 'prefix' ? t.auth.phonePrefix : t.auth.phoneFormat); return null }
      return { phone: r.e164 }
    }
    if (!isEmail(email)) { setFieldErr(t.auth.emailBad); return null }
    return { email: email.trim().toLowerCase() }
  }

  const send = async () => {
    const tg = target()
    if (!tg) return
    setBusy(true); setError(null)
    const { error: e } = await supabase.auth.signInWithOtp({ ...tg, options: { shouldCreateUser: true } } as Parameters<typeof supabase.auth.signInWithOtp>[0])
    setBusy(false)
    if (e) { setError(authErrorText(e)); return }
    setSentTo('phone' in tg ? tg.phone : tg.email)
    setCode('')
    startCountdown()
  }

  const verify = async () => {
    if (!sentTo) return
    const clean = code.replace(/\D/g, '')
    if (clean.length !== 6) { setError(t.auth.badCode); return }
    setBusy(true); setError(null)
    const params = method === 'phone'
      ? { phone: sentTo, token: clean, type: 'sms' as const }
      : { email: sentTo, token: clean, type: 'email' as const }
    crumb('otp_verify_start')
    const { error: e } = await supabase.auth.verifyOtp(params)
    if (e) { crumb('otp_verify_fail', e.status ?? ''); setBusy(false); setError(authErrorText(e)); return }
    crumb('otp_verify_ok')
    await saveLastAuth(method)
    // Mövcud hesab çıxış etdikdən sonra qarşılama axınına düşməsin.
    await markWelcomeSeen()
    // Açıq giriş aktı: bu cihazı aktiv et (köhnə cihaz audit ilə deaktiv olur). Razılıq yoxdursa onboarding-dən sonra təkrarlanır.
    await api.claimDevice().then(() => crumb('device_claim_ok'), () => crumb('device_claim_fail'))
    setBusy(false)
    // Yönləndirmə Gate tərəfindən edilir (sessiya dəyişir).
  }

  const signInPw = async () => {
    if (busy) return
    const tg = target()
    if (!tg || password.length === 0) return
    setBusy(true); setError(null)
    crumb('pw_signin_start')
    try {
      await passwordSignIn(tg, password)
    } catch (e) {
      if (e instanceof ApiFailure) {
        crumb('pw_signin_fail', e.status)
        setError(e.code === 'invalid_credentials' ? e.message : authErrorText({ status: e.status, code: e.code, message: e.message }))
      } else {
        crumb('pw_signin_fail', '')
        setError(t.system.genericError)
      }
      setBusy(false)
      return
    }
    crumb('pw_signin_ok')
    await saveLastAuth(method)
    // Mövcud hesab çıxış etdikdən sonra qarşılama axınına düşməsin.
    await markWelcomeSeen()
    // Açıq giriş aktı: bu cihazı aktiv et (köhnə cihaz audit ilə deaktiv olur). Razılıq yoxdursa onboarding-dən sonra təkrarlanır.
    await api.claimDevice().then(() => crumb('device_claim_ok'), () => crumb('device_claim_fail'))
    setBusy(false)
    // Yönləndirmə Gate tərəfindən edilir (sessiya dəyişir).
  }

  const onIdSubmit = mode === 'password' ? signInPw : send
  const idReturnKey = mode === 'password' ? 'go' : 'send'

  return (
    <Screen glow keyboard>
      <View style={{ flex: 1, gap: space.xl }}>
        <View style={{ gap: space.lg, paddingTop: space.md }}>
          <Lockup variant="row" />
          {/* Ekranın yeganə h1-i şüardır (görünüşü 2-ci səviyyəli); loqo yazısı başlıq deyil, brend şəklidir (`Wordmark`). */}
          <H level={1} look={2} style={st.headline}>{intent === 'save' ? t.auth.saveTagline : t.auth.tagline}</H>
          <P dim>{t.auth.value}</P>
        </View>

        <View style={{ flex: 1, justifyContent: 'flex-end', gap: space.lg }}>
          {!sentTo ? (
            <>
              {config.authPhone && config.authEmail ? (
                <Segmented value={method} onChange={(m) => { touched.current = true; setMethod(m); setFieldErr(null); setError(null) }}
                  options={[
                    { value: 'phone', label: t.auth.phoneTab, testID: 'tab-phone', icon: 'phone', badge: last === 'phone' ? t.auth.lastUsed : undefined },
                    { value: 'email', label: t.auth.emailTab, testID: 'tab-email', icon: 'mail', badge: last === 'email' ? t.auth.lastUsed : undefined },
                  ]} />
              ) : null}
              {method === 'phone' ? (
                <Field testID="phone" label={t.auth.phoneLabel} placeholder={t.auth.phoneHint} value={phone} onChangeText={setPhone}
                  keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" error={fieldErr} onSubmitEditing={onIdSubmit} returnKeyType={idReturnKey} />
              ) : (
                <Field testID="email" label={t.auth.emailLabel} placeholder={t.auth.emailHint} value={email} onChangeText={setEmail}
                  keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" error={fieldErr} onSubmitEditing={onIdSubmit} returnKeyType={idReturnKey} />
              )}
              {mode === 'code' ? (
                <>
                  <ErrorBox message={error} />
                  <Button testID="send-code" label={t.auth.sendCode} onPress={send} loading={busy} />
                  <Button small variant="quiet" testID="use-password" label={t.pw.useInstead} onPress={() => { setMode('password'); setError(null) }} />
                  <LegalLinks lead={t.auth.privacyNote} />
                </>
              ) : (
                <>
                  <Field testID="password" label={t.pw.label} value={password} onChangeText={setPassword}
                    secureTextEntry autoComplete="current-password" textContentType="password" autoCapitalize="none" autoCorrect={false}
                    onSubmitEditing={signInPw} returnKeyType="go" />
                  <ErrorBox message={error} />
                  <Button testID="password-sign-in" label={t.pw.signIn} onPress={signInPw} loading={busy} disabled={password.length === 0} />
                  <Button small variant="quiet" testID="use-code" label={t.pw.useCode} onPress={() => { setMode('code'); setError(null); setPassword('') }} />
                  <P dim small>{t.pw.forgot}</P>
                </>
              )}
            </>
          ) : (
            <>
              <View style={{ gap: space.xs }}>
                <H level={2}>{t.auth.codeLabel}</H>
                <P dim>{method === 'phone' ? t.auth.codeSentPhone(sentTo) : t.auth.codeSentEmail(sentTo)}</P>
              </View>
              <OtpInput testID="otp" label={t.auth.codeLabel} value={code} onChange={setCode} onSubmit={verify} autoFocus error={!!error} />
              <ErrorBox message={error} />
              <Button testID="verify" label={t.auth.verify} onPress={verify} loading={busy} disabled={code.length !== 6} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
                <Button small variant="quiet" label={t.auth.changeId} onPress={() => { setSentTo(null); setError(null) }} />
                <Button small variant="ghost" label={left > 0 ? t.auth.resendIn(left) : t.auth.resend} disabled={left > 0 || busy} onPress={send} />
              </View>
            </>
          )}
        </View>
      </View>
    </Screen>
  )
}

const st = StyleSheet.create({
  headline: { fontSize: font.display, lineHeight: 42, letterSpacing: -0.5, maxWidth: 460 },
})
