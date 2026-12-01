/**
 * Əsas ekran. Yuxarıda yalnız oxunan vəziyyət (hazırlıq, seriya), ortada fənlər,
 * altda baş barmağın çatdığı yerdə tək "növbəti addım". Bütün rəqəmlər bazadan gəlir.
 */
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Badge, ErrorBox, Group, H, Icon, ListRow, Loading, Meter, Screen, Section, StepDock, Text, usePalette, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { ApiFailure } from '../../src/lib/api'
import { useAuth } from '../../src/lib/auth'
import { crumb } from '../../src/lib/diag'
import { bySubject, nextStep, readiness, reviewSize } from '../../src/lib/learning'
import { progressFrom } from '../../src/lib/progress'
import { hasAccess, isFreeAccess, useActiveSession, useDiary, useEnrollments, useLiveSessions, useProgress, useSubjects } from '../../src/lib/queries'
import { startTest } from '../../src/lib/startTest'
import { setView3d } from '../../src/lib/view3d'
import { font, space, type as fontType, type Palette } from '../../src/theme'

export default function Home() {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const { profile } = useAuth()
  const subjects = useSubjects()
  const progress = useProgress()
  const active = useActiveSession()
  const diary = useDiary()
  const enr = useEnrollments()
  const live = useLiveSessions()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  // Testdən və ya 3D turdan qayıdanda rəqəmlər təzələnir; 3D rejimi bu ekranda həmişə sönülüdür.
  useFocusEffect(useCallback(() => {
    setView3d(false)
    void active.refetch(); void progress.refetch(); void diary.refetch()
  }, [active.refetch, progress.refetch, diary.refetch]))

  const rows = progress.data ?? []
  const per = useMemo(() => bySubject(rows), [rows])
  const prog = useMemo(() => progressFrom(diary.data ?? []), [diary.data])
  const loading = subjects.isLoading || progress.isLoading || active.isLoading
  useEffect(() => { if (!loading) crumb('home_data', `fenn=${subjects.data?.length ?? 0} movzu=${rows.length}`) }, [loading])

  if (loading) return <Screen tab><Loading /></Screen>

  const list = subjects.data ?? []
  const name = (id: string) => list.find((s) => s.id === id)?.name ?? id
  const first = profile?.display_name?.split(' ')[0] || ''
  const total = rows.reduce((a, r) => a + r.total, 0)
  const correct = rows.reduce((a, r) => a + r.correct, 0)
  const seen = rows.reduce((a, r) => a + r.seen, 0)
  const liveNow = (live.data ?? []).filter((s) => s.state === 'live').length
  const tests = (diary.data ?? []).filter((e) => e.kind === 'test').length
  const subscribed = list.some((s) => !!hasAccess(enr.data, s.id))
  const showCode = !isFreeAccess() && !subscribed && tests >= 1

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null)
    try { await fn() } catch (e) { setErr(e instanceof ApiFailure ? e.message : String(e)) } finally { setBusy(false) }
  }

  // Sıra: yarımçıq test → təkrar vaxtı çatmış suallar → ilk 10 sual → ən zəif fəndə məşq.
  const step = progress.error ? null : nextStep({ active: active.data, progress: rows, subjects: list })
  let dock = null
  if (step?.kind === 'resume') {
    dock = (
      <StepDock testID="resume-test" label={t.home.next} title={t.home.resume} sub={t.home.resumeSub(name(step.subjectId), step.done, step.total)}
        action={t.home.resumeBtn} onPress={() => router.push({ pathname: '/test/[session]', params: { session: step.sessionId, subject: step.subjectId, from: 'home' } })} />
    )
  } else if (step?.kind === 'review') {
    dock = (
      <StepDock testID="next-step" label={t.home.next} title={t.home.review(step.due)} sub={t.home.reviewSub(name(step.subjectId))} action={t.home.reviewBtn} loading={busy}
        onPress={() => run(() => startTest({ subject: step.subjectId, mode: 'mixed', size: reviewSize(step.due) }, 'home'))} />
    )
  } else if (step?.kind === 'diagnostic') {
    dock = (
      <StepDock testID="next-step" label={t.home.next} title={t.home.diagnostic} sub={t.home.diagnosticSub(name(step.subjectId))} action={t.home.diagnosticBtn} loading={busy}
        onPress={() => run(() => startTest({ subject: step.subjectId, mode: 'mixed', size: 10 }, 'home'))} />
    )
  } else if (step?.kind === 'practice') {
    dock = (
      <StepDock testID="next-step" label={t.home.next} title={t.home.practice(name(step.subjectId))} sub={t.home.practiceSub(per.get(step.subjectId)?.percent ?? 0)}
        action={t.home.practiceBtn} loading={busy} onPress={() => run(() => startTest({ subject: step.subjectId, mode: 'mixed', size: 10 }, 'home'))} />
    )
  } else if (step?.kind === 'empty') {
    dock = (
      <StepDock testID="next-step" label={t.home.next} title={t.home.empty} sub={t.home.emptySub} action={t.home.emptyBtn} loading={progress.isFetching}
        onPress={() => { void progress.refetch(); void subjects.refetch() }} />
    )
  }

  return (
    <Screen tab dock={dock}>
      <View style={st.top}>
        <H style={st.greet}>{first ? t.hall.greeting(first) : t.home.hello}</H>
        <Badge testID="streak" tone={prog.streak ? 'gold' : 'neutral'} icon="flame" label={prog.streak ? t.diary.streak(prog.streak) : t.home.streakNone} />
      </View>
      <Meter testID="readiness" label={t.home.readiness} value={readiness(rows)}
        caption={seen ? t.home.readinessSub(correct, total) : t.home.readinessNone} />

      <ErrorBox message={subjects.error ? (subjects.error as Error).message : progress.error ? (progress.error as Error).message : err}
        onRetry={subjects.error || progress.error ? () => { void subjects.refetch(); void progress.refetch() } : undefined} />

      <Section title={t.home.subjects}>
        <Group>
          {list.map((s) => {
            const p = per.get(s.id)
            const has = (p?.total ?? 0) > 0
            return (
              <ListRow key={s.id} testID={`door-${s.id}`} title={s.name}
                sub={has ? t.home.subjectSub(p!.topics, p!.total) : t.home.subjectSoon}
                right={(
                  <View style={st.right}>
                    {has ? <Text style={st.pct}>{p!.percent}%</Text> : null}
                    <Icon name="chevron" size={18} color={colors.ivoryFaint} />
                  </View>
                )}
                onPress={() => router.push({ pathname: '/room/[subject]', params: { subject: s.id } })} />
            )
          })}
        </Group>
      </Section>

      <Group>
        <ListRow testID="door-live" title={t.hall.live} sub={liveNow ? t.home.liveNow : t.hall.liveSub}
          right={liveNow ? <Badge tone="live" dot label={t.live.liveNow} /> : undefined} onPress={() => router.push('/live')} />
        {showCode ? <ListRow testID="code-strip" title={t.home.codeStrip} sub={t.home.codeStripSub} onPress={() => router.navigate('/pack')} /> : null}
      </Group>
    </Screen>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, flexWrap: 'wrap' },
  greet: { flexShrink: 1 },
  right: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pct: { color: colors.ivoryDim, fontFamily: fontType.semibold, fontSize: font.body, fontVariant: ['tabular-nums'] },
})
