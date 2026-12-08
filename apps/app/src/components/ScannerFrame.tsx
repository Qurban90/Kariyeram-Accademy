/** QR skaneri üçün çərçivə örtüyü: dörd qızılı künc bucağı (dekorativdir, toxunuşları ötürür). */
import { StyleSheet, View } from 'react-native'
import { usePalette } from './Theme'

const ARM = 28
const STROKE = 4
const INSET = 24

export function ScannerFrame() {
  const colors = usePalette()
  const tint = { borderColor: colors.gold }
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <View style={[styles.corner, styles.tl, tint]} />
      <View style={[styles.corner, styles.tr, tint]} />
      <View style={[styles.corner, styles.bl, tint]} />
      <View style={[styles.corner, styles.br, tint]} />
    </View>
  )
}

const styles = StyleSheet.create({
  corner: {
    position: 'absolute',
    width: ARM,
    height: ARM,
  },
  tl: {
    top: INSET,
    left: INSET,
    borderTopWidth: STROKE,
    borderLeftWidth: STROKE,
  },
  tr: {
    top: INSET,
    right: INSET,
    borderTopWidth: STROKE,
    borderRightWidth: STROKE,
  },
  bl: {
    bottom: INSET,
    left: INSET,
    borderBottomWidth: STROKE,
    borderLeftWidth: STROKE,
  },
  br: {
    bottom: INSET,
    right: INSET,
    borderBottomWidth: STROKE,
    borderRightWidth: STROKE,
  },
})
