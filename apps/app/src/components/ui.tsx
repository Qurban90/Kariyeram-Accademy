/**
 * Ortaq UI elementləri. Hər interaktiv element: accessibilityRole, label və ≥44px toxunma sahəsi.
 * Vizual qayda (ADR 0013): krem fon, ağımtıl kart, əsas düymə tünd; qızılı yalnız zolaq, irəliləyiş və seçimdir.
 */
import { router } from 'expo-router'
import { useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react'
import {
  AccessibilityInfo, ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native'
import RA, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '../i18n/az'
import { useTourTarget, type TourTarget } from '../lib/tour'
import { StatusBar } from 'expo-status-bar'
import { font, fxOf, motion, radius, space, touch, type, type Palette } from '../theme'
import { ProfileAvatar } from './Avatar'
import { Icon, type IconName } from './Icon'
import { PULSE, enter, springCurve } from './Motion'
import { KeyboardFocusContext, useKeyboardScroll } from './KeyboardScroll'
import { Text } from './Text'
import { usePalette, useSheet } from './Theme'
import { ALL_EDGES, NO_BOTTOM_EDGES, edgesBelowBanner, useTopInsetTaken } from './topInset'

export { Icon, type IconName } from './Icon'
export { Text } from './Text'
export { RoomTheme, usePalette, useSheet } from './Theme'

/* ───────────────────────── Əlçatanlıq (veb semantikası) ───────────────────────── */

const WEB = Platform.OS === 'web'
/** Ekranın əsas nahiyəsi: vebdə `<main>`. Native-də ekran oxuyucusu nahiyə işlətmir, ona görə ötürülmür. */
const MAIN = WEB ? ('main' as const) : undefined

/**
 * Başlıq səviyyəsi: react-native-web `aria-level`-ə görə `h1`/`h2`/`h3` çəkir (səviyyəsiz başlıq həmişə `h1` olur).
 * Ekran başlığı 1, bölmə və pəncərə başlığı 2, kiçik başlıq 3. Native-də (TalkBack) səviyyə yoxdur, atribut ötürülmür.
 */
const headingLevel = (level: 1 | 2 | 3): { 'aria-level'?: number } => (WEB ? { 'aria-level': level } : {})

/** Açıq pəncərələrin konteynerləri (ən üstdəki aktivdir) və `inert`-i bu modulun qoyduğunu göstərən nişan. */
const openSheets: HTMLElement[] = []
const INERT_MARK = 'data-sheet-inert'

/** `body`-nin uşaqlarını yenidən qeyd edir: aktiv pəncərədən başqa hər şey `inert`; yalnız özümüzün qoyduğunu geri götürürük. */
function syncInert() {
  // Səhifədən çıxmış konteyner siyahıda qalıbsa atılır: əks halda "aktiv pəncərə" tapılmaz və bütün tətbiq donardı.
  for (let i = openSheets.length - 1; i >= 0; i--) if (!openSheets[i]?.isConnected) openSheets.splice(i, 1)
  const top = openSheets[openSheets.length - 1]
  for (const el of Array.from(document.body.children)) {
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'NOSCRIPT' || el.tagName === 'LINK') continue
    if (top && el !== top) {
      if (!el.hasAttribute('inert')) { el.setAttribute('inert', ''); el.setAttribute(INERT_MARK, '') }
    } else if (el.hasAttribute(INERT_MARK)) {
      el.removeAttribute('inert'); el.removeAttribute(INERT_MARK)
    }
  }
}

/**
 * Vebdə pəncərə açıq olanda arxa plan `inert` olur: Tab, siçan və ekran oxuyucusu arxadakı ekrana keçmir.
 * Tab dövrü, Esc ilə bağlanma və bağlananda fokusun açan düyməyə qayıtması react-native-web 0.21 `Modal`-ındadır
 * (ModalFocusTrap, ModalContent); bu qarmaq yalnız arxa planı gizlədir. `inert` fokus qayıtmazdan əvvəl götürülür:
 * `visible` false olan kimi təmizlənir, Modal isə fokusu növbəti çəkilişdə (pəncərə DOM-dan çıxanda) qaytarır.
 */
function useInertBackground(visible: boolean, ref: RefObject<ComponentRef<typeof View> | null>) {
  useEffect(() => {
    if (!WEB || !visible || typeof document === 'undefined') return
    let el = ref.current as unknown as HTMLElement | null
    while (el && el.parentElement && el.parentElement !== document.body) el = el.parentElement
    if (!el || el.parentElement !== document.body) return
    const box = el
    openSheets.push(box)
    syncInert()
    return () => {
      const i = openSheets.lastIndexOf(box)
      if (i >= 0) openSheets.splice(i, 1)
      syncInert()
    }
  }, [visible, ref])
}

/* ───────────────────────── Hərəkət ───────────────────────── */

/** Təsdiq nəbzi (Instagram analizi 2, §3; blok `PULSE`, `Motion.tsx`): `beat` dəyişəndə uşaq element bir dəfə yüngül böyüyüb qayıdır. */
export function Pulse({ beat, children, style }: { beat: unknown; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [n, setN] = useState(0)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; if (beat === undefined || beat === null || beat === false) return }
    setN((x) => x + 1)
  }, [beat])
  return (
    <RA.View key={n} style={[style, n > 0 && { animationName: PULSE, animationDuration: motion.base, animationTimingFunction: 'ease-out' }]}>
      {children}
    </RA.View>
  )
}

/* ───────────────────────── Konteynerlər ───────────────────────── */

