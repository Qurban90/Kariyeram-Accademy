/**
 * Qarışıq test: tələbə bir neçə fəndən mövzu seçir və onlardan bir test alır. Fənlər açılıb-bağlanan bölmələrdir
 * (bir fəndə 33 mövzu ola bilər), seçilən say bağlı bölmədə də görünür. Sual sayı və "başla" altda sabitdir.
 * Son seçim cihazda qalır; otaqdan gələndə (`topics` parametri) otaqda seçilən mövzular işarəli olur.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { SubjectTile } from '../src/components/Learn'
import { Button, Chip, Dock, Empty, ErrorBox, Group, H, Icon, IconButton, Loading, P, Screen, SelectRow, Text, usePalette, useSheet } from '../src/components/ui'
import { t } from '../src/i18n/az'
import { ApiFailure } from '../src/lib/api'
import { errorMessage } from '../src/lib/errorMsg'
import { MIX_SIZES, allChosen, chosenIn, initialOpen, mixBody, mixButton, mixGroups, readMix, saveMix, toggleAll, toggleOne, type MixPick, type MixSize } from '../src/lib/mix'
import { hasAccess, useEnrollments, useProgress, useSubjects, useTopics } from '../src/lib/queries'
import { startTest } from '../src/lib/startTest'
import { font, space, touch, type Palette } from '../src/theme'

export default function Mix() {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const { topics: fromRoom } = useLocalSearchParams<{ topics?: string }>()
  const subjects = useSubjects()
  const topics = useTopics()
  const enr = useEnrollments()
  const progress = useProgress()
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null)
  const [size, setSize] = useState<MixSize>(20)
  const [opened, setOpened] = useState<ReadonlySet<string> | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void readMix().then((p) => {
      if (!alive) return
      setSelected(new Set(fromRoom ? fromRoom.split(',') : p.topics))
      setSize(p.size)
    })
    return () => { alive = false }
  }, [fromRoom])

  const loading = selected === null || subjects.isLoading || topics.isLoading || enr.isLoading || progress.isLoading
  const groups = useMemo(
    () => mixGroups(subjects.data ?? [], topics.data ?? [], progress.data, (s) => !!hasAccess(enr.data, s)),
    [subjects.data, topics.data, progress.data, enr.data],
  )
  const chosen = useMemo(() => chosenIn(groups, selected ?? new Set()), [groups, selected])
  // İlk açılışda hansı bölmələrin açıq olduğu bir dəfə seçilir; sonra yalnız tələbə açıb-bağlayır.
  useEffect(() => {
    if (!loading && opened === null && groups.length) setOpened(initialOpen(groups, chosen))
  }, [loading, opened, groups, chosen])

  const keep = (p: MixPick) => { void saveMix(p) }
  const choose = (next: Set<string>) => { setSelected(next); setErr(null); keep({ topics: [...next], size }) }
  const resize = (n: MixSize) => { setSize(n); setErr(null); keep({ topics: [...(selected ?? [])], size: n }) }

  const top = (
    <View style={st.top}>
      <IconButton testID="mix-back" icon="back" label={t.common.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/review'))} />
      <View style={{ flex: 1 }}>
        <H level={1} look={2} style={{ color: colors.onBand }}>{t.mix.title}</H>
        <Text style={st.lead}>{t.mix.lead}</Text>
      </View>
    </View>
  )
  if (loading) return <Screen top={top}><Loading /></Screen>

  const failed = subjects.error ?? topics.error
  if (!groups.length) {
    return (
      <Screen top={top}>
        {failed
          ? <ErrorBox message={errorMessage(failed)} onRetry={() => { void subjects.refetch(); void topics.refetch() }} />
          : <Empty testID="mix-empty" icon="shuffle" headingLevel={2} title={t.mix.empty} sub={t.mix.emptySub} action={t.mix.emptyBtn} onAction={() => router.navigate('/subjects')} />}
      </Screen>
    )
  }

  const btn = mixButton(groups, chosen, size)
  const start = async () => {
    if (busy || btn.kind !== 'ready') return
    setBusy(true); setErr(null)
    const on = new Set(chosen)
    const subs = groups.filter((g) => g.rows.some((r) => on.has(r.id))).map((g) => g.id)
    try {
      await startTest(mixBody(chosen, size, subs), 'mix')
    } catch (e) {
      const code = e instanceof ApiFailure ? e.code : ''
      const stale = code === 'not_found' || code === 'forbidden' || code === 'no_questions'
      setErr(stale ? t.mix.stale : errorMessage(e))
      // Mövzu silinib və ya girişi bağlanıbsa siyahı yenilənir: seçimdən özü düşür.
      if (stale) { void topics.refetch(); void enr.refetch(); void progress.refetch() }
    } finally { setBusy(false) }
  }

  const dock = (
    <Dock>
      <ErrorBox message={err} />
      {btn.kind === 'ready' && btn.grow ? <P dim small testID="mix-grow">{t.mix.grow(btn.grow)}</P> : null}
      <View style={st.sizes}>
        <P dim small style={{ flexGrow: 1 }}>{t.mix.size}</P>
        {MIX_SIZES.map((n) => <Chip key={n} testID={`mix-size-${n}`} label={String(n)} selected={size === n} onPress={() => resize(n)} />)}
      </View>
      {/* Seçim yoxdursa düymə nə etmək lazım olduğunu deyir: sönük yazı oxunmazdı, ona görə şəffaflıq götürülür. */}
      <Button testID="mix-start" loading={busy} onPress={() => { void start() }}
        disabled={btn.kind !== 'ready'} variant={btn.kind === 'ready' ? 'primary' : 'quiet'}
        label={btn.kind === 'none' ? t.mix.none : btn.kind === 'over' ? t.mix.over(btn.extra) : t.mix.start(btn.topics, btn.questions)}
        style={{ minHeight: 54, opacity: 1 }} />
    </Dock>
  )

  const locked = groups.some((g) => g.rows.some((r) => !r.open))
  return (
    <Screen top={top} dock={dock}>
      <View style={st.count}>
        <P testID="mix-count" style={{ flex: 1, fontWeight: '600' }}>{t.mix.count(chosen.length)}</P>
        {chosen.length ? <Button testID="mix-clear" small variant="ghost" label={t.mix.clear} onPress={() => choose(new Set())} /> : null}
      </View>
      {locked ? (
        <View style={st.note}>
          <Icon name="lock" size={16} color={colors.ivoryFaint} />
          <P dim small style={{ flex: 1 }}>{t.room.noAccess}</P>
        </View>
      ) : null}

      {groups.map((g) => {
        const isOpen = opened?.has(g.id) ?? false
        const n = chosen.filter((id) => g.rows.some((r) => r.id === id)).length
        const sel = selected ?? new Set<string>()
        const picked = t.mix.picked(n, g.rows.length)
        return (
          <Group key={g.id}>
            {[
              <Pressable key="head" testID={`mix-subject-${g.id}`} accessibilityRole="button" accessibilityLabel={`${g.name}. ${picked}`} aria-expanded={isOpen}
                onPress={() => setOpened((o) => toggleOne(o ?? new Set(), g.id))}
                style={({ pressed }) => [st.head, pressed && { backgroundColor: colors.surfaceHi }]}>
                <SubjectTile id={g.id} size={40} />
                <View style={{ flex: 1, gap: 2 }}>
                  <H level={2}>{g.name}</H>
                  <Text style={[st.sub, n > 0 && { color: colors.goldBright, fontWeight: '700' }]}>{picked}</Text>
                </View>
                <View style={{ transform: [{ rotate: isOpen ? '-90deg' : '90deg' }] }}><Icon name="chevron" size={18} color={colors.ivoryFaint} /></View>
              </Pressable>,
              ...(isOpen ? [
                g.rows.some((r) => r.open) ? (
                  <SelectRow key="all" testID={`mix-subject-all-${g.id}`} title={t.mix.all} label={t.mix.allA11y(g.name)}
                    selected={allChosen(sel, g)} onPress={() => choose(toggleAll(sel, g))} />
                ) : null,
                ...g.rows.map((r) => (
                  <SelectRow key={r.id} testID={`mix-topic-${r.id}`} title={r.name} locked={!r.open} disabled={!r.open} selected={r.open && sel.has(r.id)}
                    sub={!r.open ? t.room.locked : r.seen > 0 ? t.learn.topicProgress(r.correct, r.seen) : r.total !== null ? t.mix.questions(r.total) : undefined}
                    onPress={() => choose(toggleOne(sel, r.id))} />
                )),
              ] : []),
            ]}
          </Group>
        )
      })}
    </Screen>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, maxWidth: 760, width: '100%', alignSelf: 'center' },
  lead: { color: colors.onBand, fontSize: font.small, lineHeight: 20 },
  count: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touch },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: touch + 20 },
  sub: { color: colors.ivoryDim, fontSize: font.small, lineHeight: 19 },
  sizes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: space.sm },
})
