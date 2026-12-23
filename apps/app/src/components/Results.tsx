/**
 * "Nəticələrim" (Profil, ADR 0019): tələbənin bütün rəqəmləri yalnız buradadır. İmtahana qalan gün, hazırlıq faizi,
 * seriya, son 7 gün və ümumi saylar. Digər ekranlarda bunlar təkrarlanmır. Bütün saylar bazadan gəlir.
 */
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import { t } from '../i18n/az'
import { fmtInt, fmtStudy } from '../lib/dates'
import { daysUntil, maskDate, parseDate, useExamDate } from '../lib/examDate'
import { weekOf, weekSummary } from '../lib/homeWeek'
import { readiness } from '../lib/learning'
import { bakuDate, progressFrom } from '../lib/progress'
import { useDiary, useFocusRefresh, useProgress } from '../lib/queries'
import type { ProfileView } from '../lib/social'
import { font, radius, space, touch, type as fontType, type Palette } from '../theme'
import { StreakFreezeSheet } from './StreakFreeze'
import { StatGrid } from './social'
import { Bar, Button, Card, Divider, Field, Group, Icon, ListRow, Section, Sheet, Text, usePalette, useSheet } from './ui'

/** Vebdə `text` rolu yoxdur və rolsuz `div`-in etiketi oxunmur; `image` orada `role="img"` olur. */
const WEEK_ROLE = Platform.OS === 'web' ? 'image' as const : 'text' as const
const HIDE = Platform.OS === 'web' ? { 'aria-hidden': true } : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const }
const FOCUS_KEYS = [['progress'], ['diary'], ['profile', 'me']]

