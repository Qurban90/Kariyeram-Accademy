/**
 * Səsli dərs, telefon: dərs saytı tam ekran WebView-da açılır. Vəziyyət `voicedLesson.ts`-dədir (saf, testli).
 *
 * - Bilet birdəfəlikdir: `reload()` yoxdur, hər cəhd yeni bilet və yeni WebView-dur (`key={run}`).
 * - Ünvan və bilet heç yerə yazılmır (jurnal, `crumb`, xəta mətni).
 * - Səhifənin öz geri düyməsi yalnız dərs açılandan sonra var: ona qədər və xətada üstdəki örtük öz geri düyməsini göstərir.
 * - Ekrandan çıxanda WebView sökülür (səs dayanır), qayıdanda yeni bilet alınır; dərs qaldığı yeri özü yadda saxlayır.
 */
import { requireOptionalNativeModule } from 'expo'
import { router, useFocusEffect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useMemo, useReducer, useRef, type ComponentType, type RefAttributes } from 'react'
import { AppState, BackHandler, StyleSheet, TurboModuleRegistry, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import type { WebView as WebViewClass, WebViewProps } from 'react-native-webview'
import { errorText, t } from '../i18n/az'
import { api } from '../lib/api'
import {
  BRIDGE_JS, EXIT_FULLSCREEN_JS, LESSON_ORIGIN, LESSON_START, READY_TIMEOUT_MS, audioCommand, backAction, canRetry, failureCode, isLessonUrl,
  lessonReducer, messageEvent, parseLessonMessage,
} from '../lib/voicedLesson'
import { space, type Palette } from '../theme'
import { useScreenGuard } from './ScreenGuard'
import { edgesBelowBanner, useTopInsetTaken } from './topInset'
import { Button, ErrorBox, H, IconButton, Loading, useSheet } from './ui'

type WebViewLib = ComponentType<WebViewProps & RefAttributes<WebViewClass>>
let lib: WebViewLib | null | undefined

/**
 * Modul çağırış anında və qorunaraq yüklənir. Əvvəlcə native hissənin olması yoxlanır: köhnə APK-da `require` özü xəta atır və
 * Metro onu `try`-a çatmadan ölümcül xəta kimi bildirir (`guardedLoadModule`), yəni təkcə `try/catch` kifayət etmir.
 */
function loadWebView(): WebViewLib | null {
  if (lib === undefined) {
    try {
      lib = TurboModuleRegistry.get('RNCWebViewModule')
        ? (require('react-native-webview') as { WebView: WebViewLib }).WebView
        : null
    } catch { lib = null }
  }
  return lib
}

/** Dərs açıq olanda ekran sönmür (sönsə səs dayanır). Modul haptics kimi qorunaraq yüklənir; olmasa dərs yenə işləyir. */
const AWAKE = 'lesson'
function keepAwake(on: boolean): void {
  try {
    const m = require('expo-keep-awake') as typeof import('expo-keep-awake')
    void (on ? m.activateKeepAwakeAsync(AWAKE) : m.deactivateKeepAwake(AWAKE)).catch(() => {})
  } catch { /* modul yoxdur */ }
}

/**
 * Tam ekranda telefon özü yana çevrilir (avtomatik fırlanma söndürülmüş olsa da), çıxanda əvvəlki rejimə qayıdır.
 * Səhifənin öz `screen.orientation.lock` istəyi WebView-da etibarlı deyil. Native hissə yoxdursa (köhnə APK) dərs yenə işləyir.
 */
function landscape(on: boolean): void {
  try {
    if (!requireOptionalNativeModule('ExpoScreenOrientation')) return
    const m = require('expo-screen-orientation') as typeof import('expo-screen-orientation')
    void (on ? m.lockAsync(m.OrientationLock.LANDSCAPE) : m.unlockAsync()).catch(() => {})
  } catch { /* modul yoxdur */ }
}

const WHITELIST = [LESSON_ORIGIN]
const NAV_START = { canGoBack: false, dirtyHistory: false, fullscreen: false }

export function LessonView({ id, title }: { id: string; title: string }) {
  const st = useSheet(makeSt)
  const topTaken = useTopInsetTaken()
  const [state, dispatch] = useReducer(lessonReducer, LESSON_START)
  const { phase, run, url, error } = state
  const web = useRef<WebViewClass>(null)
  const nav = useRef(NAV_START)
  const left = useRef(false)
  useScreenGuard('lesson')

  const leave = useCallback(() => {
    // Səhifənin düyməsi və telefonun geri düyməsi eyni anda basılsa iki ekran geri getməsin.
    if (left.current) return
    left.current = true
    dispatch({ type: 'stop' })
    if (router.canGoBack()) router.back()
    else router.replace('/')
  }, [])

  useFocusEffect(useCallback(() => {
    left.current = false
    dispatch({ type: 'start' })
    return () => dispatch({ type: 'stop' })
  }, []))

  // Bilet: hər cəhddə yenisi. Köhnə cəhdin cavabını reducer `run`-a görə atır.
  useEffect(() => {
    if (phase !== 'ticket') return
    nav.current = NAV_START
    if (!loadWebView()) { dispatch({ type: 'fail', run, code: 'unavailable' }); return }
    api.lessonTicket(id).then(
      (r) => dispatch({ type: 'ticket', run, url: r.url }),
      (e: unknown) => dispatch({ type: 'fail', run, code: failureCode(e) }),
    )
  }, [phase, run, id])

  useEffect(() => {
    if (phase !== 'page') return
    const timer = setTimeout(() => dispatch({ type: 'fail', run, code: 'lesson_timeout' }), READY_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [phase, run])

  const ready = phase === 'ready'
  useEffect(() => {
    if (!ready) return
    keepAwake(true)
    // Tam ekranda ikən dərs bağlansa və ya səhifə düşsə telefon yan vəziyyətdə ilişib qalmasın.
    return () => { keepAwake(false); landscape(false) }
  }, [ready])
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const n = nav.current
      const act = backAction({ ready, ...n })
      // Bayraq dərhal sıfırlanır: səhifə cavab verməsə ikinci basış ekrandan çıxarır.
      if (act === 'exitFullscreen') { nav.current = { ...n, fullscreen: false }; web.current?.injectJavaScript(EXIT_FULLSCREEN_JS) }
      else if (act === 'history') { nav.current = { ...n, canGoBack: false }; web.current?.goBack() }
      else leave()
      return true
    })
    return () => sub.remove()
  }, [ready, leave]))

  // Ana ekrana çıxanda və ya ekran sönəndə səs dayanır, qayıdanda davam edir.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background' || s === 'active') web.current?.injectJavaScript(audioCommand(s === 'active'))
    })
    return () => sub.remove()
  }, [])

  const source = useMemo(() => (url ? { uri: url } : null), [url])
  const WebView = source ? loadWebView() : null

  return (
    <SafeAreaView style={st.screen} edges={edgesBelowBanner(topTaken)}>
      <StatusBar style="dark" />
      <View style={st.fill} testID="lesson-view">
        {WebView && source ? (
          <View style={st.fill} accessibilityElementsHidden={!ready} importantForAccessibility={ready ? 'auto' : 'no-hide-descendants'}>
            <WebView
              key={run} ref={web} source={source} style={st.web}
              originWhitelist={WHITELIST}
              onShouldStartLoadWithRequest={(r) => isLessonUrl(r.url)}
              // Android cavabı 250 ms gözləyir, sonra keçidə icazə verir: yad səhifə yenə də açılsa dərs bağlanır.
              onNavigationStateChange={(e) => {
                if (e.url && e.url !== 'about:blank' && !isLessonUrl(e.url)) dispatch({ type: 'fail', run, code: 'lesson_load' })
                else nav.current = { ...nav.current, canGoBack: e.canGoBack }
              }}
              onMessage={({ nativeEvent }) => {
                const m = parseLessonMessage(nativeEvent.data, nativeEvent.url)
                if (!m) return
                if (m.type === 'back') { leave(); return }
                if (m.type === 'fullscreen') { nav.current = { ...nav.current, fullscreen: m.on }; landscape(m.on); return }
                if (m.type === 'ready') nav.current = { ...nav.current, dirtyHistory: nativeEvent.canGoBack }
                const e = messageEvent(m, run, Date.now())
                if (e) dispatch(e)
              }}
              onError={() => dispatch({ type: 'fail', run, code: 'network' })}
              onHttpError={() => dispatch({ type: 'fail', run, code: 'lesson_load' })}
              onRenderProcessGone={() => dispatch({ type: 'lost', run, at: Date.now(), code: 'lesson_load' })}
              onContentProcessDidTerminate={() => dispatch({ type: 'lost', run, at: Date.now(), code: 'lesson_load' })}
              // Kitabxananın ingiliscə xəta ekranı görünməsin (bizim örtük onsuz da üstdədir).
              renderError={() => <View style={st.fill} />}
              // İki dəfə: Android-də birincisi bəzən hələ əvvəlki (boş) sənəddə işləyir; skript təkrar qoşulmanı özü atır.
              injectedJavaScriptBeforeContentLoaded={BRIDGE_JS} injectedJavaScript={BRIDGE_JS}
              domStorageEnabled
              mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback allowsFullscreenVideo
              setSupportMultipleWindows={false} javaScriptCanOpenWindowsAutomatically={false}
              allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
              mixedContentMode="never" thirdPartyCookiesEnabled={false} geolocationEnabled={false} mediaCapturePermissionGrantType="deny"
              allowsLinkPreview={false} bounces={false} overScrollMode="never"
            />
          </View>
        ) : null}
        {ready ? null : (
          <View style={st.cover}>
            <View style={st.head}>
              <IconButton testID="lesson-back" icon="back" label={t.common.back} onPress={leave} />
              <View style={st.fill}><H level={1} look={3}>{title}</H></View>
            </View>
            {phase === 'failed' && error ? (
              <>
                <ErrorBox message={errorText(error)} />
                {canRetry(error) ? <Button testID="lesson-retry" label={t.common.retry} onPress={() => dispatch({ type: 'start' })} /> : null}
              </>
            ) : <Loading label={t.lesson.opening} />}
          </View>
        )}
      </View>
    </SafeAreaView>
  )
}

const makeSt = (c: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.night },
  fill: { flex: 1 },
  web: { flex: 1, backgroundColor: c.night },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: c.night, padding: space.lg, gap: space.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
})
