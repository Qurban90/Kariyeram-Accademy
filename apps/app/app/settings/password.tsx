/** Parol təyin etmək və ya dəyişmək: əvvəlcə təsdiq kodu göndərilir, sonra yeni parol yadda saxlanır (H4). */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import {
  Button, Check, ErrorBox, Field, H, Icon, Loading, OtpInput, P, Screen, Text, usePalette, useSheet,
} from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { ApiFailure } from '../../src/lib/api'
import { errorMessage } from '../../src/lib/errorMsg'
import { checkPassword, passwordRules, requestReauth, setPassword, settingsApi } from '../../src/lib/settings'
import { font, space, type Palette } from '../../src/theme'

type Phase = 'intro' | 'code' | 'done'
const RESEND_S = 60

/** Supabase sürət limitini (429 / over_*) uyğun mətnə çevirir, qalan xətalarda ümumi mətni qaytarır. */
function pwError(e: unknown): string {
  if (e instanceof ApiFailure && (e.status === 429 || e.code.startsWith('over_'))) return t.auth.tooMany
  return errorMessage(e)
}

export default function PasswordSettings() {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  const qc = useQueryClient()
  const sec = useQuery({ queryKey: ['account-security'], queryFn: () => settingsApi.security() })

  const [hadPassword, setHadPassword] = useState<boolean | null>(() => sec.data?.has_password ?? null)
  const [phase, setPhase] = useState<Phase>('intro')
  const [code, setCode] = useState('')
  const [codeErr, setCodeErr] = useState<string | null>(null)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState<'send' | 'save' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [left, setLeft] = useState(0)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (timer.current) {
        clearInterval(timer.current)
        timer.current = null
      }
    }
  }, [])

  // Başlıq yadda saxladıqdan sonra dəyişməsin deyə ilkin parol vəziyyəti bir dəfə tutulur.
  useEffect(() => {
    if (hadPassword === null && sec.data !== undefined) {
      setHadPassword(sec.data.has_password)
    }
  }, [hadPassword, sec.data])

  const startCountdown = () => {
    if (!mounted.current) return
    setLeft(RESEND_S)
    if (timer.current) clearInterval(timer.current)
    timer.current = setInterval(() => {
      setLeft((v) => {
        if (v <= 1 && timer.current) {
          clearInterval(timer.current)
          timer.current = null
        }
        return Math.max(0, v - 1)
      })
    }, 1000)
  }

  const titleHas = hadPassword ?? sec.data?.has_password ?? false
  const contact = sec.data?.email ?? sec.data?.phone ?? ''

  // Qaydalar məlumat qatındakı `passwordRules` funksiyasından gəlir (`checkPassword` də ondan qurulub).
  const pr = passwordRules(pw)
  const rules = [
    { label: t.pw.ruleLen, ok: pr.length },
    { label: t.pw.ruleLetter, ok: /\p{L}/u.test(pw) },
    { label: t.pw.ruleDigit, ok: /\p{N}/u.test(pw) },
  ]
  const pwOk = checkPassword(pw) === null
  const mismatch = pw2.length > 0 && pw2 !== pw

  const send = async () => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy('send')
    setErr(null)
    setCodeErr(null)
    try {
      await requestReauth()
      if (!mounted.current) return
      setCode('')
      setPhase('code')
      startCountdown()
    } catch (e) {
      if (mounted.current) setErr(pwError(e))
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(null)
    }
  }

  const save = async () => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy('save')
    setErr(null)
    setCodeErr(null)
    try {
      await setPassword(pw, code)
      if (timer.current) {
        clearInterval(timer.current)
        timer.current = null
      }
      void qc.invalidateQueries({ queryKey: ['account-security'] })
      if (!mounted.current) return
      setCode('')
      setPw('')
      setPw2('')
      setPhase('done')
    } catch (e) {
      if (!mounted.current) return
      if (e instanceof ApiFailure && e.code === 'reauthentication_not_valid') {
        setCodeErr(e.message)
      } else {
        setErr(pwError(e))
      }
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(null)
    }
  }

  return (
    <Screen back keyboard title={titleHas ? t.pw.change : t.pw.set}>
      {sec.isLoading || (sec.isFetching && !sec.data) ? (
        <Loading />
      ) : sec.error && !sec.data ? (
        <ErrorBox message={errorMessage(sec.error)} onRetry={() => { void sec.refetch() }} />
      ) : !sec.data ? (
        <Loading />
      ) : phase === 'intro' ? (
        <>
          <P>{t.pw.lead}</P>
          <P dim small>{t.pw.reauthNote(contact)}</P>
          <ErrorBox message={err} />
          <Button
            testID="pw-send"
            label={t.auth.sendCode}
            style={s.primaryBtn}
            loading={busy === 'send'}
            onPress={() => { void send() }}
          />
        </>
      ) : phase === 'code' ? (
        <>
          <P dim>{t.pw.codeSent(contact)}</P>
          <View style={s.codeWrap}>
            <OtpInput
              testID="pw-code"
              label={t.auth.codeLabel}
              value={code}
              onChange={(v) => { setCode(v); if (codeErr) setCodeErr(null) }}
              error={!!codeErr}
              autoFocus
            />
            {codeErr ? <P small style={{ color: colors.bad }}>{codeErr}</P> : null}
          </View>
          <Field
            testID="pw-new"
            label={t.pw.newLabel}
            value={pw}
            onChangeText={setPw}
            secureTextEntry={!show}
            textContentType="newPassword"
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={s.rules}>
            {rules.map((r) => (
              <View
                key={r.label}
                accessible
                accessibilityLabel={`${r.label}, ${r.ok ? t.pw.ruleMet : t.pw.ruleNotMet}`}
                style={s.ruleRow}
              >
                <Icon name={r.ok ? 'check' : 'minus'} size={16} color={r.ok ? colors.ok : colors.ivoryFaint} />
                <Text style={[s.ruleTxt, { color: r.ok ? colors.ivory : colors.ivoryDim }]}>{r.label}</Text>
              </View>
            ))}
          </View>
          <Field
            testID="pw-repeat"
            label={t.pw.repeatLabel}
            value={pw2}
            onChangeText={setPw2}
            secureTextEntry={!show}
            textContentType="newPassword"
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect={false}
            error={mismatch ? t.pw.mismatch : null}
          />
          <Check testID="pw-show" label={t.pw.show} value={show} onChange={setShow} />
          <ErrorBox message={err} />
          <Button
            testID="pw-save"
            label={t.pw.save}
            style={s.primaryBtn}
            loading={busy === 'save'}
            disabled={code.length !== 6 || !pwOk || pw2 !== pw || busy !== null}
            onPress={() => { void save() }}
          />
          <Button
            small
            variant="quiet"
            testID="pw-resend"
            label={left > 0 ? t.auth.resendIn(left) : t.auth.resend}
            loading={busy === 'send'}
            disabled={left > 0 || busy !== null}
            onPress={() => { void send() }}
          />
        </>
      ) : (
        <View style={s.done}>
          <View style={s.doneIcon}>
            <Icon name="check" size={32} color={colors.ok} />
          </View>
          <H level={2}>{t.pw.doneTitle}</H>
          <P dim>{t.pw.doneSub}</P>
          <Button
            testID="pw-done"
            label={t.common.done}
            style={s.primaryBtn}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings/account'))}
          />
        </View>
      )}
    </Screen>
  )
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  primaryBtn: { minHeight: 54 },
  codeWrap: { gap: space.xs },
  rules: { gap: space.sm },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  ruleTxt: { fontSize: font.small, flexShrink: 1 },
  done: { gap: space.md, paddingTop: space.md },
  doneIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.okWash },
})
