/** Seriya xatırlatmasının yenidən planlanması (UI köməkçisi). */
import type { QueryClient } from '@tanstack/react-query'
import { t } from '../i18n/az'
import { canScheduleReminders, scheduleStreakReminders, settingsApi, settingsKey } from './settings'
import { social, socialKeys } from './social'

export async function rescheduleReminders(qc: QueryClient): Promise<void> {
  if (!canScheduleReminders()) return
  try {
    const [s, me] = await Promise.all([
      qc.fetchQuery({ queryKey: settingsKey, queryFn: () => settingsApi.get(), staleTime: 60_000 }),
      qc.fetchQuery({ queryKey: socialKeys.profile(), queryFn: () => social.profile(), staleTime: 60_000 }),
    ])
    if (!s.notify.streak_reminder || !me.stats) return
    await scheduleStreakReminders(s.notify, me.stats, {
      title: t.notifyPrefs.reminderTitle,
      body: t.notifyPrefs.reminderBody,
      channel: t.notifyPrefs.reminderChannel,
    })
  } catch {
    // Xatırlatma məcburi deyil: şəbəkə və ya sistem xətası tətbiqi dayandırmır.
  }
}
