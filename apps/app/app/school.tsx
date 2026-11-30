/**
 * 3D məktəb turu (sınaq, yalnız veb): tələbə dəhlizdə özü gəzir, qapıdan sinfə və oxu zalına girir.
 * Gündəlik axının hissəsi deyil: Paket tabından açılır, çıxanda tətbiq dörd tablı görünüşə qayıdır (ADR 0009).
 * Telefonda (native) 3D kitabxanası yüklənmir: bu ekran dərhal əsas səhifəyə yönləndirir.
 */
import { Redirect, router, useFocusEffect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useState } from 'react'
import { t } from '../src/i18n/az'
import { useAuth } from '../src/lib/auth'
import { hasAccess, useActiveSession, useEnrollments, useLiveSessions, useSubjects, useTopics } from '../src/lib/queries'
import { setView3d, view3dSupported } from '../src/lib/view3d'
import { Loading, Screen } from '../src/components/ui'
import { Corridor3D } from '../src/school3d/Corridor3D'

export default function School() {
  const { profile } = useAuth()
  const subjects = useSubjects()
  const topics = useTopics()
  const enr = useEnrollments()
  const live = useLiveSessions()
  const active = useActiveSession()
  const [focused, setFocused] = useState(true)
  // Tur açıq olduqca otaqlar və oxu zalı da 3D açılır; turdan çıxanda rejim sönür.
  useEffect(() => { setView3d(true) }, [])
  useFocusEffect(useCallback(() => { setFocused(true); setView3d(true); void active.refetch(); return () => setFocused(false) }, [active.refetch]))

  if (!view3dSupported) return <Redirect href="/" />
  if (subjects.isLoading) return <Screen><Loading /></Screen>

  const leave = () => { setView3d(false); if (router.canGoBack()) router.back(); else router.replace('/') }
  const liveNow = (live.data ?? []).filter((s) => s.state === 'live').length
  const first = profile?.display_name?.split(' ')[0] || ''
  const resume = active.data
    ? {
      sub: t.hall.resumeSub(subjects.data?.find((s) => s.id === active.data!.subject_id)?.name ?? active.data.subject_id, active.data.cursor, active.data.total ?? 0),
      onPress: () => router.push({ pathname: '/test/[session]', params: { session: active.data!.id, subject: active.data!.subject_id } }),
    }
    : null

  return (
    <>
      <StatusBar style="light" />
      <Corridor3D
        active={focused}
        greeting={first ? t.hall.greeting(first) : t.home.hello}
        doors={(subjects.data ?? []).map((s, i) => {
          const acc = hasAccess(enr.data, s.id)
          const freeCount = (topics.data ?? []).filter((x) => x.subject_id === s.id && x.free).length
          return { key: s.id, number: String(101 + i), title: s.name, status: acc ? t.hall.open : freeCount ? t.hall.locked : undefined }
        })}
        hallLive={liveNow > 0}
        resume={resume}
        onEnter={(k) => (k === 'hall' ? router.push('/live') : router.push({ pathname: '/room/[subject]', params: { subject: k } }))}
        onGo={(w) => router.push(`/${w}`)}
        onSimple={leave}
        onFail={leave}
      />
    </>
  )
}
