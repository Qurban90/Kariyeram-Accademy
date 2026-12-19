/**
 * Öyrənmə ekranlarının vizual hissələri (ADR 0013): fənn plitəsi, zolaq nişanı və göstəricisi,
 * mövzu yolu ("sən buradasan") və bilik xəritəsi (kvadrat = mövzu). Vəziyyət rəngdən əlavə forma və yazı ilə verilir.
 */
import { Pressable, StyleSheet, View } from 'react-native'
import { t } from '../i18n/az'
import { FADING, type PathNode, type TopicLevel } from '../lib/learning'
import { font, radius, space, subjectColor, touch, type Palette } from '../theme'
import { Icon, type IconName } from './Icon'
import { Text } from './Text'
import { usePalette, useSheet } from './Theme'

const SUBJECT_ICON: Record<string, IconName> = { qanun: 'flag', 'az-dili': 'book', informatika: 'screen', mentiq: 'grid', dunyagorusu: 'compass' }

/** Fənnin rəngli kvadratı və ikonu. */
export function SubjectTile({ id, size = 40 }: { id: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: subjectColor(id), alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={SUBJECT_ICON[id] ?? 'book'} size={Math.round(size * 0.5)} color="#FFFFFF" />
    </View>
  )
}

/** Qızılı zolaq üzərində nişan; `dark` = tünd fonlu (seriya). */
export function BandPill({ icon, label, dark, testID }: { icon: IconName; label: string; dark?: boolean; testID?: string }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return (
    <View testID={testID} style={[s.pill, dark && { backgroundColor: colors.btn }]}>
      <Icon name={icon} size={16} color={dark ? colors.accent : colors.onBand} strokeWidth={2} />
      <Text style={[s.pillTxt, { color: dark ? colors.accent : colors.onBand }]}>{label}</Text>
    </View>
  )
}

/** Zolaq üzərində faiz göstəricisi: rəqəm yazı ilə də verilir. */
export function BandMeter({ label, value, caption, testID }: { label: string; value: number; caption?: string; testID?: string }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const v = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <View testID={testID} style={{ gap: 6 }} accessible accessibilityRole="progressbar" accessibilityLabel={`${label}: ${v}%`} accessibilityValue={{ min: 0, max: 100, now: v }}>
      <View style={s.meterHead}>
        <Text style={[s.meterLabel, { color: colors.onBand }]}>{label}</Text>
        <Text style={[s.meterValue, { color: colors.onBand }]}>{v}%</Text>
      </View>
      <View style={s.meterTrack}><View style={{ width: `${v}%`, height: '100%', borderRadius: radius.pill, backgroundColor: colors.btn }} /></View>
      {caption ? <Text style={[s.meterCaption, { color: colors.onBand }]}>{caption}</Text> : null}
    </View>
  )
}

