/**
 * Giriş və qeydiyyat bir ekranda (ADR 0019, 0018).
 *   - "Daxil ol": e-poçt (və ya telefon) + parol. Kodla giriş və "Parolu unutmusan?" (kod → /set-password) ikinci yoldur.
 *   - "Qeydiyyat": ad, e-poçt, parol və razılıqlar; 6 rəqəmli kod yalnız bir dəfə gəlir, sonra hesab `signUp.ts`-də tamamlanır.
 * Yanlış paroldan sonra artan gözləmə (`passwordLock.ts`) UX qatıdır; xəta mətni hesabın olub-olmadığını bildirmir.
 */
import { LegalLinks } from '../src/components/LegalLinks'
import { isEmail, normalizeAzPhone } from '@karyeram/core/src/phone.ts'
import { useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Logo } from '../src/components/Brand'
import { SocialLogin } from '../src/components/SocialLogin'
import { Button, Check, ErrorBox, Field, H, OtpInput, P, Screen, Segmented } from '../src/components/ui'
import { crumb } from '../src/lib/diag'
import { t } from '../src/i18n/az'
import { config } from '../src/config'
import { ApiFailure, api } from '../src/lib/api'
import { markWelcomeSeen } from '../src/lib/guest'
import { readLastAuth, saveLastAuth } from '../src/lib/lastAuth'
import { useAuth } from '../src/lib/auth'
import { checkPassword } from '../src/lib/passwordPolicy'
import { cleanName, completeSignUp, nameOk } from '../src/lib/signUp'
import { markPasswordSet, setPasswordReset } from '../src/lib/passwordGate'
import { NO_LOCK, afterFailure, readLock, saveLock, secondsLeft, type LockState } from '../src/lib/passwordLock'
import { passwordSignIn } from '../src/lib/settings'
import { supabase } from '../src/lib/supabase'
import { font, space } from '../src/theme'

