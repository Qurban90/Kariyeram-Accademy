/**
 * "İnternet yoxdur" zolağı (D-303). Kök layout-da bir dəfə, bütün ekranların ÜSTÜNDƏ (üzərində yox) durur: göründükdə
 * ekranı aşağı itələyir, ona görə başlıq düymələrini və altdakı əsas əməli örtmür. Zolaq yuxarı təhlükəsiz sahəni
 * (status paneli) özü götürür və `TopInsetTakenContext` ilə bildirir; ekranlar (`Screen`, canlı dərs) o zaman
 * `SafeAreaView`-un `top` kənarını atır. Kontekstin boşluq dəyərləri dəyişdirilmir: native `SafeAreaView` onları
 * oxumur (kök provayderdən götürür), modal pəncərələr (`Sheet`, `CoachMark`) isə real yuxarı boşluğa ehtiyac duyur.
 *
 * Göstərmə qaydası `online.ts`-dədir: iki ardıcıl şəbəkə xətası (və ya brauzerin `offline` hadisəsi) → görünür;
 * istənilən HTTP cavabı → dərhal gizlənir. Burada həm də platforma qoşulur: yoxlama sorğusu (eyni Supabase hostu,
 * `app_config`, Edge funksiyası deyil), telefonda AppState, vebdə brauzer hadisələri. Yeni native paket yoxdur.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, AppState, Platform, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { config } from '../config'
import { t } from '../i18n/az'
import { NET, connectivity, probeFailure, useNet, type ProbeResult } from '../lib/online'
import { font, radius, space, touch, type Palette } from '../theme'
import { Icon } from './Icon'
import { Text } from './Text'
import { usePalette, useSheet } from './Theme'
import { TopInsetTakenContext } from './topInset'

/**
 * Yüngül yoxlama: `app_config`-in bir sütunu (anon oxuma). İstənilən HTTP cavabı = internet var. `outer`: planlayıcı
 * yoxlamanı köhnəlmiş sayıb ləğv edir. Vaxt aşımı öz siqnalımızdan tanınır (telefonda xətanın adı `AbortError` deyil).
 */
async function probe(outer?: AbortSignal): Promise<ProbeResult> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), NET.probeTimeoutMs)
  const onOuter = () => ctrl.abort()
  try {
    if (outer?.aborted) ctrl.abort()
    else outer?.addEventListener?.('abort', onOuter)
  } catch { /* köhnə mühit: xarici ləğvsiz də işləyir */ }
  try {
    await fetch(`${config.supabaseUrl}/rest/v1/app_config?select=min_version&limit=1`, {
      headers: { apikey: config.supabaseAnonKey },
      signal: ctrl.signal,
    })
    return 'ok'
  } catch (e) {
    return probeFailure(e, ctrl.signal)
  } finally {
    clearTimeout(timer)
    try { outer?.removeEventListener?.('abort', onOuter) } catch { /* yoxdur */ }
  }
}

const WEB = Platform.OS === 'web'

/**
 * Status bölgəsi (yalnız mətn, düymə içində deyil): vebdə `role="status"` + `aria-live`, telefonda Android-in canlı
 * bölgəsi (iOS-da elan əl ilədir). Vebdə native atributlar DOM-a düşməsin (bax Icon.tsx). `aria-atomic` verilmir:
 * react-native-web 0.21.4 onu DOM-a ötürmür (createDOMProps xətası), `role="status"` isə ARIA-da onsuz da atomikdir.
 *
 * Telefonda `collapsable: false` məcburidir: Fabric (RN 0.88 `ViewShadowNode.cpp`) `accessibilityLiveRegion`-u
 * "native görünüş yaradan" xassə saymır; zolaq görünəndə adi `flex` stilli bu View yastılaşdırılıb silinərdi və
 * TalkBack "İnternet yoxdur"u elan etməzdi. Üst View-lar da (`KEEP`) yastılaşdırılmır ki, canlı bölgə yerini dəyişməsin.
 */
const STATUS = WEB
  ? { role: 'status' as const, 'aria-live': 'polite' as const }
  : { accessibilityLiveRegion: 'polite' as const, collapsable: false }
const KEEP = WEB ? {} : { collapsable: false }

/** Bərpa mətni vebdə ekran oxuyucusu üçün bu qədər qalır (görünmür). */
const RESTORED_MS = 4_000

type WebWindow = { addEventListener?: (k: string, f: () => void) => void; removeEventListener?: (k: string, f: () => void) => void }
type WebDocument = WebWindow & { visibilityState?: string }

/** Platformanı `connectivity`-yə bir dəfə qoşur. */
function useConnectivityRuntime() {
  useEffect(() => {
    const offs: (() => void)[] = [connectivity.attach({ probe })]
    if (WEB) {
      const w = globalThis as unknown as WebWindow
      const nav = (globalThis as { navigator?: { onLine?: boolean } }).navigator
      if (nav?.onLine === false) connectivity.browserOffline()
      const onOffline = () => connectivity.browserOffline()
      // Brauzer şəbəkəni qaytardı: köhnə (ilişmiş ola bilən) avtomatik yoxlamanı əvəz edən yoxlama, düymə "Yoxlanılır…" olmur.
      const onOnline = () => { void connectivity.probeNow('forced') }
      w.addEventListener?.('offline', onOffline)
      w.addEventListener?.('online', onOnline)
      offs.push(() => { w.removeEventListener?.('offline', onOffline); w.removeEventListener?.('online', onOnline) })
      // Gizli tab arxa plan sayılır (telefondakı AppState kimi): yoxlama dayanır, canlı siyahı sorğusu da.
      const doc = (globalThis as { document?: WebDocument }).document
      if (doc) {
        const onVisibility = () => connectivity.setForeground(doc.visibilityState !== 'hidden')
        onVisibility()
        doc.addEventListener?.('visibilitychange', onVisibility)
        offs.push(() => {
          doc.removeEventListener?.('visibilitychange', onVisibility)
          connectivity.setForeground(true)
        })
      }
    } else {
      connectivity.setForeground(AppState.currentState !== 'background')
      const sub = AppState.addEventListener('change', (s) => connectivity.setForeground(s === 'active'))
      // Ayrılanda (məs. xəta ekranına keçid) "arxa plan" vəziyyəti ilişib qalmasın: vebdəki kimi ön plana qaytarılır.
      offs.push(() => { sub.remove(); connectivity.setForeground(true) })
    }
    return () => offs.forEach((f) => f())
  }, [])
}

