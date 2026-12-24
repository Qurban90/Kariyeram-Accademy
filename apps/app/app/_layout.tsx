import { t } from '../src/i18n/az'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '../src/lib/queryClient'
import { HankenGrotesk_400Regular } from '@expo-google-fonts/hanken-grotesk/400Regular'
import { HankenGrotesk_500Medium } from '@expo-google-fonts/hanken-grotesk/500Medium'
import { HankenGrotesk_600SemiBold } from '@expo-google-fonts/hanken-grotesk/600SemiBold'
import { HankenGrotesk_700Bold } from '@expo-google-fonts/hanken-grotesk/700Bold'
import { useFonts } from 'expo-font'
import { Stack, router, useSegments, type ErrorBoundaryProps } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { Platform, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { Button, ErrorBox, H, Loading, P, Screen } from '../src/components/ui'
import { configError } from '../src/config'
import { AuthProvider, useAuth } from '../src/lib/auth'
import { checkAppConfig, useAppStatus } from '../src/lib/appStatus'
import { MfaChallenge, useMfaState } from '../src/components/Mfa'
import { IntroVideo } from '../src/components/IntroVideo'
import { OfflineBanner } from '../src/components/OfflineBanner'
import { initCrashReport, reportCrash } from '../src/lib/crashReport'
import { crumb, installCrashCapture, useCrash } from '../src/lib/diag'
import { trackError, trackScreen } from '../src/lib/metrics'
import { installMetrics } from '../src/lib/metricsSync'
import { WELCOME_KEY, markWelcomeSeen } from '../src/lib/guest'
import { setNavSegment } from '../src/lib/nav'
import { attachPasswordGate, checkPasswordOnServer, gateMode, needsCheck, usePasswordGate } from '../src/lib/passwordGate'
import { settingsApi, signOutEverywhere } from '../src/lib/settings'
import { useSigningUp } from '../src/lib/signUp'
import { secureStorage } from '../src/lib/storage'
import { colors } from '../src/theme'

// Çökmə hesabatı ən əvvəl: sonrakı sətirlərdəki xəta da düşsün (DSN yoxdursa heç nə etmir).
initCrashReport()
// Tutulmayan JS xətası tətbiqi bağlamasın: qeydə alınır və xəta ekranı göstərilir (yalnız native).
installCrashCapture()
installMetrics()
crumb('app_start')

const PUBLIC = new Set(['sign-in', 'welcome'])
// Hər kəsə açıq səhifələr (girişli və girişsiz): Google Play tələbi ilə hesab silmə səhifəsi.
const OPEN = new Set(['account-delete', 'legal'])
// Məcburi parol addımında da açıq qalan bölmələr: addımın özü, yenilənmiş şərtlər və hesab silmə (Ayarlar).
const PW_ALLOWED = new Set(['set-password', 'onboarding', 'settings'])
// Kök naviqasiya yığınının ortaq parametrləri (başlıqsız; Android-də qısa solma, iOS-da sistemin öz sürüşməsi).
const STACK_OPTIONS = { headerShown: false, contentStyle: { backgroundColor: colors.board }, animation: Platform.OS === 'android' ? 'fade' : 'slide_from_right' } as const

/**
 * Gate-in gözləmə ekranı `Screen` içindədir (təhlükəsiz sahə, kənar boşluğu): çılpaq `Loading` status panelinin və
 * kəsiyin altına düşürdü (oflayn soyuq açılışda postgrest GET təkrarları ilə ~7 s). Başlıqsız `Screen` başlıq çəkmir.
 */
function GateLoading() {
  return <Screen><Loading /></Screen>
}

/** Marşrut qoruyucusu: sessiya → razılıq → parol (ADR 0018) → məktəb. */
function Gate() {
  const { ready, session, profile, profileError, restoreOffline, refreshProfile, signOut } = useAuth()
  // Sessiya dəyişəndə (giriş, token yenilənməsi) MFA səviyyəsi yenidən yoxlanır.
  const mfa = useMfaState(session ? `${session.user.id}:${session.access_token.slice(-16)}` : null)
  const segments = useSegments()
  const first = segments[0] ?? ''
  setNavSegment(first)
  const route = segments.join('/')
  useEffect(() => { if (route) trackScreen(route.split('/')) }, [route])
  const app = useAppStatus()
  const signingUp = useSigningUp()
  const [welcomeSeen, setWelcomeSeen] = useState<boolean | null>(null)
  useEffect(() => {
    void checkAppConfig()
    // Uzun açıq qalan tətbiq texniki işin bitdiyini və ya yeni minimum versiyanı görsün.
    const id = setInterval(() => { void checkAppConfig() }, 5 * 60_000)
    return () => clearInterval(id)
  }, [])

  // Diaqnostika: sessiyanın bərpası və profilin yüklənməsi (şəxsi məlumat göndərilmir).
  useEffect(() => { if (ready) crumb('session_restore', session ? 'var' : 'yox') }, [ready, !!session])
  useEffect(() => { if (profile) crumb('profile_ok', `onboarded=${profile.onboarded_at ? 1 : 0} role=${profile.role}`) }, [profile?.id, !!profile?.onboarded_at])
  useEffect(() => { if (profileError) crumb('profile_fail') }, [profileError])

  // Qarşılama ekranının əvvəl görünüb-görünmədiyini oxuyur; yaddaş xətasında girişə yönləndirir.
  useEffect(() => {
    if (!ready) return
    let alive = true
    secureStorage.getItem(WELCOME_KEY).then(
      (v) => { if (alive) setWelcomeSeen(v === '1') },
      () => { if (alive) setWelcomeSeen(true) },
    )
    return () => { alive = false }
  }, [ready, !!session])

  // Mövcud hesab (razılıq verilib) qarşılamanı heç vaxt görməməlidir: köhnə sessiyası olan pilot istifadəçisində də bayraq yazılır.
  useEffect(() => {
    if (!session || !profile?.onboarded_at || welcomeSeen === true) return
    void markWelcomeSeen()
    setWelcomeSeen(true)
  }, [!!session, !!profile?.onboarded_at, welcomeSeen])

  // Parol addımı: cihazdakı qeyd oxunur, lazımdırsa server arxa planda bir dəfə soruşulur (açılış onu gözləmir).
  const pw = usePasswordGate()
  const uid = session?.user.id ?? null
  useEffect(() => { if (uid) void attachPasswordGate(uid) }, [uid])
  const onboarded = !!profile?.onboarded_at
  useEffect(() => {
    if (uid && uid === pw.uid && onboarded && needsCheck(pw, Date.now())) void checkPasswordOnServer(() => settingsApi.security())
  }, [uid, onboarded, pw])
  const pwLoading = !!uid && (pw.uid !== uid || !pw.loaded)
  const pwMode = onboarded && !pwLoading ? gateMode(pw, session?.user.created_at, Date.now()) : null
  // Server cavabı gec gələ bilər: başlanmış test və ya dərs yarımçıq kəsilmir, addım tablara qayıdanda (və girişdən dərhal sonra)
  // açılır. Bu cihazda qeydiyyatdan keçən hesabda (`pending`) isə cavab gözlənilmir: heç bir ekran addımdan əvvəl açılmır.
  const pwEntry = first === '(tabs)' || PUBLIC.has(first)
  const pwForced = pwMode === 'required' && (pw.pending || pwEntry) && !PW_ALLOWED.has(first)
  const pwAsk = pwForced || (!!pwMode && pwEntry)

  useEffect(() => {
    if (!ready || signingUp || OPEN.has(first)) return
    // İnternetsiz açılış: hesab cihazdadır, giriş ekranına yönləndirilmir.
    if (!session && restoreOffline) return
    let want: string | null = null
    if (!session) { if (welcomeSeen !== null && !PUBLIC.has(first)) want = welcomeSeen ? '/sign-in' : '/welcome' }
    else if (profile && !profile.onboarded_at) { if (first !== 'onboarding') want = '/onboarding' }
    else if (profile && pwLoading) return
    else if (profile && pwAsk) want = '/set-password'
    else if (profile && PUBLIC.has(first)) want = '/'
    if (!want) return
    // Android-də react-native-screens fragment yarışının qarşısını almaq üçün replace render commit-indən sonra gedir.
    const id = setTimeout(() => {
      crumb('nav', want!)
      try { router.replace(want!) } catch { /* naviqasiya xətası tətbiqi bağlamasın */ }
    }, 30)
    return () => clearTimeout(id)
  }, [ready, session, profile, first, welcomeSeen, pwLoading, pwAsk, signingUp, restoreOffline])

  // Google Play: hesab silmə səhifəsi texniki iş, yeniləmə tələbi, MFA təsdiqi və profil yüklənməsindən asılı olmayaraq açılır; səhifə giriş tələb edən sorğu göndərmir.
  if (OPEN.has(first)) return <Stack screenOptions={STACK_OPTIONS} />

  // Admin texniki iş rejimində də daxil olur (rejimi Admin otağından söndürmək üçün); yeniləmə tələbi hamıya aiddir.
  if (app.kind === 'upgrade_required' || (app.kind === 'maintenance' && profile?.role !== 'admin')) {
    const up = app.kind === 'upgrade_required'
    return (
      <Screen>
        <H>{up ? t.system.upgradeTitle : t.system.maintenanceTitle}</H>
        <P>{app.message || (up ? t.system.upgradeSub : t.system.maintenanceSub)}</P>
        <Button testID="app-status-retry" label={t.system.checkAgain} onPress={() => { void checkAppConfig() }} />
      </Screen>
    )
  }
  if (!ready) return <GateLoading />
  // Kod təsdiqlənib, hesab tamamlanır (`signUp.ts`): giriş ekranı düyməsi fırlana-fırlana yerində qalır.
  if (signingUp) return <Stack screenOptions={STACK_OPTIONS} />
  if (session && mfa.ready && mfa.needsStepUp) {
    return <MfaChallenge onDone={() => { void mfa.recheck() }} onSignOut={() => { void signOutEverywhere('local').catch(() => signOut().catch(() => {})).then(() => router.replace('/sign-in')) }} />
  }
  if (session && !profile) {
    return (
      <Screen>
        {profileError ? <ErrorBox message={t.system.profileFailed} onRetry={refreshProfile} /> : <Loading />}
      </Screen>
    )
  }
  if (!session && restoreOffline) return <Screen><ErrorBox message={t.system.restoreOffline} onRetry={() => { void refreshProfile() }} /></Screen>
  if (!session && welcomeSeen === null) return <GateLoading />
  if (onboarded && pwLoading) return <GateLoading />
  // Marşrut hədəflə uyğun deyilsə Stack qurulmur: səhv ekranın bir anlıq açılıb bağlanması (və Android-də
  // screens fragment çöküşü) baş vermir. Yönləndirmə yuxarıdaki effect-dədir.
  const routeOk = !session
    ? PUBLIC.has(first)
    : !!profile && (!profile.onboarded_at ? first === 'onboarding' : !PUBLIC.has(first) && !pwForced)
  if (!routeOk) return <GateLoading />
  return <Stack screenOptions={STACK_OPTIONS} />
}

/**
 * Gözlənilməz render xətası bütün tətbiqi ağ ekrana çevirməsin: expo-router bu komponenti göstərir.
 * Xətanın mətni istifadəçiyə göstərilmir (daxili detallar), yalnız "yenidən cəhd" və məktəbə qayıdış.
 */
export function ErrorBoundary({ retry, error }: ErrorBoundaryProps) {
  useEffect(() => { trackError('render', error.message); reportCrash(error, 'render') }, [error])
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: colors.board }}>
        <Screen>
          <H>{t.system.crashTitle}</H>
          <P dim>{t.system.crashSub}</P>
          <Button testID="crash-retry" label={t.common.retry} onPress={() => { void retry() }} />
          <Button variant="ghost" label={t.system.backToSchool} onPress={() => router.replace('/')} />
        </Screen>
      </View>
    </SafeAreaProvider>
  )
}

