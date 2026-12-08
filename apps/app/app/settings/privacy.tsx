/** Məxfilik ayarları: qapalı profil, bülleten görünməsi, şərəf lövhəsi və isteğe bağlı razılıqlar. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { ErrorBox, Group, Loading, Screen, Section, ToggleRow } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { api, ApiFailure } from '../../src/lib/api'
import { useAuth } from '../../src/lib/auth'
import { settingsApi, settingsKey, useSettings } from '../../src/lib/settings'
import { invalidateAfter, type Settings } from '../../src/lib/social'
import { supabase } from '../../src/lib/supabase'

type RowKey = 'private' | 'feed' | 'board' | 'marketing' | 'recording'

const msg = (e: unknown) => (e instanceof ApiFailure ? e.message : e instanceof Error ? e.message : String(e))

export default function PrivacySettings() {
  const { profile, refreshProfile } = useAuth()
  const qc = useQueryClient()
  const s = useSettings()
  const consents = useQuery({
    queryKey: ['consents'],
    queryFn: async () => {
      const { data, error } = await supabase.from('consents').select('doc, version, revoked_at')
      if (error) throw new Error(error.message)
      return data as { doc: string; version: string; revoked_at: string | null }[]
    },
  })
  const [busy, setBusy] = useState<Partial<Record<RowKey, boolean>>>({})
  const busyRef = useRef<Partial<Record<RowKey, boolean>>>({})
  const [err, setErr] = useState<string | null>(null)

  const active = (doc: string) => (consents.data ?? []).some((c) => c.doc === doc && !c.revoked_at)
  const boardOn = !!profile?.show_on_board

  // Hər sətir öz gözləmə vəziyyətini saxlayır: optimist yeniləmə yoxdur, yalnız server cavabından sonra dəyişir.
  const runRow = async (key: RowKey, fn: () => Promise<void>) => {
    if (busyRef.current[key]) return
    busyRef.current[key] = true
    setBusy((prev) => ({ ...prev, [key]: true }))
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(msg(e))
    } finally {
      busyRef.current[key] = false
      setBusy((prev) => ({ ...prev, [key]: false }))
    }
  }

  const write = (key: 'private' | 'feed', callFn: () => Promise<Settings>) => {
    void runRow(key, async () => {
      const result = await callFn()
      qc.setQueryData<Settings>(settingsKey, result)
      await invalidateAfter(qc, { kind: 'settings' })
      await refreshProfile()
    })
  }

  const toggleConsent = (doc: 'marketing' | 'recording') => {
    void runRow(doc, async () => {
      if (active(doc)) await api.revoke(doc)
      else await api.consent([doc])
      await consents.refetch()
    })
  }

  return (
    <Screen back title={t.settings.privacy}>
      {s.isLoading ? (
        <Loading />
      ) : s.error ? (
        <ErrorBox message={msg(s.error)} onRetry={() => { void s.refetch() }} />
      ) : s.data ? (
        <Group>
          <ToggleRow
            testID="privacy-private"
            title={t.privacy.private}
            sub={s.data.is_private ? t.privacy.privateOn : t.privacy.privateOff}
            value={s.data.is_private}
            busy={!!busy.private}
            onChange={(x) => write('private', () => settingsApi.privacy({ isPrivate: x }))}
          />
          <ToggleRow
            testID="privacy-feed"
            title={t.privacy.feed}
            sub={s.data.show_in_feed ? t.privacy.feedOn : t.privacy.feedOff}
            value={s.data.show_in_feed}
            busy={!!busy.feed}
            onChange={(x) => write('feed', () => settingsApi.privacy({ showInFeed: x }))}
          />
        </Group>
      ) : null}

      <Section title={t.privacy.other}>
        <Group>
          <ToggleRow
            testID="board-toggle"
            title={t.profile.board}
            sub={boardOn ? t.privacy.boardOn : t.privacy.boardOff}
            value={boardOn}
            busy={!!busy.board}
            onChange={(next) => {
              void runRow('board', async () => {
                await api.setBoardVisibility(next)
                await refreshProfile()
              })
            }}
          />
          <ToggleRow
            testID="consent-marketing"
            title={t.profile.marketing}
            sub={t.privacy.marketingSub}
            value={active('marketing')}
            disabled={consents.isLoading}
            busy={!!busy.marketing}
            onChange={() => toggleConsent('marketing')}
          />
          <ToggleRow
            testID="consent-recording"
            title={t.profile.recording}
            sub={t.privacy.recordingSub}
            value={active('recording')}
            disabled={consents.isLoading}
            busy={!!busy.recording}
            onChange={() => toggleConsent('recording')}
          />
        </Group>
      </Section>

      <ErrorBox message={err} />
    </Screen>
  )
}
