/**
 * Konspekt oxu (kətan F): server icazəni yoxlayır. Mətn su nişanı və ekran qoruması altında, abzaslarla oxunur:
 * "§" ilə başlayan sətir bölmə başlığıdır; "Aa" düyməsi şrift ölçüsünü dəyişir. PDF serverdə tələbə nömrəsi ilə
 * möhürlənib gəlir (fayla birbaşa ünvan verilmir).
 */
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import { Text } from '../../src/components/Text'
import { useScreenGuard } from '../../src/components/ScreenGuard'
import { PdfView } from '../../src/components/PdfView'
import { ErrorBox, Loading, RoomTheme, Screen, usePalette, useSheet } from '../../src/components/ui'
import { Watermark } from '../../src/components/Watermark'
import { api } from '../../src/lib/api'
import { blocks } from '../../src/lib/reader'
import { t } from '../../src/i18n/az'
import { font, radius, space, touch, type as fontType, type Palette } from '../../src/theme'

const SIZES = [16, 18, 21] as const
/** Konspektdəki "§" bölmə başlıqları 2-ci səviyyədir: 1-ci səviyyə konspektin adıdır (`Screen title`). Səviyyə yalnız vebdə ötürülür. */
const H2 = Platform.OS === 'web' ? { 'aria-level': 2 } : {}

function LibraryTextInner() {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const { id, kind, title } = useLocalSearchParams<{ id: string; kind?: string; title?: string }>()
  const isPdf = kind === 'pdf'
  const [size, setSize] = useState(0)
  useScreenGuard('library')
  // Hər açılış serverdə audit-ə yazılır: keşləmirik və təkrar cəhd etmirik.
  const q = useQuery({ queryKey: ['library-open', id], queryFn: () => api.libraryOpen(id), staleTime: 0, gcTime: 0, enabled: !isPdf, retry: false })
  const pdf = useQuery({ queryKey: ['library-pdf', id], queryFn: () => api.libraryPdf(id), staleTime: 0, gcTime: 0, enabled: isPdf, retry: false })
  const fs = SIZES[size]!
  const aa = !isPdf ? (
    <Pressable testID="reader-size" accessibilityRole="button" accessibilityLabel={t.reader.size(fs)} hitSlop={6}
      onPress={() => setSize((s) => (s + 1) % SIZES.length)} style={({ pressed }) => [st.aa, pressed && { backgroundColor: colors.surfaceHi }]}>
      <Text style={st.aaTxt}>Aa</Text>
    </Pressable>
  ) : undefined
  return (
    <View style={{ flex: 1, backgroundColor: colors.night }}>
      <Screen back title={q.data?.title || title || t.library.text} right={aa}>
        {(q.isLoading || pdf.isLoading) && <Loading label={isPdf ? t.library.preparing : undefined} />}
        <ErrorBox message={q.error ? (q.error as Error).message : null} onRetry={() => q.refetch()} />
        <ErrorBox message={pdf.error ? (pdf.error as Error).message : null} onRetry={() => pdf.refetch()} />
        {pdf.data ? <PdfView data={pdf.data} name={`konspekt-${String(id).slice(0, 8)}.pdf`} /> : null}
        {q.data?.body ? (
          <View style={{ gap: space.md }} testID="library-body">
            {blocks(q.data.body).map((b, i) => b.kind === 'h' ? (
              <Text key={i} accessibilityRole="header" {...H2} selectable={false} style={[st.h, { fontSize: fs + 4, lineHeight: (fs + 4) * 1.3 }]}>{b.text}</Text>
            ) : (
              <Text key={i} selectable={false} style={[st.p, { fontSize: fs, lineHeight: Math.round(fs * 1.65) }]}>{b.text}</Text>
            ))}
          </View>
        ) : null}
      </Screen>
      <Watermark value={q.data?.watermark} />
    </View>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  h: { color: colors.ivory, fontFamily: fontType.bold, marginTop: space.sm },
  p: { color: colors.ivory },
  aa: { minWidth: touch, height: touch, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  aaTxt: { color: colors.ivory, fontWeight: '700', fontSize: font.body - 1 },
})

/** Qapının arxası işıqlı sinifdir: bu ekran sinif palitrası ilə açılır. */
export default function LibraryText() {
  return <RoomTheme><LibraryTextInner /></RoomTheme>
}
