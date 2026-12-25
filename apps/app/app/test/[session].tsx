/**
 * Test ekranı (ADR 0013, kətan D və G). Suallar serverdən bir-bir gəlir; cavab açarı klientdə yoxdur, yalnız cavabdan sonra
 * (sınaqda — sonda) gəlir. Üstdə qızılı zolaq: bağla, irəliləyiş, taymer. Məşqdə cavabdan sonra altda rəy paneli:
 * düz cavab yaşıl başlıqla, səhv cavab neytral "kiçik dərs" (düzgün cavab, izah, konspekt keçidi). Sınaqda palet və bitirmə təsdiqi.
 * Ekran qoruması (SEC-008); kursor serverdədir: tətbiq bağlansa, test eyni yerdən davam edir.
 */
import { useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams, useNavigation } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppState, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import { AnswerOptions, LETTERS, makeQuestionStyles } from '../../src/components/QuestionParts'
import { QuestionReportSheet } from '../../src/components/QuestionReport'
import { Text } from '../../src/components/Text'
import { useScreenGuard } from '../../src/components/ScreenGuard'
import { Badge, Button, Dock, ErrorBox, HoldButton, Icon, IconButton, Loading, P, Pulse, RoomTheme, Screen, Sheet, usePalette, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { api, ApiFailure, type AnswerResult, type Question } from '../../src/lib/api'
import { cells, examLog, recordAnswer, tally, toggleMark, type CellState } from '../../src/lib/examLog'
import { sendFinalAnswer } from '../../src/lib/examFinish'
import { tapResult, tapSelect } from '../../src/lib/haptics'
import { findKonspekt } from '../../src/lib/konspekt'
import { markTestDataStale, useLibrary, useSubjects, useTopics } from '../../src/lib/queries'
import { font, radius, space, touch, type Palette } from '../../src/theme'

/** `moving`: növbəti sual yüklənir, indiki sual (və rəy paneli) ekranda qalır; `loading` yalnız ekranda hələ sual olmayandadır. */
type Phase = 'loading' | 'asking' | 'sending' | 'feedback' | 'moving' | 'finishing' | 'blocked'

/**
 * Sualın çətinlik nişanı ("Asan / Orta / Çətin") hələlik gizlidir (D-404): bazadakı sualların 99,4%-i "Orta" işarələnib,
 * yəni nişan tələbəyə heç nə demir. Səviyyələr real doldurulanda `true` etmək kifayətdir; server məntiqi dəyişməyib.
 */
const SHOW_LEVEL: boolean = false

/** Başlıq səviyyəsi vebdə `aria-level` ilə (`ui.tsx`-dəki `H` ilə eyni qayda); native-də atribut ötürülmür. */
const headingLevel = (level: 1 | 2): { 'aria-level'?: number } => (Platform.OS === 'web' ? { 'aria-level': level } : {})

/** 59:05 və ya 1:58:12 (bir saatdan çox olanda). */
function clock(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  const mm = String(m).padStart(2, '0'), ss = String(r).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

function TestRunnerInner() {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const qs = useSheet(makeQuestionStyles)
  const { session, subject, from, topic } = useLocalSearchParams<{ session: string; subject?: string; from?: string; topic?: string }>()
  useScreenGuard('test')
  const subjects = useSubjects()
  const topics = useTopics(subject || undefined)
  const library = useLibrary(subject || undefined)
  const [phase, setPhase] = useState<Phase>('loading')
  const [q, setQ] = useState<Question | null>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  const [fb, setFb] = useState<AnswerResult | null>(null)
  const [err, setErr] = useState<ApiFailure | null>(null)
  /** Sınağın mütləq son vaxtı (ms). Saniyələri yalnız `ExamTimer` və `FinishLead` sayır: bu ekran saniyədə bir çəkilmir. */
  const [until, setUntil] = useState<number | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportSent, setReportSent] = useState(false)
  const [sheet, setSheet] = useState<'none' | 'palette' | 'finish' | 'leave'>('none')
  const [finishers, setFinishers] = useState<number | null>(null)
  const navigation = useNavigation()
  const allowLeave = useRef(false)
  const guardOn = useRef(false)
  const pendingLeave = useRef<unknown>(null)
  const [, bump] = useState(0)
  const shownAt = useRef(Date.now())
  const qc = useQueryClient()
  const timeUpFired = useRef(false)
  const finishing = useRef(false)
  /** Bitirmə anında ekrandakı seçim (D-202): göndərilməyibsə "Yenidən cəhd et" onu yenidən göndərir, sonra bitirir. */
  const finalChoice = useRef<{ chosen: number | null; ms: number } | null>(null)

  const subjectName = subjects.data?.find((s) => s.id === subject)?.name ?? ''
  const topicRow = topic ? (topics.data ?? []).find((x) => x.id === topic) : undefined
  const konspekt = useMemo(() => (topicRow ? findKonspekt(library.data ?? [], { id: topicRow.id, name: topicRow.name }) : null), [topicRow, library.data])

  const toResult = useCallback((lastLost = false) => {
    allowLeave.current = true
    router.replace({ pathname: '/result/[session]', params: { session, subject: subject ?? '', from: from ?? '', topic: topic ?? '', ...(lastLost ? { lastLost: '1' } : {}) } })
  }, [session, subject, from, topic])

  const finish = useCallback(async (lastLost = false) => {
    if (finishing.current) return
    finishing.current = true
    setSheet('none')
    setPhase('finishing')
    try {
      await api.finish(session)
      toResult(lastLost)
    } catch (e) {
      finishing.current = false
      setErr(e as ApiFailure); setPhase('blocked')
    }
  }, [session, toResult])

  // Son sualın cavabı əvvəl göndərilir, sonra sessiya bağlanır. Göndəriş alınmasa bitirmə getmir (D-202).
  const finishWithLast = useCallback(async () => {
    const last = finalChoice.current
    if (!last || !q) { void finish(); return }
    setSheet('none'); setErr(null); setPhase('sending')
    const r = await sendFinalAnswer(() => api.answer({ session, question: q.question_id, chosen: last.chosen, ms: last.ms, chars: q.stem.length }))
    if (r.next === 'blocked') { setErr(r.error); setPhase('blocked'); return }
    finalChoice.current = null
    if (r.counted) recordAnswer(session, q.position, last.chosen)
    void finish(!r.counted)
  }, [q, session, finish])

  const load = useCallback(async () => {
    // Sualdan suala keçiddə boş yüklənmə ekranı çəkilmir: cavab gələnə qədər indiki sual qalır, sonra hamısı bir dəfəyə dəyişir.
    setPhase((p) => (p === 'loading' || p === 'blocked' ? 'loading' : 'moving')); setErr(null)
    try {
      const r = await api.next(session)
      if (r.done) { await finish(); return }
      setQ(r); setFb(null); setChosen(null); setReportSent(false)
      // Mütləq son vaxt: fon vəziyyətində setTimeout dayansa da göstərici düzgün qalır.
      setUntil(r.time_left_s === null ? null : Date.now() + r.time_left_s * 1000)
      timeUpFired.current = false
      shownAt.current = Date.now()
      setPhase('asking')
    } catch (e) {
      const f = e as ApiFailure
      if (f.code === 'session_closed') { toResult(); return }
      setErr(f); setPhase('blocked')
    }
  }, [session, finish, toResult])

  useEffect(() => { void load() }, [load])

  // Testə girilib: Əsas və Təkrar qayıdışda bu məlumatı 30 saniyəni gözləmədən yeniləsin ("davam et", rəqəmlər).
  useEffect(() => { void markTestDataStale(qc) }, [qc])

  // Sınaq vaxtı bitəndə növbəti sorğu göndərilir (server sessiyanı bağlayır). Həqiqi limit serverdədir; burada ekran çəkilmir.
  useEffect(() => {
    if (until === null || phase !== 'asking') return
    const check = () => {
      if (Date.now() < until || timeUpFired.current) return
      timeUpFired.current = true
      void load()
    }
    check()
    const id = setInterval(check, 1000)
    const sub = AppState.addEventListener('change', (x) => { if (x === 'active') check() })
    return () => { clearInterval(id); sub.remove() }
  }, [until, phase, load])

  const submit = async (choice: number | null) => {
    if (!q || phase !== 'asking') return
    setPhase('sending'); setErr(null)
    const chars = q.stem.length + q.options.reduce((a, o) => a + o.length, 0)
    try {
      const r = await api.answer({ session, question: q.question_id, chosen: choice, ms: Date.now() - shownAt.current, chars })
      void markTestDataStale(qc)
      if (q.mode === 'exam') {
        recordAnswer(session, q.position, choice)
        if (r.done) await finish(); else await load()
        return
      }
      setFb(r); setChosen(choice); setPhase('feedback')
      if (typeof r.correct === 'boolean') tapResult(r.correct)
    } catch (e) {
      const f = e as ApiFailure
      if (f.code === 'out_of_order') { await load(); return } // cavab artıq qəbul olunub (təkrar göndəriş)
      if (f.code === 'time_up' || f.code === 'session_closed') { await finish(q.mode === 'exam' && choice !== null); return } // sınaq vaxtı bitib: server sessiyanı bağlayıb, bu cavab sayılmadı
      setErr(f); setPhase(f.code === 'network' || f.code === 'timeout' ? 'asking' : 'blocked')
    }
  }

  const claim = async () => {
    try { await api.claimDevice(); await load() } catch (e) { setErr(e as ApiFailure) }
  }
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'))

  // Yarıda çıxma təsdiqi: "Testdən çıx" düyməsi, Android geri düyməsi və geri sürüşdürmə pəncərəni açır.
  guardOn.current = q !== null && (phase === 'asking' || phase === 'sending' || phase === 'feedback' || phase === 'moving')
  const openLeave = useCallback(() => {
    setSheet('leave')
    if (subject && finishers === null) {
      // Real say serverdən gəlir; köhnə server və ya şəbəkə xətası olsa cümlə sadəcə görünmür.
      api.todayFinishers(subject).then((r) => setFinishers(Number(r.finishers) || 0), () => setFinishers(0))
    }
  }, [subject, finishers])
  useEffect(() => (navigation as unknown as {
    addListener(e: 'beforeRemove', cb: (ev: { preventDefault(): void; data: { action: unknown } }) => void): () => void
  }).addListener('beforeRemove', (ev) => {
    if (allowLeave.current || !guardOn.current) return
    ev.preventDefault()
    pendingLeave.current = ev.data.action
    openLeave()
  }), [navigation, openLeave])
  const leaveNow = () => {
    allowLeave.current = true
    setSheet('none')
    const action = pendingLeave.current
    pendingLeave.current = null
    if (action) (navigation as unknown as { dispatch(a: unknown): void }).dispatch(action)
    else close()
  }
  const stay = () => { pendingLeave.current = null; setSheet('none') }

  if (phase === 'loading' || phase === 'finishing') return <Screen back title={t.test.title}><Loading /></Screen>

  if (phase === 'blocked' && err) {
    return (
      <Screen back title={t.test.title}>
        <ErrorBox message={err.message} />
        {err.code === 'device_not_active' && <Button label={t.test.claimDevice} onPress={claim} />}
        {['network', 'timeout', 'internal'].includes(err.code) && <Button testID="test-retry" label={t.common.retry} onPress={() => (finalChoice.current ? finishWithLast() : load())} />}
        {err.code === 'consent_required' && <Button label={t.common.continue} onPress={() => router.replace('/onboarding')} />}
        <Button variant="quiet" label={t.common.back} onPress={close} />
      </Screen>
    )
  }
  if (!q) return null

  const exam = q.mode === 'exam'
  const answered = fb !== null && (phase === 'feedback' || phase === 'moving')
  const showResult = answered && typeof fb.correct === 'boolean'
  // Çoxfənli qarışıq testdə `subject` boşdur: bir fənnin adı yazılmır.
  const where = exam ? subjectName : topicRow?.name ?? (subject ? subjectName : t.mix.title)
  const log = examLog(session)
  const marked = exam && log.marks.has(q.position)
  const done = Math.max(0, q.position - 1) + (answered ? 1 : 0)

  const top = (
    <>
      <View style={st.topRow}>
        <IconButton testID="test-close" icon="x" label={t.run.close} onPress={() => (guardOn.current ? openLeave() : close())} />
        <View style={st.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: q.total, now: done }}>
          <View style={[st.fill, { width: `${(100 * done) / q.total}%` }]} />
        </View>
        {exam && until !== null ? (
          <ExamTimer until={until} />
        ) : !exam ? (
          <IconButton testID="report-open" icon="flag" label={t.report.open} onPress={() => setReportOpen(true)} />
        ) : null}
      </View>
      {/* Ekranın yeganə 1-ci səviyyəli başlığı: hansı sualdasan (ekran oxuyucusu "Sual 3 / 20" oxuyur). */}
      <Text style={st.topLine} numberOfLines={1} accessibilityRole="header" {...headingLevel(1)} accessibilityLabel={t.test.question(q.position, q.total)}>
        {(exam ? t.run.examLine : t.run.practice)(where || t.test.question(q.position, q.total), q.position, q.total)}
      </Text>
    </>
  )

  let dock
  if (showResult && fb && typeof fb.correct === 'boolean') {
    dock = <FeedbackPanel fb={fb} q={q} blank={chosen === null} konspekt={konspekt} reportSent={reportSent} moving={phase === 'moving'}
      onReport={() => setReportOpen(true)} onNext={() => (fb.done ? finish() : load())} />
  } else if (exam) {
    dock = (
      <Dock>
        <View style={st.dockRow}>
          <Button testID="exam-palette" variant="ghost" icon="grid" label={t.run.palette} onPress={() => setSheet('palette')} style={st.side} />
          <Button testID="confirm" label={q.position >= q.total ? t.run.results : t.run.next} loading={phase === 'sending' || phase === 'moving'}
            onPress={() => (q.position >= q.total ? setSheet('finish') : submit(chosen))} style={st.main} />
        </View>
      </Dock>
    )
  } else {
    dock = (
      <Dock>
        <View style={st.dockRow}>
          <Button testID="skip" variant="ghost" label={t.test.skip} onPress={() => submit(null)} disabled={phase !== 'asking'} style={st.side} />
          <Button testID="confirm" label={t.run.check} onPress={() => submit(chosen)} disabled={chosen === null} loading={phase === 'sending' || phase === 'moving'} style={st.main} />
        </View>
      </Dock>
    )
  }

  const counts = tally(log, q.total, q.position, chosen !== null)

  return (
    <View style={{ flex: 1, backgroundColor: colors.night }}>
      {/* `key`: yeni sual həmişə yuxarıdan başlayır (sürüşmə yeri əvvəlki sualdan qalmır). */}
      <Screen key={q.question_id} top={top} dock={dock}>
        {SHOW_LEVEL || (q.trap && !exam) || exam ? (
          <View style={st.meta}>
            {SHOW_LEVEL ? <Badge label={t.test.levels[q.level]} /> : null}
            {q.trap && !exam ? <Badge tone="trap" icon="alert" label={t.test.trap} /> : null}
            <View style={{ flex: 1 }} />
            {exam ? (
              <Pulse beat={marked}>
                <Button small testID="exam-mark" variant={marked ? 'primary' : 'ghost'} icon="flag" label={marked ? t.run.marked : t.run.mark}
                  onPress={() => { toggleMark(session, q.position); bump((n) => n + 1) }} />
              </Pulse>
            ) : null}
          </View>
        ) : null}

        <Text style={qs.stem} selectable={false} testID="stem">{q.stem}</Text>

        <AnswerOptions options={q.options} chosen={chosen} locked={phase !== 'asking'}
          result={showResult && fb ? { correctIndex: fb.correct_display ?? -1, explanations: fb.option_explanations } : undefined}
          onPick={(i) => { if (chosen !== i) tapSelect(); setChosen(i) }} />

        <ErrorBox message={err?.message} />
        {exam ? <P dim small style={{ textAlign: 'center' }}>{t.test.examNote}</P> : <P dim small style={{ textAlign: 'center' }}>{t.test.leaveConfirm}</P>}
      </Screen>

      <QuestionReportSheet question={q.question_id} visible={reportOpen} onClose={() => setReportOpen(false)}
        onSent={() => { setReportOpen(false); setReportSent(true) }} />

      <Sheet testID="palette-sheet" visible={sheet === 'palette'} title={t.run.paletteTitle} onClose={() => setSheet('none')}>
        <Palette states={cells(log, q.total, q.position)} counts={counts} />
        <P dim small>{t.run.paletteNote}</P>
        <Button testID="exam-finish-open" variant="ghost" label={t.run.finishExam} onPress={() => setSheet('finish')} />
      </Sheet>

      <Sheet testID="leave-sheet" visible={sheet === 'leave'} title={exam ? t.leave.titleExam : t.leave.title} onClose={stay}>
        <View style={st.tiles}>
          <View style={st.tile}><Text style={st.tileN}>{done}</Text><Text style={st.tileL}>{t.leave.done}</Text></View>
          <View style={st.tile}><Text style={st.tileN}>{Math.max(0, q.total - done)}</Text><Text style={st.tileL}>{t.leave.left}</Text></View>
        </View>
        <P testID="leave-lead">{t.leave.lead(Math.max(0, q.total - done), exam)}</P>
        {finishers ? <P testID="leave-others" style={{ color: colors.goldBright, fontWeight: '700' }}>{t.leave.others(finishers)}</P> : null}
        <P dim small>{exam ? t.leave.keepExam : t.leave.keep}</P>
        <Button testID="leave-stay" label={exam ? t.leave.stayExam : t.leave.stay} onPress={stay} />
        <Button testID="leave-go" variant="quiet" label={t.leave.go} onPress={leaveNow} />
      </Sheet>

      <Sheet testID="finish-sheet" visible={sheet === 'finish'} title={t.run.finishTitle} onClose={() => setSheet('none')}>
        <FinishLead until={until} />
        <View style={st.tiles}>
          {[[counts.answered, t.run.answered], [counts.blank, t.run.blank], [counts.marked.length, t.run.markedN]].map(([n, l]) => (
            <View key={String(l)} style={st.tile}><Text style={st.tileN}>{n}</Text><Text style={st.tileL}>{l}</Text></View>
          ))}
        </View>
        {counts.blankList.length && counts.blankList.length <= 30 ? <P dim small>{t.run.blankList(counts.blankList.join(', '))}</P> : null}
        {counts.marked.length ? <P dim small>{t.run.markedList(counts.marked.join(', '))}</P> : null}
        <Button testID="finish-back" label={t.run.backToQuestions} onPress={() => setSheet('none')} />
        <HoldButton testID="finish-now" variant="danger" label={t.run.finishNow} hint={t.hold.hint} loading={phase === 'sending'} onConfirm={() => {
          // Yarıda bitirəndə də ekrandakı seçim göndərilir: pəncərə onu "cavablı" sayır. Seçimsiz sual boş qalır.
          if (phase === 'asking' && (chosen !== null || q.position >= q.total)) { finalChoice.current = { chosen, ms: Date.now() - shownAt.current }; void finishWithLast() }
          else void finish()
        }} />
      </Sheet>
    </View>
  )
}

