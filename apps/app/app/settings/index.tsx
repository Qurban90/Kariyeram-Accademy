/** Ayarlar: hesab, bildirişlər, məxfilik, müəllim alətləri və bələdçi turu bölmələri. */
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { ActivityIndicator, Linking } from 'react-native'
import { ErrorBox, Group, ListRow, P, Screen, Section, usePalette } from '../../src/components/ui'
import { config } from '../../src/config'
import { NOT_GOVERNMENT, OFFICIAL_LINKS, t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { useSettings } from '../../src/lib/settings'
import { requestTourReplay } from '../../src/lib/tour'
import { resetTourStrict } from '../../src/lib/tourState'

export default function Settings() {
  const { profile } = useAuth()
  const colors = usePalette()
  const s = useSettings()
  const [tourBusy, setTourBusy] = useState(false)
  const tourBusyRef = useRef(false)
  const [tourErr, setTourErr] = useState<string | null>(null)

  const staff = profile?.role === 'teacher' || profile?.role === 'admin'
  const privacySub = s.isLoading
    ? t.common.loading
    : s.error
      ? undefined
      : s.data
        ? (s.data.is_private ? t.settings.privacyClosed : t.settings.privacyOpen)
        : undefined

  // Serverə "bitməyib" qeydi çatmadan tur açılmamalıdır: tələbə turu tez keçsə "bitdi" sorğusu əvvəl çata bilər.
  const replay = async () => {
    if (tourBusyRef.current) return
    tourBusyRef.current = true
    setTourBusy(true)
    setTourErr(null)
    try {
      await resetTourStrict()
      requestTourReplay()
      router.navigate('/')
    } catch {
      setTourErr(t.settings.tourFailed)
    } finally {
      tourBusyRef.current = false
      setTourBusy(false)
    }
  }

  return (
    <Screen back title={t.settings.title}>
      <Section title={t.settings.account}>
        <Group>
          <ListRow
            testID="settings-profile"
            icon="pencil"
            title={t.settings.profile}
            sub={t.settings.profileSub}
            onPress={() => router.push('/settings/profile')}
          />
          <ListRow
            testID="settings-notify"
            icon="bell"
            title={t.settings.notify}
            sub={t.settings.notifySub}
            onPress={() => router.push('/settings/notifications')}
          />
          <ListRow
            testID="settings-privacy"
            icon="lock"
            title={t.settings.privacy}
            sub={privacySub}
            onPress={() => router.push('/settings/privacy')}
          />
          <ListRow
            testID="settings-account"
            icon="key"
            title={t.settings.security}
            sub={t.settings.securitySub}
            onPress={() => router.push('/settings/account')}
          />
        </Group>
      </Section>

      {staff ? (
        <Section title={t.settings.staff}>
          <Group>
            <ListRow
              testID="open-live-new"
              icon="camera"
              title={t.live.create}
              onPress={() => router.push('/live/new')}
            />
            <ListRow
              testID="open-teacher"
              icon="notebook"
              title={t.teacher.open}
              onPress={() => router.push('/teacher')}
            />
            {profile?.role === 'admin' ? (
              <ListRow
                testID="open-admin"
                icon="key"
                title={t.admin.open}
                onPress={() => router.push('/admin')}
              />
            ) : null}
          </Group>
        </Section>
      ) : null}

      <Section title={t.settings.help}>
        <Group>
          <ListRow
            testID="tour-replay"
            icon="compass"
            title={t.tour.replay}
            sub={t.settings.tourSub}
            onPress={() => { void replay() }}
            right={tourBusy ? <ActivityIndicator color={colors.gold} /> : undefined}
          />
        </Group>
        <ErrorBox message={tourErr} />
      </Section>

      <Section title={t.settings.about}>
        <Group>
          <ListRow testID="settings-terms" icon="file" title={t.legal.terms} onPress={() => router.push('/legal/terms')} />
          <ListRow testID="settings-privacy-policy" icon="file" title={t.legal.privacy} onPress={() => router.push('/legal/privacy')} />
        </Group>
        <P dim small testID="not-government">{NOT_GOVERNMENT}</P>
        <Group>
          <ListRow testID="official-law" icon="book" title={t.settings.lawSource} sub="e-qanun.az" onPress={() => { void Linking.openURL(OFFICIAL_LINKS.law).catch(() => {}) }} />
          <ListRow testID="official-exam" icon="book" title={t.settings.examSource} sub="dim.gov.az" onPress={() => { void Linking.openURL(OFFICIAL_LINKS.exam).catch(() => {}) }} />
        </Group>
      </Section>

      <P dim small>{t.settings.version(config.appVersion)}</P>
    </Screen>
  )
}
