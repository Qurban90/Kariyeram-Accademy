/**
 * İlk açılış qarşılama ekranı: hədəf, imtahan tarixi, gündəlik vaxt və səviyyə (bir toxunuşlu suallar), sonda
 * "Gündə N dəqiqə oxuyacağam" sözü basıb saxlamaqla verilir (öhdəlik). Cavablar lokal yaddaşda saxlanır və istifadəçi
 * girişsiz səviyyə testinə yönləndirilir. Hər addımda "Keç" var.
 */
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import { Lockup } from '../../src/components/Brand'
import { Button, Field, Group, H, HoldButton, Icon, ListRow, P, Screen, usePalette, type IconName } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import type { DailyMinutes, Goal, StudyLevel } from '../../src/lib/api'
import { maskDate, parseDate, saveExamDate } from '../../src/lib/examDate'
import { clearGuest, markWelcomeSeen, saveHooks } from '../../src/lib/guest'
import { motion, space } from '../../src/theme'

type Step = 1 | 2 | 3 | 4 | 5
const STEPS = 5
type Row<T> = { icon: IconName; title: string; value: T; testID: string }

const GOAL_ROWS: readonly Row<Goal>[] = [
  { icon: 'flag', title: t.welcome.goal.dq, value: 'dq', testID: 'welcome-goal-dq' },
  { icon: 'bookOpen', title: t.welcome.goal.magistr, value: 'magistr', testID: 'welcome-goal-magistr' },
  { icon: 'target', title: t.welcome.goal.both, value: 'both', testID: 'welcome-goal-both' },
]

const TIME_ROWS: readonly Row<DailyMinutes>[] = [
  { icon: 'timer', title: t.welcome.time[10], value: 10, testID: 'welcome-time-10' },
  { icon: 'timer', title: t.welcome.time[20], value: 20, testID: 'welcome-time-20' },
  { icon: 'timer', title: t.welcome.time[40], value: 40, testID: 'welcome-time-40' },
]

const LEVEL_ROWS: readonly Row<StudyLevel>[] = [
  { icon: 'compass', title: t.welcome.level.new, value: 'new', testID: 'welcome-level-new' },
  { icon: 'stairs', title: t.welcome.level.some, value: 'some', testID: 'welcome-level-some' },
  { icon: 'trophy', title: t.welcome.level.strong, value: 'strong', testID: 'welcome-level-strong' },
]

function renderRows<T>(rows: readonly Row<T>[], current: T | null, onPick: (value: T) => void, gold: string) {
  return rows.map((r) => {
    const selected = current === r.value
    return (
      <ListRow
        key={r.testID}
        testID={r.testID}
        icon={r.icon}
        title={r.title}
        label={selected ? `${r.title}, ${t.welcome.selected}` : r.title}
        right={selected ? <Icon name="check" size={20} color={gold} /> : undefined}
        onPress={() => onPick(r.value)}
      />
    )
  })
}