/** Qalan saniyələr: son vaxtdan hesablanır (yığılan xəta yoxdur), ön plana qayıdanda dərhal düzəlir. */
function useSecondsLeft(until: number | null): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (until === null) return
    const tick = () => setNow(Date.now())
    tick()
    const id = setInterval(tick, 1000)
    const sub = AppState.addEventListener('change', (x) => { if (x === 'active') tick() })
    return () => { clearInterval(id); sub.remove() }
  }, [until])
  return until === null ? null : Math.max(0, Math.ceil((until - now) / 1000))
}

/** Yuxarıdakı taymer: sınaqda saniyədə bir yalnız bu kiçik element çəkilir. */
function ExamTimer({ until }: { until: number }) {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const left = useSecondsLeft(until) ?? 0
  const low = left < 60
  return (
    <View style={[st.timer, low && { backgroundColor: colors.badSolid }]} accessibilityLabel={`${t.test.timeLeft} ${clock(left)}`}>
      <Icon name="timer" size={16} color={low ? colors.onBtn : colors.accent} strokeWidth={2} />
      <Text style={[st.timerTxt, low && { color: colors.onBtn }]}>{clock(left)}</Text>
    </View>
  )
}

/** Bitirmə pəncərəsinin giriş cümləsi: qalan dəqiqə pəncərə açıq olanda da düzgün qalır. */
function FinishLead({ until }: { until: number | null }) {
  const left = useSecondsLeft(until)
  return <P dim>{t.run.finishLead(left ? t.run.minutesLeft(Math.ceil(left / 60)) : null)}</P>
}

