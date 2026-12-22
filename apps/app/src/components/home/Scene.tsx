/**
 * Əsas ekranın səhnəsi (ADR 0017): loqodakı gecə. Tünd göy fonda salamlama, imtahana qalan gün (böyük rəqəm),
 * hazırlıq faizi, seriya və son 7 günün real fəaliyyəti. Aşağı kənar düz xətt deyil: loqodakı təpə kimi sağa qalxır,
 * fənər orada durur və işığı yola düşür (`Road`). Səhnə yalnız oxunur: əsas əməl altdakı `StepDock`-dadır.
 */
import { memo } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { t } from '../../i18n/az'
import type { WeekDay } from '../../lib/homeWeek'
import { font, radius, space, touch, type as fontType, type Palette } from '../../theme'
import { ProfileAvatar } from '../Avatar'
import { Icon } from '../Icon'
import { Text } from '../Text'
import { usePalette, useSheet } from '../Theme'

/** Səhnənin aşağı kənarındakı təpənin hündürlüyü. Fənərin yeri (`Road`) buna bağlıdır. */
export const HORIZON = 34
const H1 = Platform.OS === 'web' ? { 'aria-level': 1 } : {}
/** Vebdə `text` rolu yoxdur və rolsuz `div`-in etiketi oxunmur; `image` orada `role="img"` olur. */
const WEEK_ROLE = Platform.OS === 'web' ? 'image' as const : 'text' as const
const HIDE = Platform.OS === 'web' ? { 'aria-hidden': true } : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const }
/** Nişanlar 32–36 px hündürdür: toxunma sahəsi 44-ə genişlənir. */
const HIT = { top: 8, bottom: 8, left: 4, right: 4 }

export interface SceneProps {
  title: string
  /** Rəqəmlər hələ gəlməyib: tünd skelet (açıq fon parıltısı yoxdur). */
  loading?: boolean
  /** Seriya (gün); `null` = hələ məlum deyil, nişan göstərilmir. */
  streak: number | null
  /** Seriya pəncərəsi açıla bilər (statistika gəlib). */
  streakOpens: boolean
  onStreak: () => void
  /** İmtahana qalan gün; `null` = tarix yazılmayıb. */
  examDays: number | null
  onExam: () => void
  /** Hazırlıq faizi; `null` = irəliləyiş yüklənmədi. */
  readiness: number | null
  readinessCaption: string
  /** Son 7 gün; `null` = gündəlik hələ gəlməyib və ya alınmadı. */
  week: WeekDay[] | null
  weekA11y: string
}