/** `stats`: serverin statistikası; `null` = alınmadı (o halda seriya gündəlikdən hesablanır, ümumi saylar göstərilmir). */
export function Results({ stats }: { stats: ProfileView['stats'] | null }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const progress = useProgress()
  const diary = useDiary()
  const exam = useExamDate()
  const [freezeOpen, setFreezeOpen] = useState(false)
  const [dateOpen, setDateOpen] = useState(false)
  const [dateTxt, setDateTxt] = useState('')
  const [dateErr, setDateErr] = useState<string | null>(null)
  useFocusRefresh(FOCUS_KEYS)

  const entries = diary.data
  const today = bakuDate(Date.now())
  const week = useMemo(() => (entries ? weekOf(entries, new Date(`${today}T12:00:00+04:00`)) : null), [entries, today])
  const sum = week ? weekSummary(week) : null
  const last = week?.[week.length - 1]
  const weekText = sum ? t.home.weekA11y(sum.activeDays ? t.home.weekSum(sum.activeDays, sum.answered) : t.home.weekNone, last?.answered ?? 0, last?.tests ?? 0) : ''
  const pct = progress.data ? Math.max(0, Math.min(100, Math.round(readiness(progress.data)))) : null
  const streak = stats ? stats.streak_current : progressFrom(entries ?? []).streak
  const streakText = streak > 0 ? t.path.streakPill(streak) : t.home.streakNone
  const days = exam.date ? daysUntil(exam.date) : null
  const openDate = () => { setDateTxt(''); setDateErr(null); setDateOpen(true) }
  const saveDate = () => {
    const iso = parseDate(dateTxt)
    if (!iso) { setDateErr(t.welcome.dateBad); return }
    void exam.set(iso); setDateOpen(false)
  }

  return (
    <Section title={t.profile.results} testID="results">
      <Card>
        <View style={s.metrics}>
          <Pressable testID="exam-date" accessibilityRole="button" accessibilityLabel={days === null ? t.home.examSet : `${t.home.examIn(days)}. ${t.home.examEdit}`} onPress={openDate}
            style={({ pressed }) => [s.metric, pressed && { opacity: 0.7 }]}>
            {days === null || days <= 0 ? (
              <>
                <Icon name={days === null ? 'calendar' : 'flag'} size={24} color={colors.goldBright} />
                <Text style={s.link}>{days === null ? t.home.examSet : t.home.examToday}</Text>
              </>
            ) : (
              <>
                <Text style={s.no}>{days}</Text>
                <Text style={s.cap}>{t.home.examDays}</Text>
              </>
            )}
          </Pressable>
          <View style={s.rule} />
          <View testID="readiness" style={s.metric} accessible accessibilityRole="progressbar"
            accessibilityLabel={pct === null ? t.home.readinessError : `${t.home.readiness}: ${pct}%`} accessibilityValue={{ min: 0, max: 100, now: pct ?? 0 }}>
            <Text style={s.no}>{pct === null ? '–' : `${pct}%`}</Text>
            <Text style={s.cap}>{t.home.readiness}</Text>
            <Bar value={pct ?? 0} color={colors.gold} />
          </View>
        </View>
        <Divider />
        <View style={s.weekHead}>
          <Text style={s.weekCap}>{t.home.week}</Text>
          <Pressable testID="streak-open" accessibilityRole="button" accessibilityLabel={`${streakText}. ${t.freeze.open}`} disabled={!stats} onPress={() => setFreezeOpen(true)}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <View testID="streak" style={[s.pill, streak > 0 && { backgroundColor: colors.band }]}>
              <Icon name="flame" size={16} color={streak > 0 ? colors.onBand : colors.ivoryFaint} strokeWidth={2} />
              <Text style={[s.pillTxt, streak > 0 && { color: colors.onBand }]}>{streakText}</Text>
            </View>
          </Pressable>
        </View>
        <View testID="week" style={s.week} accessible={!!week} accessibilityRole={week ? WEEK_ROLE : undefined} accessibilityLabel={week ? weekText : undefined}>
          {(week ?? SKELETON).map((d, i) => {
            const on = d !== null && d.tests > 0
            return (
              <View key={d?.date ?? i} style={s.day} {...HIDE}>
                <Text style={[s.dayTxt, d?.today && { color: colors.ivory, fontWeight: '700' }]} numberOfLines={1}>{d === null ? ' ' : d.today ? t.home.today : t.home.weekdays[d.weekday]}</Text>
                <View style={[s.dot, on && s.dotOn, !on && d?.today && { borderColor: colors.goldBright }]}>
                  {!on ? null : d.answered > 0
                    ? <Text style={s.dotNo}>{d.answered > 99 ? '99+' : d.answered}</Text>
                    : <Icon name="check" size={14} color={colors.onGold} strokeWidth={2.6} />}
                </View>
              </View>
            )
          })}
        </View>
        {stats ? (
          <>
            <Divider />
            <View testID="stats">
              <StatGrid items={[
                { value: fmtInt(stats.answered_total), label: t.profile.statSolved, testID: 'stat-solved' },
                { value: fmtInt(stats.correct_total ?? 0), label: t.profile.statCorrect, testID: 'stat-correct' },
                { value: fmtStudy(stats.study_minutes), label: t.profile.statStudy, testID: 'stat-study' },
                { value: fmtInt(stats.konspekt_opened), label: t.profile.statKonspekt, testID: 'stat-konspekt' },
              ]} />
            </View>
          </>
        ) : null}
      </Card>
      <Group>
        <ListRow testID="go-diary" icon="notebook" title={t.hall.diary} sub={t.hall.diarySub} onPress={() => router.push('/diary')} />
        <ListRow testID="go-board" icon="trophy" title={t.hall.board} sub={t.hall.boardSub} onPress={() => router.push('/board')} />
      </Group>

      <StreakFreezeSheet visible={freezeOpen} onClose={() => setFreezeOpen(false)} stats={stats ?? undefined} />
      <Sheet testID="exam-date-sheet" visible={dateOpen} title={t.welcome.dateQ} onClose={() => setDateOpen(false)}>
        <Field testID="exam-date-field" label={t.welcome.dateLabel} placeholder="24.01.2027" value={dateTxt} error={dateErr} keyboardType="number-pad" maxLength={10}
          onChangeText={(v) => { setDateTxt(maskDate(v)); setDateErr(null) }} />
        <Button testID="exam-date-save" label={t.common.save} disabled={dateTxt.length < 10} onPress={saveDate} />
        {exam.date ? <Button testID="exam-date-clear" variant="quiet" label={t.home.examClear} onPress={() => { void exam.set(null); setDateOpen(false) }} /> : null}
      </Sheet>
    </Section>
  )
}

const SKELETON: null[] = [null, null, null, null, null, null, null]

const makeS = (colors: Palette) => StyleSheet.create({
  metrics: { flexDirection: 'row', alignItems: 'stretch', gap: space.lg },
  metric: { flex: 1, minWidth: 0, minHeight: touch + 20, justifyContent: 'center', gap: 4 },
  no: { color: colors.ivory, fontFamily: fontType.display, fontSize: 36, lineHeight: 40, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  cap: { color: colors.ivoryDim, fontSize: font.small, lineHeight: 18 },
  link: { color: colors.goldBright, fontSize: font.small + 1, lineHeight: 20, fontWeight: '700' },
  rule: { width: 1, backgroundColor: colors.line },
  weekHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  weekCap: { color: colors.ivoryDim, fontSize: font.small, fontWeight: '600' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.surfaceHi },
  pillTxt: { color: colors.ivoryDim, fontSize: font.small - 1, fontWeight: '700' },
  week: { flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', gap: 6 },
  dayTxt: { color: colors.ivoryDim, fontSize: font.tiny, lineHeight: 16, fontWeight: '500' },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.lineStrong },
  dotOn: { borderWidth: 0, backgroundColor: colors.accent },
  dotNo: { color: colors.onGold, fontSize: font.tiny, fontWeight: '700', fontVariant: ['tabular-nums'] },
})
