/**
 * Sınaq tabı (ADR 0013): DİM formatında vaxtlı sınaq (imtahan rejimi: düzgün cavablar sonda), hazırlıq və keçmiş sınaqlar.
 * Hazırlıq faizi bazadan gəlir (son cavabı düz olan sualların payı); təxmini bal və ya keçid həddi uydurulmur.
 */
import { useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { BandMeter } from '../../src/components/Learn'
import { Empty, ErrorBox, Group, ListRow, Loading, Screen, Section, StepDock, Text, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { ApiFailure } from '../../src/lib/api'
import { fmtDate } from '../../src/lib/dates'
import { bySubject, readiness } from '../../src/lib/learning'
import { useDiary, useProgress, useSubjects } from '../../src/lib/queries'
import { startTest } from '../../src/lib/startTest'
import { font, space, type Palette } from '../../src/theme'

export default function Exam() {
  const st = useSheet(makeSt)
  const subjects = useSubjects()
  const progress = useProgress()
  const diary = useDiary()
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useFocusEffect(useCallback(() => { void progress.refetch(); void diary.refetch() }, [progress.refetch, diary.refetch]))

  const rows = progress.data ?? []
  const per = useMemo(() => bySubject(rows), [rows])
  const total = rows.reduce((a, r) => a + r.total, 0)
  const correct = rows.reduce((a, r) => a + r.correct, 0)
  const band = (
    <>
      <Text style={st.lead}>{t.exam.lead}</Text>
      <BandMeter testID="exam-readiness" label={t.exam.readiness} value={readiness(rows)} caption={total ? t.exam.readinessSub(correct, total) : undefined} />
    </>
  )
  if (subjects.isLoading || progress.isLoading) return <Screen tab avatar title={t.exam.title} band={band}><Loading /></Screen>

  const list = (subjects.data ?? []).filter((s) => (per.get(s.id)?.openTotal ?? 0) > 0)
  const past = (diary.data ?? []).filter((e) => e.kind === 'test' && e.payload.mode === 'exam').slice(0, 10)

  const start = async (subject: string) => {
    if (busy) return
    setBusy(subject); setErr(null)
    try { await startTest({ subject, mode: 'exam' }, 'exam') } catch (e) { setErr(e instanceof ApiFailure ? e.message : String(e)) } finally { setBusy(null) }
  }
  const first = list[0]
  const dock = first ? (
    <StepDock testID="exam-start" title={t.exam.full(first.name)} sub={t.exam.fullSub} action={t.exam.start}
      loading={busy === first.id} onPress={() => start(first.id)} />
  ) : undefined

  return (
    <Screen tab avatar title={t.exam.title} band={band} dock={dock}>
      <ErrorBox message={progress.error ? (progress.error as Error).message : err} onRetry={progress.error ? () => { void progress.refetch() } : undefined} />
      {list.length > 1 ? (
        <Group>
          {list.slice(1).map((s) => (
            <ListRow key={s.id} testID={`exam-${s.id}`} title={t.exam.full(s.name)} sub={t.exam.fullSub}
              onPress={() => { void start(s.id) }} />
          ))}
        </Group>
      ) : null}

      <Section title={t.exam.history}>
        {past.length ? (
          <Group>
            {past.map((e) => {
              const c = Number(e.payload.correct ?? 0), n = Number(e.payload.total ?? 0)
              return (
                <View key={e.id} style={st.row} accessible accessibilityLabel={`${e.title}. ${fmtDate(e.created_at)}. ${t.exam.historyRow(c, n)}`}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={st.rowTitle} numberOfLines={1}>{e.title}</Text>
                    <Text style={st.rowSub}>{fmtDate(e.created_at)} · {t.exam.historyRow(c, n)}</Text>
                  </View>
                  <Text style={st.score}>{n ? Math.round((100 * c) / n) : 0}%</Text>
                </View>
              )
            })}
          </Group>
        ) : <Empty testID="exam-history-empty" icon="timer" title={t.exam.historyEmpty} />}
      </Section>
      {list.length === 0 && !progress.error ? <Empty icon="book" title={t.home.empty} sub={t.home.emptySub} /> : null}
    </Screen>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  lead: { color: colors.onBand, fontSize: font.small, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 60 },
  rowTitle: { color: colors.ivory, fontSize: font.body - 1, fontWeight: '600' },
  rowSub: { color: colors.ivoryFaint, fontSize: font.small - 1 },
  score: { color: colors.ivory, fontSize: font.h3 + 1, fontWeight: '700', fontVariant: ['tabular-nums'] },
})
