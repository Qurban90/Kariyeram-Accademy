/**
 * Paket: hansı fənlərin açıq olduğu, kursdan alınan kodla aktivləşdirmə və hesab.
 * Tətbiqdə qiymət, satış düyməsi və kənar ödəniş keçidi yoxdur (mağaza qaydaları): giriş yalnız kodla açılır.
 */
import { useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { Button, Card, Field, Group, H, ListRow, P, Screen, Section, usePalette } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { api, ApiFailure } from '../../src/lib/api'
import { useAuth } from '../../src/lib/auth'
import { fmtDate } from '../../src/lib/dates'
import { isFreeAccess, useEnrollments, useSubjects } from '../../src/lib/queries'
import { view3dSupported } from '../../src/lib/view3d'

export default function Pack() {
  const colors = usePalette()
  const { profile } = useAuth()
  const qc = useQueryClient()
  const enr = useEnrollments()
  const subjects = useSubjects()
  const [code, setCode] = useState('')
  const [codeMsg, setCodeMsg] = useState<string | null>(null)
  const [codeErr, setCodeErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const subjectName = (id: string) => subjects.data?.find((s) => s.id === id)?.name ?? id
  const active = (enr.data ?? []).filter((e) => Date.parse(e.access_until) > Date.now())
  const free = enr.isSuccess && isFreeAccess()

  const redeem = async () => {
    setCodeErr(null); setCodeMsg(null)
    const c = code.trim().toUpperCase()
    if (!/^[A-Z0-9]{4}-?[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test(c)) { setCodeErr(t.profile.codeFormat); return }
    setBusy(true)
    try {
      const r = await api.redeem(c)
      setCodeMsg(t.profile.redeemed(subjectName(r.subject_id), r.access_until ? fmtDate(r.access_until) : '—'))
      setCode('')
      await Promise.all([qc.invalidateQueries({ queryKey: ['enrollments'] }), qc.invalidateQueries({ queryKey: ['progress'] })])
    } catch (e) {
      setCodeErr(e instanceof ApiFailure ? e.message : String(e))
    } finally { setBusy(false) }
  }

  return (
    <Screen tab>
      <H>{t.pack.title}</H>

      {active.length ? (
        <Section title={t.pack.active}>
          <Group>
            {active.map((e) => <ListRow key={e.subject_id} testID={`sub-${e.subject_id}`} title={subjectName(e.subject_id)} sub={t.room.accessUntil(fmtDate(e.access_until))} />)}
          </Group>
        </Section>
      ) : (
        <Card testID="pack-status">
          <H level={3}>{free ? t.pack.free : t.pack.none}</H>
          <P dim small>{free ? t.pack.freeSub : t.pack.noneSub}</P>
        </Card>
      )}

      <Section title={t.pack.code}>
        <P dim small>{t.pack.codeLead}</P>
        <Field testID="code" label={t.profile.redeem} placeholder={t.profile.redeemPh} value={code} onChangeText={setCode}
          autoCapitalize="characters" autoCorrect={false} maxLength={14} error={codeErr} onSubmitEditing={redeem} />
        {codeMsg ? <P style={{ color: colors.ok }}>{codeMsg}</P> : null}
        <Button testID="redeem" label={t.profile.redeemBtn} onPress={redeem} loading={busy} />
      </Section>

      <Section title={t.pack.account}>
        <Group>
          <ListRow testID="go-profile" icon="user" title={profile?.display_name || t.hall.profile}
            sub={`${t.profile.role[profile?.role ?? 'student']}, № ${profile?.student_no ?? ''}`} onPress={() => router.push('/profile')} />
          {view3dSupported ? <ListRow testID="toggle-3d" icon="cube" title={t.pack.tour} sub={t.pack.tourSub} onPress={() => router.push('/school')} /> : null}
        </Group>
      </Section>
    </Screen>
  )
}