/** Mövzu yolu: bitənlər işarəli, "buradasan" qızılı halqa ilə, qalanları nömrəli; bağlı mövzuda qıfıl. */
export function TopicPath({ nodes, start = 0, onPick }: { nodes: PathNode[]; start?: number; onPick: (n: PathNode) => void }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  return (
    <View>
      {nodes.map((n, i) => {
        const last = i === nodes.length - 1
        const state = !n.open ? t.path.locked : n.level === 3 ? t.path.done : n.current ? t.path.here : t.path.topicSub(n.correct, n.total)
        return (
          <Pressable key={n.id} testID={`path-${n.id}`} accessibilityRole="button" accessibilityLabel={t.path.topicA11y(n.name, state)}
            onPress={() => onPick(n)} style={({ pressed }) => [s.node, pressed && { opacity: 0.7 }]}>
            <View style={s.nodeRail}>
              {n.level === 3 ? (
                <View style={[s.dot, { backgroundColor: colors.btn }]}><Icon name="check" size={20} color={colors.accent} strokeWidth={2.4} /></View>
              ) : n.current ? (
                <View style={s.ring}><View style={[s.dot, { backgroundColor: colors.band, width: 36, height: 36 }]}><Icon name="flag" size={18} color={colors.onBand} strokeWidth={2} /></View></View>
              ) : (
                <View style={[s.dot, { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line }]}>
                  {n.open ? <Text style={s.dotNo}>{start + i + 1}</Text> : <Icon name="lock" size={16} color={colors.ivoryFaint} />}
                </View>
              )}
              {!last ? <View style={s.rail} /> : null}
            </View>
            <View style={s.nodeText}>
              <Text style={[s.nodeName, n.current && { fontWeight: '700' }]} numberOfLines={2}>{n.name}</Text>
              <Text style={s.nodeSub}>{!n.open ? t.path.locked : t.path.topicSub(n.correct, n.total)}</Text>
              {n.current ? <View style={s.here}><Text style={s.hereTxt}>{t.path.here}</Text></View> : null}
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Bilik xəritəsinin bir xanası: vəziyyət forma ilə də fərqlənir (boş, nöqtə, yarı dolu, işarə). */
/**
 * Bilik xəritəsinin xanası. `fade` (0..1): təkrar edilməyən mövzu solur (şəffaflaşır); ən azı dörddə biri təkrar
 * gözləyirsə rəngdən əlavə kəsik xətli çərçivə də çəkilir (nəticə yalnız rənglə verilmir).
 */
export function MapCell({ level, color, size = 24, fade = 0 }: { level: TopicLevel; color: string; size?: number; fade?: number }) {
  const colors = usePalette()
  const fading = level > 0 && fade >= FADING
  const base = {
    width: size, height: size, borderRadius: 5, alignItems: 'center' as const, justifyContent: 'center' as const, overflow: 'hidden' as const,
    opacity: level > 0 ? 1 - 0.55 * Math.min(1, fade) : 1,
    ...(fading ? { borderWidth: 1.5, borderStyle: 'dashed' as const, borderColor: colors.ivoryDim } : null),
  }
  if (level === 3) return <View style={[base, { backgroundColor: color }]}><Icon name="check" size={Math.round(size * 0.55)} color="#FFFFFF" strokeWidth={3} /></View>
  if (level === 2) return <View style={[base, { backgroundColor: `${color}33`, justifyContent: 'flex-end' }]}><View style={{ width: '100%', height: '50%', backgroundColor: color }} /></View>
  if (level === 1) return <View style={[base, { backgroundColor: `${color}33` }]}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} /></View>
  return <View style={[base, { borderWidth: 1.5, borderColor: colors.line }]} />
}

export function MapLegend() {
  const colors = usePalette()
  const s = useSheet(makeS)
  const c = colors.ivoryDim
  const items: [TopicLevel, string][] = [[0, t.map.legendNone], [1, t.map.legendStarted], [2, t.map.legendHalf], [3, t.map.legendDone]]
  return (
    <View style={s.legend}>
      {items.map(([lv, label]) => (
        <View key={lv} style={s.legendItem}><MapCell level={lv} color={c} size={14} /><Text style={s.legendTxt}>{label}</Text></View>
      ))}
      <View style={s.legendItem}><MapCell level={3} color={c} size={14} fade={0.8} /><Text style={s.legendTxt}>{t.map.legendFading}</Text></View>
    </View>
  )
}

const makeS = (colors: Palette) => StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: 'rgba(43,31,10,0.10)', alignSelf: 'flex-start' },
  pillTxt: { fontSize: font.small - 1, fontWeight: '600' },
  meterHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  meterLabel: { fontSize: font.small, fontWeight: '700' },
  meterValue: { fontSize: font.h3, fontWeight: '700', fontVariant: ['tabular-nums'] },
  meterTrack: { height: 8, borderRadius: radius.pill, backgroundColor: 'rgba(43,31,10,0.15)', overflow: 'hidden' },
  meterCaption: { fontSize: font.tiny, lineHeight: 17 },
  node: { flexDirection: 'row', gap: space.md, minHeight: touch + 16 },
  nodeRail: { width: 44, alignItems: 'center' },
  dot: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 44, height: 44, borderRadius: 22, borderWidth: 2.5, borderColor: colors.band, alignItems: 'center', justifyContent: 'center' },
  dotNo: { color: colors.ivoryFaint, fontWeight: '700', fontSize: font.small },
  rail: { flex: 1, width: 2, minHeight: 12, backgroundColor: colors.line },
  nodeText: { flex: 1, minWidth: 0, paddingTop: 8, paddingBottom: space.md, gap: 2 },
  nodeName: { color: colors.ivory, fontSize: font.body - 1, fontWeight: '600' },
  nodeSub: { color: colors.ivoryFaint, fontSize: font.small - 1 },
  here: { alignSelf: 'flex-start', marginTop: 4, backgroundColor: colors.btn, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  hereTxt: { color: colors.accent, fontSize: font.tiny, fontWeight: '700' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, rowGap: space.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendTxt: { color: colors.ivoryDim, fontSize: font.tiny },
})
