/**
 * İstifadə şərtləri və Məxfilik siyasəti: girişli və girişsiz açıqdır (Google Play tələbi, giriş ekranından keçid).
 * `/legal/terms-en` və `/legal/privacy-en` ingiliscə tərcümədir (`legal.en.ts`); dil keçidi səhifənin yuxarısındadır.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { Pressable, View } from 'react-native'
import { H, P, Screen, Text, usePalette } from '../../src/components/ui'
import { config } from '../../src/config'
import { LEGAL_EMAIL, t } from '../../src/i18n/az'
import { LEGAL_EN } from '../../src/i18n/legal.en'
import { font, space, touch } from '../../src/theme'

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc: string }>()
  const colors = usePalette()
  const en = doc === 'terms-en' || doc === 'privacy-en'
  const id = doc === 'terms' || doc === 'terms-en' ? 'terms' : 'privacy'
  const d = en ? LEGAL_EN.docs[id] : t.legal.docs[id]!
  const other = en ? LEGAL_EN.toAz : LEGAL_EN.toEn
  return (
    <Screen back title={d.title}>
      <P dim small>{en ? LEGAL_EN.version : t.legal.version}</P>
      <Pressable testID="legal-lang" accessibilityRole="link" accessibilityLabel={other} style={{ minHeight: touch, justifyContent: 'center', alignSelf: 'flex-start' }}
        onPress={() => router.replace({ pathname: '/legal/[doc]', params: { doc: en ? id : `${id}-en` } })}>
        <Text style={{ color: colors.goldBright, fontWeight: '700', textDecorationLine: 'underline', fontSize: font.small, lineHeight: 22 }}>{other}</Text>
      </Pressable>
      {en ? <P dim small>{LEGAL_EN.note}</P> : null}
      {d.sections.map(([h, body]) => (
        <View key={h} style={{ gap: space.xs }}>
          <H level={3}>{h}</H>
          <P>{body}</P>
        </View>
      ))}
      <P dim small>{(en ? LEGAL_EN : t.legal).contact(config.contactPhoneDisplay, LEGAL_EMAIL)}</P>
    </Screen>
  )
}