type Method = 'phone' | 'email'
type Tab = 'login' | 'signup'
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
  const [tab, setTab] = useState<Tab>(intent === 'save' ? 'signup' : 'login')
  const [mode, setMode] = useState<AuthMode>('password')
  const [name, setName] = useState('')
  const [show, setShow] = useState(false)
  const [agree, setAgree] = useState({ terms: false, privacy: false, age18: false })
  const [nameErr, setNameErr] = useState<string | null>(null)
  const [pwErr, setPwErr] = useState<string | null>(null)
  const { refreshProfile } = useAuth()
  // Kod təsdiqlənəndə sessiya yeni yaranır: profil köhnə (sessiyasız) çağırışla oxunmasın.
  const refreshRef = useRef(refreshProfile)
  useEffect(() => { refreshRef.current = refreshProfile }, [refreshProfile])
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
  const [forgot, setForgot] = useState(false)
  const [lock, setLock] = useState<LockState>(NO_LOCK)
  const [now, setNow] = useState(Date.now)
  const wait = secondsLeft(lock, now)

  useEffect(() => {
    let alive = true
    void readLock().then((l) => { if (alive) { setLock(l); setNow(Date.now()) } })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    if (wait <= 0) return
    const id = setTimeout(() => setNow(Date.now()), 1000)
    return () => clearTimeout(id)
  }, [wait, now])
  // Girişdə ekrandan çıxanda parol yaddaşda qalmasın. Qeydiyyatda isə şərtləri oxuyub qayıdan adam onu yenidən yazmamalıdır.
  useFocusEffect(useCallback(() => () => { if (tab === 'login') setPassword('') }, [tab]))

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

  const signUp = async () => {
    if (busy) return
    const n = cleanName(name)
    const personal = method === 'phone' ? { name: n, phone } : { name: n, email }
    const okName = nameOk(n)
    const okPw = checkPassword(password, personal) === null
    setNameErr(okName ? null : t.auth.nameBad)
    setPwErr(okPw ? null : t.auth.pwBad)
    const okId = target() !== null
    if (!okName || !okId || !okPw) { setError(null); return }
    if (!agree.terms || !agree.privacy || !agree.age18) { setError(t.onboarding.required); return }
    setForgot(false)
    await send()
  }

  const verify = async () => {
    if (!sentTo || busy) return
    const clean = code.replace(/\D/g, '')
    if (clean.length !== 6) { setError(t.auth.badCode); return }
    setBusy(true); setError(null)
    const params = method === 'phone'
      ? { phone: sentTo, token: clean, type: 'sms' as const }
      : { email: sentTo, token: clean, type: 'email' as const }
    crumb('otp_verify_start')
    if (tab === 'signup') {
      try {
        await completeSignUp({ name, password, ...(method === 'phone' ? { phone: sentTo } : { email: sentTo }) }, async () => {
          setPasswordReset(false)
          const { data, error: e } = await supabase.auth.verifyOtp(params)
          if (e || !data.user) { crumb('otp_verify_fail', e?.status ?? ''); throw e ?? new Error(t.system.genericError) }
          crumb('otp_verify_ok')
          await saveLastAuth(method)
          await markWelcomeSeen()
          return data.user.id
        }, () => refreshRef.current())
      } catch (e) { setError(authErrorText(e as { status?: number; code?: string; message?: string })) }
      setBusy(false)
      return
    }
    // Sessiya hadisəsi bu cavabdan tez gəlir: "parolu unutdum" niyyəti əvvəlcədən qeyd olunur.
    setPasswordReset(forgot)
    const { error: e } = await supabase.auth.verifyOtp(params)
    if (e) { setPasswordReset(false); crumb('otp_verify_fail', e.status ?? ''); setBusy(false); setError(authErrorText(e)); return }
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
    if (busy || wait > 0) return
    const tg = target()
    if (!tg || password.length === 0) return
    setBusy(true); setError(null)
    crumb('pw_signin_start')
    try {
      const uid = await passwordSignIn(tg, password)
      setPassword('')
      setLock(NO_LOCK)
      void saveLock(NO_LOCK)
      // Bu hesabda parol var: Gate serverdən soruşmur.
      if (uid) void markPasswordSet(uid)
    } catch (e) {
      if (e instanceof ApiFailure) {
        crumb('pw_signin_fail', e.status)
        if (e.code === 'invalid_credentials') {
          const l = afterFailure(lock, Date.now())
          setLock(l); setNow(Date.now())
          void saveLock(l)
        }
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

  const switchTab = (v: Tab) => { setTab(v); setMode('password'); setForgot(false); setError(null); setFieldErr(null); setNameErr(null); setPwErr(null); setPassword(''); setShow(false) }
  const onIdSubmit = tab === 'signup' ? undefined : mode === 'password' ? signInPw : send
  const idReturnKey = tab === 'signup' ? 'next' : mode === 'password' ? 'go' : 'send'

  return (
    <Screen glow keyboard>
      <View style={{ flex: 1, gap: space.xl }}>
        <View style={{ gap: space.lg, paddingTop: space.md }}>
          <Logo />
          {/* Ekranın yeganə h1-i şüardır (görünüşü 2-ci səviyyəli); loqo yazısı başlıq deyil, brend şəklidir (`Logo`). */}
          <H level={1} look={2} style={st.headline}>{intent === 'save' && tab === 'signup' ? t.auth.saveTagline : t.auth.tagline}</H>
        </View>

        <View style={{ flex: 1, justifyContent: 'flex-end', gap: space.lg }}>
          {!sentTo ? (
            <>
              <Segmented value={tab} onChange={switchTab}
                options={[{ value: 'login', label: t.auth.loginTab, testID: 'mode-login' }, { value: 'signup', label: t.auth.signUpTab, testID: 'mode-signup' }]} />
              {tab === 'signup' ? (
                <Field testID="name" label={t.onboarding.nameLabel} placeholder={t.onboarding.namePh} value={name} onChangeText={(v) => { setName(v); setNameErr(null) }}
                  autoComplete="name" textContentType="name" autoCapitalize="words" maxLength={80} error={nameErr} returnKeyType="next" />
              ) : null}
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
              {tab === 'signup' ? (
                <>
                  <Field testID="password" label={t.pw.label} value={password} onChangeText={(v) => { setPassword(v); setPwErr(null) }} hint={t.auth.pwHint} error={pwErr}
                    secureTextEntry={!show} autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" autoCorrect={false} spellCheck={false}
                    onSubmitEditing={signUp} returnKeyType="send" />
                  <View>
                    <Check testID="pw-show" label={t.pw.show} value={show} onChange={setShow} />
                    <Check testID="c-terms" label={t.onboarding.terms} value={agree.terms} onChange={(v) => setAgree((a) => ({ ...a, terms: v }))} />
                    <Check testID="c-privacy" label={t.onboarding.privacy} value={agree.privacy} onChange={(v) => setAgree((a) => ({ ...a, privacy: v }))} />
                    <Check testID="c-age" label={t.onboarding.age18} value={agree.age18} onChange={(v) => setAgree((a) => ({ ...a, age18: v }))} />
                    <LegalLinks />
                  </View>
                  <ErrorBox message={error} />
                  <Button testID="sign-up" label={t.auth.signUp} onPress={signUp} loading={busy} />
                  <SocialLogin />
                </>
              ) : mode === 'code' ? (
                <>
                  {forgot ? <P testID="forgot-lead">{t.pw.forgotLead}</P> : null}
                  <ErrorBox message={error} />
                  <Button testID="send-code" label={t.auth.sendCode} onPress={send} loading={busy} />
                  <Button small variant="quiet" testID="use-password" label={t.pw.useInstead} onPress={() => { setMode('password'); setForgot(false); setError(null) }} />
                  <LegalLinks lead={t.auth.privacyNote} />
                </>
              ) : (
                <>
                  <Field testID="password" label={t.pw.label} value={password} onChangeText={setPassword}
                    secureTextEntry autoComplete="current-password" textContentType="password" autoCapitalize="none" autoCorrect={false} spellCheck={false}
                    onSubmitEditing={signInPw} returnKeyType="go" />
                  <ErrorBox message={wait > 0 ? t.pw.locked : error} />
                  <Button testID="password-sign-in" label={wait > 0 ? t.pw.wait(wait) : t.pw.signIn} onPress={signInPw} loading={busy} disabled={password.length === 0 || wait > 0} />
                  <View style={st.links}>
                    <Button small variant="quiet" testID="forgot-password" label={t.pw.forgot} onPress={() => { setMode('code'); setForgot(true); setError(null); setPassword('') }} />
                    <Button small variant={wait > 0 ? 'ghost' : 'quiet'} testID="use-code" label={t.pw.useCode} onPress={() => { setMode('code'); setError(null); setPassword('') }} />
                  </View>
                  <SocialLogin />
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
  headline: { fontSize: font.title, lineHeight: 34, letterSpacing: -0.5, maxWidth: 460 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.sm },
})
