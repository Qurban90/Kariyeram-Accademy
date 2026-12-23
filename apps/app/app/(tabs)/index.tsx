/**
 * Əsas ekran (ADR 0019): yalnız fənnin adı, mövzu yolu və bir "Davam et" düyməsi. Rəqəmlər Profildəki "Nəticələrim"də,
 * qarışıq test, səhvlər və oxu zalı Təkrarda, səsli dərslər Fənlərdədir. Fənərin işığı düşən mövzu "Davam et"in açdığı mövzudur.
 */
import { useQueryClient } from '@tanstack/react-query'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { View } from 'react-native'
import { CoachMark, type TourStep } from '../../src/components/CoachMark'
import { SyncPendingRow } from '../../src/components/GuestSync'
import { MotivationSheet } from '../../src/components/MotivationSheet'
import { HomeShell } from '../../src/components/home/HomeShell'
import { PathSection } from '../../src/components/home/Road'
import { Scene } from '../../src/components/home/Scene'
import { Button, Dock, Empty, ErrorBox, Group, Icon, ListRow, Loading, Sheet, usePalette } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { crumb } from '../../src/lib/diag'
import { errorMessage } from '../../src/lib/errorMsg'
import { readHomeSubject, saveHomeSubject } from '../../src/lib/homeSubject'
import { bySubject, homeAction, nextStep, pathOf, type PathNode } from '../../src/lib/learning'
import { trackStart } from '../../src/lib/metrics'
import { activeSubjects } from '../../src/lib/mix'
import { useActiveSession, useFocusRefresh, useProgress, useSubjects, useTopics } from '../../src/lib/queries'
import { rescheduleReminders } from '../../src/lib/reminderSync'
import { useMyProfile } from '../../src/lib/social'
import { startTest } from '../../src/lib/startTest'
import { takeTourReplay } from '../../src/lib/tour'
import { markTourDone, readTourFlag, shouldShowTour } from '../../src/lib/tourState'

/** Yolda eyni anda göstərilən mövzu sayı ("buradasan"dan bir əvvəlki ilə başlayır). */
const WINDOW = 6

/** Testdən və ya başqa tabdan qayıdanda yenilənən məlumat (30 saniyədən təzədirsə sorğu getmir). */
const FOCUS_KEYS = [['active-session'], ['progress']]

/** Lokal bitmiş tur statusunu serverə təkrar göndərməyin bir dəfəlik qoruyucusu. */
let tourResent = false
/** Eyni tətbiq işləməsində turun avtomatik təkrar açılmasının qarşısını alır (yalnız təkrar izləmə bunu keçir). */
let tourShownThisRun = false

const HOME_TOUR: TourStep[] = [
  { target: 'subjects', title: t.tour.subjectsTitle, body: t.tour.subjectsBody, shape: 'rect' },
  { target: 'feed', title: t.tour.feedTitle, body: t.tour.feedBody, shape: 'rect' },
]

