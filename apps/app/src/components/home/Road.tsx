/**
 * Mövzu yolu (ADR 0017): səhnədən davam edən ilan kimi dönən yol. Düyünlər növbə ilə solda və sağdadır, keçilən hissə
 * qızılıdır, qalanı solğun. Fənər səhnənin kənarındakı təpədədir; şüası (loqodakı kimi düz, yarımşəffaf üçbucaq)
 * "Sən buradasan" mövzusunun üstünə düşür. Vəziyyət rəngdən əlavə işarə və yazı ilə verilir.
 * Yolda yalnız mövzunun adı və işarəsi var: sual sayı və faiz Profildəki "Nəticələrim"dədir (ADR 0019).
 * Yüngüllük: bir SVG-də iki xətt, şüa ayrıca üç fiqur; sətirlər `memo`, həndəsə `useMemo` (`src/lib/homeRoad.ts`).
 */
import { memo, useEffect, useMemo, useState } from 'react'
import { Platform, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native'
import RA from 'react-native-reanimated'
import Svg, { Circle, Path, Polygon } from 'react-native-svg'
import { t } from '../../i18n/az'
import { ROAD, beamPoints, roadLayout } from '../../lib/homeRoad'
import type { PathNode } from '../../lib/learning'
import { font, motion, space, touch, type Palette } from '../../theme'
import { Icon } from '../Icon'
import { enter, springCurve } from '../Motion'
import { Text } from '../Text'
import { usePalette, useSheet } from '../Theme'
import { HORIZON } from './Scene'

const HIDE = Platform.OS === 'web' ? { 'aria-hidden': true } : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const }
/** Fənər məzmun sütununun sağ kənarından bu qədər içəridədir; təpənin səthi orada səhnənin altından ~28 px yuxarıdadır. */
const LAMP_INSET = 34
const GROUND = HORIZON - 6
const LAMP_UP = GROUND + 12
/** Şüa bir tətbiq işləməsində yalnız ilk açılışda "yanır"; sonrakı qayıdışlarda hazır görünür. */
let beamLit = false

export interface PathSectionProps {
  subjectId: string
  nodes: readonly PathNode[]
  /** Göstərilən hissədən əvvəl və sonra da mövzu var: yol yuxarıdan gəlir və aşağı davam edir. */
  before: boolean
  after: boolean
  onPick: (n: PathNode) => void
  onOpenRoom: () => void
}

export const PathSection = memo(function PathSection(p: PathSectionProps) {
  const s = useSheet(makeS)
  const win = useWindowDimensions()
  const [box, setBox] = useState<{ w: number; y: number } | null>(null)
  const [roadY, setRoadY] = useState<number | null>(null)
  const width = box?.w ?? Math.min(win.width, 760) - space.lg * 2
  const current = p.nodes.findIndex((n) => n.current)
  const layout = useMemo(
    () => roadLayout({ count: p.nodes.length, current, width, before: p.before, after: p.after }),
    [p.nodes.length, current, width, p.before, p.after],
  )
  const onBox = (e: LayoutChangeEvent) => {
    const { width: w, y } = e.nativeEvent.layout
    setBox((b) => (b && b.w === w && b.y === y ? b : { w, y }))
  }
  const target = current >= 0 ? layout.points[current] : undefined
  return (
    <View style={s.section} onLayout={onBox}>
      {box && roadY !== null ? <Beam width={box.w} bleed={Math.max(space.lg, (win.width - box.w) / 2)} top={-box.y} tx={target?.x} ty={target ? roadY + target.y : undefined} /> : null}
      <View style={{ height: layout.height }} onLayout={(e) => setRoadY(e.nativeEvent.layout.y)}>
        {layout.all ? <RoadLine width={width} height={layout.height} all={layout.all} passed={layout.passed} /> : null}
        {p.nodes.map((n, k) => (
          <Stop key={n.id} node={n} right={layout.points[k]?.side === 'right'} onPick={p.onPick} />
        ))}
      </View>
      {current < 0 && p.nodes.length ? <Text style={s.more}>{t.path.passedAll}</Text> : null}
      <Pressable testID={`door-${p.subjectId}`} accessibilityRole="link" accessibilityLabel={t.path.openRoom} onPress={p.onOpenRoom}
        style={({ pressed }) => [s.door, pressed && { opacity: 0.7 }]}>
        <Text style={s.link}>{t.path.openRoom}</Text>
      </Pressable>
    </View>
  )
})

/** Yolun xətti: solğun bütün yol, üstündə keçilən hissə. */
const RoadLine = memo(function RoadLine({ width, height, all, passed }: { width: number; height: number; all: string; passed: string | null }) {
  const colors = usePalette()
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none" {...HIDE}>
      <Path d={all} stroke={colors.lineStrong} strokeWidth={ROAD.width} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      {passed ? <Path d={passed} stroke={colors.gold} strokeWidth={ROAD.width} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
    </Svg>
  )
})