export function Screen({ children, scroll = true, title, titleLabel, titleHeading = true, back, right, padded = true, glow, tab, avatar, dock, keyboard, band, top, collapse }: {
  children: ReactNode; scroll?: boolean; title?: string; back?: boolean | (() => void); right?: ReactNode; padded?: boolean
  /** Başlığın ekran oxuyucusu üçün mətni (məs. "1 / 3" əvəzinə "Sual 1, cəmi 3"). */
  titleLabel?: string
  /**
   * Başlıq sətri ekranın h1-idirmi (defolt bəli). `false`: sətir adi mətndir (məs. "1 / 5" addım sayğacı),
   * h1-i ekranın öz başlığı verir. Yalnız adi başlıq sətrinə aiddir (`band`/`avatar`/`top` yox).
   */
  titleHeading?: boolean
  /** Yuxarıdan düşən fənər işığı: giriş və məktəb zalı kimi "qarşılama" ekranları üçün. */
  glow?: boolean
  /** Tab ekranı: alt təhlükəsiz sahəni tab paneli tutur. */
  tab?: boolean
  /** Tab ekranı: yuxarı solda profil şəkli və sabit başlıq sətri; yalnız `tab` ilə. */
  avatar?: boolean
  /** Sürüşən məzmunun altında sabit qalan sahə: əsas əməl baş barmağın çatdığı yerdə durur (bax `StepDock`). */
  dock?: ReactNode
  /**
   * Formalı ekran: klaviatura açıldıqda məzmunu yığır və fokuslanmış sahəni altındakı düymə ilə görünən zonaya sürüşdürür.
   * `dock` klaviaturadan yayınan sahənin xaricində qalır, ona görə `keyboard` ekranı `dock`-a güvənməməlidir.
   * `scroll={false}` olduqda və vebdə təsiri yoxdur.
   */
  keyboard?: boolean
  /** Tab ekranının qızılı başlıq zolağı: başlıq sətri zolağın içində, altında bu məzmun (seriya, göstəricilər). */
  band?: ReactNode
  /** Başlıq sətrinin yerinə tam xüsusi qızılı zolaq (test ekranı: bağla, irəliləyiş, taymer). `title`/`back`/`band` nəzərə alınmır. */
  top?: ReactNode
  /**
   * Yığılan başlıq (tab ekranı, `band` ilə): zolağın məzmunu məzmunla birlikdə yuxarı sürüşür, başlıq sətri sabit qalır,
   * böyük başlıq kiçilir və altında incə xətt görünür. Klaviaturalı ekranda işləmir.
   */
  collapse?: boolean
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const insets = useSafeAreaInsets()
  // Oflayn zolağı görünəndə yuxarı təhlükəsiz sahəni o tutur: ekran onu ikinci dəfə əlavə etmir (native SafeAreaView kontekstə baxmır).
  const topTaken = useTopInsetTaken()
  const activeKeyboard =Boolean(keyboard && scroll && Platform.OS !== 'web')
  const { scrollRef, onInputFocus, onScroll, onContentSizeChange } = useKeyboardScroll(activeKeyboard)
  // Yığılan başlıq: sürüşmə məsafəsi UI axınında oxunur (Reanimated), başlıq və xətt ona görə dəyişir.
  // (Scroll handler, ref yox: ref yalnız `collapse` ekranında qoşulur, digər ekranlarda boş ref xəbərdarlıq verirdi.)
  const offset = useSharedValue(0)
  const onCollapseScroll = useAnimatedScrollHandler((e) => { offset.value = e.contentOffset.y })
  const titleAnim = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(offset.value, [0, 72], [1, 0.8], 'clamp') }] }))
  const lineAnim = useAnimatedStyle(() => ({ opacity: interpolate(offset.value, [24, 72], [0, 1], 'clamp') }))
  // Sürüşməyən ekranda (öz FlatList-i olan) məzmun ekran hündürlüyünə bağlanır (flex: 1, minHeight: 0): əks halda
  // siyahı öz uzunluğu qədər böyüyür, aşağısı kəsilir və sürüşmür (Bülleten, Dostlar, Bildirişlər).
  const body = <View style={[padded && s.pad, scroll ? { gap: space.lg, flexGrow: 1 } : { gap: space.lg, flex: 1, minHeight: 0 }]}>{children}</View>
  if (collapse && band !== undefined && top === undefined && scroll && !activeKeyboard) {
    return (
      <SafeAreaView role={MAIN} style={[s.screen, { backgroundColor: colors.band }]} edges={edgesBelowBanner(topTaken, tab ? NO_BOTTOM_EDGES : ALL_EDGES)}>
        <StatusBar style="dark" />
        <View style={[s.band, { paddingBottom: 0, zIndex: 1 }]}>
          <View style={s.tabHeader}>
            {avatar ? <ProfileAvatar /> : null}
            <RA.View style={[{ flex: 1, transformOrigin: 'left center' }, titleAnim]}>
              {title ? <Text accessibilityRole="header" {...headingLevel(1)} numberOfLines={1} style={s.collapseTitle}>{title}</Text> : null}
            </RA.View>
            {right}
          </View>
          <RA.View pointerEvents="none" style={[s.collapseLine, lineAnim]} />
        </View>
        <RA.ScrollView
          onScroll={onCollapseScroll}
          style={{ flex: 1, backgroundColor: colors.night }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
        >
          <View style={[s.band, { paddingTop: band ? space.sm : 0, paddingBottom: band ? space.lg : space.sm }]}>
            {band ? <View style={s.bandBody}>{band}</View> : null}
          </View>
          {body}
        </RA.ScrollView>
        {dock}
      </SafeAreaView>
    )
  }
  return (
    <SafeAreaView role={MAIN} style={[s.screen, (band !== undefined || top !== undefined) && { backgroundColor: colors.band }]} edges={edgesBelowBanner(topTaken, tab || top !== undefined ? NO_BOTTOM_EDGES : ALL_EDGES)}>
      <StatusBar style="dark" />
      {top !== undefined ? (
        <View style={s.topBand}>{top}</View>
      ) : band !== undefined ? (
        <View style={s.band}>
          <View style={s.tabHeader}>
            {avatar ? <ProfileAvatar /> : null}
            {title ? <Text accessibilityRole="header" {...headingLevel(1)} numberOfLines={1} style={[s.tabTitle, { color: colors.onBand }]}>{title}</Text> : <View style={{ flex: 1 }} />}
            {right}
          </View>
          {band ? <View style={s.bandBody}>{band}</View> : null}
        </View>
      ) : avatar && tab ? (
        <View style={s.tabHeader}>
          <ProfileAvatar />
          {title ? <Text accessibilityRole="header" {...headingLevel(1)} numberOfLines={1} style={s.tabTitle}>{title}</Text> : <View style={{ flex: 1 }} />}
          {right}
        </View>
      ) : (title || back) && (
        <View style={s.header}>
          {back ? (
            <Pressable
              accessibilityRole="button" accessibilityLabel={t.common.back} hitSlop={8}
              onPress={() => (typeof back === 'function' ? back() : router.canGoBack() ? router.back() : router.replace('/'))}
              style={({ pressed }) => [s.backBtn, pressed && { backgroundColor: colors.surfaceHi }]}
            >
              <Icon name="back" size={22} />
            </Pressable>
          ) : <View style={{ width: touch }} />}
          {/* Başlıqsız ekranda (yalnız "geri") boş h1 çəkilmir: yer tutucu düzülüşü saxlayır, h1-i ekranın özü verir. */}
          {!title ? <View style={{ flex: 1 }} /> : titleHeading ? (
            <Text style={s.headerTitle} numberOfLines={1} accessibilityRole="header" {...headingLevel(1)} accessibilityLabel={titleLabel}>{title}</Text>
          ) : <Text style={s.headerTitle} numberOfLines={1} accessibilityLabel={titleLabel}>{title}</Text>}
          <View style={{ minWidth: touch, alignItems: 'flex-end' }}>{right}</View>
        </View>
      )}
      {activeKeyboard ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <KeyboardFocusContext.Provider value={onInputFocus}>
            <ScrollView
              ref={scrollRef}
              style={{ flex: 1 }}
              contentContainerStyle={{ flexGrow: 1 }}
              keyboardShouldPersistTaps="handled"
              onScroll={onScroll}
              onContentSizeChange={onContentSizeChange}
              scrollEventThrottle={16}
            >
              {body}
            </ScrollView>
          </KeyboardFocusContext.Provider>
        </KeyboardAvoidingView>
      ) : scroll ? (
        <ScrollView style={{ flex: 1, backgroundColor: colors.night }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">{body}</ScrollView>
      ) : <View style={{ flex: 1, backgroundColor: colors.night }}>{body}</View>}
      {dock}
      {top !== undefined && insets.bottom > 0 ? <View style={{ height: insets.bottom, backgroundColor: dock ? colors.surface : colors.night }} /> : null}
    </SafeAreaView>
  )
}

