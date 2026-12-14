/**
 * Fənn otağı (özünü öyrənmə): "Öyrən" (dərslər, konspekt) və "Özünü yoxla" (test rejimləri).
 * Defolt sadə görünüşdür. 3D sinif yalnız 3D məktəb turundan girəndə açılır (yalnız veb, ADR 0009);
 * 3D kodu tənbəl yüklənir ki, telefonda heç vaxt işə düşməsin.
 */
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { lazy, Suspense, useCallback, useState, type ReactNode } from 'react'
import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View } from 'react-native'
import { SubjectTile } from '../../src/components/Learn'
import { H, Loading, P, RoomTheme, Screen } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { fmtDate } from '../../src/lib/dates'
import { hasAccess, isFreeAccess, useEnrollments, useLiveSessions, useSubjects, useTopics } from '../../src/lib/queries'
import { useView3d, view3dSupported } from '../../src/lib/view3d'
import { RoomPanel } from '../../src/room/RoomPanel'
import { Room3D } from '../../src/school3d/Room3D'

const Cinema = lazy(() => import('../../src/school3d/Cinema').then((m) => ({ default: m.Cinema })))

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'))

export default function Room() {
  const { subject, cine } = useLocalSearchParams<{ subject: string; cine?: string }>()
  const { profile } = useAuth()
  const subjects = useSubjects()
  const topics = useTopics(subject)
  const allTopics = useTopics()
  const enr = useEnrollments()
  const live = useLiveSessions()
  const [view3d, setView3d] = useView3d()
  const [focused, setFocused] = useState(true)
  // Kinematik girişdə "Test" seçimi: sinif səhnəsi sökülür, tam ekran test paneli açılır.
  const [fullTest, setFullTest] = useState(false)
  const [dock, setDock] = useState<ReactNode>(null)
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false) }, []))

  const list = subjects.data ?? []
  const name = list.find((s) => s.id === subject)?.name ?? ''
  const idx = list.findIndex((s) => s.id === subject)
  const roomNo = idx >= 0 ? String(101 + idx) : ''

  if (subjects.isLoading) return <Screen><Loading /></Screen>

  if (fullTest) {
    return (
      <RoomTheme>
        <Screen back title={name} dock={dock}>
          <RoomPanel subject={subject} initial="check" onDock={setDock} />
        </Screen>
      </RoomTheme>
    )
  }

  if (view3d && view3dSupported) {
    const toSimple = () => setView3d(false)
    return (
      <>
        {/* Qapıdan keçid səhnənin öz animasiyasıdır: ekranın sürüşməsi onu pozmasın. */}
        <Stack.Screen options={{ animation: 'none' }} />
        <StatusBar style="light" />
        {cine === '1' ? (
          <Suspense fallback={<Loading />}>
            <Cinema
              doors={list.map((s, i) => {
                const acc = hasAccess(enr.data, s.id)
                const freeCount = (allTopics.data ?? []).filter((x) => x.subject_id === s.id && x.free).length
                return { key: s.id, number: String(101 + i), title: s.name, status: acc ? t.hall.open : freeCount ? t.hall.locked : undefined }
              })}
              idx={Math.max(0, idx)} hallLive={(live.data ?? []).some((s) => s.state === 'live')} roomNo={roomNo} name={name}
              seatNo={profile?.student_no ?? 1} greeting={t.hall.greeting(profile?.display_name?.split(' ')[0] || '')} active={focused}
              onExit={leave} onSimple={toSimple} onFail={toSimple}
              onLesson={() => router.push({ pathname: '/lesson/[subject]', params: { subject } })}
              onTest={() => setFullTest(true)} />
          </Suspense>
        ) : (
          <Room3D roomNo={roomNo} name={name} active={focused} onExit={leave} onSimple={toSimple} onFail={toSimple}>
            <RoomPanel subject={subject} />
          </Room3D>
        )}
      </>
    )
  }

  // Sadə görünüş (ADR 0013): fənnin rəngli plitəsi və adı, altında Öyrən / Özünü yoxla.
  const access = hasAccess(enr.data, subject)
  const anyOpen = (topics.data ?? []).some((x) => access || x.free)
  const note = isFreeAccess() ? undefined : access ? t.room.accessUntil(fmtDate(access.access_until)) : anyOpen ? t.hall.locked : undefined
  return (
    <RoomTheme>
      <Screen back title="" dock={dock}>
        <View style={styles.head} testID="room-head">
          <SubjectTile id={subject} size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <H level={2}>{name}</H>
            {note ? <P dim small>{note}</P> : null}
          </View>
        </View>
        <RoomPanel subject={subject} onDock={setDock} />
      </Screen>
    </RoomTheme>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
})
