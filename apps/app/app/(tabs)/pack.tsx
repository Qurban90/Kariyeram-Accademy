/**
 * Paket: hazırkı status və pulsuz versiya ilə paketin müqayisəsi.
 * Tətbiqdə qiymət, alış düyməsi, mağaza keçidi və kod sahəsi yoxdur (mağaza qaydaları, H2).
 */
import { router } from 'expo-router'
import { Card, ErrorBox, Group, H, ListRow, Loading, P, Screen, Section } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { fmtDate } from '../../src/lib/dates'
import { isFreeAccess, useEnrollments, useSubjects } from '../../src/lib/queries'
import { view3dSupported } from '../../src/lib/view3d'

export default function Pack() {
  const enr = useEnrollments()
  const subjects = useSubjects()

  if (enr.isLoading) return <Screen tab avatar title={t.pack.title}><Loading /></Screen>

  const subjectName = (id: string) => subjects.data?.find((s) => s.id === id)?.name ?? id
  const active = (enr.data ?? []).filter((e) => Date.parse(e.access_until) > Date.now())
  const free = enr.isSuccess && isFreeAccess()

  return (
    <Screen tab avatar title={t.pack.title}>
      {enr.error ? <ErrorBox message={(enr.error as Error).message} onRetry={() => { void enr.refetch() }} /> : null}

      {enr.error && enr.data === undefined ? null : active.length > 0 ? (
        <Section title={t.pack.active}>
          <Group>
            {active.map((e) => (
              <ListRow key={e.subject_id} testID={`sub-${e.subject_id}`} icon="check" title={subjectName(e.subject_id)} sub={t.room.accessUntil(fmtDate(e.access_until))} />
            ))}
          </Group>
        </Section>
      ) : free ? (
        <Card testID="pack-status">
          <H level={3}>{t.pack.free}</H>
          <P dim small>{t.pack.freeSub}</P>
        </Card>
      ) : (
        <Card testID="pack-status">
          <H level={3}>{t.pack.none}</H>
          <P dim small>{t.pack.noneSub}</P>
          <P dim small>{t.pack.storeSoon}</P>
        </Card>
      )}

      <Section title={t.pack.freeTier}>
        <Group>
          {t.pack.freeRows.map((row) => <ListRow key={row} icon="check" title={row} />)}
        </Group>
      </Section>

      <Section title={t.pack.paidTier}>
        <Group>
          {t.pack.paidRows.map((row) => <ListRow key={row} icon="check" title={row} />)}
        </Group>
      </Section>

      {view3dSupported ? (
        <Section title={t.pack.more}>
          <Group>
            <ListRow testID="toggle-3d" icon="cube" title={t.pack.tour} sub={t.pack.tourSub} onPress={() => router.push('/school')} />
          </Group>
        </Section>
      ) : null}
    </Screen>
  )
}