/** Açılış videosu tətbiqin üstündədir: sessiya, şrift və ilk ekran onun arxasında yüklənir (ADR 0016). */
export default function RootLayout() {
  return (
    <View style={{ flex: 1 }}>
      <App />
      <IntroVideo />
    </View>
  )
}

function App() {
  // Brend şrifti: yalnız Hanken Grotesk (ADR 0013). Yüklənməsə sistem şrifti ilə davam edirik.
  const [fontsLoaded, fontError] = useFonts({
    HankenGrotesk_400Regular, HankenGrotesk_500Medium, HankenGrotesk_600SemiBold, HankenGrotesk_700Bold,
  })
  const [crash, clearCrash] = useCrash()
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: colors.night }} />
  if (crash) {
    return (
      <SafeAreaProvider>
        <Screen>
          <H>{t.safe.crashTitle}</H>
          <P dim>{t.safe.crashSub}</P>
          <ErrorBox message={crash.message} />
          <P dim small>{crash.stack}</P>
          <Button testID="crash-continue" label={t.common.retry} onPress={clearCrash} />
        </Screen>
      </SafeAreaProvider>
    )
  }
  if (configError) {
    return (
      <SafeAreaProvider>
        <Screen><ErrorBox message={configError} /><P dim>{t.system.seeEnvExample}</P></Screen>
      </SafeAreaProvider>
    )
  }
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <View style={{ flex: 1, backgroundColor: colors.board }}>
            <StatusBar style="dark" />
            <OfflineBanner><Gate /></OfflineBanner>
          </View>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  )
}
