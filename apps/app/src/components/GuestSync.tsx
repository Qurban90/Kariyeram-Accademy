/**
 * Qonaq onboarding məlumatının Əsas ekranda təkrar sinxronizasiyası və "göndərilmədi" sətri.
 * Fokusda və tətbiq ön plana qayıdanda ən çoxu 30 saniyədə bir cəhd edir; dövrə girmir.
 */
import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { t } from '../i18n/az'
import { useAuth } from '../lib/auth'
import { guestAction, readGuest, reconcileGuest } from '../lib/guest'
import { shouldAutoSync, showSyncPending } from '../onboarding/syncRetry'
import { Group, ListRow } from './ui'

/** Tətbiq işləməsi boyunca son cəhdin vaxtı (yenidən montajda saxlanır). */
let lastAttemptAt: number | null = null

/** Qonaq nəticələrinin hesaba yazılmasını təkrarlayır və alınmadıqda əl ilə cəhd sətrini göstərir. */
export function SyncPendingRow() {
  const { profile, refreshProfile } = useAuth()
  const [failed, setFailed] = useState(false)
  const [hasLocal, setHasLocal] = useState(false)
  const busyRef = useRef(false)
  const aliveRef = useRef(true)
  const profileRef = useRef(profile)
  const refreshProfileRef = useRef(refreshProfile)
  profileRef.current = profile
  refreshProfileRef.current = refreshProfile

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  const attempt = useCallback(async (manual: boolean): Promise<void> => {
    let acquired = false
    try {
      const current = profileRef.current
      const action = guestAction(current)
      if (action === 'wait') return
      if (busyRef.current) return

      const g = await readGuest()
      if (!aliveRef.current) return
      const local = !!g.hooks || !!g.diag
      setHasLocal(local)
      if (!local) {
        setFailed(false)
        return
      }

      if (!manual && !shouldAutoSync({ action, hasLocal: local, busy: busyRef.current, lastAttemptAt, now: Date.now() })) {
        return
      }
      if (busyRef.current) return

      busyRef.current = true
      acquired = true
      lastAttemptAt = Date.now()
      const r = await reconcileGuest(current)

      if (action === 'clear') {
        if (aliveRef.current) {
          setHasLocal(false)
          setFailed(false)
        }
      } else if (r) {
        if (aliveRef.current) {
          setFailed(false)
          setHasLocal(false)
        }
        await refreshProfileRef.current()
      } else if (aliveRef.current) {
        setFailed(true)
      }
    } catch {
      // Şəbəkə və ya profil yenilənmə xətası yuxarı ötürülmür; ekranın işini dayandırmır.
    } finally {
      if (acquired) busyRef.current = false
    }
  }, [])

  useFocusEffect(useCallback(() => {
    void attempt(false)
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void attempt(false)
    })
    return () => sub.remove()
  }, [attempt, profile?.onboarded_at, profile?.onboarding_done_at, profile?.legacy_schema]))

  if (!showSyncPending({ action: guestAction(profile), hasLocal, failed })) return null

  return (
    <Group>
      <ListRow
        testID="sync-pending"
        icon="repeat"
        title={t.guest.syncPending}
        sub={t.guest.syncPendingSub}
        label={t.guest.syncRetry}
        onPress={() => { void attempt(true) }}
      />
    </Group>
  )
}