/** Səhifə bölməsi: serif başlıq, sağda istəyə bağlı əməl, altında məzmun. */
export function Section({ title, right, children, gap = space.md, testID }: { title: string; right?: ReactNode; children?: ReactNode; gap?: number; testID?: string }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return (
    <View style={{ gap }} testID={testID}>
      <View style={s.sectionHead}>
        <H level={2} style={{ flexShrink: 1 }}>{title}</H>
        {right}
      </View>
      {children}
    </View>
  )
}

type CardTone = 'plain' | 'gold' | 'bad' | 'trap'
export function Card({ children, style, onPress, label, testID, tone = 'plain' }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string; testID?: string; tone?: CardTone
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const base = [s.card, tone === 'gold' && s.cardGold, tone === 'bad' && { borderColor: colors.bad }, tone === 'trap' && { borderColor: colors.trap }]
  if (!onPress) return <View style={[base, style]} testID={testID}>{children}</View>
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [base, style, pressed && s.cardPressed]}>
      {children}
    </Pressable>
  )
}

/** Bir neçə sətri bir səthdə birləşdirir (aralarında incə xətt). Kart içində kart əvəzinə işlənir. */
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const items = (Array.isArray(children) ? children : [children]).flat().filter(Boolean)
  return (
    <View style={[s.group, style]}>
      {items.map((c, i) => (
        <View key={i}>
          {i > 0 ? <View style={s.groupLine} /> : null}
          {c}
        </View>
      ))}
    </View>
  )
}

export function ListRow({ icon, title, sub, onPress, right, testID, label }: {
  icon?: IconName; title: string; sub?: string; onPress?: () => void; right?: ReactNode; testID?: string; label?: string
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const inner = (
    <>
      {icon ? <View style={s.rowIcon}><Icon name={icon} size={20} color={colors.onBand} /></View> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.rowTitle}>{title}</Text>
        {sub ? <Text style={s.rowSub}>{sub}</Text> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron" size={18} color={colors.ivoryFaint} /> : null)}
    </>
  )
  if (!onPress) return <View style={s.row} testID={testID}>{inner}</View>
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label ?? title} onPress={onPress}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceHi }]}>
      {inner}
    </Pressable>
  )
}

/** Siyahıda seçilən sətir (məs. mövzu): sağda işarə qutusu, bağlıdırsa qıfıl. */
export function SelectRow({ title, sub, selected, onPress, disabled, locked, testID, label }: {
  title: string; sub?: string; selected?: boolean; onPress: () => void; disabled?: boolean; locked?: boolean; testID?: string
  /** Ekran oxuyucusu üçün mətn: başlıq tək oxunanda aydın deyilsə (məs. "Hamısını seç"). */
  label?: string
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityLabel={label ?? (sub ? `${title}, ${sub}` : title)} aria-checked={!!selected} aria-disabled={!!disabled} disabled={!!disabled}
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [s.row, selected && { backgroundColor: colors.goldWash }, disabled && { opacity: 0.5 }, pressed && !disabled && { backgroundColor: colors.surfaceHi }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.rowTitle}>{title}</Text>
        {sub ? <Text style={s.rowSub}>{sub}</Text> : null}
      </View>
      {locked ? <Icon name="lock" size={18} color={colors.ivoryFaint} /> : (
        <View style={[s.box, selected && s.boxOn]}>
          {selected ? <Icon name="check" size={16} color={colors.onBtn} strokeWidth={2.6} /> : null}
        </View>
      )}
    </Pressable>
  )
}

