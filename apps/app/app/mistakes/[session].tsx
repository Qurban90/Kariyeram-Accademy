/**
 * Səhvlərə baxış (kətan F): testin səhv və boş sualları bir-bir: sənin cavabın, düzgün cavab, variantların izahı,
 * ümumi izah, qanun maddəsi və mövzunun konspekti. `all=1` ilə bütün suallar. Su nişanı və ekran qoruması altında.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { AnswerOptions, makeQuestionStyles } from '../../src/components/QuestionParts'
import { QuestionReportSheet } from '../../src/components/QuestionReport'
import { Text } from '../../src/components/Text'
import { useScreenGuard } from '../../src/components/ScreenGuard'
import { Badge, Button, Dock, Empty, ErrorBox, Icon, Loading, P, RoomTheme, Screen, usePalette, useSheet } from '../../src/components/ui'
import { Watermark } from '../../src/components/Watermark'
import { t } from '../../src/i18n/az'
import { fmtInt } from '../../src/lib/dates'
import { api, type SessionResult } from '../../src/lib/api'
import { findKonspekt } from '../../src/lib/konspekt'
import { topicOfReview } from '../../src/lib/mix'
import { useLibrary, useTopics } from '../../src/lib/queries'
import { font, radius, space, touch, type Palette } from '../../src/theme'

function MistakesInner() {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const qs = useSheet(makeQuestionStyles)
  const { session, subject, all } = useLocalSearchParams<{ session: string; subject?: string; all?: string }>()
  useScreenGuard('review')
  const rev = useQuery({ queryKey: ['review', session], queryFn: () => api.review(session) })
  const topics = useTopics(subject || undefined)
  const library = useLibrary(subject || undefined)
  const qc = useQueryClient()
  const [i, setI] = useState(0)
  const [report, setReport] = useState(false)
  const [sent, setSent] = useState<string | null>(null)

  const showAll = all === '1'
  const items = useMemo(() => (rev.data?.items ?? []).filter((x) => showAll || !x.correct), [rev.data, showAll])
  const title = showAll ? t.mistakes.all : t.mistakes.title
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'))

  if (rev.isLoading) return <Screen back title={title}><Loading /></Screen>
  if (rev.error || !rev.data) return <Screen back title={title}><ErrorBox message={(rev.error as Error)?.message} onRetry={() => rev.refetch()} /></Screen>
  if (!items.length) {
    return (
      <Screen back title={title}>
        <Empty testID="mistakes-none" icon="check" title={t.mistakes.none} sub={t.mistakes.noneSub} action={t.done.allQuestions}
          onAction={() => router.setParams({ all: '1' })} />
      </Screen>
    )
  }

  const idx = Math.min(i, items.length - 1)
  const it = items[idx]!
  const last = idx >= items.length - 1
  // Çoxfənli testdə eyni adlı mövzu iki fəndə ola bilər: testin mövzuları nəticə keşindən götürülür, konspekt isə
  // yalnız mövzunun öz fənnindən axtarılır. Fənn bilinmirsə keçid göstərilmir (səhv konspekt açmaqdansa).
  const inTest = Object.keys(qc.getQueryData<SessionResult>(['result', session])?.by_topic ?? {})
  const tp = topicOfReview(topics.data ?? [], it.topic, inTest)
  const from = tp?.subject_id ?? subject
  const kons = from ? findKonspekt((library.data ?? []).filter((x) => x.subject_id === from), { id: tp?.id, name: it.topic }) : null

  return (
    <View style={{ flex: 1, backgroundColor: colors.night }}>
      <Screen back title={title} right={<Text style={st.pos} accessibilityLabel={t.mistakes.pos(idx + 1, items.length)}>{t.mistakes.pos(idx + 1, items.length)}</Text>}
        dock={(
          <Dock>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {idx > 0 ? <Button testID="mistake-prev" variant="ghost" label={t.mistakes.prev} onPress={() => setI(idx - 1)} style={st.side} /> : null}
              <Button testID="mistake-next" label={last ? t.mistakes.finish : showAll ? t.mistakes.nextQ : t.mistakes.next}
                onPress={() => (last ? back() : setI(idx + 1))} style={st.main} />
            </View>
          </Dock>
        )}>
        <View key={it.question_id} style={{ gap: space.lg }} testID={`review-${it.position}`}>
          <View style={st.meta}>
            <Text style={st.topic} numberOfLines={2}>{t.mistakes.head(it.position, it.topic)}</Text>
            {it.trap ? <Badge tone="trap" icon="alert" label={t.test.trap} /> : null}
          </View>
          <Text style={qs.stem} selectable={false}>{it.stem}</Text>
          <AnswerOptions options={it.options} chosen={it.chosen_display} locked idPrefix={`r${it.position}-`}
            result={{ correctIndex: it.correct_display, explanations: it.option_explanations }} onPick={() => {}} />
          {it.chosen_display === null ? <P small style={{ color: colors.warn }}>{t.mistakes.noAnswer}</P> : null}
          {it.others ? <P dim small testID="others-pct">{t.mistakes.others(it.others.pct, fmtInt(it.others.n))}</P> : null}
          {it.explanation ? <Text style={st.expl}><Text style={{ fontWeight: '700' }}>{t.test.explanation}: </Text>{it.explanation}</Text> : null}
          {it.law_ref ? <P dim small>{t.test.lawRef}: {it.law_ref}</P> : null}
          {kons ? (
            <Pressable testID="open-konspekt" accessibilityRole="link" accessibilityLabel={`${t.run.konspekt}. ${kons.title}`}
              onPress={() => router.push({ pathname: '/library/[id]', params: { id: kons.id, kind: kons.kind, title: kons.title } })}
              style={({ pressed }) => [st.kons, pressed && { opacity: 0.8 }]}>
              <Icon name="file" size={20} color={colors.goldBright} />
              <View style={{ flex: 1 }}>
                <Text style={st.konsTitle}>{t.run.konspekt}</Text>
                <Text style={st.konsSub} numberOfLines={1}>{kons.title}</Text>
              </View>
              <Icon name="chevron" size={18} color={colors.ivoryFaint} />
            </Pressable>
          ) : null}
          <Pressable testID="report-open" accessibilityRole="button" accessibilityLabel={t.report.open} onPress={() => setReport(true)} style={st.reportLink}>
            <Icon name="flag" size={15} color={colors.ivoryDim} />
            <Text style={st.reportTxt}>{t.report.open}</Text>
          </Pressable>
          {sent === it.question_id ? <P small style={{ color: colors.ok }}>{t.report.sent}</P> : null}
        </View>
      </Screen>
      <QuestionReportSheet question={it.question_id} visible={report} onClose={() => setReport(false)} onSent={() => { setReport(false); setSent(it.question_id) }} />
      <Watermark value={rev.data.watermark} />
    </View>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  pos: { color: colors.ivoryDim, fontWeight: '700', fontSize: font.small, fontVariant: ['tabular-nums'] },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  topic: { flex: 1, color: colors.ivoryFaint, fontSize: font.small, fontWeight: '600' },
  expl: { color: colors.ivory, fontSize: font.small + 1, lineHeight: 22 },
  kons: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.soft, borderRadius: radius.md, padding: space.md, minHeight: touch + 8 },
  konsTitle: { color: colors.ivory, fontSize: font.small, fontWeight: '700' },
  konsSub: { color: colors.ivoryFaint, fontSize: font.tiny + 1 },
  reportLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: touch, alignSelf: 'flex-start' },
  reportTxt: { color: colors.ivoryDim, fontSize: font.small, fontWeight: '600' },
  side: { minHeight: 54, paddingHorizontal: space.lg },
  main: { flex: 1, minHeight: 54 },
})

export default function Mistakes() {
  return <RoomTheme><MistakesInner /></RoomTheme>
}
