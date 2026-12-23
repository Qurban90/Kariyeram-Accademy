/** Bildiriş ayarları: tətbiqdaxili bildirişlər və yerli gündəlik seriya xatırlatması. */
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, View } from 'react-native'
import {
  Button, Card, ErrorBox, Group, H, IconButton, Loading, P, Screen, Section, Text, ToggleRow, usePalette,
} from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { errorMessage } from '../../src/lib/errorMsg'
import { readNudge, setNudgeOff } from '../../src/lib/motivation'
import { notificationPermission, openAppSettings } from '../../src/lib/native'
import {
  cancelReminders, canScheduleReminders, scheduleStreakReminders, settingsApi, settingsKey, useSettings,
  type NotifyPatch, type ReminderText,
} from '../../src/lib/settings'
import { invalidateAfter, useMyProfile, type NotifyPrefs, type Settings, type Stats } from '../../src/lib/social'
import { font, space, type } from '../../src/theme'

type RowKey = 'likes' | 'comments' | 'requests' | 'streak'

const HOUR_DEBOUNCE_MS = 600

const REMINDER_TEXT: ReminderText = {
  title: t.notifyPrefs.reminderTitle,
  body: t.notifyPrefs.reminderBody,
  bodies: t.nudge.daily,
  channel: t.notifyPrefs.reminderChannel,
}

const pad2 = (n: number) => String(n).padStart(2, '0')

