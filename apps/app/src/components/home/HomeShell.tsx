/**
 * Əsas ekranın qabığı (ADR 0017). Digər tablar `Screen`-in sarı zolağı ilə açılır; yalnız Əsas ekranın baş hissəsi
 * tünd göy səhnədir və status panelinin altına qədər uzanır (status paneli açıq rəngli yazı ilə).
 * `Screen`-in davranışı saxlanır: `<main>` nahiyəsi, oflayn zolağı yuxarı boşluğu götürəndə onu təkrar əlavə etməmək,
 * alt kənarı tab panelinə buraxmaq, sürüşən məzmunun altında sabit `dock`.
 */
import { useIsFocused } from 'expo-router'
import type { ReactNode } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { space, type Palette } from '../../theme'
import { useSheet } from '../Theme'
import { NO_BOTTOM_EDGES, edgesBelowBanner, useTopInsetTaken } from '../topInset'

const MAIN = Platform.OS === 'web' ? ('main' as const) : undefined

export function HomeShell({ scene, dock, children }: { scene: ReactNode; dock?: ReactNode; children: ReactNode }) {
  const s = useSheet(makeS)
  const topTaken = useTopInsetTaken()
  // Tab ekranları yaddaşda qalır və status paneli sonuncu qoşulan nüsxəyə baxır: açıq yazı yalnız Əsas ekran öndə olanda.
  const focused = useIsFocused()
  return (
    <SafeAreaView role={MAIN} style={s.screen} edges={edgesBelowBanner(topTaken, NO_BOTTOM_EDGES)}>
      {focused ? <StatusBar style="light" /> : null}
      {/* Yuxarıda dartılma söndürülüb: səhnənin üstündə açıq fon görünməsin. */}
      <ScrollView style={s.scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" bounces={false} overScrollMode="never">
        {scene}
        <View style={s.body}>{children}</View>
      </ScrollView>
      {dock}
    </SafeAreaView>
  )
}

const makeS = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.hero },
  scroll: { flex: 1, backgroundColor: colors.night },
  content: { flexGrow: 1 },
  body: { flexGrow: 1, gap: space.lg, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xxl, maxWidth: 760, width: '100%', alignSelf: 'center' },
})
