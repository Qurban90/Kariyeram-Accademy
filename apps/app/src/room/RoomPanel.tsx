/**
 * Fənn otağının məzmunu, iki bölmədə:
 *  - "Öyrən": bu fənnin səsli dərsləri və konspektləri (tətbiqin içində açılır), altında müəllimlə əlaqə.
 *  - "Özünü yoxla": mövzular (hər birində irəliləyiş), test rejimləri, sual sayı və başlat düyməsi.
 * Sadə görünüşdə səhifənin özüdür, 3D sinifdə partada açılan pəncərənin içidir.
 */
import { router } from 'expo-router'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Linking, Platform, StyleSheet, View } from 'react-native'
import { Button, Card, Chip, Dock, Empty, ErrorBox, Group, H, Icon, ListRow, Loading, P, Section, Segmented, SelectRow, usePalette, type IconName } from '../components/ui'
import { t } from '../i18n/az'
import { type Mode } from '../lib/api'
import { config } from '../config'
import { hasAccess, useEnrollments, useLibrary, useProgress, useTopics, useVoicedLessons } from '../lib/queries'
import { useLessonTab } from '../lib/lessonTab'
import { roomTopicIds } from '../lib/mix'
import { startTest } from '../lib/startTest'
import { space } from '../theme'
import { checkState, defaultTab, learnEmpty, learnState, type LearnEmpty } from './roomState'
import { errorMessage } from '../lib/errorMsg'

const SIZES = [10, 20, 30, 50] as const
const MODES: { mode: Mode; title: string; sub: string; icon: IconName }[] = [
  { mode: 'topic', title: t.room.topicTest, sub: t.room.topicTestSub, icon: 'book' },
  { mode: 'mixed', title: t.room.mixed, sub: t.room.mixedSub, icon: 'shuffle' },
  { mode: 'mistakes', title: t.room.mistakes, sub: t.room.mistakesSub, icon: 'repeat' },
  { mode: 'exam', title: t.room.exam, sub: t.room.examSub, icon: 'timer' },
]
type Tab = 'learn' | 'check'

export function RoomPanel({ subject, initial, onDock }: {
  subject: string
  /** Açılışda göstərilən bölmə; verilməsə dərs varsa "Öyrən", yoxdursa "Özünü yoxla". */
  initial?: Tab
  /** Verilibsə "Başla" düyməsi səhifənin altında sabit sahədə göstərilir (ekran onu `Screen dock`-a qoyur). */
  onDock?: (node: ReactNode) => void
}) {
  const topics = useTopics(subject)
  const enr = useEnrollments()
  const library = useLibrary(subject)
  const voiced = useVoicedLessons(subject)
  const [picked, setPicked] = useState<Tab | null>(initial ?? null)

  if (topics.isLoading || (picked === null && (library.isLoading || voiced.isLoading))) return <Loading />
  const tab: Tab = picked ?? defaultTab((library.data ?? []).length, (voiced.data ?? []).length)
  const access = hasAccess(enr.data, subject)
  const empty = learnEmpty((topics.data ?? []).length, !!topics.error)

  return (
    <View style={{ gap: space.lg }}>
      <Segmented<Tab> value={tab} onChange={setPicked} options={[
        { value: 'learn', label: t.learn.learn, icon: 'bookOpen', testID: 'room-tab-learn' },
        { value: 'check', label: t.learn.check, icon: 'target', testID: 'room-tab-check' },
      ]} />
      {tab === 'learn'
        ? <Learn subject={subject} access={!!access} empty={empty} onCheck={() => setPicked('check')} />
        : <Check subject={subject} access={!!access} onDock={onDock} />}
    </View>
  )
}

