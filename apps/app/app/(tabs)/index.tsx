/**
 * Əsas ekran (ADR 0017, "fənərin işığında yol"): yuxarıda tünd göy səhnə (imtahana qalan gün, hazırlıq, seriya, son 7 gün),
 * səhnədən davam edən mövzu yolu (fənərin işığı "sən buradasan" mövzusuna düşür), tez keçidlər və altda baş barmağın
 * çatdığı yerdə tək "növbəti addım". Bütün rəqəmlər bazadan gəlir; əlavə sorğu yoxdur (mövcud hook-lar və keş).
 */
import { useQueryClient } from '@tanstack/react-query'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CoachMark, type TourStep } from '../../src/components/CoachMark'
import { SyncPendingRow } from '../../src/components/GuestSync'
import { HomeShell } from '../../src/components/home/HomeShell'
import { QuickLinks } from '../../src/components/home/QuickLinks'
import { PathSection } from '../../src/components/home/Road'
import { Scene } from '../../src/components/home/Scene'
import { StreakFreezeSheet } from '../../src/components/StreakFreeze'
import { Button, ErrorBox, Field, Loading, Sheet, StepDock } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { crumb } from '../../src/lib/diag'
import { errorMessage } from '../../src/lib/errorMsg'
import { daysUntil, maskDate, parseDate, useExamDate } from '../../src/lib/examDate'
import { lastMistakes, weekOf, weekSummary } from '../../src/lib/homeWeek'
import { bySubject, nextStep, pathOf, readiness, reviewSize, type PathNode } from '../../src/lib/learning'
import { bakuDate, progressFrom } from '../../src/lib/progress'
import { useActiveSession, useCachedVoicedLessons, useDiary, useFocusRefresh, useLiveSessions, useProgress, useSubjects, useTopics } from '../../src/lib/queries'
import { rescheduleReminders } from '../../src/lib/reminderSync'
import { useMyProfile } from '../../src/lib/social'
import { activeSubjects, subjectsLabel } from '../../src/lib/mix'
import { startTest } from '../../src/lib/startTest'
import { takeTourReplay } from '../../src/lib/tour'
import { markTourDone, readTourFlag, shouldShowTour } from '../../src/lib/tourState'

/** Yolda eyni anda göstərilən mövzu sayı ("buradasan"dan bir əvvəlki ilə başlayır). */
const WINDOW = 6

/** Testdən və ya başqa tabdan qayıdanda yenilənən məlumat (30 saniyədən təzədirsə sorğu getmir). */
const FOCUS_KEYS = [['active-session'], ['progress'], ['diary'], ['profile', 'me']]

/** Lokal bitmiş tur statusunu serverə təkrar göndərməyin bir dəfəlik qoruyucusu. */
let tourResent = false
/** Eyni tətbiq işləməsində turun avtomatik təkrar açılmasının qarşısını alır (yalnız təkrar izləmə bunu keçir). */
let tourShownThisRun = false

