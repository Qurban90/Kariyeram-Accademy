/**
 * Alt naviqasiya (beş tab, ADR 0013): hər tabda ikon və bir sözlük etiket. Hündürlük 66 + təhlükəsiz sahə,
 * hər hədəf ən azı 48×48. Seçilmiş tab rənglə yanaşı fon lövhəsi və qalın yazı ilə fərqlənir.
 */
import type { BottomTabBarProps } from 'expo-router/js-tabs'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '../i18n/az'
import { useProgress } from '../lib/queries'
import { useSocialSummary } from '../lib/social'
import { useTourTarget } from '../lib/tour'
import { font, radius, space, type Palette } from '../theme'
import { Icon, type IconName } from './Icon'
import { Text } from './Text'
import { usePalette, useSheet } from './Theme'

/** ADR 0013: Əsas, Fənlər, Sınaq, Təkrar, Profil. Bülleten və Paket marşrutları qalır, amma tab deyil (Profildən açılır). */
const TABS: Record<string, { icon: IconName; label: string }> = {
  index: { icon: 'home', label: t.tabs.home },
  subjects: { icon: 'grid', label: t.tabs.subjects },
  exam: { icon: 'timer', label: t.tabs.exam },
  review: { icon: 'repeat', label: t.tabs.review },
  me: { icon: 'user', label: t.tabs.me },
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

  return (
    <View style={[s.bar, { paddingBottom: insets.bottom }]}>
      <View style={s.inner} accessibilityRole="tablist">
        {state.routes.map((route, i) => {
          const tab = TABS[route.name]
          if (!tab) return null
          const on = state.index === i
          const count = route.name === 'review' && due > 0 ? due : route.name === 'me' && unread > 0 ? unread : 0
          const a11yLabel = route.name === 'me'
            ? (count ? t.tabs.meA11y(count) : t.tabs.me)
            : (count ? `${tab.label}, ${t.review.queueRow(count)}` : tab.label)
          const onPress = () => {
            const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
            if (!on && !e.defaultPrevented) navigateToTab(route.key)
          }
          return (
            <Pressable key={route.key} ref={route.name === 'subjects' ? subjectsRef : route.name === 'me' ? feedRef : undefined} testID={`tab-${route.name}`} accessibilityRole="tab" aria-selected={on}
              accessibilityLabel={a11yLabel}
              onPress={onPress} style={s.item}>
              <View style={[s.pill, on && s.pillOn]}>
                <Icon name={tab.icon} size={22} color={on ? colors.goldBright : colors.ivoryFaint} strokeWidth={on ? 2.1 : 1.75} />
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
  pill: { width: 60, height: 30, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: colors.goldWash },
  label: { color: colors.ivoryFaint, fontSize: font.tiny, fontWeight: '500' },
  labelOn: { color: colors.goldBright, fontWeight: '700' },
  count: { position: 'absolute', top: -4, right: 6, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bad },
  countTxt: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
})
