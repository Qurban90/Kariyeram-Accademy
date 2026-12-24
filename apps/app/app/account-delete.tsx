/** İctimai hesab silmə səhifəsi (Google Play tələbi): girişli və girişsiz açıqdır. */
import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { Button, Dock, Group, ListRow, P, Screen, Section, Text, useSheet } from '../src/components/ui'
import { config } from '../src/config'
import { t } from '../src/i18n/az'
import { useAuth } from '../src/lib/auth'
import { useSupportEmail } from '../src/lib/queries'
import { font, space, type Palette } from '../src/theme'

export default function AccountDelete() {
  const { ready, session, profile } = useAuth()
  const s = useSheet(makeS)
  const serverEmail = useSupportEmail()
  const supportEmail = serverEmail ?? (config.supportEmail.trim() || null)

  return (
    <Screen
      title={t.delPage.title}
      dock={
        ready ? (
        <Dock>
          {session ? (
            <Button
              testID="delpage-go"
              label={t.delPage.goSettings}
              onPress={() => router.push('/settings/account')}
              style={s.dockBtn}
            />
          ) : (
            <Button
              testID="delpage-signin"
              label={t.delPage.signIn}
              onPress={() => router.push('/sign-in')}
              style={s.dockBtn}
            />
          )}
        </Dock>
        ) : undefined
      }
    >
      <P>{t.delPage.lead}</P>

      {session && profile && !profile.onboarded_at ? (
        <P dim testID="delpage-onboarding-note">{t.delPage.notOnboarded}</P>
      ) : null}

      <Section title={t.delPage.stepsTitle}>
        {t.delPage.steps.map((step, i) => (
          <P key={i}>{step}</P>
        ))}
      </Section>

      <Section title={t.delPage.deletedTitle}>
        <Group>
          {t.delPage.deleted.map((line, i) => (
            <ListRow key={i} icon="x" title={line} />
          ))}
        </Group>
      </Section>

      <Section title={t.delPage.keptTitle}>
        <Group>
          {t.delPage.kept.map((line, i) => (
            <ListRow key={i} icon="lock" title={line} />
          ))}
        </Group>
      </Section>

      <Section title={t.delPage.enTitle}>
        <P testID="delpage-en">{t.delPage.en}</P>
      </Section>

      {supportEmail ? (
        <View style={s.contactBox}>
          <P dim small>{t.delPage.contact}</P>
          <Text testID="delpage-contact" selectable style={s.contact}>
            {supportEmail}
          </Text>
        </View>
      ) : null}
    </Screen>
  )
}

const makeS = (colors: Palette) =>
  StyleSheet.create({
    dockBtn: { minHeight: 54 },
    contactBox: { gap: space.xs },
    contact: { color: colors.ivory, fontSize: font.body, lineHeight: 24 },
  })