export default function Home() {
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
  useFocusRefresh(FOCUS_KEYS)
  useFocusEffect(useCallback(() => { void rescheduleReminders(qc) }, [qc]))

  const rows = useMemo(() => progress.data ?? [], [progress.data])
  const list = useMemo(() => subjects.data ?? [], [subjects.data])
  const per = useMemo(() => bySubject(rows), [rows])
  const entries = diary.data
  const prog = useMemo(() => progressFrom(entries ?? []), [entries])
  // Son 7 gün və son testin səhvləri gündəlikdən (yüklənmiş keş); gün dəyişəndə yenidən hesablanır.
  const today = bakuDate(Date.now())
  const week = useMemo(() => (entries ? weekOf(entries, new Date(`${today}T12:00:00+04:00`)) : null), [entries, today])
  const mistakes = useMemo(() => (entries ? lastMistakes(entries) : null), [entries])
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

  const withContent = useMemo(() => list.filter((s) => (per.get(s.id)?.total ?? 0) > 0), [list, per])
  const name = (id: string) => list.find((s) => s.id === id)?.name ?? id
  const correct = rows.reduce((a, r) => a + r.correct, 0)
  const seen = rows.reduce((a, r) => a + r.seen, 0)
  const liveNow = (live.data ?? []).some((s) => s.state === 'live')
  const hasLive = (live.data ?? []).some((s) => s.state === 'live' || s.state === 'scheduled')

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null)
    try { await fn() } catch (e) { setErr(errorMessage(e)) } finally { setBusy(false) }
  }, [])

  // Sıra: yarımçıq test → təkrar vaxtı çatmış suallar → ilk 10 sual → ən zəif fəndə məşq.
  const step = loading || progress.error ? null : nextStep({ active: active.data, progress: rows, subjects: list })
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
  const nodes = useMemo(
    () => (pathSubject ? pathOf((topics.data ?? []).filter((x) => x.subject_id === pathSubject), rows) : []),
    [pathSubject, topics.data, rows],
  )
  const curIdx = Math.max(0, nodes.findIndex((n) => n.current))
  const from = Math.max(0, Math.min(curIdx - 1, nodes.length - WINDOW))
  const shown = useMemo(() => nodes.slice(from, from + WINDOW), [nodes, from])
  const rest = nodes.length - (from + shown.length)
  const openNode = useCallback((n: PathNode) => {
    if (!pathSubject) return
    if (!n.open) { router.push('/pack'); return }
    void run(() => startTest({ subject: pathSubject, mode: 'topic', topicIds: [n.id], size: 10 }, 'home'))
  }, [pathSubject, run])
  const openRoom = useCallback(() => {
    if (pathSubject) router.push({ pathname: '/room/[subject]', params: { subject: pathSubject } })
  }, [pathSubject])

  // Tez keçidlər: saylar artıq yüklənmiş irəliləyişdən, gündəlikdən və (fənn otağı açılıbsa) səsli dərslərin keşindən.
  const mix = useMemo(() => {
    const open = rows.filter((r) => r.open && r.total > 0)
    return open.length ? { subjects: new Set(open.map((r) => r.subject_id)).size, topics: open.length } : null
  }, [rows])
  const cachedLessons = useCachedVoicedLessons(pathSubject ?? '').data
  const lessonCount = cachedLessons ? cachedLessons.length : null
  const pathName = pathSubject ? name(pathSubject) : ''
  const lessons = useMemo(() => (pathSubject && lessonCount !== 0 ? { subject: pathName, count: lessonCount } : null), [pathSubject, pathName, lessonCount])
  const quickMistakes = useMemo(() => (mistakes ? { wrong: mistakes.wrong, blank: mistakes.blank } : null), [mistakes])
  const quickLive = useMemo(() => (hasLive ? { now: liveNow } : null), [hasLive, liveNow])
  const goMix = useCallback(() => router.push('/mix'), [])
  const goLive = useCallback(() => router.push('/live'), [])
  const goMistakes = useCallback(() => {
    if (mistakes) router.push({ pathname: '/mistakes/[session]', params: { session: mistakes.session } })
  }, [mistakes])

  const openStreak = useCallback(() => setFreezeOpen(true), [])
  const openExam = useCallback(() => { setDateTxt(''); setDateErr(null); setDateOpen(true) }, [])
  const sum = week ? weekSummary(week) : null
  const weekText = sum ? (sum.activeDays ? t.home.weekSum(sum.activeDays, sum.answered) : t.home.weekNone) : ''
  const failed = !!progress.error && !rows.length

  const scene = (
    <Scene title={title} loading={loading}
      streak={streak} streakOpens={!!me.data?.stats} onStreak={openStreak}
      examDays={exam.date ? daysUntil(exam.date) : null} onExam={openExam}
      readiness={failed ? null : readiness(rows)} readinessCaption={seen ? t.home.readinessSub(correct, seen) : t.home.readinessNone}
      week={week} weekA11y={week ? t.home.weekA11y(weekText, week[week.length - 1]?.answered ?? 0, week[week.length - 1]?.tests ?? 0) : ''} />
  )

  return (
    <HomeShell scene={scene} dock={dock}>
      <ErrorBox message={subjects.error ? (subjects.error as Error).message : progress.error ? (progress.error as Error).message : err}
        onRetry={subjects.error || progress.error ? () => { void subjects.refetch(); void progress.refetch() } : undefined} />

      <SyncPendingRow />

      {loading ? <Loading /> : pathSubject ? (
        shown.length ? (
          <PathSection subjectId={pathSubject} subjectName={pathName} subjects={withContent} nodes={shown} start={from} rest={rest}
            onPick={openNode} onSubject={setPick} onOpenRoom={openRoom} />
        ) : <Loading />
      ) : null}

      {loading ? null : (
        <QuickLinks mix={mix} lessons={lessons} mistakes={quickMistakes} live={quickLive}
          onMix={goMix} onLessons={openRoom} onMistakes={goMistakes} onLive={goLive} />
      )}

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
    </HomeShell>
  )
}