/** Siyahıda açılıb-bağlanan ayar sətri: özü çəkilmiş keçidlə (bütün sətir toxunulur). */
export function ToggleRow({ title, sub, value, onChange, busy, disabled, testID }: {
  title: string; sub?: string; value: boolean; onChange(v: boolean): void; busy?: boolean; disabled?: boolean; testID?: string
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      aria-checked={value}
      aria-disabled={!!disabled}
      aria-busy={!!busy}
      accessibilityState={{ checked: value, disabled: !!disabled, busy: !!busy }}
      accessibilityLabel={title}
      accessibilityHint={sub}
      disabled={!!disabled}
      onPress={() => { if (!busy && !disabled) onChange(!value) }}
      style={({ pressed }) => [s.row, disabled && { opacity: 0.5 }, pressed && !disabled && !busy && { backgroundColor: colors.surfaceHi }]}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={s.rowTitle}>{title}</Text>
        {sub ? <Text style={s.rowSub}>{sub}</Text> : null}
      </View>
      <View style={[s.toggleTrack, { backgroundColor: value ? colors.btn : colors.lineControl, alignItems: busy ? 'center' : 'flex-start' }]}>
        {busy ? <ActivityIndicator size="small" color={colors.onBtn} /> : (
          <RA.View style={[s.toggleKnob, { transform: [{ translateX: value ? 18 : 0 }], transitionProperty: 'transform', transitionDuration: motion.base, transitionTimingFunction: springCurve }]} />
        )}
      </View>
    </Pressable>
  )
}

export function Divider() {
  const colors = usePalette()
  const s = useSheet(makeS)
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong }} />
}

/** Modal pəncərə: telefonda aşağıdan qalxan vərəq, enli ekranda mərkəzdə dialoq. Fona toxunmaq və ya "Bağla" bağlayır. */
export function Sheet({ visible, onClose, title, children, testID }: { visible: boolean; onClose: () => void; title: string; children: ReactNode; testID?: string }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const { width } = useWindowDimensions()
  const wide = width >= 640
  const scrimRef = useRef<ComponentRef<typeof View>>(null)
  useInertBackground(visible, scrimRef)
  // Heç açılmamış pəncərə qurulmur: Bülletendə hər kartın 4 pəncərəsi var, hər Modal isə vebdə səhifəyə ayrıca element əlavə edir.
  const [used, setUsed] = useState(visible)
  if (visible && !used) setUsed(true)
  if (!visible && !used) return null
  // Hərəkət birdir (ADR 0014, vaxt büdcəsi): Modal-ın öz solması yoxdur, fon və pəncərə eyni anda, `ENTER_MS` ərzində gəlir.
  // Bağlanma dərhaldır: istifadəçi qərarını verib, gözləməməlidir.
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardFocusContext.Provider value={null}>
        <View ref={scrimRef} style={[s.scrim, wide ? { justifyContent: 'center', alignItems: 'center', padding: space.xl } : { justifyContent: 'flex-end' }]}>
          <RA.View entering={enter.fade()} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t.common.close} />
          <RA.View entering={enter.sheet()} testID={testID} style={[s.sheet, wide ? s.sheetWide : s.sheetNarrow]} accessibilityViewIsModal role="dialog" aria-modal aria-label={title}>
            {!wide ? <View style={s.grabber} /> : null}
            <View style={s.sheetHead}>
              <H level={2} style={{ flex: 1 }}>{title}</H>
              <Pressable accessibilityRole="button" accessibilityLabel={t.common.close} onPress={onClose} hitSlop={8}
                style={({ pressed }) => [s.closeBtn, pressed && { backgroundColor: colors.line }]}>
                <Icon name="x" size={18} color={colors.ivoryDim} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md }} style={{ flexShrink: 1 }}>{children}</ScrollView>
          </RA.View>
        </View>
      </KeyboardFocusContext.Provider>
    </Modal>
  )
}

/* ───────────────────────── Mətn ───────────────────────── */

/**
 * Başlıq. `level` semantik səviyyədir (h1/h2/h3); `look` yalnız görünüşdür (defolt `level`): başlıq ardıcıllığı
 * atlamasın deyə səviyyəni qaldıranda görünüş dəyişməsin (məs. üstündə h2 olmayan kiçik başlıq: `level={2} look={3}`).
 */
export function H({ children, level = 1, look, style }: { children: ReactNode; level?: 1 | 2 | 3; look?: 1 | 2 | 3; style?: StyleProp<TextStyle> }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const v = look ?? level
  return <Text accessibilityRole="header" {...headingLevel(level)} style={[v === 1 ? s.h1 : v === 2 ? s.h2 : s.h3, style]}>{children}</Text>
}
export function P({ children, dim, style, small, testID }: { children: ReactNode; dim?: boolean; small?: boolean; style?: StyleProp<TextStyle>; testID?: string }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return <Text testID={testID} style={[s.p, dim && { color: colors.ivoryDim }, small && s.pSmall, style]}>{children}</Text>
}

/* ───────────────────────── Əməllər ───────────────────────── */

