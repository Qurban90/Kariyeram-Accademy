/** Profil: istifadəçi kartı və ayarlara keçid; P3-də statistika və nailiyyətlərlə tamamlanır. */
import { maskPhone } from '@karyeram/core/src/phone.ts'
import { router } from 'expo-router'
import { Badge, Card, Group, H, IconButton, ListRow, P, Screen } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { isPremium } from '../../src/lib/premium'
import { useEnrollments } from '../../src/lib/queries'

export default function Profile() {
  const { profile, session } = useAuth()
  const enr = useEnrollments()

  const contact = session?.user.phone ? maskPhone(session.user.phone) : session?.user.email ?? ''
  const premium = isPremium(enr.data, new Date())

  return (
    <Screen
      back
      title={t.profile.title}
      right={<IconButton testID="open-settings" icon="sliders" label={t.settings.title} onPress={() => router.push('/settings')} />}
    >
      <Card>
        <H level={2}>{profile?.display_name || '—'}</H>
        {premium ? <Badge tone="gold" icon="check" label={t.avatar.premium} /> : null}
        <P dim>{t.profile.role[profile?.role ?? 'student']} · № {profile?.student_no}</P>
        <P dim small>{contact}</P>
      </Card>

      <Group>
        <ListRow
          testID="open-settings-row"
          icon="sliders"
          title={t.settings.title}
          sub={t.settings.rowSub}
          onPress={() => router.push('/settings')}
        />
      </Group>
    </Screen>
  )
}
