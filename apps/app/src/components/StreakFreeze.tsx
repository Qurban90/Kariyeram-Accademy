/**
 * Seriya qoruyucusu pəncərəsi (ADR 0015): əldəki qoruyucu sayı və mükafatlı video. Video sona qədər izlənəndə
 * server `streak/freeze` ilə qoruyucu əlavə edir (gündə 1, əldə ən çox 2). Saylar serverdən gəlir.
 */
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Platform } from 'react-native'
import { t } from '../i18n/az'
import { api } from '../lib/api'
import { rewardedAvailable, showRewarded } from '../lib/adsRuntime'
import { tapResult } from '../lib/haptics'
import type { Stats } from '../lib/social'
import { Button, ErrorBox, P, Sheet } from './ui'
import { errorMessage } from '../lib/errorMsg'

export function StreakFreezeSheet({ visible, onClose, stats }: { visible: boolean; onClose: () => void; stats: Stats | null | undefined }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const left = stats?.freeze_left ?? 0
  const today = !!stats?.freeze_today
  const can = rewardedAvailable()
  const blocked = !can ? (Platform.OS === 'web' ? t.freeze.phoneOnly : t.freeze.off) : left >= 2 ? t.freeze.full : today ? t.freeze.today : null

  const watch = async () => {
    if (busy || blocked) return
    setBusy(true); setNote(null); setErr(null)
    try {
      const r = await showRewarded()
      if (r === 'earned') {
        await api.streakFreeze()
        tapResult(true)
        setNote(t.freeze.earned)
        await qc.invalidateQueries({ queryKey: ['profile'] })
      } else {
        setNote(r === 'closed' ? t.freeze.closed : t.freeze.unavailable)
      }
    } catch (e) {
      setErr(errorMessage(e))
    } finally { setBusy(false) }
  }

  return (
    <Sheet testID="freeze-sheet" visible={visible} title={t.freeze.title} onClose={() => { setNote(null); setErr(null); onClose() }}>
      <P>{t.freeze.what}</P>
      <P testID="freeze-count">{t.freeze.count(left)}</P>
      {note ? <P testID="freeze-note" dim>{note}</P> : null}
      <ErrorBox message={err} />
      {blocked ? <P dim small testID="freeze-blocked">{blocked}</P> : <P dim small>{t.freeze.watchSub}</P>}
      <Button testID="freeze-watch" icon="play" label={t.freeze.watch} loading={busy} disabled={!!blocked} onPress={() => { void watch() }} />
    </Sheet>
  )
}