function Learn({ subject, access, empty, onCheck }: { subject: string; access: boolean; empty: LearnEmpty; onCheck: () => void }) {
  const colors = usePalette()
  const library = useLibrary(subject)
  const voiced = useVoicedLessons(subject)
  const tab = useLessonTab()
  const items = library.data ?? []
  const lessons = voiced.data ?? []
  const failure = library.error ?? voiced.error
  const state = learnState(items.length + lessons.length, library.isLoading || voiced.isLoading, !!failure)
  return (
    <View style={{ gap: space.lg }}>
      <ErrorBox message={failure ? failure.message : null} onRetry={() => { void library.refetch(); void voiced.refetch() }} />
      {lessons.length ? (
        <Section title={t.lesson.section}>
          <ErrorBox message={tab.error} />
          <Group>
            {lessons.map((x) => {
              const can = access || x.free
              return (
                <ListRow key={x.id} testID={`lesson-${x.id}`} icon="volume" title={x.title} sub={can ? x.sub : t.library.locked}
                  right={can ? undefined : <Icon name="lock" size={18} color={colors.ivoryFaint} />}
                  onPress={!can
                    ? () => router.navigate('/pack')
                    // Vebdə yeni vərəq elə bu klikdə açılır (sonra açılsa brauzer bloklayır).
                    : Platform.OS === 'web'
                      ? () => { void tab.open(x.id) }
                      : () => router.push({ pathname: '/lesson/[id]', params: { id: x.id, title: x.title } })} />
              )
            })}
          </Group>
        </Section>
      ) : null}
      {items.length ? (
        <Section title={t.learn.materials}>
          <Group>
            {items.map((x, i) => {
              const can = access || x.free
              return (
                <ListRow key={x.id} testID={`lib-${i}`} icon={x.kind === 'pdf' ? 'file' : 'bookOpen'} title={x.title}
                  sub={can ? (x.kind === 'pdf' ? t.library.pdf : t.library.text) : t.library.locked}
                  right={can ? undefined : <Icon name="lock" size={18} color={colors.ivoryFaint} />}
                  onPress={can
                    ? () => router.push({ pathname: '/library/[id]', params: { id: x.id, kind: x.kind, title: x.title } })
                    : () => router.navigate('/pack')} />
              )
            })}
          </Group>
        </Section>
      ) : state === 'loading' ? <Loading /> : state !== 'empty' ? null : (
        <Empty testID="learn-empty" icon="bookOpen" title={t.learn.empty}
          sub={empty === 'toCheck' ? t.learn.emptySub : empty === 'toSubjects' ? t.learn.emptySubSoon : undefined}
          action={empty === 'toCheck' ? t.learn.emptyBtn : empty === 'toSubjects' ? t.room.otherSubjects : undefined}
          onAction={empty === 'toCheck' ? onCheck : empty === 'toSubjects' ? () => router.navigate('/subjects') : undefined} />
      )}

      {/* Müəllimlə əlaqə əlavə dəstəkdir: dərsin yerini tutmur. */}
      <Card testID="room-contact">
        <H level={3}>{t.learn.help}</H>
        <P dim small>{t.learn.helpSub}</P>
        <View style={st.contactRow}>
          <Button testID="room-call" small icon="phone" variant="ghost" label={`${t.contact.call}: ${config.contactPhoneDisplay}`} style={{ flexGrow: 1 }}
            onPress={() => void Linking.openURL(`tel:${config.contactPhone}`)} />
          <Button testID="room-live" small icon="screen" variant="ghost" label={t.contact.live} style={{ flexGrow: 1 }}
            onPress={() => router.push('/live')} />
        </View>
      </Card>
    </View>
  )
}