type Variant = 'primary' | 'ghost' | 'danger' | 'quiet'
export function Button({ label, a11yLabel, onPress, variant = 'primary', disabled, loading, style, testID, small, icon }: {
  label: string; /** Yazı tək oxunanda aydın deyilsə (məs. "Davam et"); görünən yazı ilə başlamalıdır. */ a11yLabel?: string; onPress: () => void; variant?: Variant; disabled?: boolean; loading?: boolean
  style?: StyleProp<ViewStyle>; testID?: string; small?: boolean; icon?: IconName
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const off = disabled || loading
  const fg = variant === 'primary' || variant === 'danger' ? colors.onBtn : colors.ivory
  return (
    <Pressable
      testID={testID} accessibilityRole="button" accessibilityLabel={a11yLabel ?? label} aria-disabled={!!off} aria-busy={!!loading} disabled={!!off}
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [s.btn, small && s.btnSmall, s[`btn_${variant}`], off && s.btnOff, pressed && !off && s.btnPressed, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : (
        <View style={s.btnInner}>
          {icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
          <Text style={[s.btnTxt, small && { fontSize: font.small }, { color: fg }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  )
}

/**
 * Basıb saxla, təsdiq et: geri dönməyən əməl üçün (sınağı bitir, hesabı sil). Barmaq 1,2 s saxlanır, zolaq dolur;
 * tez buraxılsa zolaq geri boşalır və heç nə olmur. Ekran oxuyucusu açıqdırsa adi toxunuş kifayətdir (saxlamaq olmur).
 */
export function HoldButton({ label, hint, onConfirm, variant = 'primary', disabled, loading, testID, ms = 1200 }: {
  label: string; hint: string; onConfirm: () => void; variant?: 'primary' | 'danger'; disabled?: boolean; loading?: boolean; testID?: string; ms?: number
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  // Doldurma zolağı CSS keçididir: basılı saxlayanda `ms` ərzində 100%-ə, buraxanda tez 0-a qayıdır; təsdiq taymerlədir.
  const [holding, setHolding] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [reader, setReader] = useState(false)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  useEffect(() => {
    let alive = true
    // react-native-web həmişə `true` qaytarır: vebdə saxlamaq tələb olunur.
    if (Platform.OS !== 'web') void AccessibilityInfo.isScreenReaderEnabled().then((v) => { if (alive) setReader(v) }).catch(() => {})
    return () => { alive = false }
  }, [])
  const off = !!(disabled || loading)
  const fg = colors.onBtn
  const start = () => {
    if (off || reader) return
    setHolding(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { timer.current = null; setHolding(false); onConfirm() }, ms)
  }
  const stop = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    setHolding(false)
  }
  return (
    <View style={{ gap: 6 }}>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} aria-disabled={off} disabled={off}
        onPressIn={start} onPressOut={stop} onPress={reader && !off ? onConfirm : undefined}
        style={[s.btn, s[`btn_${variant}`], off && s.btnOff, { overflow: 'hidden' }]}>
        <RA.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
          backgroundColor: `${colors.onBtn}38`, width: holding ? '100%' : '0%',
          transitionProperty: 'width', transitionDuration: holding ? ms : motion.base, transitionTimingFunction: holding ? 'linear' : 'ease-out',
        }]} />
        {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.btnTxt, { color: fg }]}>{label}</Text>}
      </Pressable>
      <Text style={{ color: colors.ivoryFaint, fontSize: font.tiny, textAlign: 'center' }}>{hint}</Text>
    </View>
  )
}

/** Yalnız ikonlu dairəvi düymə; `label` ekran oxuyucusu üçündür. */
export function IconButton({ icon, label, onPress, disabled = false, testID, tone = 'plain' }: {
  icon: IconName; label: string; onPress: () => void; disabled?: boolean; testID?: string; tone?: 'plain' | 'gold'
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      hitSlop={6}
      style={({ pressed }) => [
        s.backBtn,
        tone === 'gold' && { borderColor: colors.goldLine, backgroundColor: colors.goldWash },
        disabled && { opacity: 0.4 },
        pressed && !disabled && { backgroundColor: colors.surfaceHi },
      ]}
    >
      <Icon name={icon} size={20} color={tone === 'gold' ? colors.goldBright : colors.ivory} />
    </Pressable>
  )
}

export function Chip({ label, selected, onPress, disabled, testID, icon }: {
  label: string; selected?: boolean; onPress: () => void; disabled?: boolean; testID?: string; icon?: IconName
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const fg = selected ? colors.onBtn : colors.ivory
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityLabel={label} aria-checked={!!selected} aria-disabled={!!disabled} disabled={!!disabled}
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [s.chip, selected && s.chipOn, disabled && { opacity: 0.4 }, pressed && !disabled && { opacity: 0.85 }]}>
      {icon ? <Icon name={icon} size={16} color={fg} /> : null}
      <Text style={{ color: fg, fontWeight: selected ? '600' : '500', fontSize: font.small + 1, flexShrink: 1 }}>{label}</Text>
    </Pressable>
  )
}

/** İki-üç seçim arasında keçid (məs. Telefon / E-poçt). */
export function Segmented<T extends string>({ value, onChange, options }: {
  value: T; onChange: (v: T) => void
  /** `badge`: seçimin üstündə kiçik nişan (məs. girişdə "Son dəfə"). */
  options: { value: T; label: string; testID?: string; icon?: IconName; badge?: string }[]
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return (
    <View style={s.seg} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable key={o.value} testID={o.testID} accessibilityRole="tab" accessibilityLabel={o.badge ? `${o.label}, ${o.badge}` : o.label} aria-selected={on}
            onPress={() => onChange(o.value)} style={[s.segItem, on && s.segItemOn]}>
            {o.icon ? <Icon name={o.icon} size={16} color={on ? colors.accent : colors.ivoryDim} /> : null}
            <Text style={{ color: on ? colors.onBtn : colors.ivoryDim, fontWeight: on ? '600' : '500', fontSize: font.small + 1 }}>{o.label}</Text>
            {o.badge ? <View style={s.segBadge} testID={o.testID ? `${o.testID}-last` : undefined}><Text style={s.segBadgeTxt}>{o.badge}</Text></View> : null}
          </Pressable>
        )
      })}
    </View>
  )
}

