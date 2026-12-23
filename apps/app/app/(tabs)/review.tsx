/**
 * Təkrar: bu gün unudulmaq üzrə olan suallar (FSRS növbəsi), son cavabı səhv olanlar və ən zəif mövzular.
 * Ən yuxarıda yarımçıq test, qarışıq test və oxu zalı. Zəif mövzuların faizi burada yox, Gündəlikdədir (ADR 0019). Əsas əməl (təkrara başla) altda sabitdir; qalan sətirlər hədəfli məşq başladır.
 */
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { StyleSheet } from 'react-native'
import { Badge, Empty, ErrorBox, Group, ListRow, Loading, Screen, Section, StepDock, Text, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { bySubject, reviewSize } from '../../src/lib/learning'
import { activeSubjects, subjectsLabel } from '../../src/lib/mix'
import { useActiveSession, useDiary, useFocusRefresh, useLiveSessions, useProgress, useSubjects, useTopics } from '../../src/lib/queries'
import { startTest } from '../../src/lib/startTest'
import { weakFromDiary } from '../../src/lib/weak'
import { font, type Palette } from '../../src/theme'
import { errorMessage } from '../../src/lib/errorMsg'

export default function Review() {
  const st = useSheet(makeSt)
  const subjects = useSubjects()
  const topics = useTopics()
  const progress = useProgress()
  const diary = useDiary()
  const active = useActiveSession()
  const live = useLiveSessions()
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useFocusRefresh([['progress'], ['diary'], ['active-session']])

  const rows = progress.data ?? []
  const per = useMemo(() => [...bySubject(rows.filter((r) => r.open)).values()], [rows])
  const weak = useMemo(() => weakFromDiary(diary.data ?? []), [diary.data])

  const band = <Text style={st.lead}>{t.review.queueLead}</Text>
  if (subjects.isLoading || progress.isLoading) return <Screen tab avatar title={t.review.title} band={band}><Loading /></Screen>

  const name = (id: string) => subjects.data?.find((s) => s.id === id)?.name ?? id
  const due = per.filter((s) => s.due > 0).sort((a, b) => b.due - a.due)
  const mistakes = per.filter((s) => s.seen - s.correct > 0)
  const openTopic = new Map(rows.map((r) => [r.topic_id, r.open]))
  const subjectOf = new Map((topics.data ?? []).map((x) => [x.id, x.subject_id]))

  const run = async (key: string, fn: () => Promise<void>) => {
    if (busy) return
    setBusy(key); setErr(null)
    try { await fn() } catch (e) { setErr(errorMessage(e)) } finally { setBusy(null) }
  }
  const review = (subject: string, n: number) => run(`due-${subject}`, () => startTest({ subject, mode: 'mixed', size: reviewSize(n) }, 'review'))

  const half = active.data
  const halfSubjects = half ? activeSubjects(half) : []
  const liveNow = (live.data ?? []).some((x) => x.state === 'live')
  const hasLive = liveNow || (live.data ?? []).some((x) => x.state === 'scheduled')

  const top = due[0]
  const dock = top ? (
    <StepDock testID="review-start" title={t.home.review(top.due)} sub={name(top.subjectId)}
      action={t.home.reviewBtn} loading={busy === `due-${top.subjectId}`} onPress={() => review(top.subjectId, top.due)} />
  ) : undefined

  return (
    <Screen tab avatar collapse title={t.review.title} dock={dock} band={band}>
      <ErrorBox message={progress.error ? (progress.error as Error).message : err} onRetry={progress.error ? () => { void progress.refetch() } : undefined} />

      <Group>
        {half ? <ListRow testID="go-resume" icon="timer" title={t.home.resume} sub={subjectsLabel(halfSubjects.map(name))}
          onPress={() => router.push({ pathname: '/test/[session]', params: { session: half.id, subject: halfSubjects.length > 1 ? '' : halfSubjects[0]!, from: 'review' } })} /> : null}
        <ListRow testID="go-mix" icon="shuffle" title={t.mix.title} sub={t.mix.row} onPress={() => router.push('/mix')} />
        {hasLive ? <ListRow testID="go-live" icon="mic" title={t.hall.live} sub={t.hall.liveSub} right={liveNow ? <Badge tone="bad" label={t.home.liveNow} /> : undefined}
          onPress={() => router.push('/live')} /> : null}
      </Group>

      <Section title={t.review.queue}>
        {due.length ? (
          <>
            <Group>
              {due.map((s) => (
                <ListRow key={s.subjectId} testID={`due-${s.subjectId}`} title={name(s.subjectId)} sub={t.review.queueRow(s.due)} onPress={() => review(s.subjectId, s.due)} />
              ))}
            </Group>
          </>
        ) : (
          <Empty testID="review-empty" icon="repeat" title={t.review.queueNone} sub={t.review.queueNoneSub}
            action={t.review.queueNoneBtn} onAction={() => router.navigate('/subjects')} />
        )}
      </Section>

      {mistakes.length ? (
        <Section title={t.review.mistakes}>
          <Group>
            {mistakes.map((s) => (
              <ListRow key={s.subjectId} testID={`mistakes-${s.subjectId}`} title={name(s.subjectId)} sub={t.review.mistakesRow(s.seen - s.correct)}
                onPress={() => run(`mis-${s.subjectId}`, () => startTest({ subject: s.subjectId, mode: 'mistakes', size: 20 }, 'review'))} />
            ))}
          </Group>
        </Section>
      ) : null}

      {weak.length ? (
        <Section title={t.diary.weak}>
          <Group>
            {weak.map((w) => {
              const subject = subjectOf.get(w.topicId)
              const open = openTopic.get(w.topicId) !== false
              const go = !subject ? undefined : open
                ? () => run(`weak-${w.topicId}`, () => startTest({ subject, mode: 'topic', topicIds: [w.topicId], size: 10 }, 'review'))
                : () => router.navigate('/pack')
              return (
                <ListRow key={w.topicId} testID={`weak-${w.topicId}`} title={w.name} label={`${w.name}. ${open ? t.review.weakStart : t.review.weakLocked}`} onPress={go}
                  right={<Text style={st.again}>{open ? t.review.again : t.review.lockedShort}</Text>} />
              )
            })}
          </Group>
        </Section>
      ) : null}
    </Screen>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  lead: { color: colors.onBand, fontSize: font.small, lineHeight: 20 },
  again: { color: colors.goldBright, fontSize: font.small, fontWeight: '700' },
})