function Check({ subject, access, onDock }: { subject: string; access: boolean; onDock?: (node: ReactNode) => void }) {
  const colors = usePalette()
  const topics = useTopics(subject)
  const progress = useProgress()
  const [mode, setMode] = useState<Mode>('topic')
  const [size, setSize] = useState<number>(10)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const open = useMemo(() => (topics.data ?? []).filter((x) => access || x.free), [topics.data, access])
  // Mövzu testi və qarışıq test seçilmiş mövzulardan yığılır; digər rejimlər bütün fəndəndir.
  const picking = mode === 'topic' || mode === 'mixed'
  const chosen = open.filter((o) => picked.has(o.id)).map((o) => o.id)
  const stat = useMemo(() => new Map((progress.data ?? []).map((r) => [r.topic_id, r])), [progress.data])

  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const start = async () => {
    setErr(null)
    const topicIds = roomTopicIds(mode, picked, open.map((o) => o.id), access)
    if (topicIds === null) { setErr(t.room.pickTopics); return }
    setBusy(true)
    try {
      // from=room: nəticədən sonra bu otağa qayıdır.
      await startTest({ subject, mode, topicIds, size: mode === 'exam' ? undefined : size }, 'room')
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  // Sabit "Başla" düyməsi: uzun mövzu siyahısında da baş barmağın altında qalır.
  const startRef = useRef(start)
  startRef.current = start
  const state = checkState((topics.data ?? []).length, !!topics.error)
  useEffect(() => {
    if (!onDock) return
    if (state !== 'ready') { onDock(null); return }
    onDock(
      <Dock>
        <ErrorBox message={err} />
        <Button testID="start-test" label={t.room.start} onPress={() => { void startRef.current() }} loading={busy} style={{ minHeight: 54 }} />
      </Dock>,
    )
  }, [onDock, busy, err, state])
  useEffect(() => () => onDock?.(null), [onDock])

  return (
    <View style={{ gap: space.lg }}>
      {!access ? (
        <View style={st.note}>
          <Icon name="lock" size={16} color={colors.ivoryFaint} />
          <P dim small style={{ flex: 1 }}>{t.room.noAccess}</P>
        </View>
      ) : null}
      <ErrorBox message={topics.error ? (topics.error as Error).message : null} onRetry={() => topics.refetch()} />

      {state === 'empty' ? (
        <Empty testID="check-empty" icon="target" title={t.room.noTopics} sub={t.room.noTopicsSub}
          action={t.room.otherSubjects} onAction={() => router.navigate('/subjects')} />
      ) : state === 'failed' ? null : (
        <>
          <Section title={t.room.topics}>
            <Group>
              {(topics.data ?? []).map((x) => {
                const can = access || x.free
                const p = stat.get(x.id)
                const sub = !can ? t.room.locked : p && p.seen > 0 ? t.learn.topicProgress(p.correct, p.seen) : !access && x.free ? t.room.free : undefined
                return (
                  <SelectRow key={x.id} testID={`topic-${x.sort}`} disabled={!can || !picking} locked={!can} selected={picking && picked.has(x.id)}
                    title={x.name} sub={sub} onPress={() => toggle(x.id)} />
                )
              })}
            </Group>
          </Section>

          <View style={st.modes}>
            {MODES.map((m) => (
              <Card key={m.mode} testID={`mode-${m.mode}`} label={m.title} onPress={() => setMode(m.mode)} tone={mode === m.mode ? 'gold' : 'plain'} style={st.mode}>
                <View style={st.modeHead}>
                  <Icon name={m.icon} size={22} color={mode === m.mode ? colors.gold : colors.ivoryDim} />
                  {mode === m.mode ? <Icon name="check" size={18} color={colors.goldBright} strokeWidth={2.4} /> : null}
                </View>
                <H level={3}>{m.title}</H>
                <P dim small>{m.sub}</P>
              </Card>
            ))}
          </View>

          {mode === 'mixed' ? (
            <View style={{ gap: space.sm }}>
              <P dim small testID="room-mix-note">{chosen.length ? t.room.mixedPicked(chosen.length) : t.room.mixedAll}</P>
              <Button testID="room-go-mix" small variant="ghost" icon="shuffle" label={t.room.mixedMore} style={{ alignSelf: 'flex-start' }}
                onPress={() => router.push({ pathname: '/mix', params: chosen.length ? { topics: chosen.join(',') } : {} })} />
            </View>
          ) : null}

          {mode !== 'exam' && (
            <View style={{ gap: space.sm }}>
              <P dim small>{t.room.size}</P>
              <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                {SIZES.map((n) => <Chip key={n} testID={`size-${n}`} label={String(n)} selected={size === n} onPress={() => setSize(n)} />)}
              </View>
            </View>
          )}
          {onDock ? null : (
            <>
              <ErrorBox message={err} />
              <Button testID="start-test" label={t.room.start} onPress={start} loading={busy} style={{ minHeight: 54 }} />
            </>
          )}
        </>
      )}
    </View>
  )
}

const st = StyleSheet.create({
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  mode: { flexBasis: '47%', flexGrow: 1, minWidth: 150 },
  modeHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: 26 },
  contactRow: { flexDirection: 'row', gap: space.md, flexWrap: 'wrap' },
})