export function Check({ label, value, onChange, testID }: { label: string; value: boolean; onChange: (v: boolean) => void; testID?: string }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityLabel={label} aria-checked={value}
      onPress={() => onChange(!value)} style={s.check}>
      <View style={[s.box, value && s.boxOn]}>
        {value ? <Icon name="check" size={16} color={colors.onBtn} strokeWidth={2.6} /> : null}
      </View>
      <Text style={[s.p, { flex: 1 }]}>{label}</Text>
    </Pressable>
  )
}

/* ───────────────────────── Forma və vəziyyət ───────────────────────── */

export function Field({ label, error, hint, style, onFocus, onBlur, ...rest }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const ref = useRef<ComponentRef<typeof TextInput>>(null)
  const onKeyboardFocus = useContext(KeyboardFocusContext)
  const [focused, setFocused] = useState(false)
  return (
    <View style={{ gap: space.xs + 2 }}>
      <Text style={s.label} nativeID={`lbl-${label}`}>{label}</Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label} aria-labelledby={`lbl-${label}`} placeholderTextColor={colors.ivoryFaint}
        selectionColor={colors.gold} cursorColor={colors.goldBright}
        onFocus={(e) => { setFocused(true); onKeyboardFocus?.(ref); onFocus?.(e) }} onBlur={(e) => { setFocused(false); onBlur?.(e) }}
        style={[s.input, focused && s.inputFocus, error ? { borderColor: colors.bad } : null, style]} {...rest}
      />
      {error ? <Text style={s.err} accessibilityLiveRegion="polite">{error}</Text> : hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  )
}

/** 6 xanalı təsdiq kodu: görünən xanalar, üstündə şəffaf həqiqi giriş (testID orada qalır — SMS avtodoldurma və testlər işləyir). */
export function OtpInput({ value, onChange, onSubmit, label, error, autoFocus, testID }: {
  value: string; onChange: (v: string) => void; onSubmit?: () => void; label: string; error?: boolean; autoFocus?: boolean; testID?: string
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const ref = useRef<ComponentRef<typeof TextInput>>(null)
  const onKeyboardFocus = useContext(KeyboardFocusContext)
  const [focused, setFocused] = useState(false)
  const active = Math.min(value.length, 5)
  return (
    <Pressable accessible={false} onPress={() => ref.current?.focus()} style={s.otpRow}>
      <TextInput
        ref={ref} testID={testID} value={value} accessibilityLabel={label}
        onChangeText={(v) => onChange(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6}
        onSubmitEditing={onSubmit} autoFocus={autoFocus} caretHidden
        onFocus={() => { setFocused(true); onKeyboardFocus?.(ref) }} onBlur={() => setFocused(false)}
        style={s.otpHidden}
      />
      {Array.from({ length: 6 }, (_, i) => (
        <View key={i} style={[s.otpCell, focused && i === active && s.otpCellOn, error && { borderColor: colors.bad }]}>
          <Text style={s.otpDigit}>{value[i] ?? ''}</Text>
        </View>
      ))}
    </Pressable>
  )
}

export function ErrorBox({ message, onRetry }: { message: string | null | undefined; onRetry?: () => void }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  if (!message) return null
  return (
    <View style={s.errBox} accessibilityRole="alert">
      <Icon name="alert" size={18} color={colors.bad} />
      <Text style={{ color: colors.ivory, fontSize: font.small, lineHeight: 20, flex: 1 }}>{message}</Text>
      {onRetry && <Button small variant="ghost" label={t.common.retry} onPress={onRetry} />}
    </View>
  )
}

/**
 * Yüklənmə (kətan H): fırlanan dairə yerinə ekranın formasına bənzəyən boz bloklar. 300 ms-dən tez gələn məlumat üçün
 * heç nə göstərilmir (yanıb-sönmə olmasın). Mətn ekran oxuyucusu üçündür və uzun əməllərdə (PDF hazırlanır) görünür.
 */
export function Loading({ label = t.common.loading }: { label?: string }) {
  const colors = usePalette()
  const [shown, setShown] = useState(false)
  useEffect(() => { const id = setTimeout(() => setShown(true), 300); return () => clearTimeout(id) }, [])
  const block = (w: number | `${number}%`, h: number, r = 10) => <View style={{ width: w, height: h, borderRadius: r, backgroundColor: colors.surfaceHi }} />
  return (
    <View style={{ flex: 1, gap: space.lg, paddingVertical: space.md }} accessibilityLiveRegion="polite" accessibilityLabel={label} testID="loading">
      {shown ? (
        <>
          <View style={{ gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line }}>
            {block('60%', 16)}{block('100%', 8, 9)}{block('80%', 12)}{block('70%', 12)}
          </View>
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
              {block(40, 40, 20)}
              <View style={{ flex: 1, gap: 6 }}>{block('70%', 14)}{block('40%', 11)}</View>
            </View>
          ))}
          {label !== t.common.loading ? <P dim small style={{ textAlign: 'center' }}>{label}</P> : null}
        </>
      ) : null}
    </View>
  )
}

/* ───────────────────────── Vidjetlər ───────────────────────── */

