/**
 * Mövzu və konspekt axtarışı (Fənlər ekranının altındakı sətirdən açılır). Siyahılar artıq cihazdadır (`useTopics`,
 * `useLibrary`); süzmə `src/lib/search.ts`-də, serverə sorğu getmir. Mövzu → fənn otağı, konspekt → oxu ekranı.
 */
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { Empty, Field, Group, ListRow, Loading, P, Screen } from '../src/components/ui'
import { t } from '../src/i18n/az'
import { useLibrary, useSubjects, useTopics } from '../src/lib/queries'
import { search } from '../src/lib/search'

export default function Search() {
  const [q, setQ] = useState('')
  const topics = useTopics()
  const library = useLibrary()
  const subjects = useSubjects()
  const hits = useMemo(() => search(q, topics.data ?? [], library.data ?? []), [q, topics.data, library.data])
  const name = (id: string) => subjects.data?.find((s) => s.id === id)?.name ?? id
  const typed = q.trim().length >= 2

  return (
    <Screen back title={t.search.title} keyboard>
      <Field testID="search-field" label={t.search.label} placeholder={t.search.ph} value={q} onChangeText={setQ}
        autoFocus autoCorrect={false} returnKeyType="search" accessibilityRole="search" />
      {topics.isLoading || library.isLoading ? <Loading /> : !typed ? (
        <P dim small>{t.search.hint}</P>
      ) : hits.length ? (
        <Group>
          {hits.map((h) => (
            <ListRow key={`${h.kind}-${h.id}`} testID={`hit-${h.kind}-${h.id}`} icon={h.kind === 'topic' ? 'grid' : 'file'}
              title={h.title} sub={`${h.kind === 'topic' ? t.search.topic : t.search.konspekt} · ${name(h.subject)}`}
              onPress={() => (h.kind === 'topic'
                ? router.push({ pathname: '/room/[subject]', params: { subject: h.subject } })
                : router.push({ pathname: '/library/[id]', params: { id: h.id, kind: library.data?.find((x) => x.id === h.id)?.kind ?? 'text', title: h.title } }))} />
          ))}
        </Group>
      ) : (
        <Empty icon="search" title={t.search.none} sub={t.search.noneSub} testID="search-empty" />
      )}
    </Screen>
  )
}
