/**
 * Sınaq tabı (ADR 0013): DİM formatında vaxtlı sınaq (imtahan rejimi: düzgün cavablar sonda) və keçmiş sınaqlar.
 * Faiz və bal burada göstərilmir (ADR 0019): hazırlıq Profildə, sınağın nəticəsi sətrə toxunanda açılır.
 */
import { useMemo, useState } from 'react'
import { StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Empty, ErrorBox, Group, ListRow, Loading, Screen, Section, StepDock, Text, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { fmtDate } from '../../src/lib/dates'
import { bySubject } from '../../src/lib/learning'
import { useDiary, useFocusRefresh, useProgress, useSubjects } from '../../src/lib/queries'
import { startTest } from '../../src/lib/startTest'
import { font, type Palette } from '../../src/theme'
import { errorMessage } from '../../src/lib/errorMsg'

export default function Exam() {
  const st = useSheet(makeSt)
  const subjects = useSubjects()
  const progress = useProgress()
  const diary = useDiary()
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useFocusRefresh([['progress'], ['diary']])

  const rows = progress.data ?? []
  const per = useMemo(() => bySubject(rows), [rows])
  const band = <Text style={st.lead}>{t.exam.lead}</Text>
  if (subjects.isLoading || progress.isLoading) return <Screen tab avatar title={t.exam.title} band={band}><Loading /></Screen>

  const list = (subjects.data ?? []).filter((s) => (per.get(s.id)?.openTotal ?? 0) > 0)
  const past = (diary.data ?? []).filter((e) => e.kind === 'test' && e.payload.mode === 'exam').slice(0, 10)

  const start = async (subject: string) => {
    if (busy) return
    setBusy(subject); setErr(null)
    try { await startTest({ subject, mode: 'exam' }, 'exam') } catch (e) { setErr(errorMessage(e)) } finally { setBusy(null) }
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
            {past.map((e) => (
              <ListRow key={e.id} testID={`exam-past-${e.id}`} title={e.title} sub={fmtDate(e.created_at)}
                onPress={e.payload.session_id ? () => router.push({ pathname: '/result/[session]', params: { session: String(e.payload.session_id), from: 'diary' } }) : undefined} />
            ))}
          </Group>
        ) : <Empty testID="exam-history-empty" icon="timer" title={t.exam.historyEmpty} />}
      </Section>
      {list.length === 0 && !progress.error ? <Empty icon="book" title={t.home.empty} sub={t.home.emptySub} /> : null}
    </Screen>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  lead: { color: colors.onBand, fontSize: font.small, lineHeight: 20 },
})