type Tone = 'neutral' | 'gold' | 'ok' | 'bad' | 'trap' | 'live' | 'warn'
/** Çərçivə və fon tonları palitradan çıxır: `59` = 35%, `14` = 8% qatılıq (#RRGGBBAA). */
const toneOf = (colors: Palette): Record<Tone, { fg: string; bg: string; line: string }> => ({
  neutral: { fg: colors.ivoryDim, bg: 'transparent', line: colors.lineStrong },
  gold: { fg: colors.goldBright, bg: colors.goldWash, line: colors.goldLine },
  ok: { fg: colors.ok, bg: colors.okWash, line: `${colors.ok}59` },
  bad: { fg: colors.bad, bg: colors.badWash, line: `${colors.bad}59` },
  warn: { fg: colors.warn, bg: `${colors.warn}14`, line: `${colors.warn}59` },
  trap: { fg: colors.trap, bg: `${colors.trap}14`, line: `${colors.trap}59` },
  live: { fg: colors.onBtn, bg: colors.badSolid, line: colors.live },
})

export function Badge({ label, tone = 'neutral', icon, dot, testID }: { label: string; tone?: Tone; icon?: IconName; dot?: boolean; testID?: string }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const c = toneOf(colors)[tone]
  return (
    <View testID={testID} style={[s.badge, { backgroundColor: c.bg, borderColor: c.line }]}>
      {dot ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.fg }} /> : null}
      {icon ? <Icon name={icon} size={13} color={c.fg} strokeWidth={2} /> : null}
      <Text style={{ color: c.fg, fontSize: font.tiny, fontWeight: '600', letterSpacing: 0.2 }}>{label}</Text>
    </View>
  )
}

/** Böyük rəqəm və altında izahı (nəticə, seriya, xal). */
export function Stat({ value, label, color, align = 'center' }: { value: string | number; label: string; color?: string; align?: 'center' | 'left' }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return (
    <View style={{ alignItems: align === 'center' ? 'center' : 'flex-start', minWidth: 72, gap: 2 }}>
      <Text style={{ color: color ?? colors.ivory, fontFamily: type.display, fontSize: font.title, lineHeight: 34, fontVariant: ['tabular-nums'] }}>{value}</Text>
      <Text style={{ color: colors.ivoryDim, fontSize: font.tiny, fontWeight: '500', letterSpacing: 0.3 }}>{label}</Text>
    </View>
  )
}

export function Bar({ value, color }: { value: number; color?: string }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const v = Math.max(0, Math.min(100, value))
  return (
    <View style={s.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v) }}>
      <View style={{ width: `${v}%`, height: '100%', backgroundColor: color ?? colors.gold, borderRadius: radius.pill }} />
    </View>
  )
}

/**
 * Ekranın tək əsas əməli: məzmunun altında, tab panelinin üstündə sabit durur. Qızılı düymə yalnız buradadır.
 * Telefonu bir əllə tutan tələbənin baş barmağı bura çatır; yuxarıdakı məzmun yalnız oxunur.
 */
export function StepDock({ title, sub, action, onPress, loading, testID, tourId }: {
  title: string; sub?: string; action: string; onPress: () => void; loading?: boolean; testID?: string
  /** Bələdçi turu üçün hədəf identifikatoru; xarici konteyneri qeydiyyata alır. */
  tourId?: TourTarget
}) {
  const tourRef = useTourTarget(tourId ?? null)
  const s = useSheet(makeS)
  return (
    <View ref={tourRef} style={s.dock}>
      <View style={s.dockIn}>
        <View style={{ gap: 2 }}>
          <Text style={s.dockTitle} numberOfLines={2} accessibilityRole="header" {...headingLevel(2)}>{title}</Text>
          {sub ? <Text style={s.rowSub} numberOfLines={2}>{sub}</Text> : null}
        </View>
        <Button testID={testID} label={action} onPress={onPress} loading={loading} style={s.dockBtn} />
      </View>
    </View>
  )
}

/** Sürüşən məzmunun altında sabit düymə sahəsi (məs. testdə "Cavabla"): əməl həmişə baş barmağın altındadır. */
export function Dock({ children }: { children: ReactNode }) {
  const s = useSheet(makeS)
  return <View style={[s.dock, s.dockPlain]}><View style={s.dockIn}>{children}</View></View>
}