/** Cavabdan sonra altda açılan panel: düz = yaşıl başlıq; səhv və boş = neytral kart, düzgün cavab, izah, konspekt. */
function FeedbackPanel({ fb, q, blank, konspekt, reportSent, moving, onReport, onNext }: {
  fb: AnswerResult; q: Question; blank: boolean; konspekt: { id: string; title: string; kind: 'text' | 'pdf' } | null
  reportSent: boolean; moving: boolean; onReport: () => void; onNext: () => void
}) {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const ok = fb.correct === true
  const ci = fb.correct_display ?? -1
  // Panel ekranın ~55%-dən çox yer tutmasın (D-306): kiçik ekranda seçilən variant görünsün, izah içəridə sürüşür.
  const { height } = useWindowDimensions()
  const scrollMax = Math.max(120, Math.min(260, Math.round(height * 0.55) - 120))
  return (
    <View testID="feedback" style={[st.panel, ok && { backgroundColor: colors.okWash }]} accessibilityLiveRegion="polite">
      <ScrollView style={{ maxHeight: scrollMax }} contentContainerStyle={{ gap: space.sm }}>
        <View style={st.panelHead}>
          <Pulse beat={q.question_id} style={[st.verdict, { backgroundColor: ok ? colors.ok : colors.badWash }]}>
            <Icon name={ok ? 'check' : blank ? 'minus' : 'x'} size={18} color={ok ? colors.onBtn : colors.bad} strokeWidth={2.6} />
          </Pulse>
          <Text style={[st.panelTitle, ok && { color: colors.ok }]} accessibilityRole="header" {...headingLevel(2)}>
            {ok ? t.test.correct : ci >= 0 && q.options[ci] !== undefined ? t.run.rightIs(LETTERS[ci]!, q.options[ci]!) : blank ? t.run.blankTitle : t.test.wrong}
          </Text>
          {!ok ? (
            <Pressable testID="report-open-fb" accessibilityRole="button" accessibilityLabel={t.report.open} onPress={onReport} hitSlop={8} style={st.reportLink}>
              <Icon name="flag" size={14} color={colors.ivoryDim} />
              <Text style={st.reportTxt}>{t.report.open}</Text>
            </Pressable>
          ) : null}
        </View>
        {fb.explanation ? <Text style={st.expl}>{fb.explanation}</Text> : null}
        {fb.law_ref ? <Text style={st.law}>{t.test.lawRef}: {fb.law_ref}</Text> : null}
        {!ok && konspekt ? (
          <Pressable testID="open-konspekt" accessibilityRole="link" accessibilityLabel={`${t.run.konspekt}. ${konspekt.title}`}
            onPress={() => router.push({ pathname: '/library/[id]', params: { id: konspekt.id, kind: konspekt.kind, title: konspekt.title } })}
            style={({ pressed }) => [st.kons, pressed && { opacity: 0.8 }]}>
            <Icon name="file" size={20} color={colors.goldBright} />
            <View style={{ flex: 1 }}>
              <Text style={st.konsTitle}>{t.run.konspekt}</Text>
              <Text style={st.konsSub} numberOfLines={1}>{konspekt.title}</Text>
            </View>
            <Icon name="chevron" size={18} color={colors.ivoryFaint} />
          </Pressable>
        ) : null}
        {reportSent ? <Text style={[st.law, { color: colors.ok }]}>{t.report.sent}</Text> : null}
      </ScrollView>
      <Button testID="next" label={fb.done ? t.test.finish : t.run.cont} loading={moving} onPress={onNext} style={{ minHeight: 54 }} />
    </View>
  )
}

