/**
 * Alt naviqasiya (beş tab, ADR 0013): hər tabda ikon və bir sözlük etiket. Hündürlük 66 + təhlükəsiz sahə,
 * hər hədəf ən azı 48×48. Seçilmiş tab rənglə yanaşı fon lövhəsi və qalın yazı ilə fərqlənir.
 * Aktiv tab dəyişdikdə fon lövhəsi yaylı şəkildə sürüşür, seçilmiş ikon isə qısa böyüyüb qayıdır.
 */
import { useEffect, useRef, useState } from 'react'
import type { BottomTabBarProps } from 'expo-router/js-tabs'
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '../i18n/az'
import { useProgress } from '../lib/queries'
import { useSocialSummary } from '../lib/social'
import { useTourTarget } from '../lib/tour'
import { font, radius, space, type Palette } from '../theme'
import { Icon, type IconName } from './Icon'
import { Text } from './Text'
import { usePalette, useSheet } from './Theme'

const PILL_W = 60
const PILL_H = 30
const PILL_TOP = 8

/** ADR 0013: Əsas, Fənlər, Sınaq, Təkrar, Profil. Bülleten və Paket marşrutları qalır, amma tab deyil (Profildən açılır). */
const TABS: Record<string, { icon: IconName; label: string }> = {
  index: { icon: 'home', label: t.tabs.home },
  subjects: { icon: 'grid', label: t.tabs.subjects },
  exam: { icon: 'timer', label: t.tabs.exam },
  review: { icon: 'repeat', label: t.tabs.review },
  me: { icon: 'user', label: t.tabs.me },
}

/** Sürüşən lövhənin seçilmiş tab üzərindəki üfüqi koordinatı. */
const pillPos = (innerW: number, count: number, idx: number): number => {
  const itemW = (innerW - space.sm * 2) / count
  return idx * itemW + (itemW - PILL_W) / 2
}

