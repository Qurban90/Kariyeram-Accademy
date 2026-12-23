/** Razılıqlar (FR-004, PRIV-003): şərtlər, məxfilik, 18+ məcburi; marketinq və dərs yazısı istəyə bağlı. Versiya serverdə qeyd olunur. */
import { LegalLinks } from '../src/components/LegalLinks'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { View } from 'react-native'
import { Button, Check, ErrorBox, Field, H, P, Screen } from '../src/components/ui'
import { t } from '../src/i18n/az'
import { api } from '../src/lib/api'
import { useAuth } from '../src/lib/auth'
import { crumb } from '../src/lib/diag'
import { errorMessage } from '../src/lib/errorMsg'
import { finishOnboarding } from '../src/lib/guest'
import { gateState, markPasswordPending } from '../src/lib/passwordGate'
import { signOutEverywhere } from '../src/lib/settings'
import { takeSignUpIssue } from '../src/lib/signUp'
import { space } from '../src/theme'

export default function Onboarding() {
  const { profile, refreshProfile, signOut } = useAuth()
  // Qeydiyyat ekranında bitməyibsə (şəbəkə, ad qəbul olunmayıb) yazılmış ad və səbəb burada görünür.
  const [issue] = useState(takeSignUpIssue)
  const [name, setName] = useState(issue?.name || (profile?.display_name ?? ''))
  const [req, setReq] = useState({ terms: false, privacy: false, age18: false })
  const [opt, setOpt] = useState({ marketing: false, recording: false })
  const [err, setErr] = useState<string | null>(issue?.message ?? null)
  const [busy, setBusy] = useState(false)
  const signingOutRef = useRef(false)
  // Qeydiyyatı əvvəl bitirib, indi yalnız yenilənmiş şərtləri qəbul edir. `onboarded_at` serverdədir və yeni versiyada silinmir.
  const [again] = useState(!!profile?.onboarded_at)

  // Çıxış: ayarlar ekranındakı kimi lokal məlumatları da təmizləyir; təkrar toxunuşa qarşı ref ilə qorunur.
  const handleSignOut = async () => {
    if (signingOutRef.current) return
    signingOutRef.current = true
    setErr(null)
    try {
      try {
        await signOutEverywhere('local')
      } catch {
        try {
          await signOut()
        } catch (e2) {
          setErr(errorMessage(e2))
        }
      }
    } finally {
      signingOutRef.current = false
    }
  }

  const submit = async () => {
    const n = name.trim().replace(/\s+/g, ' ')
    if (n.length < 2 || n.length > 80) { setErr(t.onboarding.nameLabel + ': 2–80 simvol'); return }
    if (!req.terms || !req.privacy || !req.age18) { setErr(t.onboarding.required); return }
    setBusy(true); setErr(null)
    try {
      // Yeni hesab: razılıqdan sonra parol addımı gəlir. Qeyd əvvəl yazılır ki, tətbiq arada bağlansa da addım itməsin.
      if (!again && profile && !gateState().has) await markPasswordPending(profile.id)
      const docs = ['terms', 'privacy', 'age18', ...(opt.marketing ? ['marketing'] : []), ...(opt.recording ? ['recording'] : [])]
      await api.consent(docs, n)
      crumb('consent_ok')
      await api.claimDevice().catch(() => {})
      // Qonaq seçimləri və mini test cavabları hesaba yazılır (ən çoxu 10 san); nəticədən asılı olmayaraq davam edirik (xətada lokal məlumat qalır və sonra yenidən göndərilir).
      await Promise.race([finishOnboarding(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000))])
      await refreshProfile()
      crumb('nav_hall')
      router.replace(gateState().pending ? '/set-password' : '/')
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen keyboard>
      <H>{again ? t.onboarding.againTitle : t.onboarding.title}</H>
      <P dim>{again ? t.onboarding.againLead : t.onboarding.lead}</P>
      <Field testID="name" label={t.onboarding.nameLabel} placeholder={t.onboarding.namePh} value={name} onChangeText={setName}
        autoComplete="name" textContentType="name" maxLength={80} />
      <View style={{ gap: space.xs }}>
        <Check testID="c-terms" label={t.onboarding.terms} value={req.terms} onChange={(v) => setReq({ ...req, terms: v })} />
        <Check testID="c-privacy" label={t.onboarding.privacy} value={req.privacy} onChange={(v) => setReq({ ...req, privacy: v })} />
        <Check testID="c-age" label={t.onboarding.age18} value={req.age18} onChange={(v) => setReq({ ...req, age18: v })} />
        <Check label={t.onboarding.marketing} value={opt.marketing} onChange={(v) => setOpt({ ...opt, marketing: v })} />
        <Check label={t.onboarding.recording} value={opt.recording} onChange={(v) => setOpt({ ...opt, recording: v })} />
      </View>
      <LegalLinks />
      <P dim small>{t.onboarding.minorNote}</P>
      <ErrorBox message={err} />
      <Button testID="enter-school" label={again ? t.onboarding.againSubmit : t.onboarding.submit} onPress={submit} loading={busy} />
      <Button variant="quiet" label={t.profile.signOut} onPress={() => { void handleSignOut() }} />
    </Screen>
  )
}
