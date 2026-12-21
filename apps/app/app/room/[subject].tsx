/**
 * Fənn otağı (özünü öyrənmə): "Öyrən" (dərslər, konspekt) və "Özünü yoxla" (test rejimləri).
 * Başlıqda fənnin rəngli plitəsi və adı (ADR 0013).
 */
import { useLocalSearchParams } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { SubjectTile } from '../../src/components/Learn'
import { H, Loading, P, RoomTheme, Screen } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { fmtDate } from '../../src/lib/dates'
import { hasAccess, isFreeAccess, useEnrollments, useSubjects, useTopics } from '../../src/lib/queries'
import { RoomPanel } from '../../src/room/RoomPanel'

export default function Room() {
  const { subject } = useLocalSearchParams<{ subject: string }>()
  const subjects = useSubjects()
  const topics = useTopics(subject)
  const enr = useEnrollments()
  const [dock, setDock] = useState<ReactNode>(null)

  if (subjects.isLoading) return <Screen back title={t.tabs.subjects}><Loading /></Screen>

  const name = (subjects.data ?? []).find((s) => s.id === subject)?.name ?? ''
  const access = hasAccess(enr.data, subject)
  const anyOpen = (topics.data ?? []).some((x) => access || x.free)
  const note = isFreeAccess() ? undefined : access ? t.room.accessUntil(fmtDate(access.access_until)) : anyOpen ? t.hall.locked : undefined
  return (
    <RoomTheme>
      <Screen back title="" dock={dock}>
        <View style={styles.head} testID="room-head">
          <SubjectTile id={subject} size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <H level={1} look={2}>{name}</H>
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
