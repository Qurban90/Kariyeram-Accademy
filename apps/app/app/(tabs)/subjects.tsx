/**
 * Fənlər = bilik xəritəsi (ADR 0013): hər fənn bir kart, içində hər mövzu bir kvadrat.
 * Kvadratın vəziyyəti rəngdən əlavə forma ilə verilir (boş, nöqtə, yarı dolu, işarə). Toxunuş fənn otağını açır.
 */
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useMemo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import RA from 'react-native-reanimated'
import { MapCell, MapLegend, SubjectTile } from '../../src/components/Learn'
import { enter } from '../../src/components/Motion'
import { Badge, Dock, ErrorBox, Icon, Loading, Screen, Text, usePalette, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { FADING, bySubject, pathOf } from '../../src/lib/learning'
import { useProgress, useSubjects, useTopics } from '../../src/lib/queries'
import { font, radius, space, subjectColor, type Palette } from '../../src/theme'

export default function Subjects() {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const subjects = useSubjects()
  const progress = useProgress()
  const topics = useTopics()
  useFocusEffect(useCallback(() => { void progress.refetch() }, [progress.refetch]))
  const rows = progress.data ?? []
  const per = useMemo(() => bySubject(rows), [rows])

  const band = <Text testID="bank-note" style={st.lead}>{t.map.lead}</Text>
  if (subjects.isLoading || progress.isLoading) return <Screen tab avatar title={t.subjects.title} band={band}><Loading /></Screen>

  // Axtarış baş barmağın çatdığı yerdədir (altda); toxunanda ayrıca axtarış ekranı açılır.
  const dock = (
    <Dock>
      <Pressable testID="search-open" accessibilityRole="search" accessibilityLabel={t.search.open}
        onPress={() => router.push('/search')} style={({ pressed }) => [st.search, pressed && { opacity: 0.85 }]}>
        <Icon name="search" size={20} color={colors.ivoryDim} />
        <Text style={st.searchTxt}>{t.search.open}</Text>
      </Pressable>
    </Dock>
  )

  return (
    <Screen tab avatar collapse title={t.subjects.title} band={band} dock={dock}>
      <ErrorBox message={subjects.error ? (subjects.error as Error).message : progress.error ? (progress.error as Error).message : null}
        onRetry={() => { void subjects.refetch(); void progress.refetch() }} />
      {(subjects.data ?? []).map((s, i) => {
        const p = per.get(s.id)
        const nodes = pathOf((topics.data ?? []).filter((x) => x.subject_id === s.id), rows)
        const has = nodes.length > 0
        const mastered = nodes.filter((n) => n.level === 3).length
        const fadingN = nodes.filter((n) => n.level > 0 && n.fade >= FADING).length
        const color = subjectColor(s.id)
        return (
          <RA.View key={s.id} entering={enter.list(i)}>
          <Pressable testID={`subject-${s.id}`} accessibilityRole="button"
            accessibilityLabel={has ? `${s.name}. ${t.map.mastered(mastered, nodes.length)}` : `${s.name}. ${t.subjects.soon}`}
            onPress={() => router.push({ pathname: '/room/[subject]', params: { subject: s.id } })}
            style={({ pressed }) => [st.card, pressed && { opacity: 0.85 }]}>
            <View style={st.head}>
              <SubjectTile id={s.id} size={36} />
              <Text style={st.name} numberOfLines={2}>{s.name}</Text>
              {p && p.due > 0 ? <Badge tone="gold" icon="repeat" label={t.subjects.due(p.due)} /> : null}
              <Icon name="chevron" size={18} color={colors.ivoryFaint} />
            </View>
            {has ? (
              <>
                <View style={st.grid} aria-hidden>
                  {nodes.map((n) => <MapCell key={n.id} level={n.level} color={color} fade={n.fade} />)}
                </View>
                <Text style={st.sub}>{t.map.mastered(mastered, nodes.length)}{p && p.seen ? ` · ${t.subjects.answered(p.seen, p.correct)}` : ''}</Text>
                {fadingN > 0 ? <Text testID={`fading-${s.id}`} style={[st.sub, { color: colors.goldBright, fontWeight: '700' }]}>{t.map.fading(fadingN)}</Text> : null}
              </>
            ) : <Text style={st.sub}>{t.subjects.soon}</Text>}
          </Pressable>
          </RA.View>
        )
      })}
      <MapLegend />
    </Screen>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  lead: { color: colors.onBand, fontSize: font.small, lineHeight: 20 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.lg, gap: space.md, boxShadow: '0px 1px 2px rgba(43,31,10,0.06), 0px 6px 16px rgba(43,31,10,0.07)' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  name: { flex: 1, color: colors.ivory, fontSize: font.body, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  sub: { color: colors.ivoryFaint, fontSize: font.small - 1, lineHeight: 19 },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 50, paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.lineStrong },
  searchTxt: { color: colors.ivoryDim, fontSize: font.body },
})
