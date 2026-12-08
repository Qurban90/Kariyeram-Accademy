/**
 * Əsas ekran. Yuxarıda yalnız oxunan vəziyyət (hazırlıq, seriya), ortada fənlər,
 * altda baş barmağın çatdığı yerdə tək "növbəti addım". Bütün rəqəmlər bazadan gəlir.
 */
import { useQueryClient } from '@tanstack/react-query'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { CoachMark, type TourStep } from '../../src/components/CoachMark'
import { SyncPendingRow } from '../../src/components/GuestSync'
import { Badge, ErrorBox, Group, Icon, ListRow, Loading, Meter, Screen, Section, StepDock, Text, usePalette, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { ApiFailure } from '../../src/lib/api'
import { useAuth } from '../../src/lib/auth'
import { crumb } from '../../src/lib/diag'
import { bySubject, nextStep, readiness, reviewSize } from '../../src/lib/learning'
import { progressFrom } from '../../src/lib/progress'
import { useActiveSession, useDiary, useLiveSessions, useProgress, useSubjects } from '../../src/lib/queries'
import { rescheduleReminders } from '../../src/lib/reminderSync'
import { useMyProfile } from '../../src/lib/social'
import { startTest } from '../../src/lib/startTest'
import { takeTourReplay } from '../../src/lib/tour'
import { markTourDone, readTourFlag, shouldShowTour } from '../../src/lib/tourState'
import { setView3d } from '../../src/lib/view3d'
import { font, space, type as fontType, type Palette } from '../../src/theme'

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
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [tourOn, setTourOn] = useState(false)

  const HOME_TOUR = useMemo<TourStep[]>(() => [
    { target: 'subjects', title: t.tour.subjectsTitle, body: t.tour.subjectsBody, shape: 'rect' },
    { target: 'next', title: t.tour.nextTitle, body: t.tour.nextBody, shape: 'rect' },
    { target: 'avatar', title: t.tour.avatarTitle, body: t.tour.avatarBody, shape: 'circle' },
  ], [])

  // Testdən və ya 3D turdan qayıdanda rəqəmlər təzələnir; 3D rejimi bu ekranda həmişə sönülüdür.
  useFocusEffect(useCallback(() => {
    setView3d(false)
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

  if (loading) return <Screen tab avatar title={title}><Loading /></Screen>

  const list = subjects.data ?? []
  const withContent = list.filter((s) => (per.get(s.id)?.total ?? 0) > 0)
  const name = (id: string) => list.find((s) => s.id === id)?.name ?? id
  const correct = rows.reduce((a, r) => a + r.correct, 0)
  const seen = rows.reduce((a, r) => a + r.seen, 0)
  const liveNow = (live.data ?? []).filter((s) => s.state === 'live').length
  const hasLive = (live.data ?? []).some((s) => s.state === 'live' || s.state === 'scheduled')

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null)
    try { await fn() } catch (e) { setErr(e instanceof ApiFailure ? e.message : String(e)) } finally { setBusy(false) }
  }

  // Sıra: yarımçıq test → təkrar vaxtı çatmış suallar → ilk 10 sual → ən zəif fəndə məşq.
  const step = progress.error ? null : nextStep({ active: active.data, progress: rows, subjects: list })
  let dock = null
  if (step?.kind === 'resume') {
    dock = (
      <StepDock testID="resume-test" tourId="next" title={t.home.resume} sub={t.home.resumeSub(name(step.subjectId), step.done, step.total)}
        action={t.home.resumeBtn} onPress={() => router.push({ pathname: '/test/[session]', params: { session: step.sessionId, subject: step.subjectId, from: 'home' } })} />
    )
  } else if (step?.kind === 'review') {
    dock = (
      <StepDock testID="next-step" tourId="next" title={t.home.review(step.due)} sub={t.home.reviewSub(name(step.subjectId))} action={t.home.reviewBtn} loading={busy}
        onPress={() => run(() => startTest({ subject: step.subjectId, mode: 'mixed', size: reviewSize(step.due) }, 'home'))} />
    )
  } else if (step?.kind === 'diagnostic') {
    dock = (
      <StepDock testID="next-step" tourId="next" title={t.home.diagnostic} sub={t.home.diagnosticSub(name(step.subjectId))} action={t.home.diagnosticBtn} loading={busy}
        onPress={() => run(() => startTest({ subject: step.subjectId, mode: 'mixed', size: 10 }, 'home'))} />
    )
  } else if (step?.kind === 'practice') {
    dock = (
      <StepDock testID="next-step" tourId="next" title={t.home.practice(name(step.subjectId))} sub={t.home.practiceSub(per.get(step.subjectId)?.percent ?? 0)}
        action={t.home.practiceBtn} loading={busy} onPress={() => run(() => startTest({ subject: step.subjectId, mode: 'mixed', size: 10 }, 'home'))} />
    )
  } else if (step?.kind === 'empty') {
    dock = (
      <StepDock testID="next-step" tourId="next" title={t.home.empty} sub={t.home.emptySub} action={t.home.emptyBtn} loading={progress.isFetching}
        onPress={() => { void progress.refetch(); void subjects.refetch() }} />
    )
  }

  return (
    <Screen tab avatar title={title} dock={dock}>
      {streak !== null ? (
        <Badge testID="streak" tone={streak ? 'gold' : 'neutral'} icon="flame" label={streak ? t.diary.streak(streak) : t.home.streakNone} />
      ) : null}
      <Meter testID="readiness" label={t.home.readiness} value={readiness(rows)}
        caption={seen ? t.home.readinessSub(correct, seen) : t.home.readinessNone} />

      <ErrorBox message={subjects.error ? (subjects.error as Error).message : progress.error ? (progress.error as Error).message : err}
        onRetry={subjects.error || progress.error ? () => { void subjects.refetch(); void progress.refetch() } : undefined} />

      <SyncPendingRow />

      {withContent.length > 0 ? (
        <Section title={t.home.subjects}>
          <Group>
            {withContent.map((s) => {
              const p = per.get(s.id)
              if (!p) return null
              return (
                <ListRow key={s.id} testID={`door-${s.id}`} title={s.name}
                  sub={t.home.subjectSub(p.topics, p.seen)}
                  right={(
                    <View style={st.right}>
                      <Text style={st.pct}>{p.percent}%</Text>
                      <Icon name="chevron" size={18} color={colors.ivoryFaint} />
                    </View>
                  )}
                  onPress={() => router.push({ pathname: '/room/[subject]', params: { subject: s.id } })} />
              )
            })}
          </Group>
        </Section>
      ) : null}

      {hasLive ? (
        <Group>
          <ListRow testID="door-live" title={t.hall.live} sub={liveNow ? t.home.liveNow : t.hall.liveSub}
            right={liveNow ? <Badge tone="live" dot label={t.live.liveNow} /> : undefined} onPress={() => router.push('/live')} />
        </Group>
      ) : null}

      {tourOn ? <CoachMark steps={HOME_TOUR} onClose={() => { setTourOn(false); void markTourDone() }} onUnavailable={() => setTourOn(false)} /> : null}
    </Screen>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  right: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pct: { color: colors.ivoryDim, fontFamily: fontType.semibold, fontSize: font.body, fontVariant: ['tabular-nums'] },
})
