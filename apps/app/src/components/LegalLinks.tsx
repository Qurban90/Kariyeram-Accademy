/** "İstifadə şərtləri və Məxfilik siyasəti" keçidləri (giriş və razılıq ekranları). */
import { router } from 'expo-router'
import { t } from '../i18n/az'
import { font } from '../theme'
import { Text } from './Text'
import { usePalette } from './Theme'

export function LegalLinks({ lead }: { lead?: string }) {
  const colors = usePalette()
  const link = { color: colors.goldBright, fontWeight: '700' as const, textDecorationLine: 'underline' as const }
  return (
    <Text style={{ color: colors.ivoryDim, fontSize: font.small, lineHeight: 22 }}>
      {lead ? `${lead} ` : ''}
      <Text testID="legal-terms" accessibilityRole="link" style={link} onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })}>{t.legal.terms}</Text>
      {t.legal.and}
      <Text testID="legal-privacy" accessibilityRole="link" style={link} onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })}>{t.legal.privacy}</Text>
      .
    </Text>
  )
}
