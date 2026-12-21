/**
 * Mövzu və konspekt axtarışı (Fənlər ekranının altındakı sətirdən açılır). Siyahılar artıq cihazdadır (`useTopics`,
 * `useLibrary`); süzmə `src/lib/search.ts`-də, serverə sorğu getmir. Mövzu → fənn otağı, konspekt → oxu ekranı.
 */
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { Empty, ErrorBox, Field, Group, ListRow, Loading, P, Screen } from '../src/components/ui'
import { t } from '../src/i18n/az'
import { errorMessage } from '../src/lib/errorMsg'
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
  // Siyahılardan biri yüklənməyibsə "heç nə tapılmadı" yanlış səbəb olardı: xəta qutusu və təkrar cəhd göstərilir (D-304).
  const loadErr = topics.error ?? library.error
  // Xəta varsa yüklənmə göstərilmir (biri düşüb, digəri hələ yüklənirsə ekranda yalnız xəta və təkrar cəhd qalır).
  const loading = !loadErr && (topics.isLoading || library.isLoading)
  const retry = () => {
    if (topics.error) void topics.refetch()
    if (library.error) void library.refetch()
  }

  return (
    <Screen back title={t.search.title} keyboard>
      <Field testID="search-field" label={t.search.label} placeholder={t.search.ph} value={q} onChangeText={setQ}
        autoFocus autoCorrect={false} returnKeyType="search" accessibilityRole="search" />
      {loadErr ? <ErrorBox message={`${t.search.failed} ${errorMessage(loadErr)}`} onRetry={retry} /> : null}
      {loading ? <Loading /> : !typed ? (
        loadErr ? null : <P dim small>{t.search.hint}</P>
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
      ) : loadErr ? null : (
        <Empty icon="search" title={t.search.none} sub={t.search.noneSub} action={t.search.clear} onAction={() => setQ('')}
          testID="search-empty" headingLevel={2} />
      )}
    </Screen>
  )
}
