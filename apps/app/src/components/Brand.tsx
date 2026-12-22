/**
 * Rəsmi loqo: nişan və ad bir bütövdür. Sahibin qaydası (2026-12-22): loqo olan hər yerdə ad da olur, ona görə nişanı
 * ayrıca çəkən komponent yoxdur. Rənglər loqonun özündəndir (`brand`), palitradan asılı deyil.
 */
import { View } from 'react-native'
import Svg, { Defs, G, LinearGradient, Path, Polygon, Stop } from 'react-native-svg'
import { t } from '../i18n/az'
import { brand, space } from '../theme'
import { LOGO_BOX, LOGO_CC, LOGO_INK } from './brandPaths'

/** Loqonun fiqurları (`LOGO_BOX` koordinatlarında): `Logo` və paylaşılan story kartı eyni şəkli çəkir. */
export function LogoShapes() {
  return (
    <G>
      <Defs>
        <LinearGradient id="km-beam" x1="594" y1="280" x2="440" y2="440" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={brand.beam} stopOpacity="1" />
          <Stop offset="0.45" stopColor={brand.beam} stopOpacity="0.55" />
          <Stop offset="1" stopColor={brand.beam} stopOpacity="0" />
        </LinearGradient>
        <LinearGradient id="km-cc" x1="0" y1="738" x2="0" y2="788" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={brand.goldDark} />
          <Stop offset="0.28" stopColor={brand.goldLight} />
          <Stop offset="0.58" stopColor={brand.gold} />
          <Stop offset="0.82" stopColor={brand.goldLight} />
          <Stop offset="1" stopColor={brand.goldDark} />
        </LinearGradient>
      </Defs>
      <Polygon points="588,271 598,281 519,438 480,472 455,472 440,360 412,374" fill="url(#km-beam)" />
      <Path d={LOGO_INK} fill={brand.navy} fillRule="evenodd" />
      <Path d={LOGO_CC} fill="url(#km-cc)" fillRule="evenodd" />
    </G>
  )
}

/** Loqo başlıq deyil, brend şəklidir (ad: `t.brand`): ekranın yeganə h1-i ekranın öz başlığıdır. */
export function Logo({ width = 168 }: { width?: number }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t.brand} testID="brand-logo" style={{ alignSelf: 'center', marginBottom: space.sm }}>
      <Svg width={width} height={(width * LOGO_BOX.h) / LOGO_BOX.w} viewBox={`${LOGO_BOX.x} ${LOGO_BOX.y} ${LOGO_BOX.w} ${LOGO_BOX.h}`}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <LogoShapes />
      </Svg>
    </View>
  )
}
