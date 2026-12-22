/**
 * Təkrar: bu gün unudulmaq üzrə olan suallar (FSRS növbəsi), son cavabı səhv olanlar və ən zəif mövzular.
 * Ən yuxarıda bir neçə fəndən mövzu seçilən qarışıq testə keçid. Əsas əməl (təkrara başla) altda sabitdir; qalan sətirlər hədəfli məşq başladır.
 */
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Bar, Empty, ErrorBox, Group, Icon, ListRow, Loading, P, Screen, Section, StepDock, Text, usePalette, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { bySubject, reviewSize } from '../../src/lib/learning'
import { useDiary, useProgress, useSubjects, useTopics } from '../../src/lib/queries'
import { startTest } from '../../src/lib/startTest'
import { weakFromDiary } from '../../src/lib/weak'
import { font, space, touch, type Palette } from '../../src/theme'
import { errorMessage } from '../../src/lib/errorMsg'

export default function Review() {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const subjects = useSubjects()
  const topics = useTopics()
  const progress = useProgress()
  const diary = useDiary()
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useFocusEffect(useCallback(() => { void progress.refetch(); void diary.refetch() }, [progress.refetch, diary.refetch]))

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

  const top = due[0]
  const dock = top ? (
    <StepDock testID="review-start" title={t.home.review(top.due)} sub={name(top.subjectId)}
      action={t.home.reviewBtn} loading={busy === `due-${top.subjectId}`} onPress={() => review(top.subjectId, top.due)} />
  ) : undefined

  return (
    <Screen tab avatar collapse title={t.review.title} dock={dock} band={band}>
      <ErrorBox message={progress.error ? (progress.error as Error).message : err} onRetry={progress.error ? () => { void progress.refetch() } : undefined} />

      <Group>
        <ListRow testID="go-mix" icon="shuffle" title={t.mix.title} sub={t.mix.row} onPress={() => router.push('/mix')} />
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

      <Section title={t.diary.weak}>
        {weak.length === 0 ? <P dim small>{t.diary.weakEmpty}</P> : (
          <Group>
            {weak.map((w) => {
              const subject = subjectOf.get(w.topicId)
              const open = openTopic.get(w.topicId) !== false
              const go = !subject ? undefined : open
                ? () => run(`weak-${w.topicId}`, () => startTest({ subject, mode: 'topic', topicIds: [w.topicId], size: 10 }, 'review'))
                : () => router.navigate('/pack')
              return (
                <Pressable key={w.topicId} testID={`weak-${w.topicId}`} accessibilityRole="button" disabled={!go}
                  accessibilityLabel={`${w.name}. ${t.diary.missStat(w.missRate, w.total)}. ${open ? t.review.weakStart : t.review.weakLocked}`}
                  onPress={go} style={({ pressed }) => [st.weak, pressed && { backgroundColor: colors.surfaceHi }]}>
                  <View style={st.weakHead}>
                    <Text style={st.weakName}>{w.name}</Text>
                    <Icon name={open ? 'chevron' : 'lock'} size={18} color={colors.ivoryFaint} />
                  </View>
                  <Bar value={w.missRate} color={w.missRate > 40 ? colors.bad : colors.warn} />
                  <Text style={st.weakSub}>{t.diary.missStat(w.missRate, w.total)}</Text>
                </Pressable>
              )
            })}
          </Group>
        )}
      </Section>

      <Section title={t.review.history}>
        <Group>
          <ListRow testID="go-diary" icon="notebook" title={t.hall.diary} sub={t.hall.diarySub} onPress={() => router.push('/diary')} />
          <ListRow testID="go-board" icon="trophy" title={t.hall.board} sub={t.hall.boardSub} onPress={() => router.push('/board')} />
        </Group>
      </Section>
    </Screen>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  lead: { color: colors.onBand, fontSize: font.small, lineHeight: 20 },
  weak: { paddingHorizontal: space.lg, paddingVertical: space.md + 2, gap: space.sm, minHeight: touch + 16 },
  weakHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  weakName: { flex: 1, color: colors.ivory, fontSize: font.body, fontWeight: '600' },
  weakSub: { color: colors.ivoryDim, fontSize: font.small, lineHeight: 19 },
})