export default function Welcome() {
  const colors = usePalette()
  const [n, setN] = useState<Step>(1)
  const [goal, setGoal] = useState<Goal | null>(null)
  const [minutes, setMinutes] = useState<DailyMinutes | null>(null)
  const [level, setLevel] = useState<StudyLevel | null>(null)
  const [dateTxt, setDateTxt] = useState('')
  const [dateErr, setDateErr] = useState<string | null>(null)

  const goalRef = useRef<Goal | null>(null)
  const minutesRef = useRef<DailyMinutes | null>(null)
  const pendingRef = useRef(false)
  const exitingRef = useRef(false)
  const aliveRef = useRef(true)
  const genRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearPending = () => {
    genRef.current += 1
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingRef.current = false
  }

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
      pendingRef.current = false
    }
  }, [])

  const advance = (next: Step, announcement: string) => {
    pendingRef.current = true
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      pendingRef.current = false
      if (!aliveRef.current) return
      setN(next)
      AccessibilityInfo.announceForAccessibility(announcement)
    }, motion.base)
  }

  const pickGoal = (v: Goal) => {
    if (pendingRef.current || exitingRef.current) return
    goalRef.current = v
    setGoal(v)
    advance(2, t.welcome.dateQ)
  }

  const pickMinutes = (v: DailyMinutes) => {
    if (pendingRef.current || exitingRef.current) return
    minutesRef.current = v
    setMinutes(v)
    advance(4, t.welcome.levelQ)
  }

  const pickLevel = (v: StudyLevel) => {
    if (pendingRef.current || exitingRef.current) return
    setLevel(v)
    advance(5, t.welcome.promiseQ)
  }

  // İmtahan tarixi: "Hələ bilmirəm" seçilsə tarix yazılmır (plan tarixsiz qalır).
  const pickDate = (unknown: boolean) => {
    if (pendingRef.current || exitingRef.current) return
    if (!unknown) {
      const iso = parseDate(dateTxt)
      if (!iso) { setDateErr(t.welcome.dateBad); return }
      void saveExamDate(iso)
    } else void saveExamDate(null)
    setDateErr(null)
    advance(3, t.welcome.timeQ)
  }

  // Sonuncu addım: söz verilir (və ya keçilir), cavablar saxlanır, səviyyə testinə keçilir.
  const toTest = () => {
    if (pendingRef.current || exitingRef.current) return
    pendingRef.current = true
    const gen = genRef.current
    void (async () => {
      try {
        const g = goalRef.current
        const m = minutesRef.current
        if (g !== null && m !== null && level !== null) await saveHooks({ goal: g, dailyMinutes: m, level })
        if (aliveRef.current && genRef.current === gen) router.push('/welcome/test')
      } finally {
        pendingRef.current = false
      }
    })()
  }

  const goBack = () => {
    clearPending()
    setN((cur) => (cur > 1 ? ((cur - 1) as Step) : 1))
  }

  // Yarımçıq qalmış cavablar saxlanmasın: bütün qonaq məlumatı təmizlənir və testə keçilir.
  const skip = async () => {
    if (exitingRef.current) return
    exitingRef.current = true
    clearPending()
    try {
      await clearGuest()
      if (aliveRef.current) router.push('/welcome/test')
    } finally {
      exitingRef.current = false
    }
  }

  const haveAccount = async () => {
    if (exitingRef.current) return
    exitingRef.current = true
    clearPending()
    try {
      await markWelcomeSeen()
      if (aliveRef.current) router.replace({ pathname: '/sign-in', params: { intent: 'login' } })
    } finally {
      exitingRef.current = false
    }
  }

  const question = n === 1 ? t.welcome.goalQ : n === 2 ? t.welcome.dateQ : n === 3 ? t.welcome.timeQ : n === 4 ? t.welcome.levelQ : t.welcome.promiseQ

  return (
    <Screen
      glow
      title={t.welcome.step(n, STEPS)}
      titleLabel={t.welcome.stepA11y(n, STEPS)}
      titleHeading={false} // addım sayğacı başlıq deyil: h1 aşağıdakı sualdır
      back={n > 1 ? goBack : undefined}
      right={<Button small variant="quiet" testID="welcome-skip" label={t.common.skip} onPress={skip} />}
    >
      {n === 1 ? (
        <View style={st.intro}>
          <Lockup variant="row" />
          <P dim>{t.welcome.lead}</P>
        </View>
      ) : null}

      <View style={st.question}>
        <H>{question}</H>
        {n === 2 ? <P dim small>{t.welcome.dateHint}</P> : null}
        {n === 3 ? <P dim small>{t.welcome.timeHint}</P> : null}
        {n === 5 ? <P dim small>{t.welcome.promiseHint}</P> : null}
      </View>

      {n === 2 ? (
        <View style={st.question}>
          <Field testID="welcome-date" label={t.welcome.dateLabel} placeholder="24.01.2027" value={dateTxt} error={dateErr}
            keyboardType="number-pad" maxLength={10} onChangeText={(v) => { setDateTxt(maskDate(v)); setDateErr(null) }}
            onSubmitEditing={() => pickDate(false)} />
          <Button testID="welcome-date-next" label={t.common.continue} disabled={dateTxt.length < 10} onPress={() => pickDate(false)} />
          <Button testID="welcome-date-unknown" variant="quiet" label={t.welcome.dateUnknown} onPress={() => pickDate(true)} />
        </View>
      ) : n === 5 ? (
        <View style={st.question}>
          <View style={[st.promise, { backgroundColor: colors.soft, borderColor: colors.goldLine }]}>
            <Icon name="flame" size={28} color={colors.goldBright} />
            <H level={2}>{t.welcome.promise(minutes ?? 20)}</H>
          </View>
          <HoldButton testID="welcome-promise" label={t.welcome.promiseBtn} hint={t.hold.hint} onConfirm={toTest} />
          <Button testID="welcome-promise-skip" variant="quiet" label={t.welcome.promiseSkip} onPress={toTest} />
        </View>
      ) : (
        <Group>
          {n === 1
            ? renderRows(GOAL_ROWS, goal, pickGoal, colors.gold)
            : n === 3
              ? renderRows(TIME_ROWS, minutes, pickMinutes, colors.gold)
              : renderRows(LEVEL_ROWS, level, pickLevel, colors.gold)}
        </Group>
      )}

      {n === 1 ? (
        <View style={st.bottom}>
          <Button variant="ghost" testID="welcome-have-account" label={t.welcome.haveAccount} onPress={haveAccount} />
        </View>
      ) : null}
    </Screen>
  )
}

const st = StyleSheet.create({
  intro: { gap: space.md },
  question: { gap: space.xs },
  bottom: { marginTop: 'auto', paddingTop: space.md },
  promise: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: 18, borderWidth: 1 },
})
