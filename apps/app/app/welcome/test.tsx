/**
 * Tətbiqin ilk açılışı (ADR 0019): qeydiyyatsız mini test. "Hesabım var" birbaşa girişə aparır.
 * Girişsiz mini səviyyə testi: hər fəndən bir sual göstərilir, cavabdan sonra izah açılır.
 * İnternet yoxdursa boş xəta ekranı deyil, tətbiqin nə etdiyini göstərən ekran və üstündə bildiriş pəncərəsi açılır.
 * Cavablar lokal yaddaşa və seansdaxili nəticəyə yazılır; bitdikdə və ya keçildikdə /welcome/result açılır.
 */
import { router } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { AnswerFeedback, AnswerOptions, makeQuestionStyles } from '../../src/components/QuestionParts'
import { Badge, Bar, Button, Dock, ErrorBox, Group, H, ListRow, Loading, P, RoomTheme, Screen, Section, Sheet, Text, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { ApiFailure, publicDiagnostic, publicDiagnosticAnswer, type DiagnosticAnswer, type DiagnosticItem } from '../../src/lib/api'
import { markWelcomeSeen, resetDiag, saveDiagAnswer } from '../../src/lib/guest'
import { tapResult, tapSelect } from '../../src/lib/haptics'
import { connectivity, onReconnect } from '../../src/lib/online'
import { guestFailure, type GuestFailureKind } from '../../src/onboarding/guestErrors'
import { guestRun, resetGuestRun } from '../../src/onboarding/guestResult'
import { space, type Palette } from '../../src/theme'

type Phase = 'loading' | 'failed' | 'asking' | 'sending' | 'feedback'

function guestErrorText(kind: GuestFailureKind): string {
  switch (kind) {
    case 'offline': return t.guest.failOffline
    case 'busy': return t.guest.failBusy
    case 'unavailable': return t.guest.failUnavailable
  }
}

function GuestTestInner() {
  const st = useSheet(makeSt)
  const qs = useSheet(makeQuestionStyles)
  const [phase, setPhase] = useState<Phase>('loading')
  const [items, setItems] = useState<DiagnosticItem[]>([])
  const [i, setI] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)
  const [ans, setAns] = useState<DiagnosticAnswer | null>(null)
  const [err, setErr] = useState<ApiFailure | null>(null)
  /** İnternetsiz açılış: tanıtım ekranı təkrar cəhd zamanı da yerində qalır (yalnız düymə fırlanır). */
  const [preview, setPreview] = useState(false)
  const [notice, setNotice] = useState(false)
  const shownAt = useRef(Date.now())
  const alive = useRef(true)
  const loadGen = useRef(0)
  const busyRef = useRef(false)

  const load = useCallback(async () => {
    const gen = ++loadGen.current
    busyRef.current = false
    setPhase('loading')
    setErr(null)
    try {
      // Ekranın hər açılışı testi təmiz başladır: əvvəlki saxlanmış cavablar silinir,
      // cavablanmış suallar bir daha göstərilmir.
      await resetDiag()
      if (!alive.current || loadGen.current !== gen) return
      const list = await publicDiagnostic()
      if (!alive.current || loadGen.current !== gen) return
      resetGuestRun(list)
      if (list.length === 0) {
        router.replace('/welcome/result')
        return
      }
      setItems(list)
      setI(0)
      setChosen(null)
      setAns(null)
      shownAt.current = Date.now()
      setPreview(false)
      setNotice(false)
      setPhase('asking')
    } catch (e) {
      if (!alive.current || loadGen.current !== gen) return
      const f = e instanceof ApiFailure ? e : new ApiFailure('internal', 0)
      const offline = guestFailure(f.code).kind === 'offline'
      setErr(f)
      setPreview(offline)
      setNotice(offline)
      setPhase('failed')
    }
  }, [])

  useEffect(() => {
    alive.current = true
    void load()
    return () => {
      alive.current = false
      loadGen.current += 1
    }
  }, [load])

  // İnternet qayıdanda test özü açılır, düyməyə basmaq lazım deyil.
  useEffect(() => (preview ? onReconnect(connectivity, () => { void load() }) : undefined), [preview, load])

  const next = () => {
    if (i + 1 < items.length) {
      setI(i + 1)
      setChosen(null)
      setAns(null)
      setErr(null)
      shownAt.current = Date.now()
      setPhase('asking')
    } else {
      router.replace('/welcome/result')
    }
  }

  const submit = async (choice: number | null) => {
    const item = items[i]
    if (!item || phase !== 'asking' || busyRef.current) return
    busyRef.current = true
    setPhase('sending')
    setErr(null)
    const ms = Math.max(0, Date.now() - shownAt.current)
    try {
      const r = await publicDiagnosticAnswer(item.question, choice)
      if (!alive.current) return
      await saveDiagAnswer({ question: item.question, chosen: choice, ms })
      if (!alive.current) return
      guestRun.verdicts.set(item.question, { correct: r.correct, chosen: choice })
      setChosen(choice)
      setAns(r)
      setPhase('feedback')
      tapResult(r.correct)
    } catch (e) {
      if (!alive.current) return
      const f = e instanceof ApiFailure ? e : new ApiFailure('internal', 0)
      // Sual hovuzdan çıxarılıbsa səssizcə növbəti suala keçirik (cavab saxlanmır).
      if (f.code === 'not_found') {
        next()
        return
      }
      setErr(f)
      setPhase('asking')
    } finally {
      busyRef.current = false
    }
  }

  // İlk ekrandır: cavab yoxdursa qayıtmağa yer yoxdur.
  const back = guestRun.verdicts.size > 0 ? () => router.replace('/welcome/result') : undefined
  const haveAccount = (
    <Button small variant="quiet" testID="welcome-have-account" label={t.welcome.haveAccount}
      onPress={() => { void markWelcomeSeen().then(() => router.replace({ pathname: '/sign-in', params: { intent: 'login' } })) }} />
  )

  if (preview && (phase === 'loading' || phase === 'failed')) {
    const retry = () => { setNotice(false); void load() }
    const p = t.guest.preview
    return (
      <View style={st.root}>
        <Screen
          back={back}
          title={t.test.title}
          right={haveAccount}
          dock={(
            <Dock>
              <Button testID="diag-retry" label={t.common.retry} loading={phase === 'loading'} style={st.act} onPress={retry} />
              <Button
                testID="diag-without-test"
                variant="quiet"
                label={t.guest.withoutTest}
                onPress={() => router.replace({ pathname: '/welcome/result', params: { reason: 'failed' } })}
              />
            </Dock>
          )}
        >
          <H level={2} look={1}>{t.auth.tagline}</H>
          <Section title={t.guest.previewTitle} testID="offline-preview">
            <Group>
              <ListRow icon="target" title={p.tests} sub={p.testsSub} />
              <ListRow icon="timer" title={p.exam} sub={p.examSub} />
              <ListRow icon="volume" title={p.lessons} sub={p.lessonsSub} />
              <ListRow icon="repeat" title={p.review} sub={p.reviewSub} />
            </Group>
          </Section>
        </Screen>
        <Sheet testID="offline-notice" visible={notice} title={t.guest.offlineTitle} onClose={() => setNotice(false)}>
          <P>{t.guest.offlineText}</P>
          <Button testID="offline-notice-retry" label={t.common.retry} onPress={retry} />
          <Button testID="offline-notice-close" variant="quiet" label={t.common.close} onPress={() => setNotice(false)} />
        </Sheet>
      </View>
    )
  }

  if (phase === 'loading') {
    return (
      <View style={st.root}>
        <Screen back={back} title={t.test.title} right={haveAccount}>
          <Loading label={t.guest.loading} />
        </Screen>
      </View>
    )
  }

  if (phase === 'failed') {
    const f = guestFailure(err?.code ?? 'internal')
    const text = guestErrorText(f.kind)
    return (
      <View style={st.root}>
        <Screen
          back={back}
          title={t.test.title}
          right={haveAccount}
          dock={(
            <Dock>
              <Button
                testID="diag-without-test"
                label={t.guest.withoutTest}
                style={st.act}
                onPress={() => router.replace({ pathname: '/welcome/result', params: { reason: 'failed' } })}
              />
            </Dock>
          )}
        >
          <ErrorBox message={text} onRetry={f.retry ? load : undefined} />
        </Screen>
      </View>
    )
  }

  const item = items[i]
  if (!item) return null
  const answerFail = err ? guestFailure(err.code) : null

  return (
    <View style={st.root}>
      <Screen
        back={back}
        title={t.test.question(i + 1, items.length)}
        right={haveAccount}
        dock={(
          <Dock>
            {phase === 'feedback' ? (
              <Button
                testID="diag-next"
                label={i + 1 < items.length ? t.test.next : t.test.finish}
                onPress={next}
                style={st.act}
              />
            ) : (
              <View style={st.dockRow}>
                <Button
                  testID="diag-blank"
                  variant="quiet"
                  label={t.test.skip}
                  onPress={() => { void submit(null) }}
                  disabled={phase !== 'asking'}
                  style={[st.act, st.blankBtn]}
                />
                <Button
                  testID="diag-confirm"
                  label={t.test.confirm}
                  onPress={() => { void submit(chosen) }}
                  disabled={chosen === null}
                  loading={phase === 'sending'}
                  style={[st.act, st.confirmBtn]}
                />
              </View>
            )}
          </Dock>
        )}
      >
        <Bar value={(100 * i) / items.length} />
        <View style={st.subjectWrap}>
          <Badge testID="diag-subject" label={item.subject_name} />
        </View>
        {i === 0 ? <P dim small>{t.guest.intro}</P> : null}
        <Text style={qs.stem} selectable={false} testID="diag-stem">{item.stem}</Text>
        <AnswerOptions
          idPrefix="diag-opt-"
          options={item.options}
          chosen={chosen}
          locked={phase !== 'asking'}
          result={ans ? { correctIndex: ans.correct_index } : undefined}
          onPick={(k) => { if (chosen !== k) tapSelect(); setChosen(k) }}
        />
        {ans ? (
          <AnswerFeedback
            testID="diag-feedback"
            correct={ans.correct}
            blank={chosen === null}
            explanation={ans.explanation}
          />
        ) : null}
        {answerFail ? (
          <>
            <ErrorBox
              message={answerFail.retry ? t.guest.answerFailed : t.guest.answerFailedFinal}
              onRetry={answerFail.retry && chosen !== null ? () => { void submit(chosen) } : undefined}
            />
            <Button
              variant="quiet"
              small
              testID="diag-answer-without-test"
              label={t.guest.withoutTest}
              onPress={() => router.replace({ pathname: '/welcome/result', params: { reason: 'failed' } })}
            />
          </>
        ) : null}
      </Screen>
    </View>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.board },
  subjectWrap: { alignSelf: 'flex-start' },
  dockRow: { flexDirection: 'row', gap: space.sm },
  act: { minHeight: 54 },
  blankBtn: { flex: 1 },
  confirmBtn: { flex: 2 },
})

/** Qapının arxası işıqlı sinifdir: qonaq mini testi sinif palitrası ilə açılır. */
export default function GuestTest() {
  return <RoomTheme><GuestTestInner /></RoomTheme>
}
