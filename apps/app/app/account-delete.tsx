/** İctimai hesab silmə səhifəsi (Google Play tələbi): girişli və girişsiz açıqdır. */
import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { Button, Dock, Group, ListRow, P, Screen, Section, Text, useSheet } from '../src/components/ui'
import { config } from '../src/config'
import { t } from '../src/i18n/az'
import { useAuth } from '../src/lib/auth'
import { font, space, type Palette } from '../src/theme'

export default function AccountDelete() {
  const { session } = useAuth()
  const s = useSheet(makeS)
  const supportEmail = config.supportEmail.trim()

  return (
    <Screen
      title={t.delPage.title}
      dock={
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
      }
    >
      <P>{t.delPage.lead}</P>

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