/** Sınaq paleti: hər sualın vəziyyəti forma və rənglə (cavablı tünd, işarəli qızılı, boş haşiyə, indiki çərçivə). */
function Palette({ states, counts }: { states: CellState[]; counts: { answered: number; blank: number; marked: number[] } }) {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const passed = states.includes('passed')
  return (
    <View style={{ gap: space.md }}>
      <View style={st.legend}>
        <Legend color={colors.btn} label={t.run.legendAnswered(counts.answered)} />
        <Legend color={colors.gold} label={t.run.legendMarked(counts.marked.length)} />
        <Legend outline label={t.run.legendBlank(counts.blank)} />
        {passed ? <Legend color={colors.surfaceHi} label={t.run.legendPassed} /> : null}
      </View>
      <View style={st.grid}>
        {states.map((s, i) => {
          const p = i + 1
          const bg = s === 'answered' ? colors.btn : s === 'marked' ? colors.gold : s === 'passed' ? colors.surfaceHi : 'transparent'
          const fg = s === 'answered' ? colors.onBtn : s === 'marked' ? colors.onGold : colors.ivoryFaint
          return (
            <View key={p} style={[st.cell, { backgroundColor: bg },
              (s === 'blank' || s === 'ahead') && { borderWidth: 1.5, borderColor: colors.line },
              s === 'current' && { borderWidth: 2, borderColor: colors.ivory }]}
              accessible accessibilityLabel={t.run.cellA11y(p, t.run.cellState[s] ?? s)}>
              <Text style={[st.cellTxt, { color: s === 'current' ? colors.ivory : fg }]}>{p}</Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}

function Legend({ color, outline, label }: { color?: string; outline?: boolean; label: string }) {
  const colors = usePalette()
  const st = useSheet(makeSt)
  return (
    <View style={st.legendItem}>
      <View style={[{ width: 12, height: 12, borderRadius: 3, backgroundColor: color ?? 'transparent' }, outline && { borderWidth: 1.5, borderColor: colors.line }]} />
      <Text style={st.legendTxt}>{label}</Text>
    </View>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  track: { flex: 1, height: 10, borderRadius: radius.pill, backgroundColor: 'rgba(13,33,64,0.15)', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.btn },
  topLine: { color: colors.onBand, fontSize: font.small - 1, fontWeight: '600' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.btn },
  timerTxt: { color: colors.accent, fontWeight: '700', fontSize: font.small, fontVariant: ['tabular-nums'] },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  dockRow: { flexDirection: 'row', gap: space.sm },
  side: { minHeight: 54, paddingHorizontal: space.lg },
  main: { flex: 1, minHeight: 54 },
  panel: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.md, gap: space.md },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  verdict: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  panelTitle: { flex: 1, color: colors.ivory, fontSize: font.h3, fontWeight: '700', lineHeight: 22 },
  reportLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: touch, paddingLeft: space.sm },
  reportTxt: { color: colors.ivoryDim, fontSize: font.tiny + 1, fontWeight: '600' },
  expl: { color: colors.ivory, fontSize: font.small, lineHeight: 21 },
  law: { color: colors.ivoryDim, fontSize: font.tiny + 1, lineHeight: 18 },
  kons: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.soft, borderRadius: radius.md, padding: space.md, minHeight: touch + 8 },
  konsTitle: { color: colors.ivory, fontSize: font.small, fontWeight: '700' },
  konsSub: { color: colors.ivoryFaint, fontSize: font.tiny + 1 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, rowGap: space.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendTxt: { color: colors.ivoryDim, fontSize: font.tiny + 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  cell: { width: 30, height: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  cellTxt: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  tiles: { flexDirection: 'row', gap: space.sm },
  tile: { flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space.md, backgroundColor: colors.surface },
  tileN: { color: colors.ivory, fontSize: font.h2, fontWeight: '700', fontVariant: ['tabular-nums'] },
  tileL: { color: colors.ivoryFaint, fontSize: font.tiny + 1 },
})

/** Qapının arxası işıqlı sinifdir: bu ekran sinif palitrası ilə açılır. */
export default function TestRunner() {
  return <RoomTheme><TestRunnerInner /></RoomTheme>
}