export const Scene = memo(function Scene(p: SceneProps) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const pct = p.readiness === null ? 0 : Math.max(0, Math.min(100, Math.round(p.readiness)))
  const examLabel = p.examDays === null ? t.home.examSet : t.home.examIn(p.examDays)
  const streakLabel = p.streak ? t.path.streakPill(p.streak) : t.home.streakNone
  return (
    <View style={s.scene}>
      <View style={s.in}>
        <View style={s.head}>
          <ProfileAvatar />
          <Text accessibilityRole="header" {...H1} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={s.title}>{p.title}</Text>
        </View>

        {p.loading ? (
          <View style={s.metrics} {...HIDE}>
            <View style={s.exam}><View style={[s.bone, { width: 72, height: 44 }]} /><View style={[s.bone, { width: 104, height: 12 }]} /></View>
            <View style={s.rule} />
            <View style={s.ready}><View style={[s.bone, { width: '60%', height: 22 }]} /><View style={[s.bone, { height: 8 }]} /><View style={[s.bone, { width: '85%', height: 12 }]} /></View>
          </View>
        ) : (
          <View style={s.metrics}>
            <Pressable testID="exam-date" accessibilityRole="button" accessibilityLabel={examLabel} onPress={p.onExam}
              style={({ pressed }) => [s.exam, pressed && s.pressed]}>
              {p.examDays === null ? (
                <>
                  <Icon name="calendar" size={24} color={colors.accent} />
                  <Text style={s.examSet}>{t.home.examSet}</Text>
                </>
              ) : p.examDays <= 0 ? (
                <>
                  <Icon name="flag" size={24} color={colors.accent} />
                  <Text style={s.examSet}>{t.home.examToday}</Text>
                </>
              ) : (
                <>
                  <Text style={s.examNo}>{p.examDays}</Text>
                  <Text style={s.examCap}>{t.home.examDays}</Text>
                </>
              )}
            </Pressable>
            <View style={s.rule} />
            {p.readiness === null ? (
              <View testID="readiness" style={s.ready}>
                <Text style={s.readyLabel}>{t.home.readiness}</Text>
                <Text style={s.readyCap}>{t.home.readinessError}</Text>
              </View>
            ) : (
              <View testID="readiness" style={s.ready} accessible accessibilityRole="progressbar" accessibilityLabel={`${t.home.readiness}: ${pct}%. ${p.readinessCaption}`}
                accessibilityValue={{ min: 0, max: 100, now: pct }}>
                <View style={s.readyHead}>
                  <Text style={s.readyLabel}>{t.home.readiness}</Text>
                  <Text style={s.readyNo}>{pct}%</Text>
                </View>
                <View style={s.track}><View style={[s.fill, { width: `${pct}%` }]} /></View>
                <Text style={s.readyCap} numberOfLines={3}>{p.readinessCaption}</Text>
              </View>
            )}
          </View>
        )}

        <View style={s.weekHead}>
          {p.loading || p.streak === null ? <View style={{ height: 32 }} /> : (
            <Pressable testID="streak-open" accessibilityRole="button" accessibilityLabel={`${streakLabel}. ${t.freeze.open}`} disabled={!p.streakOpens}
              onPress={p.onStreak} hitSlop={HIT} style={({ pressed }) => pressed && s.pressed}>
              <View testID="streak" style={[s.pill, p.streak > 0 && s.pillOn]}>
                <Icon name="flame" size={16} color={p.streak > 0 ? colors.onGold : colors.onHeroDim} strokeWidth={2} />
                <Text style={[s.pillTxt, p.streak > 0 && { color: colors.onGold }]}>{streakLabel}</Text>
              </View>
            </Pressable>
          )}
          <Text style={s.weekCap}>{t.home.week}</Text>
        </View>
        <View style={s.week} accessible={!!p.week} accessibilityRole={p.week ? WEEK_ROLE : undefined} accessibilityLabel={p.week ? p.weekA11y : undefined}>
          {(p.week ?? SKELETON).map((d, i) => {
            const on = d !== null && d.tests > 0
            return (
              <View key={d?.date ?? i} style={s.day} {...HIDE}>
                <Text style={[s.dayTxt, d?.today && s.dayToday]} numberOfLines={1}>{d === null ? ' ' : d.today ? t.home.today : t.home.weekdays[d.weekday]}</Text>
                <View style={[s.dot, d === null ? s.dotBone : on ? s.dotOn : d.today ? s.dotToday : null]}>
                  {!on ? null : d.answered > 0
                    ? <Text style={s.dotNo}>{d.answered > 99 ? '99+' : d.answered}</Text>
                    : <Icon name="check" size={14} color={colors.onGold} strokeWidth={2.6} />}
                </View>
              </View>
            )
          })}
        </View>
      </View>
      {/* Təpə: açıq yer sağa doğru qalxır; fənər onun üstündədir (şüa və fənər `Road`-da çəkilir). */}
      <Svg width="100%" height={HORIZON} viewBox={`0 0 100 ${HORIZON}`} preserveAspectRatio="none" style={s.horizon} {...HIDE}>
        <Path d={`M0 ${HORIZON}V26C45 26 60 4 100 4V${HORIZON}Z`} fill={colors.night} />
      </Svg>
    </View>
  )
})

const SKELETON: (WeekDay | null)[] = [null, null, null, null, null, null, null]

const makeS = (colors: Palette) => StyleSheet.create({
  scene: { backgroundColor: colors.hero },
  in: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xl, gap: space.lg, maxWidth: 760, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  title: { flex: 1, color: colors.onHero, fontFamily: fontType.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  pressed: { opacity: 0.72 },
  bone: { borderRadius: radius.sm, backgroundColor: colors.heroHi, alignSelf: 'stretch' },

  metrics: { flexDirection: 'row', alignItems: 'stretch', gap: space.lg },
  exam: { width: 122, minHeight: touch + 28, justifyContent: 'center', gap: 4 },
  examNo: { color: colors.onHero, fontFamily: fontType.display, fontSize: 48, lineHeight: 50, letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  examCap: { color: colors.onHeroDim, fontSize: font.small - 1, lineHeight: 17, fontWeight: '500' },
  examSet: { color: colors.accent, fontSize: font.small + 1, lineHeight: 20, fontWeight: '700' },
  rule: { width: 1, backgroundColor: colors.heroLine },
  ready: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 6 },
  readyHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  readyLabel: { color: colors.onHeroDim, fontSize: font.small, fontWeight: '600' },
  readyNo: { color: colors.onHero, fontFamily: fontType.display, fontSize: 24, lineHeight: 28, letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.heroHi, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.accent },
  readyCap: { color: colors.onHeroDim, fontSize: font.tiny, lineHeight: 17 },

  weekHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, marginBottom: -space.sm },
  weekCap: { color: colors.onHeroDim, fontSize: font.tiny, fontWeight: '600', letterSpacing: 0.3 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.heroHi },
  pillOn: { backgroundColor: colors.accent },
  pillTxt: { color: colors.onHeroDim, fontSize: font.small - 1, fontWeight: '700' },
  week: { flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', gap: 6 },
  dayTxt: { color: colors.onHeroDim, fontSize: font.tiny, lineHeight: 16, fontWeight: '500' },
  dayToday: { color: colors.onHero, fontWeight: '700' },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.heroLine },
  dotBone: { borderWidth: 0, backgroundColor: colors.heroHi },
  dotOn: { borderWidth: 0, backgroundColor: colors.accent },
  dotToday: { borderColor: colors.accent, borderStyle: 'dashed' },
  dotNo: { color: colors.onGold, fontSize: font.tiny, fontWeight: '700', fontVariant: ['tabular-nums'] },
  horizon: { marginTop: -1 },
})