/** Boş vəziyyət: nə olduğunu deyir və bir əməl təklif edir (boş ekran çıxılmaz yer olmamalıdır). */
export function Empty({ icon, title, sub, action, onAction, testID, headingLevel: level = 3 }: {
  icon: IconName; title: string; sub?: string; action?: string; onAction?: () => void; testID?: string
  /** Başlıq səviyyəsi: üstündə h2 olmayan ekranda 2 ver ki, başlıq ardıcıllığı h1 → h3 atlamasın. */
  headingLevel?: 2 | 3
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return (
    <View style={s.empty} testID={testID}>
      <View style={s.rowIcon}><Icon name={icon} size={20} color={colors.onBand} /></View>
      <View style={{ gap: 4 }}>
        <H level={level} look={3}>{title}</H>
        {sub ? <P dim small>{sub}</P> : null}
      </View>
      {action && onAction ? <Button small variant="ghost" label={action} onPress={onAction} testID={testID ? `${testID}-action` : undefined} style={{ alignSelf: 'flex-start' }} /> : null}
    </View>
  )
}

const makeS = (colors: Palette) => {
  const f = fxOf(colors)
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.night },
  band: { backgroundColor: colors.band, paddingBottom: space.lg },
  topBand: { backgroundColor: colors.band, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, gap: space.sm },
  collapseLine: { position: 'absolute', left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong },
  bandBody: { paddingHorizontal: space.lg, gap: space.md, maxWidth: 760, width: '100%', alignSelf: 'center' },
  pad: { padding: space.lg, paddingBottom: space.xxl, maxWidth: 760, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, minHeight: 60, gap: space.sm },
  backBtn: { width: touch, height: touch, borderRadius: touch / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  headerTitle: { flex: 1, color: colors.ivory, fontFamily: type.display, fontSize: 18, textAlign: 'center' },
  tabHeader: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.sm, minHeight: 60, maxWidth: 760, width: '100%', alignSelf: 'center' },
  // `flex` yoxdur: sütun qabında telefonda (Yoga) hündürlük 0 olur və başlıq yuxarı sürüşürdü.
  collapseTitle: { color: colors.onBand, fontFamily: type.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  tabTitle: { flex: 1, color: colors.ivory, fontFamily: type.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, flexWrap: 'wrap' },

  card: { backgroundColor: colors.surface, boxShadow: f.cardShadow, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: colors.line, gap: space.sm },
  cardGold: { borderColor: colors.goldLine, backgroundColor: colors.soft },
  cardPressed: { backgroundColor: colors.surfaceHi, transform: [{ scale: 0.992 }] },
  group: { backgroundColor: colors.surface, boxShadow: f.cardShadow, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  groupLine: { height: 1, backgroundColor: colors.line, marginLeft: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md + 2, minHeight: touch + 16 },
  rowIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.band },
  rowTitle: { color: colors.ivory, fontSize: font.body, fontWeight: '600' },
  rowSub: { color: colors.ivoryDim, fontSize: font.small, lineHeight: 19 },
  toggleTrack: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: 'center', flexShrink: 0 },
  toggleKnob: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.surfaceTop },

  scrim: { flex: 1 },
  sheet: { backgroundColor: colors.surfaceTop, borderColor: colors.lineStrong, borderWidth: 1, padding: space.xl, gap: space.lg, maxHeight: '88%', boxShadow: f.lift },
  sheetNarrow: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderBottomWidth: 0, paddingTop: space.md, paddingBottom: space.xxl },
  sheetWide: { borderRadius: radius.xl, width: '100%', maxWidth: 460 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong },
  closeBtn: { width: touch, height: touch, borderRadius: touch / 2, alignItems: 'center', justifyContent: 'center' },

  h1: { color: colors.ivory, fontFamily: type.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.5 },
  h2: { color: colors.ivory, fontFamily: type.display, fontSize: 19, lineHeight: 25, letterSpacing: -0.2 },
  h3: { color: colors.ivory, fontSize: font.h3, lineHeight: 23, fontWeight: '600' },
  p: { color: colors.ivory, fontSize: font.body, lineHeight: 24 },
  pSmall: { fontSize: font.small, lineHeight: 20 },

  btn: { minHeight: touch + 8, paddingHorizontal: space.xl, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { minHeight: touch, paddingHorizontal: space.lg, borderRadius: radius.md },
  btnInner: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  btn_primary: { backgroundColor: colors.btn },
  btn_ghost: { borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  btn_danger: { backgroundColor: colors.badSolid },
  btn_quiet: { backgroundColor: colors.surfaceHi },
  btnOff: { opacity: 0.42, boxShadow: 'none' },
  btnPressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  btnTxt: { fontSize: font.body, fontWeight: '700', letterSpacing: 0.1 },

  chip: { flexDirection: 'row', gap: space.sm, minHeight: touch, minWidth: touch, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.btn, borderColor: colors.btn },
  seg: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: radius.pill, backgroundColor: colors.nightDeep, borderWidth: 1, borderColor: colors.line },
  segItem: { flex: 1, flexDirection: 'row', gap: space.sm, minHeight: touch, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  segItemOn: { backgroundColor: colors.btn, borderColor: colors.btn },
  segBadge: { position: 'absolute', top: -9, right: 8, paddingHorizontal: 7, paddingVertical: 1, borderRadius: radius.pill, backgroundColor: colors.gold },
  segBadgeTxt: { color: colors.onGold, fontSize: 10, fontWeight: '700' },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touch, paddingVertical: space.xs + 2 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: colors.ivoryFaint, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.btn, borderColor: colors.btn },

  label: { color: colors.ivoryDim, fontSize: font.small, fontWeight: '500' },
  input: { minHeight: touch + 8, borderWidth: 1, borderColor: colors.lineControl, backgroundColor: colors.nightDeep, color: colors.ivory, borderRadius: radius.sm + 2, paddingHorizontal: space.lg, fontSize: 17, fontFamily: type.body, outlineWidth: 0 },
  inputFocus: { borderColor: colors.goldBright, boxShadow: f.focusRing },
  err: { color: colors.bad, fontSize: font.small },
  hint: { color: colors.ivoryFaint, fontSize: font.tiny },
  errBox: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.badWash, borderColor: `${colors.bad}59`, borderWidth: 1, borderRadius: radius.md, padding: space.md },

  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderWidth: 1, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 },
  bar: { height: 6, borderRadius: radius.pill, backgroundColor: colors.line, overflow: 'hidden' },

  dock: { backgroundColor: colors.night, borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md },
  dockPlain: { backgroundColor: colors.surface, borderTopColor: colors.line },
  dockIn: { gap: space.md, maxWidth: 760 - space.lg * 2, width: '100%', alignSelf: 'center' },
  dockTitle: { color: colors.ivory, fontFamily: type.display, fontSize: 17, lineHeight: 23, letterSpacing: -0.2 },
  dockBtn: { minHeight: 54 },
  empty: { gap: space.md, padding: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed' },

  otpRow: { flexDirection: 'row', gap: space.sm },
  otpHidden: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0, fontSize: 17 },
  otpCell: { flex: 1, height: 60, borderWidth: 1, borderColor: colors.lineControl, backgroundColor: colors.nightDeep, borderRadius: radius.sm + 2, alignItems: 'center', justifyContent: 'center' },
  otpCellOn: { borderColor: colors.goldBright, boxShadow: f.focusRing },
  otpDigit: { color: colors.ivory, fontSize: 24, fontFamily: type.semibold, fontVariant: ['tabular-nums'] },
})
}