export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const insets = useSafeAreaInsets()
  const progress = useProgress()
  const summary = useSocialSummary()
  const subjectsRef = useTourTarget('subjects')
  const feedRef = useTourTarget('feed')
  const due = (progress.data ?? []).reduce((a, r) => a + (r.open ? r.due : 0), 0)
  const unread = summary.data?.unread ?? 0

  // Yalnız görünən tablar sayılır ki, gizli marşrutlar indeksi sürüşdürməsin.
  const visible = state.routes.flatMap((route, routeIndex) => {
    const tab = TABS[route.name]
    return tab ? [{ route, routeIndex, tab }] : []
  })
  const activeIdx = visible.findIndex((item) => item.routeIndex === state.index)
  const activeName = activeIdx >= 0 ? visible[activeIdx]?.route.name : undefined
  const visibleCount = visible.length

  const [innerWidth, setInnerWidth] = useState(0)
  const [pillX] = useState(() => new Animated.Value(0))
  const [scales] = useState<Record<string, Animated.Value>>(() =>
    Object.fromEntries(Object.keys(TABS).map((k): [string, Animated.Value] => [k, new Animated.Value(1)])),
  )
  const reduceMotionRef = useRef(false)
  const prevIdxRef = useRef(activeIdx)
  const prevNameRef = useRef(activeName)

  // Hərəkəti azaltma ayarını açılışda bir dəfə oxu.
  useEffect(() => {
    let alive = true
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => { if (alive) reduceMotionRef.current = enabled })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  // Seçim dəyişəndə fon lövhəsini sürüşdür və aktiv ikonu qısa böyüt.
  useEffect(() => {
    const prevIdx = prevIdxRef.current
    const prevName = prevNameRef.current
    prevIdxRef.current = activeIdx
    prevNameRef.current = activeName

    if (innerWidth > 0 && activeIdx >= 0 && visibleCount > 0) {
      const toValue = pillPos(innerWidth, visibleCount, activeIdx)
      if (reduceMotionRef.current || prevIdx < 0 || prevIdx === activeIdx) {
        pillX.setValue(toValue)
      } else {
        Animated.spring(pillX, { toValue, speed: 20, bounciness: 6, useNativeDriver: true }).start()
      }
    }

    if (prevName === activeName) return
    const prevScale = prevName ? scales[prevName] : undefined
    if (prevScale) {
      prevScale.stopAnimation()
      prevScale.setValue(1)
    }
    const nextScale = activeName ? scales[activeName] : undefined
    if (nextScale) {
      nextScale.stopAnimation()
      nextScale.setValue(1)
      if (!reduceMotionRef.current) {
        Animated.sequence([
          Animated.timing(nextScale, { toValue: 1.15, duration: 90, useNativeDriver: true }),
          Animated.timing(nextScale, { toValue: 1, duration: 140, useNativeDriver: true }),
        ]).start()
      }
    }
  }, [activeIdx, activeName, innerWidth, pillX, scales, visibleCount])

  const onInnerLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width
    if (w <= 0 || w === innerWidth) return
    if (activeIdx >= 0 && visibleCount > 0) {
      pillX.setValue(pillPos(w, visibleCount, activeIdx))
    }
    setInnerWidth(w)
  }

  return (
    <View style={[s.bar, { paddingBottom: insets.bottom }]}>
      <View style={s.inner} accessibilityRole="tablist" onLayout={onInnerLayout}>
        {innerWidth > 0 && activeIdx >= 0 ? (
          <Animated.View pointerEvents="none" style={[s.pillSlide, { transform: [{ translateX: pillX }] }]} />
        ) : null}
        {visible.map(({ route, routeIndex, tab }) => {
          const on = state.index === routeIndex
          const count = route.name === 'review' && due > 0 ? due : route.name === 'me' && unread > 0 ? unread : 0
          const a11yLabel = route.name === 'me'
            ? (count ? t.tabs.meA11y(count) : t.tabs.me)
            : (count ? `${tab.label}, ${t.review.queueRow(count)}` : tab.label)
          const onPress = () => {
            const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
            if (!on && !e.defaultPrevented) navigateToTab(route.key)
          }
          const scale = scales[route.name]
          return (
            <Pressable key={route.key} ref={route.name === 'subjects' ? subjectsRef : route.name === 'me' ? feedRef : undefined} testID={`tab-${route.name}`} accessibilityRole="tab" aria-selected={on}
              accessibilityLabel={a11yLabel}
              onPress={onPress} style={s.item}>
              <View style={s.pill}>
                <Animated.View style={scale ? { transform: [{ scale }] } : undefined}>
                  <Icon name={tab.icon} size={22} color={on ? colors.goldBright : colors.ivoryFaint} strokeWidth={on ? 2.1 : 1.75} />
                </Animated.View>
                {count ? <View style={s.count}><Text style={s.countTxt}>{count > 99 ? '99+' : count}</Text></View> : null}
              </View>
              <Text style={[s.label, on && s.labelOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{tab.label}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

const makeS = (colors: Palette) => StyleSheet.create({
  bar: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
  inner: { flexDirection: 'row', height: 66, maxWidth: 760, width: '100%', alignSelf: 'center', paddingHorizontal: space.sm },
  item: { flex: 1, minWidth: 48, alignItems: 'center', justifyContent: 'center', gap: 4 },
  pill: { width: PILL_W, height: PILL_H, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  pillSlide: { position: 'absolute', top: PILL_TOP, left: space.sm, width: PILL_W, height: PILL_H, borderRadius: radius.pill, backgroundColor: colors.goldWash },
  label: { color: colors.ivoryFaint, fontSize: font.tiny, fontWeight: '500' },
  labelOn: { color: colors.goldBright, fontWeight: '700' },
  count: { position: 'absolute', top: -4, right: 6, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bad },
  countTxt: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
})
