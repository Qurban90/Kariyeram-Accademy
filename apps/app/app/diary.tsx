/** Gündəlik (FR-027/028): test nəticələri, müəllim qiymətləri və qeydləri; "səhvlər harada çoxdur". */
import { router } from 'expo-router'
import { useMemo } from 'react'
import { View } from 'react-native'
import { Text } from '../src/components/Text'
import { Badge, Bar, Card, Divider, Empty, ErrorBox, H, Icon, Loading, P, Screen } from '../src/components/ui'
import { t } from '../src/i18n/az'
import { msTitle } from '../src/lib/milestones'
import { progressFrom } from '../src/lib/progress'
import { useDiary } from '../src/lib/queries'
import { useMyProfile } from '../src/lib/social'
import { colors, font, space } from '../src/theme'
import { fmtDateTime } from '../src/lib/dates'
import { errorMessage } from '../src/lib/errorMsg'
import { weakFromDiary } from '../src/lib/weak'

export default function Diary() {
  const diary = useDiary()
  const me = useMyProfile()

  const weak = useMemo(() => weakFromDiary(diary.data ?? []), [diary.data])

  const prog = useMemo(() => progressFrom(diary.data ?? []), [diary.data])

  if (diary.isLoading || me.isLoading) return <Screen back title={t.diary.title}><Loading /></Screen>

  // Gündəlik yüklənməyib və əlimizdə heç nə yoxdur: altında boş qalacaq bölmə başlıqları göstərilmir (yalnız xəta qutusu).
  const failedEmpty = !!diary.error && (diary.data ?? []).length === 0
  const stats = me.data?.stats ?? null
  const streak = stats ? stats.streak_current : prog.streak
  const correct = stats ? (stats.correct_total ?? 0) : prog.totalCorrect
  const medals = stats
    ? (me.data?.milestones ?? []).map((m) => ({ key: String(m.id), label: msTitle(m) }))
    : prog.badges.map((b) => ({ key: b.id, label: b.title }))

  return (
    <Screen back title={t.diary.title}>
      <ErrorBox message={diary.error ? errorMessage(diary.error) : null} onRetry={() => diary.refetch()} />
      <Card testID="progress" tone={streak > 0 ? 'gold' : 'plain'}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldWash }}>
            <Icon name="flame" size={24} color={streak > 0 ? colors.gold : colors.ivoryFaint} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <H level={2} look={3}>{streak > 0 ? t.diary.streak(streak) : t.diary.streakNone}</H>
            <P dim small>{t.diary.correctTotal(correct)}</P>
          </View>
        </View>
        <Divider />
        <P small dim>{t.diary.medals}</P>
        {medals.length === 0 ? <P dim small>{stats ? t.diary.noMedals : t.diary.noMedalsFallback}</P> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {medals.map((m) => <Badge key={m.key} tone="gold" icon="medal" label={m.label} />)}
          </View>
        )}
      </Card>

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
            onPress={e.kind === 'test' && p.session_id ? () => router.push({ pathname: '/result/[session]', params: { session: p.session_id! } }) : undefined}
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
