/** Gündəlik (FR-027/028): zəif mövzuların faizi, test nəticələri, müəllim qiymətləri və qeydləri. Seriya və ümumi saylar Profildədir (ADR 0019). */
import { router } from 'expo-router'
import { useMemo } from 'react'
import { View } from 'react-native'
import { Text } from '../src/components/Text'
import { Bar, Card, Empty, ErrorBox, H, Loading, P, Screen } from '../src/components/ui'
import { t } from '../src/i18n/az'
import { useDiary } from '../src/lib/queries'
import { colors, font, space } from '../src/theme'
import { fmtDateTime } from '../src/lib/dates'
import { errorMessage } from '../src/lib/errorMsg'
import { weakFromDiary } from '../src/lib/weak'

export default function Diary() {
  const diary = useDiary()

  const weak = useMemo(() => weakFromDiary(diary.data ?? []), [diary.data])

  if (diary.isLoading) return <Screen back title={t.diary.title}><Loading /></Screen>

  // Gündəlik yüklənməyib və əlimizdə heç nə yoxdur: altında boş qalacaq bölmə başlıqları göstərilmir (yalnız xəta qutusu).
  const failedEmpty = !!diary.error && (diary.data ?? []).length === 0

  return (
    <Screen back title={t.diary.title}>
      <ErrorBox message={diary.error ? errorMessage(diary.error) : null} onRetry={() => diary.refetch()} />
      {failedEmpty ? null : <>
      <H level={2}>{t.diary.weak}</H>
      {/* Xəta varkən boş vəziyyət göstərilmir (D-304): səbəb boşluq deyil, yüklənməmədir. */}
      {weak.length === 0 ? (diary.error ? null : <P dim>{t.diary.weakEmpty}</P>) : weak.map((w) => (
        <View key={w.topicId} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <P small>{w.name}</P><P small dim>{t.diary.missStat(w.missRate, w.total)}</P>
          </View>
          <Bar value={w.missRate} color={w.missRate > 40 ? colors.bad : colors.warn} />
        </View>
      ))}

      <H level={2}>{t.diary.entries}</H>
      {(diary.data ?? []).length === 0 && !diary.error ? (
        <Empty icon="notebook" title={t.diary.emptyTitle} sub={t.diary.emptySub} action={t.diary.emptyAction}
          onAction={() => router.navigate('/subjects')} testID="diary-empty" />
      ) : null}
      </>}
      {(diary.data ?? []).map((e) => {
        const p = e.payload as { percent?: number; correct?: number; total?: number; session_id?: string; grade?: string | number; text?: string }
        const date = fmtDateTime(e.created_at)
        return (
          <Card key={e.id} testID={`diary-${e.id}`}
            onPress={e.kind === 'test' && p.session_id ? () => router.push({ pathname: '/result/[session]', params: { session: p.session_id!, from: 'diary' } }) : undefined}
            label={e.title}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.ivory, fontWeight: '600', fontSize: font.body }}>{e.title}</Text>
                <P dim small>{date} · {e.kind === 'test' ? t.diary.test : e.kind === 'grade' ? t.diary.grade : t.diary.note}</P>
              </View>
              {e.kind === 'test' && typeof p.percent === 'number' && (
                <Text style={{ color: p.percent >= 80 ? colors.ok : p.percent >= 50 ? colors.warn : colors.bad, fontFamily: font.serif, fontSize: font.h2 + 2, fontVariant: ['tabular-nums'] }}>{p.percent}%</Text>
              )}
              {e.kind === 'grade' && p.grade !== undefined && <Text style={{ color: colors.goldBright, fontFamily: font.serif, fontSize: font.h2 + 2 }}>{String(p.grade)}</Text>}
            </View>
            {e.kind === 'test' && typeof p.correct === 'number' && <P dim small>{t.diary.correctOf(p.correct, p.total ?? 0)}</P>}
            {p.text ? <P small>{p.text}</P> : null}
          </Card>
        )
      })}
    </Screen>
  )
}
