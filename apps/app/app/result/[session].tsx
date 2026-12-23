/**
 * Nəticə (ADR 0019): testdən sonra yalnız bal və növbəti addım (səhvlərə bax, növbəti mövzu). Mövzular üzrə bölgü,
 * nişanlar, paylaşma və bütün suallar həmin nəticəni Gündəlikdən (Profil) açanda görünür: `from=diary`.
 * Sualların izahı ayrıca ekrandadır (`/mistakes/[session]`). Bütün rəqəmlər serverdən gəlir.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import RA from 'react-native-reanimated'
import type Svg from 'react-native-svg'
import { BandPill } from '../../src/components/Learn'
import { Text } from '../../src/components/Text'
import { MilestoneIcon } from '../../src/components/social'
import { enter } from '../../src/components/Motion'
import { StoryCard } from '../../src/components/StoryCard'
import { Bar, Button, Card, Dock, ErrorBox, Group, H, Icon, IconButton, ListRow, Loading, P, RoomTheme, Screen, Section, Sheet, usePalette, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { maybeShowInterstitial, onTestFinished } from '../../src/lib/adsRuntime'
import { api } from '../../src/lib/api'
import { pickBonus } from '../../src/lib/bonus'
import { canShareImage, sharePng } from '../../src/lib/imageShare'
import { fmtDate } from '../../src/lib/dates'
import { examLog } from '../../src/lib/examLog'
import { tapResult } from '../../src/lib/haptics'
import { pathOf } from '../../src/lib/learning'
import { againBody, pickOf, sessionSubjects, subjectsLabel, type StartBody } from '../../src/lib/mix'
import { msTitle } from '../../src/lib/milestones'
import { isPremium } from '../../src/lib/premium'
import { refreshAfterTest, useEnrollments, useProgress, useSubjects, useTopics } from '../../src/lib/queries'
import { rescheduleReminders } from '../../src/lib/reminderSync'
import { useSettings } from '../../src/lib/settings'
import { startTest, type TestOrigin } from '../../src/lib/startTest'
import { invalidateAfter, useMyProfile } from '../../src/lib/social'
import { font, space, type as fontType, type Palette } from '../../src/theme'
import { errorMessage } from '../../src/lib/errorMsg'

function ResultInner() {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const { session, subject, from, topic, lastLost } = useLocalSearchParams<{ session: string; subject?: string; from?: string; topic?: string; lastLost?: string }>()
  /** Gündəlikdən açılıb: tam nəticə. */
  const full = from === 'diary'
  const res = useQuery({ queryKey: ['result', session], queryFn: () => api.finish(session) })
  const subjects = useSubjects()
  const topics = useTopics(subject || undefined)
  const progress = useProgress()
  const me = useMyProfile()
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const qc = useQueryClient()
  const settings = useSettings()
  const finished = useRef(false)
  const review = useQuery({ queryKey: ['review', session], queryFn: () => api.review(session), enabled: full && !!res.data && res.data.mode !== 'exam' })
  const bonus = useMemo(() => (review.data ? pickBonus(review.data.items, session) : null), [review.data, session])
  const [story, setStory] = useState(false)
  const [storyErr, setStoryErr] = useState<string | null>(null)
  const storyRef = useRef<Svg>(null)
  const buzzed = useRef(false)
  const enr = useEnrollments()
  const premium = isPremium(enr.data, new Date())

  useEffect(() => {
    if (!res.data) return
    if (!finished.current) {
      finished.current = true
      void invalidateAfter(qc, { kind: 'sessionFinish' })
        .then(() => rescheduleReminders(qc))
        .catch(() => {})
      // İrəliləyiş, gündəlik və yarımçıq sessiya bir dəfə yenilənir (profil `sessionFinish`-dədir).
      void refreshAfterTest(qc)
      // Reklam: bitən test sayılır və tam ekran reklam əvvəlcədən yüklənir (göstərilməsi çıxışdadır).
      onTestFinished(premium)
    }
    if ((res.data.milestones?.length ?? 0) > 0 && !buzzed.current) {
      buzzed.current = true
      tapResult(true)
    }
  }, [res.data, qc])

  // Fənnin yolu: neçə mövzu mənimsənib və növbəti mövzu (bitən mövzudan sonra gələn ilk açıq, mənimsənməmiş mövzu).
  // Çoxfənli testdə tək fənn yoxdur: fənn yolu və "növbəti mövzu" göstərilmir. Fənlər nəticənin mövzularından tapılır.
  const subs = useMemo(() => sessionSubjects(subject, res.data?.by_topic ?? {}, topics.data ?? []), [subject, res.data, topics.data])
  const one = subs.length === 1 ? subs[0]! : ''
  const path = useMemo(() => pathOf((topics.data ?? []).filter((x) => x.subject_id === one), progress.data ?? []), [topics.data, progress.data, one])
  const at = topic ? path.findIndex((n) => n.id === topic) : -1
  const next = (at >= 0 ? path.slice(at + 1).find((n) => n.open && n.level < 3) : undefined) ?? path.find((n) => n.current && n.id !== topic)

  if (res.isLoading) return <Screen back title={t.result.title}><Loading /></Screen>
  if (res.error || !res.data) return <Screen back title={t.result.title}><ErrorBox message={(res.error as Error)?.message} onRetry={() => res.refetch()} /></Screen>
  const r = res.data
  const exam = r.mode === 'exam'
  const ms = r.milestones ?? []
  const misses = r.wrong + r.blank
  const nameOf = (id: string) => subjects.data?.find((s) => s.id === id)?.name ?? ''
  const subjectName = subjectsLabel(subs.map(nameOf).filter(Boolean))
  const multi = subs.length > 1
  const topicName = topic ? (topics.data ?? []).find((x) => x.id === topic)?.name : undefined
  const streak = me.data?.stats?.streak_current ?? 0
  const mastered = path.filter((n) => n.level === 3).length
  const byTopic = Object.entries(r.by_topic)
  const marks = exam ? [...examLog(session).marks].sort((a, b) => a - b) : []

  const toRoom = () => {
    maybeShowInterstitial(premium)
    // Test hansı ekrandan başlanıbsa o ekran hələ altdadır: geri qayıdırıq ki, tab ikinci dəfə açılmasın.
    if ((full || from === 'room' || from === 'home' || from === 'review' || from === 'exam' || from === 'mix') && router.canGoBack()) router.back()
    else if (from === 'mix') router.replace('/mix')
    else if (from === 'review') router.replace('/review')
    else if (from === 'exam') router.replace('/exam')
    else if (from === 'home' || !subject) router.replace('/')
    else router.replace({ pathname: '/room/[subject]', params: { subject } })
  }
  const start = async (key: string, b: StartBody) => {
    if (busy) return
    setBusy(key); setErr(null)
    try {
      await startTest(b, (from ?? '') as TestOrigin | '', { replace: true })
    } catch (e) {
      setErr(errorMessage(e))
    } finally { setBusy(null) }
  }
  const shareStory = () => {
    setStoryErr(null)
    if (!canShareImage) { setStoryErr(t.story.webOnly); return }
    const svg = storyRef.current
    if (!svg) { setStoryErr(t.story.failed); return }
    try {
      svg.toDataURL((b64) => { void sharePng(b64, `karyeram-netice-${session.slice(0, 8)}`, t.story.title).then((ok) => { if (!ok) setStoryErr(t.story.failed) }) }, { width: 1080, height: 1920 })
    } catch { setStoryErr(t.story.failed) }
  }
  const seeMistakes = () => router.push({ pathname: '/mistakes/[session]', params: { session, subject: one } })
  const goNext = next && one ? () => start('next', { subject: one, mode: 'topic', topicIds: [next.id], size: 10 }) : null
  // Mövzuları tələbənin özü seçdiyi qarışıq test eyni seçimlə təkrarlanır (çoxfənlidə "yalnız səhvlərim" rejimi yoxdur).
  const pick = pickOf(session)
  const again = r.mode === 'mixed' && (multi || pick) ? againBody(pick, r.by_topic, r.total, topics.data ?? []) : null

  const heading = exam
    ? t.done.examTitle(subjectName, fmtDate(new Date().toISOString()))
    : topicName ? t.done.topicDone(topicName) : t.done.sessionDone(subjectName, t.done.modes[r.mode] ?? '')

  const top = (
    <View style={st.hero}>
      <View style={st.heroTop}>
        <IconButton testID="result-close" icon="x" label={t.common.back} onPress={toRoom} />
        <Text style={st.heading} numberOfLines={2} accessibilityRole="header">{heading}</Text>
      </View>
      <RA.View entering={enter.pop()} style={st.scoreRow} accessible accessibilityLabel={`${r.correct} / ${r.total}. ${t.done.percent(Math.round(r.percent))}`}>
        <Text style={st.score} testID="score">{r.correct}</Text>
        <Text style={st.scoreOf}>{exam ? t.done.examOf(r.total) : t.done.of(r.total)}</Text>
      </RA.View>
      {full ? <RA.View entering={enter.up(50)} style={st.pills}>
        <BandPill testID="percent" icon="target" label={t.done.percent(Math.round(r.percent))} />
        {streak > 0 ? <BandPill dark icon="flame" label={t.path.streakPill(streak)} /> : null}
      </RA.View> : null}
    </View>
  )

  const primary = misses > 0
    ? <Button testID="see-mistakes" label={t.done.seeMistakes(misses)} onPress={seeMistakes} style={st.dockBtn} />
    : goNext && !exam
      ? <Button testID="next-topic" label={t.done.nextTopic} loading={busy === 'next'} onPress={goNext} style={st.dockBtn} />
      : <Button testID="result-back" label={exam ? t.done.backExam : t.result.backHome} onPress={toRoom} style={st.dockBtn} />
  const secondary = misses > 0
    ? (goNext && !exam
        ? <Button testID="next-topic" variant="quiet" label={t.done.nextTopic} loading={busy === 'next'} onPress={goNext} />
        : <Button testID="result-back" variant="quiet" label={exam ? t.done.backExam : t.result.backHome} onPress={toRoom} />)
    : goNext && !exam ? <Button testID="result-back" variant="quiet" label={t.result.backHome} onPress={toRoom} /> : null

  return (
    <Screen top={top} dock={<Dock>{primary}{secondary}</Dock>}>
      <ErrorBox message={err} />
      {lastLost === '1' ? <P testID="last-lost" dim small>{t.result.lastLost}</P> : null}
      {full ? <>
      <RA.View entering={enter.list(2)}>
      <Group>
        <ListRow icon="repeat" title={misses > 0 ? t.done.mistakesAdded(misses) : t.done.noMistakes} />
        {!exam && one && path.length ? (
          <View style={st.pathRow}>
            <View style={st.pathHead}>
              <Icon name="flag" size={18} color={colors.goldBright} />
              <Text style={st.pathName} numberOfLines={1}>{subjectName}</Text>
              <Text style={st.pathNum}>{t.done.subjectTopics(mastered, path.length)}</Text>
            </View>
            <Bar value={(100 * mastered) / path.length} color={colors.btn} />
          </View>
        ) : null}
        {!exam && next ? <ListRow testID="next-row" icon="chevron" title={t.done.next(next.name)} onPress={goNext ?? undefined} /> : null}
        {again ? <ListRow testID="mix-again" icon="shuffle" title={t.mix.again} onPress={() => start('again', again)} /> : null}
        {r.wrong + r.blank > 0 && one && !exam ? (
          <ListRow testID="retry-mistakes" icon={again ? 'repeat' : 'shuffle'} title={t.result.retryMistakes} onPress={() => start('mis', { subject: one, mode: 'mistakes', size: 20 })} />
        ) : null}
        <ListRow testID="all-questions" icon="bookOpen" title={t.done.allQuestions}
          onPress={() => router.push({ pathname: '/mistakes/[session]', params: { session, subject: one, all: '1' } })} />
        <ListRow testID="story-open" icon="share" title={t.story.row} sub={t.story.rowSub} onPress={() => { setStoryErr(null); setStory(true) }} />
      </Group>
      </RA.View>

      {bonus ? (
        <RA.View entering={enter.list(4)}>
        <Card tone="gold" testID="bonus-card">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name="star" size={18} color={colors.goldBright} />
            <H level={3}>{t.bonus.title}</H>
          </View>
          <P dim small>{t.bonus.sub(bonus.topic)}</P>
          <P>{bonus.text}</P>
          {bonus.lawRef ? <P dim small>{t.test.lawRef}: {bonus.lawRef}</P> : null}
        </Card>
        </RA.View>
      ) : null}

      {marks.length ? <P dim small>{t.done.examMarked(marks.join(', '))}</P> : null}

      {ms.length > 0 ? (
        <Card tone="gold" testID="new-milestones">
          <H level={3}>{t.ms.newTitle}</H>
          {ms.map((m) => (
            <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <MilestoneIcon kind={m.kind} />
              <P style={{ flex: 1 }}>{msTitle(m)}</P>
            </View>
          ))}
          {settings.data ? (
            <P dim small>{settings.data.show_in_feed ? t.ms.newFeed : t.ms.newProfile}</P>
          ) : settings.isError ? (
            <P dim small>{t.ms.newProfile}</P>
          ) : null}
        </Card>
      ) : null}

      {byTopic.length > 1 || exam ? (
        <Section title={t.result.byTopic}>
          <Group>
            {byTopic.map(([id, x]) => (
              <View key={id} style={st.topicRow}>
                <View style={st.pathHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={[st.pathName, { flex: 0 }]} numberOfLines={2}>{x.name}</Text>
                    {multi ? <P dim small>{nameOf(x.subject ?? (topics.data ?? []).find((y) => y.id === id)?.subject_id ?? '')}</P> : null}
                  </View>
                  <Text style={st.pathNum}>{x.correct} / {x.total}</Text>
                </View>
                <Bar value={x.total ? (100 * x.correct) / x.total : 0} color={x.correct / Math.max(1, x.total) >= 0.7 ? colors.ok : colors.warn} />
              </View>
            ))}
          </Group>
        </Section>
      ) : null}
      </> : null}
      <Sheet testID="story-sheet" visible={story} title={t.story.title} onClose={() => setStory(false)}>
        <View style={{ alignItems: 'center' }}>
          <StoryCard ref={storyRef} width={216} data={{ heading, correct: r.correct, total: r.total, percent: r.percent, streak, exam }} />
        </View>
        <ErrorBox message={storyErr} />
        <Button testID="story-share" icon="share" label={t.story.share} onPress={shareStory} />
      </Sheet>
    </Screen>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  hero: { gap: space.md, paddingBottom: space.sm },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  heading: { flex: 1, color: colors.onBand, fontSize: font.body, fontWeight: '700', lineHeight: 21 },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 4, paddingTop: space.sm },
  score: { color: colors.onBand, fontFamily: fontType.bold, fontSize: 84, lineHeight: 92, letterSpacing: -2, fontVariant: ['tabular-nums'] },
  scoreOf: { color: colors.onBand, fontSize: 30, fontWeight: '600', opacity: 0.65, fontVariant: ['tabular-nums'] },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  dockBtn: { minHeight: 54 },
  pathRow: { paddingHorizontal: space.lg, paddingVertical: space.md + 2, gap: space.sm },
  topicRow: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm },
  pathHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pathName: { flex: 1, color: colors.ivory, fontSize: font.body - 1, fontWeight: '600' },
  pathNum: { color: colors.ivory, fontSize: font.small, fontWeight: '700', fontVariant: ['tabular-nums'] },
})

export default function Result() {
  return <RoomTheme><ResultInner /></RoomTheme>
}
