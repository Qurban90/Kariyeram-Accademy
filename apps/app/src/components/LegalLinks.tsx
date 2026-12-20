/** "İstifadə şərtləri və Məxfilik siyasəti" keçidləri (giriş və razılıq ekranları). */
import { router } from 'expo-router'
import { Pressable, View } from 'react-native'
import { t } from '../i18n/az'
import { font, touch } from '../theme'
import { Text } from './Text'
import { usePalette } from './Theme'

/**
 * Keçidlər mətn içində `onPress` deyil, ayrıca `Pressable`-dır: toxunma sahəsi ən azı 44 px (D-704; mətn içində
 * 18 px idi və `hitSlop` mətnə işləmir).
 */
export function LegalLinks({ lead }: { lead?: string }) {
  const colors = usePalette()
  const text = { color: colors.ivoryDim, fontSize: font.small, lineHeight: 22 }
  const link = { color: colors.goldBright, fontWeight: '700' as const, textDecorationLine: 'underline' as const, fontSize: font.small, lineHeight: 22 }
  const hit = { minHeight: touch, justifyContent: 'center' as const }
  return (
    <View>
      {lead ? <Text style={text}>{lead}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
        <Pressable testID="legal-terms" accessibilityRole="link" accessibilityLabel={t.legal.terms} style={hit}
          onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })}>
          <Text style={link}>{t.legal.terms}</Text>
        </Pressable>
        <Text style={text}>{t.legal.and}</Text>
        <Pressable testID="legal-privacy" accessibilityRole="link" accessibilityLabel={t.legal.privacy} style={hit}
          onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })}>
          <Text style={link}>{t.legal.privacy}</Text>
        </Pressable>
        <Text style={text}>.</Text>
      </View>
    </View>
  )
}