export default function NotificationSettings() {
  const { refreshProfile } = useAuth()
  const colors = usePalette()
  const qc = useQueryClient()
  const s = useSettings()
  const me = useMyProfile()

  const [busy, setBusy] = useState<Partial<Record<RowKey, boolean>>>({})
  const busyRef = useRef<Partial<Record<RowKey, boolean>>>({})
  const [err, setErr] = useState<string | null>(null)
  const [draftHour, setDraftHour] = useState<number | null>(null)
  const draftHourRef = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hourSeqRef = useRef(0)
  const [denied, setDenied] = useState(false)
  // Yalnız bu cihazdadır: serverə getmir.
  const [nudge, setNudge] = useState<boolean | null>(null)
  useEffect(() => { void readNudge().then((r) => { if (aliveRef.current) setNudge(!r.off) }) }, [])
  const aliveRef = useRef(true)
  const statsRef = useRef<Stats | null>(me.data?.stats ?? null)
  const refreshProfileRef = useRef(refreshProfile)

  useEffect(() => {
    statsRef.current = me.data?.stats ?? null
  }, [me.data?.stats])

  useEffect(() => {
    refreshProfileRef.current = refreshProfile
  }, [refreshProfile])

  const refreshPerm = useCallback(async () => {
    if (!canScheduleReminders()) return
    const status = await notificationPermission()
    if (aliveRef.current) setDenied(status === 'denied')
  }, [])

  const resched = useCallback(async (prefs: NotifyPrefs) => {
    if (!canScheduleReminders()) return
    if (prefs.streak_reminder) {
      await scheduleStreakReminders(prefs, statsRef.current, REMINDER_TEXT)
    } else {
      await cancelReminders()
    }
    if (aliveRef.current) await refreshPerm()
  }, [refreshPerm])

  const saveHour = useCallback(async (next: number, seq: number) => {
    if (aliveRef.current) setErr(null)
    try {
      const result = await settingsApi.notify({ reminderHour: next })
      if (hourSeqRef.current !== seq) return
      qc.setQueryData<Settings>(settingsKey, result)
      draftHourRef.current = null
      if (aliveRef.current) setDraftHour(null)
      await invalidateAfter(qc, { kind: 'settings' })
      await refreshProfileRef.current()
      await resched(result.notify)
    } catch (e) {
      if (hourSeqRef.current !== seq) return
      draftHourRef.current = null
      if (aliveRef.current) {
        setDraftHour(null)
        setErr(errorMessage(e))
      }
    }
  }, [qc, resched])

  const saveHourRef = useRef(saveHour)
  useEffect(() => {
    saveHourRef.current = saveHour
  }, [saveHour])

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
        // 600 ms gözləmə bitmədən ekrandan çıxılsa belə dəyişilmiş saat dərhal göndərilir.
        const pending = draftHourRef.current
        if (pending !== null) {
          void saveHourRef.current(pending, hourSeqRef.current)
        }
      }
    }
  }, [])

  // Cihaz ayarlarından qayıdanda bildiriş icazəsinin vəziyyətini yeniləyir (vebdə və modulsuz yığımda işləmir).
  useEffect(() => {
    if (!canScheduleReminders()) return
    void refreshPerm()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPerm()
    })
    return () => sub.remove()
  }, [refreshPerm])

  // Hər sətir öz gözləmə vəziyyətini saxlayır: optimist yeniləmə yoxdur, yalnız server cavabından sonra dəyişir.
  const runRow = async (key: RowKey, fn: () => Promise<void>) => {
    if (busyRef.current[key]) return
    busyRef.current[key] = true
    setBusy((prev) => ({ ...prev, [key]: true }))
    setErr(null)
    try {
      await fn()
    } catch (e) {
      if (aliveRef.current) setErr(errorMessage(e))
    } finally {
      busyRef.current[key] = false
      if (aliveRef.current) setBusy((prev) => ({ ...prev, [key]: false }))
    }
  }

  const write = (key: RowKey, patch: NotifyPatch) => {
    void runRow(key, async () => {
      const result = await settingsApi.notify(patch)
      // Xatırlatma söndürüldüsə gözləyən saat yeniləməsini ləğv et.
      if (!result.notify.streak_reminder && timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
        hourSeqRef.current += 1
        draftHourRef.current = null
        if (aliveRef.current) setDraftHour(null)
      }
      qc.setQueryData<Settings>(settingsKey, result)
      await invalidateAfter(qc, { kind: 'settings' })
      await refreshProfileRef.current()
      await resched(result.notify)
    })
  }

  const serverHour = s.data?.notify.reminder_hour
  const hour = draftHour ?? serverHour ?? 0

  // Saatı ekranda dərhal dəyişir, ardıcıl toxunuşlardan 600 ms sonra serverə bir sorğu göndərir.
  const bump = (d: -1 | 1) => {
    const base = draftHourRef.current ?? serverHour ?? 0
    const next = (base + d + 24) % 24
    draftHourRef.current = next
    setDraftHour(next)
    setErr(null)
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
    }
    const seq = hourSeqRef.current + 1
    hourSeqRef.current = seq
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void saveHourRef.current(next, seq)
    }, HOUR_DEBOUNCE_MS)
  }

  const n = s.data?.notify
  const canRemind = canScheduleReminders()

  return (
    <Screen back title={t.settings.notify}>
      <Card testID="notify-info">
        <H level={3}>{t.notifyPrefs.infoTitle}</H>
        <P dim small>{t.notifyPrefs.infoBody}</P>
      </Card>

      {s.isLoading ? (
        <Loading />
      ) : s.error ? (
        <ErrorBox message={errorMessage(s.error)} onRetry={() => { void s.refetch() }} />
      ) : n ? (
        <>
          <Section title={t.notifyPrefs.inApp}>
            <Group>
              <ToggleRow
                testID="notify-likes"
                title={t.notifyPrefs.likes}
                sub={t.notifyPrefs.likesSub}
                value={n.likes}
                busy={!!busy.likes}
                onChange={(v) => write('likes', { likes: v })}
              />
              <ToggleRow
                testID="notify-comments"
                title={t.notifyPrefs.comments}
                sub={t.notifyPrefs.commentsSub}
                value={n.comments}
                busy={!!busy.comments}
                onChange={(v) => write('comments', { comments: v })}
              />
              <ToggleRow
                testID="notify-requests"
                title={t.notifyPrefs.requests}
                sub={t.notifyPrefs.requestsSub}
                value={n.friend_requests}
                busy={!!busy.requests}
                onChange={(v) => write('requests', { friendRequests: v })}
              />
              <ToggleRow testID="notify-nudge" title={t.notifyPrefs.nudge} sub={t.notifyPrefs.nudgeSub} value={nudge ?? true} busy={nudge === null}
                onChange={(v) => { setNudge(v); void setNudgeOff(!v) }} />
            </Group>
          </Section>

          <Section title={t.notifyPrefs.reminder}>
            {!canRemind ? (
              <P dim small>{t.notifyPrefs.reminderWeb}</P>
            ) : (
              <>
                <Group>
                  <ToggleRow
                    testID="notify-streak"
                    title={t.notifyPrefs.streak}
                    sub={t.notifyPrefs.streakSub}
                    value={n.streak_reminder}
                    busy={!!busy.streak}
                    onChange={(v) => write('streak', { streakReminder: v })}
                  />
                </Group>

                {n.streak_reminder ? (
                  <View style={{ gap: space.xs }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                      <IconButton
                        testID="reminder-earlier"
                        icon="minus"
                        label={t.notifyPrefs.earlier}
                        onPress={() => bump(-1)}
                      />
                      <Text
                        testID="reminder-hour"
                        accessibilityLiveRegion="polite"
                        style={{ fontFamily: type.display, fontSize: font.h2, color: colors.ivory, fontVariant: ['tabular-nums'] }}
                      >
                        {pad2(hour)}:00
                      </Text>
                      <IconButton
                        testID="reminder-later"
                        icon="plus"
                        label={t.notifyPrefs.later}
                        onPress={() => bump(1)}
                      />
                    </View>
                    <P dim small>{t.notifyPrefs.hourSub}</P>
                  </View>
                ) : null}

                {n.streak_reminder && denied ? (
                  <View style={{ gap: space.sm }}>
                    <P small style={{ color: colors.warn }}>{t.notifyPrefs.denied}</P>
                    <Button
                      small
                      variant="ghost"
                      testID="notify-open-settings"
                      label={t.common.openSettings}
                      onPress={openAppSettings}
                      style={{ alignSelf: 'flex-start' }}
                    />
                  </View>
                ) : null}
              </>
            )}
          </Section>
        </>
      ) : null}

      <ErrorBox message={err} />
    </Screen>
  )
}
