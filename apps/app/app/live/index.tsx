/** Canlı dərslərin siyahısı. */
import { router } from 'expo-router'
import { IconButton, Screen } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { LiveListPanel } from '../../src/live/LiveListPanel'

export default function LiveList() {
  const { profile } = useAuth()
  const staff = profile?.role === 'teacher' || profile?.role === 'admin'
  return (
    <Screen back title={t.live.title} right={staff ? <IconButton tone="gold" icon="plus" label={t.live.create} onPress={() => router.push('/live/new')} /> : null}>
      <LiveListPanel />
    </Screen>
  )
}