export default function Home() {
  const colors = usePalette()
  const { profile } = useAuth()
  const subjects = useSubjects()
  const progress = useProgress()
  const active = useActiveSession()
  const topics = useTopics()
  const qc = useQueryClient()
  const [pick, setPick] = useState<string | null>(null)
  const [pickRead, setPickRead] = useState(false)
  const [pickOpen, setPickOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [tourOn, setTourOn] = useState(false)

  // Ekranda göstərilmir: Profil dərhal açılsın, xatırlatma mətni təzə olsun və şərtlər dəyişibsə server bunu açılışda bildirsin.
  useMyProfile()
  useFocusRefresh(FOCUS_KEYS)
  useFocusEffect(useCallback(() => { void rescheduleReminders(qc) }, [qc]))
  // Axırıncı seçilmiş fənn: yol hər açılışda başqa fənnə tullanmasın.
  useEffect(() => {
    let alive = true
    void readHomeSubject().then((id) => { if (alive) { setPick((p) => p ?? id); setPickRead(true) } })
    return () => { alive = false }
  }, [])

  const rows = useMemo(() => progress.data ?? [], [progress.data])
  const list = useMemo(() => subjects.data ?? [], [subjects.data])
  const per = useMemo(() => bySubject(rows), [rows])
  const loading = subjects.isLoading || progress.isLoading || active.isLoading || !pickRead
  useEffect(() => { if (!loading) trackStart() }, [loading])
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

  const withContent = useMemo(() => list.filter((s) => (per.get(s.id)?.total ?? 0) > 0), [list, per])
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null)
    try { await fn() } catch (e) { setErr(errorMessage(e)) } finally { setBusy(false) }
  }, [])

  // Yolun fənni: tələbənin seçdiyi; seçim yoxdursa yarımçıq testin, təkrarı çatmış və ya ən zəif fənnin yolu.
  const step = loading || progress.error ? null : nextStep({ active: active.data, progress: rows, subjects: list })
  const has = (id: string | null) => !!id && withContent.some((s) => s.id === id)
  const subject = has(pick) ? pick! : step && 'subjectId' in step && has(step.subjectId) ? step.subjectId : withContent[0]?.id ?? null
  const nodes = useMemo(
    () => (subject ? pathOf((topics.data ?? []).filter((x) => x.subject_id === subject), rows) : []),
    [subject, topics.data, rows],
  )
  const curIdx = Math.max(0, nodes.findIndex((n) => n.current))
  const from = Math.max(0, Math.min(curIdx - 1, nodes.length - WINDOW))
  const shown = useMemo(() => nodes.slice(from, from + WINDOW), [nodes, from])

  const openNode = useCallback((n: PathNode) => {
    if (!subject) return
    if (!n.open) { router.push('/pack'); return }
    void run(() => startTest({ subject, mode: 'topic', topicIds: [n.id], size: 10 }, 'home'))
  }, [subject, run])
  const openRoom = useCallback(() => {
    if (subject) router.push({ pathname: '/room/[subject]', params: { subject } })
  }, [subject])
  const openPick = useCallback(() => setPickOpen(true), [])
  const choose = (id: string) => { setPick(id); setPickOpen(false); void saveHomeSubject(id) }

  // Tək əməl: bu fənnin yarımçıq testi → fənərin göstərdiyi mövzu → (hamısı mənimsənibsə) fənn üzrə qarışıq məşq.
  const act = subject && step ? homeAction({ active: active.data ? { id: active.data.id, subjects: activeSubjects(active.data) } : null, subject, nodes }) : null
  const go = () => {
    if (!act || !subject) return
    if (act.kind === 'resume') router.push({ pathname: '/test/[session]', params: { session: act.sessionId, subject: act.multi ? '' : subject, from: 'home' } })
    else if (act.kind === 'topic') openNode(act.node)
    else void run(() => startTest({ subject, mode: 'mixed', size: 10 }, 'home'))
  }
  const dock = act ? (
    <Dock>
      <Button testID={act.kind === 'resume' ? 'resume-test' : 'next-step'} label={t.common.continue} loading={busy} onPress={go}
        a11yLabel={act.kind === 'resume' ? t.home.resumeBtn : act.kind === 'topic' ? t.home.goTopic(act.node.name) : t.home.practiceBtn} />
    </Dock>
  ) : null
  const retry = () => { void subjects.refetch(); void progress.refetch() }
  const name = list.find((s) => s.id === subject)?.name ?? null

  return (
    <HomeShell scene={<Scene subject={name} loading={loading} onPick={withContent.length > 1 ? openPick : undefined} />} dock={dock}>
      <ErrorBox message={subjects.error ? (subjects.error as Error).message : progress.error ? (progress.error as Error).message : err}
        onRetry={subjects.error || progress.error ? retry : undefined} />

      <SyncPendingRow />

      {loading ? <Loading /> : subject ? (
        shown.length
          ? <PathSection subjectId={subject} nodes={shown} before={from > 0} after={from + shown.length < nodes.length} onPick={openNode} onOpenRoom={openRoom} />
          : <Loading />
      ) : step?.kind === 'empty' ? <Empty testID="home-empty" headingLevel={2} icon="book" title={t.home.empty} sub={t.home.emptySub} action={t.home.emptyBtn} onAction={retry} /> : null}

      <Sheet testID="subject-sheet" visible={pickOpen} title={t.home.pickTitle} onClose={() => setPickOpen(false)}>
        <Group>
          {withContent.map((x) => (
            <ListRow key={x.id} testID={`path-subject-${x.id}`} title={x.name} label={x.id === subject ? `${x.name}, ${t.welcome.selected}` : x.name}
              right={x.id === subject ? <Icon name="check" size={20} color={colors.goldBright} /> : <View />} onPress={() => choose(x.id)} />
          ))}
        </Group>
      </Sheet>

      <MotivationSheet ready={!!act && act.kind !== 'resume' && !tourOn && !busy} onStart={go} />

      {tourOn ? <CoachMark steps={HOME_TOUR} onClose={() => { setTourOn(false); void markTourDone() }} onUnavailable={() => setTourOn(false)} /> : null}
    </HomeShell>
  )
}
