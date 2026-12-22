/**
 * Yeni parol forması (ADR 0018): iki sahə, göstər/gizlət, canlı qaydalar, güc. Qeydiyyat addımı (`app/set-password.tsx`) və
 * Ayarlar (`app/settings/password.tsx`) eyni formanı işlədir.
 *
 * Kod sahəsi: `codeFirst` olanda əvvəldən görünür (kodu ekran özü göndərib); əks halda yalnız server istəyəndə
 * (`reauthentication_needed`: sessiya 24 saatdan köhnədir) kod göndərilir və sahə açılır, yazılmış parol itmir.
 * Parol yalnız bu komponentin vəziyyətindədir: ekran fokusdan çıxanda və bağlananda silinir; jurnala, yaddaşa, ünvana düşmür.
 */
import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { t } from '../i18n/az'
import { ApiFailure } from '../lib/api'
import { errorMessage } from '../lib/errorMsg'
import { PASSWORD_MIN_LENGTH, checkPassword, passwordRules, passwordStrength, type PersonalInfo } from '../lib/passwordPolicy'
import { requestReauth, setPassword } from '../lib/settings'
import { font, space, type Palette } from '../theme'
import { Bar, Button, Check, ErrorBox, Field, Icon, OtpInput, P, Text, usePalette, useSheet } from './ui'

const RESEND_S = 60

/** Supabase sürət limiti (429 / over_*) uyğun mətnə çevrilir. */
export function passwordErrorText(e: unknown): string {
  if (e instanceof ApiFailure && (e.status === 429 || e.code.startsWith('over_'))) return t.auth.tooMany
  return errorMessage(e)
}

/** Səbəb istifadəçidə deyil (şəbəkə, server, limit): məcburi addımda da istifadəçi bloklanmamalıdır. */
export const isOutage = (e: unknown): boolean => !(e instanceof ApiFailure) || e.status === 0 || e.status >= 500 || e.status === 429

