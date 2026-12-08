/** Fənlər: hər fənnin hazırlıq faizi, açıq mövzuları və təkrar növbəsi. Toxunuş fənn otağını açır. */
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useMemo } from 'react'
import { View } from 'react-native'
import { Badge, Card, ErrorBox, H, Loading, Meter, P, Screen } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { bySubject } from '../../src/lib/learning'
import { useProgress, useSubjects } from '../../src/lib/queries'
import { space } from '../../src/theme'

export default function Subjects() {
  const subjects = useSubjects()
  const progress = useProgress()
  useFocusEffect(useCallback(() => { void progress.refetch() }, [progress.refetch]))
  const per = useMemo(() => bySubject(progress.data ?? []), [progress.data])

  if (subjects.isLoading || progress.isLoading) return <Screen tab avatar title={t.subjects.title}><Loading /></Screen>

  return (
    <Screen tab avatar title={t.subjects.title}>
      <P dim small testID="bank-note">{t.subjects.bankNote}</P>
      <ErrorBox message={subjects.error ? (subjects.error as Error).message : progress.error ? (progress.error as Error).message : null}
        onRetry={() => { void subjects.refetch(); void progress.refetch() }} />
      {(subjects.data ?? []).map((s) => {
        const p = per.get(s.id)
        const has = (p?.total ?? 0) > 0
        return (
          <Card key={s.id} testID={`subject-${s.id}`} label={s.name} onPress={() => router.push({ pathname: '/room/[subject]', params: { subject: s.id } })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md }}>
              <H level={3} style={{ flexShrink: 1 }}>{s.name}</H>
              {p && p.due > 0 ? <Badge tone="gold" icon="repeat" label={t.subjects.due(p.due)} /> : null}
            </View>
            {has ? (
              <>
                <Meter label={t.home.readiness} value={p!.percent} caption={t.subjects.answered(p!.seen, p!.correct)} />
                <P dim small>{t.subjects.openTopics(p!.openTopics, p!.topics)}</P>
              </>
            ) : <P dim small>{t.subjects.soon}</P>}
          </Card>
        )
      })}
    </Screen>
  )
}
