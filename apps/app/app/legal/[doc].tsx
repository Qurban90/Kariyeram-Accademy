/** İstifadə şərtləri və Məxfilik siyasəti: girişli və girişsiz açıqdır (Google Play tələbi, giriş ekranından keçid). */
import { useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'
import { H, P, Screen } from '../../src/components/ui'
import { config } from '../../src/config'
import { LEGAL_EMAIL, t } from '../../src/i18n/az'
import { space } from '../../src/theme'

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc: string }>()
  const d = t.legal.docs[doc === 'terms' ? 'terms' : 'privacy']!
  return (
    <Screen back title={d.title}>
      <P dim small>{t.legal.version}</P>
      {d.sections.map(([h, body]) => (
        <View key={h} style={{ gap: space.xs }}>
          <H level={3}>{h}</H>
          <P>{body}</P>
        </View>
      ))}
      <P dim small>{t.legal.contact(config.contactPhoneDisplay, LEGAL_EMAIL)}</P>
    </Screen>
  )
}