export function OfflineBanner({ children }: { children: ReactNode }) {
  useConnectivityRuntime()
  const net = useNet()
  const colors = usePalette()
  const s = useSheet(makeS)
  const insets = useSafeAreaInsets()
  const show = net.state === 'offline'

  // `probing` yalnız istifadəçinin öz yoxlamasıdır: avtomatik yoxlamalar düyməni dəyişmir (fokus və elan itmir).
  const busy = net.probing

  // Ekran oxuyucusu: Android və vebdə status bölgəsi (aşağıda) özü oxuyur; iOS-da canlı bölgə yoxdur, elan əl ilədir.
  // Bərpa: telefonda əl ilə elan; vebdə bərpa mətni status bölgəsinə qısa müddətə (görünməz) yazılır.
  const shown = useRef(false)
  const [restored, setRestored] = useState(false)
  useEffect(() => {
    const wasShown = shown.current
    shown.current = show
    if (show) { setRestored(false); if (!wasShown && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(t.system.offlineBanner); return }
    if (!wasShown) return
    if (!WEB) { AccessibilityInfo.announceForAccessibility(t.system.onlineAgain); return }
    setRestored(true)
    const id = setTimeout(() => setRestored(false), RESTORED_MS)
    return () => clearTimeout(id)
  }, [show])

  // Ağac quruluşu zolaq görünəndə də, gizlənəndə də eynidir: uşaqlar (Gate, Stack) yenidən montaj olunmur.
  return (
    <View style={s.fill}>
      <View {...KEEP} style={show ? [s.wrap, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }] : null}>
        <View {...KEEP} testID={show ? 'offline-banner' : undefined} style={show ? s.row : null}>
          {show ? <Icon name="alert" size={18} color={colors.bad} /> : null}
          {/* Status bölgəsi həmişə yerindədir (boş da olsa): mətn gələndə ekran oxuyucusu nəzakətlə elan edir. Düymə içində deyil.
              Gizli vəziyyətdə "sr-only" stili yalnız vebdədir (bərpa mətni orada); telefonda boş View hündürlük tutmur. */}
          <View {...STATUS} style={show ? s.status : WEB ? s.srOnly : null}>
            {show
              ? <Text style={s.label} numberOfLines={1}>{t.system.offlineBanner}</Text>
              : restored ? <Text style={s.label}>{t.system.onlineAgain}</Text> : null}
          </View>
          {show ? (
            <Pressable
              testID="offline-retry"
              accessibilityRole="button"
              // Ad görünən mətnlə eynidir ("Yoxlanılır…" zamanı da).
              accessibilityLabel={busy ? t.system.offlineChecking : t.system.checkAgain}
              // Vebdə "deaktiv" işarəsi qoyulmur, yalnız `aria-busy` (+ ad "Yoxlanılır…", basış heç nə etmir): react-native-web
              // 0.21.4 bu düyməni əsl `<button>` çəkir və deaktivlik (`disabled`, `aria-disabled` və ya `accessibilityDisabled`
              // → createDOMProps `disabled` atributu) brauzerdə klaviatura fokusunu atır. `aria-disabled`-i Pressable onsuz da əzir.
              {...(WEB
                ? { 'aria-busy': busy }
                : { accessibilityHint: t.system.offlineRetryHint, accessibilityState: { busy, disabled: busy }, disabled: busy })}
              onPress={() => { if (!busy) void connectivity.probeNow('manual') }}
              style={({ pressed }) => [s.retry, pressed && !busy && { backgroundColor: colors.surfaceHi }]}
            >
              <Text style={s.retryText}>{busy ? t.system.offlineChecking : t.system.checkAgain}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <TopInsetTakenContext.Provider value={show}>
        <View style={s.fill}>{children}</View>
      </TopInsetTakenContext.Provider>
    </View>
  )
}

const makeS = (c: Palette) => ({
  fill: { flex: 1 },
  wrap: { backgroundColor: c.soft, borderBottomWidth: 1, borderBottomColor: c.lineStrong },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.sm, minHeight: touch + space.xs, paddingLeft: space.lg, paddingRight: space.sm },
  status: { flex: 1, minWidth: 0 },
  // Gizli status bölgəsi: yer tutmur, amma ekran oxuyucusu üçün DOM-da qalır (vebdəki "sr-only" üsulu).
  srOnly: { position: 'absolute' as const, width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden' as const, borderWidth: 0 },
  // Mətn: əsas mürəkkəb (ivory) açıq qızılı səthdə (soft); ikon: `bad` (≥ 3:1).
  label: { color: c.ivory, fontSize: font.small, fontWeight: '600' as const },
  retry: {
    minHeight: touch, minWidth: touch, paddingHorizontal: space.md, borderRadius: radius.pill,
    borderWidth: 1, borderColor: c.lineControl, alignItems: 'center' as const, justifyContent: 'center' as const,
  },
  retryText: { color: c.ivory, fontSize: font.small, fontWeight: '600' as const },
})