/**
 * Fənər və şüası. `top`: səhnənin alt kənarının bu bölmədəki koordinatı (mənfi). Hədəf yoxdursa (yol boşdur və ya hamısı
 * mənimsənib) yalnız fənər çəkilir. Bəzəkdir: toxunmanı tutmur, ekran oxuyucusundan gizlidir.
 */
const Beam = memo(function Beam({ width, bleed, top, tx, ty }: { width: number; /** Sütunun solunda qalan yer: geniş ekranda şüa sütunun kənarında kəsilmir. */ bleed: number; top: number; tx?: number; ty?: number }) {
  const colors = usePalette()
  const first = !beamLit
  useEffect(() => { beamLit = true }, [])
  const pad = space.lg
  const ax = width - LAMP_INSET, ay = top - LAMP_UP
  const y0 = ay - 14
  const lit = tx !== undefined && ty !== undefined
  const h = (lit ? ty + 90 : top) - y0
  const X = (x: number) => x + bleed
  const Y = (y: number) => y - y0
  const pts = lit ? beamPoints(X(ax), Y(ay), X(tx), Y(ty)) : ''
  return (
    <RA.View pointerEvents="none" entering={first ? enter.fade() : undefined} style={{ position: 'absolute', left: -bleed, top: y0, width: width + bleed + pad, height: h }} {...HIDE}>
      <Svg width={width + bleed + pad} height={h}>
        {pts ? <Polygon points={pts} fill={colors.accent} fillOpacity={0.22} /> : null}
        <Path d={`M${X(ax)} ${Y(ay)}V${Y(top - GROUND)}`} stroke={colors.onHeroDim} strokeWidth={2} strokeLinecap="round" />
        <Circle cx={X(ax)} cy={Y(ay)} r={11} fill={colors.accent} fillOpacity={0.3} />
        <Circle cx={X(ax)} cy={Y(ay)} r={5.5} fill={colors.accent} />
      </Svg>
    </RA.View>
  )
})

/** Yolun bir dayanacağı: düyün (işarə, bayraq, boş və ya qıfıl) və yanında mövzunun adı. Basanda yüngül yaylanır. */
const Stop = memo(function Stop({ node: n, right, onPick }: { node: PathNode; right: boolean; onPick: (n: PathNode) => void }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const state = !n.open ? t.path.locked : n.level === 3 ? t.path.done : n.current ? t.path.here : n.level > 0 ? t.path.started : t.path.notStarted
  return (
    <Pressable testID={`path-${n.id}`} accessibilityRole="button" accessibilityLabel={t.path.topicA11y(n.name, state)} onPress={() => onPick(n)} style={s.stop}>
      {({ pressed }) => (
        <RA.View style={[s.stopIn, right && s.stopRight, {
          transform: [{ scale: pressed ? 0.97 : 1 }], transitionProperty: 'transform', transitionDuration: motion.base, transitionTimingFunction: springCurve,
        }]}>
          {n.level === 3 ? (
            <View style={[s.dot, { backgroundColor: colors.btn }]}><Icon name="check" size={20} color={colors.accent} strokeWidth={2.4} /></View>
          ) : n.current ? (
            <View style={s.ring}><View style={[s.dot, s.dotHere]}><Icon name="flag" size={18} color={colors.onBand} strokeWidth={2} /></View></View>
          ) : (
            <View style={[s.dot, s.dotIdle]}>
              {n.open ? null : <Icon name="lock" size={16} color={colors.ivoryFaint} />}
            </View>
          )}
          <View style={[s.label, right && { alignItems: 'flex-end' }]}>
            <Text style={[s.name, n.current ? s.nameHere : n.level < 3 && s.nameNext, right && { textAlign: 'right' }]} numberOfLines={2}>{n.name}</Text>
          </View>
        </RA.View>
      )}
    </Pressable>
  )
})

const makeS = (colors: Palette) => StyleSheet.create({
  section: { gap: space.md },
  door: { minHeight: touch, justifyContent: 'center', alignSelf: 'center', paddingHorizontal: space.lg },
  link: { color: colors.goldBright, fontWeight: '700', fontSize: font.small, paddingVertical: space.sm },
  more: { color: colors.ivoryFaint, fontSize: font.small, textAlign: 'center' },

  stop: { height: ROAD.row, justifyContent: 'center' },
  stopIn: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stopRight: { flexDirection: 'row-reverse' },
  dot: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', margin: 2 },
  dotIdle: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.lineStrong },
  dotHere: { width: 36, height: 36, margin: 0, backgroundColor: colors.band },
  ring: { width: ROAD.node, height: ROAD.node, borderRadius: ROAD.node / 2, borderWidth: 2.5, borderColor: colors.btn, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, minWidth: 0 },
  name: { color: colors.ivory, fontSize: font.body - 1, lineHeight: 21, fontWeight: '600' },
  nameHere: { fontSize: font.body + 1, lineHeight: 23, fontWeight: '700' },
  nameNext: { color: colors.ivoryDim, fontWeight: '500' },
})
