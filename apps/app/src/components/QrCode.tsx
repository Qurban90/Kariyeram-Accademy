/** Profil QR kodunu tək SVG yolu kimi çəkən komponent (hər palitrada açıq fon və tünd modullar). */
import { useMemo, type Ref } from 'react'
import { View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
import { qrPath } from '../lib/qrMatrix'
import { roomColors } from '../theme'

export function QrCode({
  value,
  size,
  testID,
  label,
  svgRef,
}: {
  value: string
  size: number
  testID?: string
  label: string
  svgRef?: Ref<Svg>
}) {
  const qr = useMemo(() => qrPath(value), [value])
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ width: size, height: size }}
    >
      {qr ? (
        <Svg ref={svgRef} width={size} height={size} viewBox={`0 0 ${qr.viewBox} ${qr.viewBox}`}>
          <Rect x={0} y={0} width={qr.viewBox} height={qr.viewBox} fill={roomColors.surfaceTop} />
          <Path d={qr.path} fill={roomColors.ivory} />
        </Svg>
      ) : null}
    </View>
  )
}
