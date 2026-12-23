/** Seriya xatırlatmasının yenidən planlanması (UI köməkçisi). */
import type { QueryClient } from '@tanstack/react-query'
import { t } from '../i18n/az'
import { canScheduleReminders, cancelReminders, scheduleStreakReminders, settingsApi, settingsKey } from './settings'
import { social, socialKeys } from './social'
import { supabase } from './supabase'

// Çıxış zamanı artırılır: paralel sorğu və ya planlama bitəndə köhnə sessiyanın xatırlatması yazılmasın.
let epoch = 0
let watching = false

/** Auth çıxış hadisəsini bir dəfə dinləyir (modul boyu tək abunəlik). */
function ensureAuthWatch(): void {
  if (watching) return
  watching = true
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      epoch += 1
      void cancelReminders()
    }
  })
}

export async function rescheduleReminders(qc: QueryClient): Promise<void> {
  if (!canScheduleReminders()) return
  try {
    ensureAuthWatch()
    const my = epoch
    const { data } = await supabase.auth.getSession()
    if (epoch !== my || !data.session) return
    const [s, me] = await Promise.all([
      qc.fetchQuery({ queryKey: settingsKey, queryFn: () => settingsApi.get(), staleTime: 60_000 }),
      qc.fetchQuery({ queryKey: socialKeys.profile(), queryFn: () => social.profile(), staleTime: 60_000 }),
    ])
    if (epoch !== my) return
    // Başqa cihazda xatırlatma söndürülübsə, bu telefondakı planlanmış bildirişləri silirik.
    if (!s.notify.streak_reminder) {
      await cancelReminders()
      return
    }
    if (!me.stats) return
    await scheduleStreakReminders(s.notify, me.stats, {
      title: t.notifyPrefs.reminderTitle,
      body: t.notifyPrefs.reminderBody,
      bodies: t.nudge.daily,
      channel: t.notifyPrefs.reminderChannel,
    })
    // Planlama gedərkən çıxış baş veribsə, yenicə qurulan xatırlatmaları dərhal silirik.
    if (epoch !== my) await cancelReminders()
  } catch {
    // Xatırlatma məcburi deyil: şəbəkə və ya sistem xətası tətbiqi dayandırmır.
  }
}