export function PasswordForm({ personal, contact, codeFirst = false, onSaved, onOutage }: {
  personal: PersonalInfo
  /** Kodun getdiyi ünvan (göstərmək üçün). */
  contact: string
  codeFirst?: boolean
  onSaved: (r: { othersSignedOut: boolean }) => void
  onOutage?: () => void
}) {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [show, setShow] = useState(false)
  const [needCode, setNeedCode] = useState(codeFirst)
  const [code, setCode] = useState('')
  const [codeErr, setCodeErr] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState<'send' | 'save' | null>(null)
  const [resendAt, setResendAt] = useState(() => (codeFirst ? Date.now() + RESEND_S * 1000 : 0))
  const [now, setNow] = useState(Date.now)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  useFocusEffect(useCallback(() => () => { setPw(''); setPw2(''); setCode(''); setShow(false) }, []))

  const left = Math.max(0, Math.ceil((resendAt - now) / 1000))
  useEffect(() => {
    if (left <= 0) return
    const id = setTimeout(() => setNow(Date.now()), 1000)
    return () => clearTimeout(id)
  }, [left, now])

  const typed = pw.length > 0
  const r = passwordRules(pw, personal)
  const rules = [
    { key: 'length', label: t.pw.ruleLen(PASSWORD_MIN_LENGTH), ok: r.length },
    { key: 'letter', label: t.pw.ruleLetter, ok: r.letter },
    { key: 'digit', label: t.pw.ruleDigit, ok: r.digit },
    { key: 'personal', label: t.pw.rulePersonal, ok: typed && r.personal },
    { key: 'pattern', label: t.pw.rulePattern, ok: typed && r.pattern },
    { key: 'common', label: t.pw.ruleCommon, ok: typed && r.common },
    // Yuxarı hədd çox az adama aiddir: yalnız pozulanda görünür.
    ...(r.maxBytes ? [] : [{ key: 'max', label: t.pw.ruleMax, ok: false }]),
  ]
  const strength = passwordStrength(pw, personal)
  const ready = checkPassword(pw, personal) === null && pw2 === pw && (!needCode || code.length === 6)

  const run = async (kind: 'send' | 'save', fn: () => Promise<void>) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(kind); setErr(null); setCodeErr(null)
    try {
      await fn()
    } catch (e) {
      if (!mounted.current) return
      if (e instanceof ApiFailure && e.code === 'reauthentication_not_valid') setCodeErr(e.message)
      else setErr(passwordErrorText(e))
      if (isOutage(e)) onOutage?.()
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(null)
    }
  }

  const sendCode = async () => {
    // Sahə göndərişdən əvvəl açılır: göndəriş alınmasa da "yenidən göndər" düyməsi görünür.
    setNeedCode(true)
    await requestReauth()
    if (!mounted.current) return
    setCode('')
    setNow(Date.now())
    setResendAt(Date.now() + RESEND_S * 1000)
  }

  const save = () => run('save', async () => {
    let out: { othersSignedOut: boolean }
    try {
      out = await setPassword(pw, needCode ? code : undefined, personal)
    } catch (e) {
      if (!(e instanceof ApiFailure && e.code === 'reauthentication_needed')) throw e
      await sendCode()
      return
    }
    if (mounted.current) { setPw(''); setPw2(''); setCode('') }
    onSaved(out)
  })

  const field = {
    secureTextEntry: !show, autoComplete: 'new-password', textContentType: 'newPassword', autoCapitalize: 'none', autoCorrect: false, spellCheck: false,
    passwordRules: `minlength: ${PASSWORD_MIN_LENGTH}; required: lower; required: digit;`,
  } as const

  return (
    <View style={s.form}>
      {needCode ? (
        <View style={s.code}>
          {/* `resendAt` yalnız göndəriş alınandan sonra yazılır: alınmayanda "göndərdik" deyilmir. */}
          <P dim>{resendAt > 0 ? t.pw.codeSent(contact) : t.pw.reauthNote(contact)}</P>
          <OtpInput testID="pw-code" label={t.auth.codeLabel} value={code} onChange={(v) => { setCode(v); setCodeErr(null) }} error={!!codeErr} autoFocus />
          {codeErr ? <Text style={[s.small, { color: colors.bad }]} accessibilityLiveRegion="polite" testID="pw-code-error">{codeErr}</Text> : null}
        </View>
      ) : null}
      <Field testID="pw-new" label={t.pw.newLabel} value={pw} onChangeText={(v) => { setPw(v); setErr(null) }} {...field} />
      <View style={s.rules}>
        {rules.map((x) => (
          <View key={x.key} testID={`pw-rule-${x.key}`} accessible accessibilityLabel={`${x.label}, ${x.ok ? t.pw.ruleMet : t.pw.ruleNotMet}`} style={s.rule}>
            <Icon name={x.ok ? 'check' : typed ? 'x' : 'minus'} size={16} color={x.ok ? colors.ok : typed ? colors.bad : colors.ivoryFaint} />
            <Text style={[s.small, { color: x.ok ? colors.ivory : colors.ivoryDim }]}>{x.label}</Text>
          </View>
        ))}
      </View>
      {typed ? (
        <View style={s.strength}>
          <Text testID="pw-strength" style={s.small} accessibilityLiveRegion="polite">{t.pw.strength(t.pw.strengths[strength])}</Text>
          <View aria-hidden importantForAccessibility="no-hide-descendants">
            <Bar value={strength === 'weak' ? 33 : strength === 'fair' ? 66 : 100} color={strength === 'weak' ? colors.bad : strength === 'fair' ? colors.warn : colors.ok} />
          </View>
        </View>
      ) : null}
      <Field testID="pw-repeat" label={t.pw.repeatLabel} value={pw2} onChangeText={setPw2} {...field}
        error={pw2.length > 0 && pw2 !== pw ? t.pw.mismatch : null} />
      <Check testID="pw-show" label={t.pw.show} value={show} onChange={setShow} />
      <P dim small>{t.pw.othersNote}</P>
      <ErrorBox message={err} />
      <Button testID="pw-save" label={t.pw.save} style={s.primary} loading={busy === 'save'} disabled={!ready || busy !== null} onPress={() => { void save() }} />
      {needCode ? (
        <Button small variant="quiet" testID="pw-resend" label={left > 0 ? t.auth.resendIn(left) : t.auth.resend}
          loading={busy === 'send'} disabled={left > 0 || busy !== null} onPress={() => { void run('send', sendCode) }} />
      ) : null}
    </View>
  )
}

/** Uğurdan sonra: parol qoyulub və digər cihazlara nə olub (nəticə serverdən gəlir). */
export function PasswordDone({ othersSignedOut, onDone }: { othersSignedOut: boolean; onDone: () => void }) {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  return (
    <View style={s.done}>
      <View style={s.doneIcon}><Icon name="check" size={32} color={colors.ok} /></View>
      <P>{t.pw.doneSub}</P>
      <P dim testID="pw-others">{othersSignedOut ? t.pw.othersOut : t.pw.othersFailed}</P>
      <Button testID="pw-done" label={t.common.done} style={s.primary} onPress={onDone} />
    </View>
  )
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  form: { gap: space.lg },
  code: { gap: space.sm },
  rules: { gap: space.sm },
  rule: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  small: { fontSize: font.small, lineHeight: 20, color: colors.ivory, flexShrink: 1 },
  strength: { gap: space.xs },
  primary: { minHeight: 54 },
  done: { gap: space.md, paddingTop: space.md },
  doneIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.okWash },
})
