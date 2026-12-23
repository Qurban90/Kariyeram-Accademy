/**
 * Əsas ekranın səhnəsi (ADR 0019): loqodakı gecə. Tünd göy fonda yalnız fənnin adı var, toxunanda fənn seçimi açılır.
 * Rəqəm, salamlama və statistika burada yoxdur: hamısı Profildəki "Nəticələrim" bölməsindədir (`components/Results.tsx`).
 * Aşağı kənar loqodakı təpə kimi sağa qalxır, fənər orada durur və işığı yola düşür (`Road`).
 */
import { memo } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { t } from '../../i18n/az'
import { radius, space, touch, type as fontType, type Palette } from '../../theme'
import { Icon } from '../Icon'
import { Text } from '../Text'
import { usePalette, useSheet } from '../Theme'

/** Səhnənin aşağı kənarındakı təpənin hündürlüyü. Fənərin yeri (`Road`) buna bağlıdır. */
export const HORIZON = 34
const H1 = Platform.OS === 'web' ? { role: 'heading' as const, 'aria-level': 1 } : { accessibilityRole: 'header' as const }
const HIDE = Platform.OS === 'web' ? { 'aria-hidden': true } : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const }

/** `subject`: `null` = hələ yüklənir və ya məzmun yoxdur. `onPick` yoxdursa (tək fənn) ad yalnız başlıqdır. */
export const Scene = memo(function Scene({ subject, loading, onPick }: { subject: string | null; loading?: boolean; onPick?: () => void }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const name = <Text {...H1} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={s.title}>{subject ?? t.brand}</Text>
  return (
    <View style={s.scene}>
      <View style={s.in}>
        {loading ? <View style={s.bone} {...HIDE} /> : subject && onPick ? (
          <Pressable testID="subject-pick" accessibilityRole="button" accessibilityLabel={t.home.pickA11y(subject)} onPress={onPick}
            style={({ pressed }) => [s.pick, pressed && { opacity: 0.72 }]}>
            {name}
            <View style={{ transform: [{ rotate: '90deg' }] }}><Icon name="chevron" size={24} color={colors.accent} strokeWidth={2.4} /></View>
          </Pressable>
        ) : <View style={s.pick}>{name}</View>}
      </View>
      {/* Təpə: açıq yer sağa doğru qalxır; fənər onun üstündədir (şüa və fənər `Road`-da çəkilir). */}
      <Svg width="100%" height={HORIZON} viewBox={`0 0 100 ${HORIZON}`} preserveAspectRatio="none" style={s.horizon} {...HIDE}>
        <Path d={`M0 ${HORIZON}V26C45 26 60 4 100 4V${HORIZON}Z`} fill={colors.night} />
      </Svg>
    </View>
  )
})

const makeS = (colors: Palette) => StyleSheet.create({
  scene: { backgroundColor: colors.hero },
  in: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.xl, minHeight: 104, justifyContent: 'center', maxWidth: 760, width: '100%', alignSelf: 'center' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch, alignSelf: 'flex-start', maxWidth: '100%' },
  title: { flexShrink: 1, color: colors.onHero, fontFamily: fontType.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.5 },
  bone: { width: 200, height: 28, borderRadius: radius.sm, backgroundColor: colors.heroHi },
  horizon: { marginTop: -1 },
})
