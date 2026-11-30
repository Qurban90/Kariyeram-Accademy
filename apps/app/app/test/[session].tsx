/**
 * Test ekranı. Suallar serverdən bir-bir gəlir; cavab açarı klientdə yoxdur, yalnız cavabdan sonra (imtahanda — sonda) gəlir.
 * Su nişanı + ekran qoruması (SEC-008). Kursor serverdədir: tətbiq bağlansa, test eyni yerdən davam edir.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Pressable, StyleSheet, View } from 'react-native'
import { Text } from '../../src/components/Text'
import { useScreenGuard } from '../../src/components/ScreenGuard'
import { Badge, Bar, Button, Dock, ErrorBox, Field, Group, Icon, IconButton, Loading, P, RoomTheme, Screen, SelectRow, Sheet, usePalette, useSheet } from '../../src/components/ui'
import { Watermark } from '../../src/components/Watermark'
import { t } from '../../src/i18n/az'
import { api, ApiFailure, type AnswerResult, type Question, type ReportReason } from '../../src/lib/api'
import { tapResult, tapSelect } from '../../src/lib/haptics'
import { font, radius, space, type Palette } from '../../src/theme'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']
const REASONS: ReportReason[] = ['wrong_answer', 'typo', 'unclear', 'outdated', 'other']
type Phase = 'loading' | 'asking' | 'sending' | 'feedback' | 'finishing' | 'blocked'

function mmss(s: number) {
  const m = Math.floor(s / 60), r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function TestRunnerInner() {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const { session, subject, from } = useLocalSearchParams<{ session: string; subject?: string; from?: string }>()
  useScreenGuard('test')
  const [phase, setPhase] = useState<Phase>('loading')
  const [q, setQ] = useState<Question | null>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  const [fb, setFb] = useState<AnswerResult | null>(null)
  const [err, setErr] = useState<ApiFailure | null>(null)
  const [left, setLeft] = useState<number | null>(null)
  const shownAt = useRef(Date.now())
  const deadline = useRef<number | null>(null)
  const timeUpFired = useRef(false)
  const finishing = useRef(false)
  // Sual xətası bildirişi (FR-059): hər sual üçün ayrıca.
  const [report, setReport] = useState<{ open: boolean; reason: ReportReason | null; note: string; busy: boolean; err: string | null; sent: boolean }>(
    { open: false, reason: null, note: '', busy: false, err: null, sent: false })

  const finish = useCallback(async () => {
    if (finishing.current) return
    finishing.current = true
    setPhase('finishing')
    try {
      await api.finish(session)
      router.replace({ pathname: '/result/[session]', params: { session, subject: subject ?? '', from: from ?? '' } })
    } catch (e) {
      finishing.current = false
      setErr(e as ApiFailure); setPhase('blocked')
    }
  }, [session, subject, from])

  const load = useCallback(async () => {
    setPhase('loading'); setErr(null); setFb(null); setChosen(null)
    setReport({ open: false, reason: null, note: '', busy: false, err: null, sent: false })
    try {
      const r = await api.next(session)
      if (r.done) { await finish(); return }
      setQ(r)
      setLeft(r.time_left_s)
      // Mütləq son vaxt: fon vəziyyətində setTimeout dayansa da göstərici düzgün qalır.
      deadline.current = r.time_left_s === null ? null : Date.now() + r.time_left_s * 1000
      timeUpFired.current = false
      shownAt.current = Date.now()
      setPhase('asking')
    } catch (e) {
      const f = e as ApiFailure
      if (f.code === 'session_closed') { router.replace({ pathname: '/result/[session]', params: { session, subject: subject ?? '', from: from ?? '' } }); return }
      setErr(f); setPhase('blocked')
    }
  }, [session, subject, from, finish])

  useEffect(() => { void load() }, [load])

  // İmtahan taymeri: göstərici son vaxtdan hesablanır (drift yoxdur), həqiqi limit serverdədir.
  // Ön plana qayıdışda dərhal yenilənir.
  useEffect(() => {
    if (phase === 'finishing') return
    const tick = () => {
      if (deadline.current === null) return
      const s = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))
      setLeft(s)
      if (s <= 0 && phase === 'asking' && !timeUpFired.current) { timeUpFired.current = true; void load() }
    }
    tick()
    const id = setInterval(tick, 1000)
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') tick() })
    return () => { clearInterval(id); sub.remove() }
  }, [phase, load])

  const submit = async (choice: number | null) => {
    if (!q || phase !== 'asking') return
    setPhase('sending'); setErr(null)
    const chars = q.stem.length + q.options.reduce((a, o) => a + o.length, 0)
    try {
      const r = await api.answer({ session, question: q.question_id, chosen: choice, ms: Date.now() - shownAt.current, chars })
      if (q.mode === 'exam') {
        if (r.done) await finish(); else await load()
        return
      }
      setFb(r); setChosen(choice); setPhase('feedback')
      if (typeof r.correct === 'boolean') tapResult(r.correct)
    } catch (e) {
      const f = e as ApiFailure
      if (f.code === 'out_of_order') { await load(); return } // cavab artıq qəbul olunub (təkrar göndəriş)
      if (f.code === 'time_up' || f.code === 'session_closed') { await finish(); return } // imtahan vaxtı bitib: server sessiyanı bağlayıb
      setErr(f); setPhase(f.code === 'network' || f.code === 'timeout' ? 'asking' : 'blocked')
    }
  }

  const sendReport = async () => {
    if (!q) return
    if (!report.reason) { setReport((r) => ({ ...r, err: t.report.pick })); return }
    setReport((r) => ({ ...r, busy: true, err: null }))
    try {
      await api.reportQuestion(q.question_id, report.reason, report.note.trim() || undefined)
      setReport((r) => ({ ...r, open: false, busy: false, sent: true }))
    } catch (e) {
      setReport((r) => ({ ...r, busy: false, err: e instanceof ApiFailure ? e.message : String(e) }))
    }
  }

  const claim = async () => {
    try { await api.claimDevice(); await load() } catch (e) { setErr(e as ApiFailure) }
  }

  if (phase === 'loading' || phase === 'finishing') return <Screen back title=""><Loading /></Screen>

  if (phase === 'blocked' && err) {
    return (
      <Screen back title="">
        <ErrorBox message={err.message} />
        {err.code === 'device_not_active' && <Button label={t.test.claimDevice} onPress={claim} />}
        {['network', 'timeout', 'internal'].includes(err.code) && <Button label={t.common.retry} onPress={load} />}
        {err.code === 'consent_required' && <Button label={t.common.continue} onPress={() => router.replace('/onboarding')} />}
        <Button variant="quiet" label={t.common.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Screen>
    )
  }
  if (!q) return null

  const exam = q.mode === 'exam'
  const showResult = phase === 'feedback' && fb && typeof fb.correct === 'boolean'

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <Screen back title={t.test.question(q.position, q.total)}
        dock={(
          <Dock>
            {phase === 'feedback' ? (
              <Button testID="next" label={fb?.done ? t.test.finish : t.test.next} onPress={() => (fb?.done ? finish() : load())} style={st.act} />
            ) : (
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button testID="skip" variant="quiet" label={t.test.skip} onPress={() => submit(null)} disabled={phase !== 'asking'} style={[st.act, { flex: 1 }]} />
                <Button testID="confirm" label={t.test.confirm} onPress={() => submit(chosen)} disabled={chosen === null} loading={phase === 'sending'} style={[st.act, { flex: 2 }]} />
              </View>
            )}
          </Dock>
        )}
        right={(
          <View style={st.headRight}>
            {left !== null ? <Text style={[st.timer, left < 60 && { color: colors.bad }]} accessibilityLabel={`${t.test.timeLeft} ${mmss(left)}`}>{mmss(Math.max(0, left))}</Text> : null}
            <IconButton testID="report-open" icon="flag" label={t.report.open} onPress={() => setReport((r) => ({ ...r, open: true, err: null }))} />
          </View>
        )}>
        <Bar value={(100 * (q.position - 1)) / q.total} />
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Badge label={t.test.levels[q.level]} />
          {q.trap && !exam && <Badge tone="trap" icon="alert" label={t.test.trap} />}
          {exam && <Badge tone="gold" icon="timer" label={t.test.examNote} />}
        </View>

        <Text style={st.stem} selectable={false} testID="stem">{q.stem}</Text>

        <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
          {q.options.map((o, i) => {
            const isChosen = chosen === i
            // Nəticə rənglə yanaşı işarə və yazı ilə də göstərilir (WCAG 1.4.1: yalnız rəngə bağlı məlumat olmaz).
            const right = !!showResult && i === fb!.correct_display
            const wrong = !!showResult && isChosen && !right
            let border: string = colors.line, bg: string = colors.surface
            if (right) { border = colors.ok; bg = colors.okWash }
            else if (wrong) { border = colors.bad; bg = colors.badWash }
            else if (isChosen) { border = colors.gold; bg = colors.goldWash }
            const oe = showResult ? fb!.option_explanations?.[i] : undefined
            const verdict = right ? (isChosen ? `${t.test.rightAnswer}, ${t.test.yourAnswer.toLocaleLowerCase('az')}` : t.test.rightAnswer) : wrong ? t.test.yourAnswer : null
            return (
              <Pressable key={i} testID={`opt-${i}`} accessibilityRole="radio" aria-checked={isChosen} aria-disabled={phase !== 'asking'}
                accessibilityLabel={verdict ? `${LETTERS[i]}. ${o}. ${verdict}` : `${LETTERS[i]}. ${o}`}
                onPress={phase === 'asking' ? () => { if (chosen !== i) tapSelect(); setChosen(i) } : undefined}
                style={[st.opt, { borderColor: border, backgroundColor: bg }, (right || wrong) && { borderWidth: 2 }]}>
                {right || wrong ? (
                  <View style={[st.letter, { backgroundColor: right ? colors.ok : colors.bad, borderColor: right ? colors.ok : colors.bad }]}>
                    <Icon name={right ? 'check' : 'x'} size={18} color={colors.surfaceTop} strokeWidth={2.6} />
                  </View>
                ) : (
                  <View style={[st.letter, isChosen && { backgroundColor: colors.gold, borderColor: colors.gold }]}><Text style={[st.letterTxt, isChosen && { color: colors.ink }]}>{LETTERS[i]}</Text></View>
                )}
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={st.optTxt} selectable={false}>{right || wrong ? `${LETTERS[i]}. ${o}` : o}</Text>
                  {verdict ? <Text testID={right ? 'verdict-right' : 'verdict-wrong'} style={[st.verdict, { color: right ? colors.ok : colors.bad }]}>{verdict}</Text> : null}
                  {oe ? <Text style={st.optExp}>{oe}</Text> : null}
                </View>
              </Pressable>
            )
          })}
        </View>

        {showResult && (
          <View style={[st.feedback, { borderColor: fb!.correct ? colors.ok : colors.bad }]} accessibilityLiveRegion="polite" testID="feedback">
            <Text style={[st.fbTitle, { color: fb!.correct ? colors.ok : chosen === null ? colors.warn : colors.bad }]}>
              {fb!.correct ? t.test.correct : chosen === null ? t.test.blank : t.test.wrong}
            </Text>
            {fb!.explanation ? <P><Text style={{ fontWeight: '700' }}>{t.test.explanation}: </Text>{fb!.explanation}</P> : null}
            {fb!.law_ref ? <P dim small>{t.test.lawRef}: {fb!.law_ref}</P> : null}
          </View>
        )}

        <ErrorBox message={err?.message} />

        {report.sent ? <P small style={{ color: colors.ok }}>{t.report.sent}</P> : null}
        <P dim small style={{ textAlign: 'center' }}>{t.test.leaveConfirm}</P>
      </Screen>
      <Sheet testID="report-sheet" visible={report.open} title={t.report.title} onClose={() => setReport((r) => ({ ...r, open: false }))}>
        <Group>
          {REASONS.map((r) => (
            <SelectRow key={r} testID={`report-${r}`} title={t.report.reasons[r]!} selected={report.reason === r}
              onPress={() => setReport((x) => ({ ...x, reason: r, err: null }))} />
          ))}
        </Group>
        <Field testID="report-note" label={t.report.note} placeholder={t.report.notePh} value={report.note} maxLength={500} multiline
          onChangeText={(v) => setReport((x) => ({ ...x, note: v }))} style={{ minHeight: 88, textAlignVertical: 'top', paddingTop: space.md }} />
        <ErrorBox message={report.err} />
        <Button testID="report-send" label={t.report.send} onPress={sendReport} loading={report.busy} />
      </Sheet>
      <Watermark value={q.watermark} />
    </View>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  timer: { color: colors.ivory, fontVariant: ['tabular-nums'], fontFamily: font.serif, fontSize: font.h3 + 1, paddingHorizontal: space.sm },
  stem: { color: colors.ivory, fontSize: 19, lineHeight: 29, fontWeight: '500' },
  opt: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, minHeight: 56, padding: space.md + 2, borderRadius: radius.md + 2, borderWidth: 1 },
  verdict: { fontSize: font.small, fontWeight: '700' },
  act: { minHeight: 54 },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  letter: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  letterTxt: { color: colors.ivoryDim, fontWeight: '600' },
  optTxt: { color: colors.ivory, fontSize: font.body, lineHeight: 23, paddingTop: 4 },
  optExp: { color: colors.ivoryDim, fontSize: font.small, lineHeight: 20 },
  feedback: { borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.sm, backgroundColor: colors.surface },
  fbTitle: { fontSize: font.h2, fontFamily: font.serif },
})

/** Qapının arxası işıqlı sinifdir: bu ekran sinif palitrası ilə açılır. */
export default function TestRunner() {
  return <RoomTheme><TestRunnerInner /></RoomTheme>
}
