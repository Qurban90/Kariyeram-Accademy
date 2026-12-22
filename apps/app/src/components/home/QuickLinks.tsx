/**
 * Tez keçidlər (ADR 0017): Əsas ekrandan bir toxunuşla açılan yerlər. Hər xanada real say və ya qısa izah var;
 * keçid yalnız mövcud marşruta aparır və məlumatı yoxdursa göstərilmir (son testdə səhv yoxdursa "Səhvlərim" yoxdur).
 * Bir səth, incə xətlərlə bölünmüş qeyri-bərabər xanalar: üstdə enli "Qarışıq test", altında yan-yana iki dar xana,
 * canlı dərs varsa ayrıca sətir. Kart içində kart deyil, eyni dörd kartın şəbəkəsi də deyil.
 */
import { memo, type ReactNode } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import { t } from '../../i18n/az'
import { font, fxOf, radius, space, touch, type as fontType, type Palette } from '../../theme'
import { Icon, type IconName } from '../Icon'
import { Text } from '../Text'
import { usePalette, useSheet } from '../Theme'
import { Badge } from '../ui'

const H2 = Platform.OS === 'web' ? { 'aria-level': 2 } : {}

export interface QuickLinksProps {
  /** Qarışıq test: açıq mövzusu olan fənlərin və açıq mövzuların sayı; mövzu yoxdursa `null`. */
  mix: { subjects: number; topics: number } | null
  /** Səsli dərslər: fənnin adı və (keşdə varsa) dərs sayı; fənn yoxdursa `null`. */
  lessons: { subject: string; count: number | null } | null
  /** Son testin səhv və boş cavabları; səhv yoxdursa `null`. */
  mistakes: { wrong: number; blank: number } | null
  /** Oxu zalı: canlı və ya planlaşdırılmış dərs var; `now` = hazırda gedir. */
  live: { now: boolean } | null
  onMix: () => void
  onLessons: () => void
  onMistakes: () => void
  onLive: () => void
}

export const QuickLinks = memo(function QuickLinks(p: QuickLinksProps) {
  const s = useSheet(makeS)
  // Dar xanalar: ikisi də varsa yan-yana durur; tək qalan enli sətir olur.
  const both = !!p.lessons && !!p.mistakes
  const small: ReactNode[] = []
  if (p.lessons) {
    small.push(<Cell key="lessons" testID="quick-lessons" wide={!both} icon="volume" title={t.home.quickLessons}
      sub={p.lessons.count ? t.home.quickLessonsCount(p.lessons.subject, p.lessons.count) : t.home.quickLessonsSub(p.lessons.subject)} onPress={p.onLessons} />)
  }
  if (p.mistakes) {
    small.push(<Cell key="mistakes" testID="quick-mistakes" wide={!both} icon="target" title={t.home.quickMistakes} sub={t.home.quickMistakesSub(p.mistakes.wrong, p.mistakes.blank)} onPress={p.onMistakes} />)
  }
  if (!p.mix && !small.length && !p.live) return null
  return (
    <View style={s.wrap}>
      <Text accessibilityRole="header" {...H2} style={s.title}>{t.home.quick}</Text>
      <View style={s.board}>
        {p.mix ? <Cell testID="quick-mix" wide icon="shuffle" title={t.mix.title} sub={t.home.quickMixSub(p.mix.subjects, p.mix.topics)} onPress={p.onMix} /> : null}
        {small.length ? (
          <View style={[s.pair, p.mix && s.lineTop]}>
            {small.map((c, i) => <View key={i} style={[s.half, i > 0 && s.lineLeft]}>{c}</View>)}
          </View>
        ) : null}
        {p.live ? (
          <View style={(p.mix || small.length) ? s.lineTop : null}>
            <Cell testID="door-live" wide icon="screen" title={t.hall.live} sub={p.live.now ? t.home.liveNow : t.hall.liveSub} onPress={p.onLive}
              right={p.live.now ? <Badge tone="live" dot label={t.live.liveNow} /> : undefined} />
          </View>
        ) : null}
      </View>
    </View>
  )
})

/** Bir xana: `wide` enli sətirdir (ikon solda, ox sağda), dar xanada ikon üstdədir. */
const Cell = memo(function Cell({ icon, title, sub, onPress, testID, wide, right }: {
  icon: IconName; title: string; sub: string; onPress: () => void; testID: string; wide?: boolean; right?: ReactNode
}) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`} onPress={onPress}
      style={({ pressed }) => [wide ? s.wide : s.narrow, pressed && { backgroundColor: colors.surfaceHi }]}>
      <View style={s.icon}><Icon name={icon} size={20} color={colors.onBand} /></View>
      <View style={wide ? s.textWide : s.text}>
        <Text style={s.cellTitle} numberOfLines={1}>{title}</Text>
        <Text style={s.cellSub} numberOfLines={2}>{sub}</Text>
      </View>
      {wide ? (right ?? <Icon name="chevron" size={18} color={colors.ivoryFaint} />) : null}
    </Pressable>
  )
})

const makeS = (colors: Palette) => StyleSheet.create({
  wrap: { gap: space.md },
  title: { color: colors.ivory, fontFamily: fontType.display, fontSize: 18, letterSpacing: -0.2 },
  board: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', boxShadow: fxOf(colors).cardShadow },
  pair: { flexDirection: 'row' },
  half: { flex: 1, minWidth: 0 },
  lineTop: { borderTopWidth: 1, borderTopColor: colors.line },
  lineLeft: { borderLeftWidth: 1, borderLeftColor: colors.line },
  wide: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md + 2, minHeight: touch + 24 },
  // Hündürlüyü məzmun verir: `flex: 1` telefonda (Yoga) əsas ölçünü 0 sayır və yazı kəsilirdi.
  narrow: { flexGrow: 1, gap: space.sm, padding: space.lg, minHeight: touch + 24 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.band },
  text: { gap: 2 },
  textWide: { flex: 1, minWidth: 0, gap: 2 },
  cellTitle: { color: colors.ivory, fontSize: font.body, fontWeight: '600' },
  cellSub: { color: colors.ivoryDim, fontSize: font.small, lineHeight: 19 },
})
