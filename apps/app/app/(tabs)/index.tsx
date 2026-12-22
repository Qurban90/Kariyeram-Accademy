/**
 * Əsas ekran (ADR 0013): qızılı zolaqda seriya və hazırlıq, ortada fənnin mövzu yolu ("sən buradasan"),
 * altda baş barmağın çatdığı yerdə tək "növbəti addım". Bütün rəqəmlər bazadan gəlir.
 */
import { useQueryClient } from '@tanstack/react-query'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import { CoachMark, type TourStep } from '../../src/components/CoachMark'
import { SyncPendingRow } from '../../src/components/GuestSync'
import { BandMeter, BandPill, TopicPath } from '../../src/components/Learn'
import { StreakFreezeSheet } from '../../src/components/StreakFreeze'
import { Badge, Button, Chip, ErrorBox, Field, Group, ListRow, Loading, Screen, Sheet, StepDock, Text, usePalette, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { crumb } from '../../src/lib/diag'
import { errorMessage } from '../../src/lib/errorMsg'
import { daysUntil, maskDate, parseDate, useExamDate } from '../../src/lib/examDate'
import { bySubject, nextStep, pathOf, readiness, reviewSize, type PathNode } from '../../src/lib/learning'
import { progressFrom } from '../../src/lib/progress'
import { useActiveSession, useDiary, useLiveSessions, useProgress, useSubjects, useTopics } from '../../src/lib/queries'
import { rescheduleReminders } from '../../src/lib/reminderSync'
import { useMyProfile } from '../../src/lib/social'
import { activeSubjects, subjectsLabel } from '../../src/lib/mix'
import { startTest } from '../../src/lib/startTest'
import { takeTourReplay } from '../../src/lib/tour'
import { markTourDone, readTourFlag, shouldShowTour } from '../../src/lib/tourState'
import { font, space, touch, type as fontType, type Palette } from '../../src/theme'

/** Zolaqdakı nişanlar 32 px hündürdür: toxunma sahəsi 44-ə genişlənir, görünüş dəyişmir (D-704). */
const PILL_HIT = { top: 6, bottom: 6 }
/** Mövzu yolunun başlığı 2-ci səviyyədir: ekranın 1-ci səviyyəli başlığı salamlamadır (`Screen title`). Səviyyə yalnız vebdə ötürülür. */
const H2 = Platform.OS === 'web' ? { 'aria-level': 2 } : {}

/** Lokal bitmiş tur statusunu serverə təkrar göndərməyin bir dəfəlik qoruyucusu. */
let tourResent = false
/** Eyni tətbiq işləməsində turun avtomatik təkrar açılmasının qarşısını alır (yalnız təkrar izləmə bunu keçir). */
let tourShownThisRun = false

export default function Home() {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const { profile } = useAuth()
  const subjects = useSubjects()
  const progress = useProgress()
  const active = useActiveSession()
  const diary = useDiary()
  const live = useLiveSessions()
  const me = useMyProfile()
  const topics = useTopics()
  const qc = useQueryClient()
  const [pick, setPick] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [tourOn, setTourOn] = useState(false)
  const [freezeOpen, setFreezeOpen] = useState(false)
  const exam = useExamDate()
  const [dateOpen, setDateOpen] = useState(false)
  const [dateTxt, setDateTxt] = useState('')
  const [dateErr, setDateErr] = useState<string | null>(null)

  const HOME_TOUR = useMemo<TourStep[]>(() => [
    { target: 'subjects', title: t.tour.subjectsTitle, body: t.tour.subjectsBody, shape: 'rect' },
    { target: 'feed', title: t.tour.feedTitle, body: t.tour.feedBody, shape: 'rect' },
    { target: 'avatar', title: t.tour.avatarTitle, body: t.tour.avatarBody, shape: 'circle' },
  ], [])

  // Testdən qayıdanda rəqəmlər təzələnir.
  useFocusEffect(useCallback(() => {
    void active.refetch(); void progress.refetch(); void diary.refetch(); void me.refetch()
    void rescheduleReminders(qc)
  }, [active.refetch, progress.refetch, diary.refetch, me.refetch, qc]))

  const rows = progress.data ?? []
  const per = useMemo(() => bySubject(rows), [rows])
  const prog = useMemo(() => progressFrom(diary.data ?? []), [diary.data])
  const serverStreak = me.data?.stats ? me.data.stats.streak_current : null
  const streak: number | null = serverStreak !== null ? serverStreak : (me.isError || (me.data && !me.data.stats)) ? prog.streak : null
  const loading = subjects.isLoading || progress.isLoading || active.isLoading
  useEffect(() => { if (!loading) crumb('home_data', `fenn=${subjects.data?.length ?? 0} movzu=${rows.length}`) }, [loading])

  // Bələdçi turu: yeni hesabda bir dəfə avtomatik, ya da Kabinetdəki "Təkrar izlə" ilə açılır.
  useFocusEffect(useCallback(() => {
    if (loading || !profile) return
    let focused = true
    let timer: ReturnType<typeof setTimeout> | null = null
    const doneAt = profile.tour_done_at
    const legacy = profile.legacy_schema
    void readTourFlag().then((local) => {
      if (!focused) return
      if (local === '1' && !doneAt && !legacy && !tourResent) {
        tourResent = true
        void markTourDone()
      }
      timer = setTimeout(() => {
        if (!focused) return
        const replay = takeTourReplay()
        if (replay || (!tourShownThisRun && shouldShowTour(doneAt, local))) {
          tourShownThisRun = true
          setTourOn(true)
        }
      }, 500)
    })
    return () => {
      focused = false
      if (timer !== null) clearTimeout(timer)
    }
  }, [loading, profile?.tour_done_at, profile?.legacy_schema]))

  const first = profile?.display_name?.split(' ')[0] || ''
  const title = first ? t.hall.greeting(first) : t.home.hello

  if (loading) return <Screen tab avatar title={title} band={null}><Loading /></Screen>

  const list = subjects.data ?? []
  const withContent = list.filter((s) => (per.get(s.id)?.total ?? 0) > 0)
  const name = (id: string) => list.find((s) => s.id === id)?.name ?? id
  const correct = rows.reduce((a, r) => a + r.correct, 0)
  const seen = rows.reduce((a, r) => a + r.seen, 0)
  const liveNow = (live.data ?? []).filter((s) => s.state === 'live').length
  const hasLive = (live.data ?? []).some((s) => s.state === 'live' || s.state === 'scheduled')

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null)
    try { await fn() } catch (e) { setErr(errorMessage(e)) } finally { setBusy(false) }
  }

  // Sıra: yarımçıq test → təkrar vaxtı çatmış suallar → ilk 10 sual → ən zəif fəndə məşq.
  const step = progress.error ? null : nextStep({ active: active.data, progress: rows, subjects: list })
  let dock = null
  if (step?.kind === 'resume') {
    // Çoxfənli qarışıq test: bir fənnin adı yazılmır, test ekranına da tək fənn ötürülmür.
    const subs = active.data ? activeSubjects(active.data) : [step.subjectId]
    const multi = subs.length > 1
    const what = multi ? t.mix.resume(subjectsLabel(subs.map(name))) : name(step.subjectId)
    dock = (
      <StepDock testID="resume-test" title={t.home.resume} sub={t.home.resumeSub(what, step.done, step.total)}
        action={t.home.resumeBtn} onPress={() => router.push({ pathname: '/test/[session]', params: { session: step.sessionId, subject: multi ? '' : step.subjectId, from: 'home' } })} />
    )
  } else if (step?.kind === 'review') {
    dock = (
      <StepDock testID="next-step" title={t.home.review(step.due)} sub={t.home.reviewSub(name(step.subjectId))} action={t.home.reviewBtn} loading={busy}
        onPress={() => run(() => startTest({ subject: step.subjectId, mode: 'mixed', size: reviewSize(step.due) }, 'home'))} />
    )
  } else if (step?.kind === 'diagnostic') {
    dock = (
      <StepDock testID="next-step" title={t.home.diagnostic} sub={t.home.diagnosticSub(name(step.subjectId))} action={t.home.diagnosticBtn} loading={busy}
        onPress={() => run(() => startTest({ subject: step.subjectId, mode: 'mixed', size: 10 }, 'home'))} />
    )
  } else if (step?.kind === 'practice') {
    dock = (
      <StepDock testID="next-step" title={t.home.practice(name(step.subjectId))} sub={t.home.practiceSub(per.get(step.subjectId)?.percent ?? 0)}
        action={t.home.practiceBtn} loading={busy} onPress={() => run(() => startTest({ subject: step.subjectId, mode: 'mixed', size: 10 }, 'home'))} />
    )
  } else if (step?.kind === 'empty') {
    dock = (
      <StepDock testID="next-step" title={t.home.empty} sub={t.home.emptySub} action={t.home.emptyBtn} loading={progress.isFetching}
        onPress={() => { void progress.refetch(); void subjects.refetch() }} />
    )
  }

  // Yol: seçilmiş fənn (defolt: növbəti addımın fənni, yoxsa məzmunu olan ilk fənn).
  const pathSubject = (pick && withContent.some((s) => s.id === pick) ? pick : null)
    ?? (step && 'subjectId' in step && withContent.some((s) => s.id === step.subjectId) ? step.subjectId : withContent[0]?.id ?? null)
  const nodes = pathSubject ? pathOf((topics.data ?? []).filter((x) => x.subject_id === pathSubject), rows) : []
  const curIdx = Math.max(0, nodes.findIndex((n) => n.current))
  const from = Math.max(0, Math.min(curIdx - 1, nodes.length - 6))
  const shown = nodes.slice(from, from + 6)
  const rest = nodes.length - (from + shown.length)
  const openNode = (n: PathNode) => {
    if (!pathSubject) return
    if (!n.open) { router.push('/pack'); return }
    void run(() => startTest({ subject: pathSubject, mode: 'topic', topicIds: [n.id], size: 10 }, 'home'))
  }

  const band = (
    <>
      <View style={st.pills}>
        {streak !== null ? (
          <Pressable testID="streak-open" accessibilityRole="button" accessibilityLabel={`${streak ? t.path.streakPill(streak) : t.home.streakNone}. ${t.freeze.open}`}
            disabled={!me.data?.stats} onPress={() => setFreezeOpen(true)} hitSlop={PILL_HIT}>
            <BandPill testID="streak" dark={streak > 0} icon="flame" label={streak ? t.path.streakPill(streak) : t.home.streakNone} />
          </Pressable>
        ) : null}
        <Pressable testID="exam-date" accessibilityRole="button" hitSlop={PILL_HIT} onPress={() => { setDateTxt(''); setDateErr(null); setDateOpen(true) }}
          accessibilityLabel={exam.date ? t.home.examIn(daysUntil(exam.date)) : t.home.examSet}>
          <BandPill icon="calendar" label={exam.date ? t.home.examIn(daysUntil(exam.date)) : t.home.examSet} />
        </Pressable>
        {liveNow ? <BandPill icon="volume" label={t.home.liveNow} /> : null}
      </View>
      <BandMeter testID="readiness" label={t.home.readiness} value={readiness(rows)}
        caption={seen ? t.home.readinessSub(correct, seen) : t.home.readinessNone} />
    </>
  )

  return (
    <Screen tab avatar title={title} dock={dock} band={band}>
      <ErrorBox message={subjects.error ? (subjects.error as Error).message : progress.error ? (progress.error as Error).message : err}
        onRetry={subjects.error || progress.error ? () => { void subjects.refetch(); void progress.refetch() } : undefined} />

      <SyncPendingRow />

      {pathSubject ? (
        <View style={{ gap: space.md }}>
          <View style={st.pathHead}>
            <Text accessibilityRole="header" {...H2} style={st.pathTitle} numberOfLines={1}>{t.path.title(name(pathSubject))}</Text>
            <Pressable testID={`door-${pathSubject}`} accessibilityRole="link" accessibilityLabel={t.path.openRoom} style={{ minHeight: touch, justifyContent: 'center' }}
              onPress={() => router.push({ pathname: '/room/[subject]', params: { subject: pathSubject } })}>
              <Text style={st.link}>{t.path.openRoom}</Text>
            </Pressable>
          </View>
          {withContent.length > 1 ? (
            <View style={st.chips}>
              {withContent.map((s) => <Chip key={s.id} testID={`path-subject-${s.id}`} label={s.name} selected={s.id === pathSubject} onPress={() => setPick(s.id)} />)}
            </View>
          ) : null}
          {shown.length ? <TopicPath nodes={shown} start={from} onPick={openNode} /> : <Loading />}
          {rest > 0 ? <Text style={st.more}>{t.path.more(rest)}</Text> : null}
        </View>
      ) : null}

      {hasLive ? (
        <Group>
          <ListRow testID="door-live" title={t.hall.live} sub={liveNow ? t.home.liveNow : t.hall.liveSub}
            right={liveNow ? <Badge tone="live" dot label={t.live.liveNow} /> : undefined} onPress={() => router.push('/live')} />
        </Group>
      ) : null}

      <StreakFreezeSheet visible={freezeOpen} onClose={() => setFreezeOpen(false)} stats={me.data?.stats} />
      <Sheet testID="exam-date-sheet" visible={dateOpen} title={t.welcome.dateQ} onClose={() => setDateOpen(false)}>
        <Field testID="exam-date-field" label={t.welcome.dateLabel} placeholder="24.01.2027" value={dateTxt} error={dateErr} keyboardType="number-pad" maxLength={10}
          onChangeText={(v) => { setDateTxt(maskDate(v)); setDateErr(null) }} />
        <Button testID="exam-date-save" label={t.common.save} disabled={dateTxt.length < 10} onPress={() => {
          const iso = parseDate(dateTxt)
          if (!iso) { setDateErr(t.welcome.dateBad); return }
          void exam.set(iso); setDateOpen(false)
        }} />
        {exam.date ? <Button testID="exam-date-clear" variant="quiet" label={t.home.examClear} onPress={() => { void exam.set(null); setDateOpen(false) }} /> : null}
      </Sheet>

      {tourOn ? <CoachMark steps={HOME_TOUR} onClose={() => { setTourOn(false); void markTourDone() }} onUnavailable={() => setTourOn(false)} /> : null}
    </Screen>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pathHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  pathTitle: { flex: 1, color: colors.ivory, fontFamily: fontType.display, fontSize: 18, letterSpacing: -0.2 },
  link: { color: colors.goldBright, fontWeight: '700', fontSize: font.small, paddingVertical: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  more: { color: colors.ivoryFaint, fontSize: font.small, paddingLeft: 56 },
})
