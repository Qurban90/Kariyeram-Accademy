/** Başqa istifadəçinin profil ekranı: bütün münasibət vəziyyətləri, dostluq əməlləri və bloklama. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import { Avatar } from '../../src/components/Avatar'
import { BlockSheet } from '../../src/components/BlockSheet'
import { ReportSheet } from '../../src/components/ReportSheet'
import { CopyId, MilestoneIcon, NameLine, StatGrid, milestoneIconName } from '../../src/components/social'
import {
  Badge, Button, Card, Dock, Empty, ErrorBox, Group, H, IconButton, ListRow, Loading, P, Screen, Section, Sheet,
} from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { ApiFailure } from '../../src/lib/api'
import { fmtDate, fmtInt, fmtStudy } from '../../src/lib/dates'
import { errorMessage } from '../../src/lib/errorMsg'
import { msTitle } from '../../src/lib/milestones'
import { parseProfileNoParam } from '../../src/lib/qr'
import { profileBody, relationBadge, splitRelationActions, type DockAction } from '../../src/lib/relationUi'
import { invalidateAfter, relationActions, social, socialKeys } from '../../src/lib/social'
import { space } from '../../src/theme'

const MILESTONE_PREVIEW = 6

function goBack() {
  if (router.canGoBack()) router.back()
  else router.replace('/')
}

function NotFound() {
  return (
    <Screen back title={t.profile.title}>
      <Empty
        icon="user"
        title={t.profile.notFound}
        sub={t.profile.notFoundSub}
        action={t.common.back}
        onAction={goBack}
        testID="profile-not-found"
      />
    </Screen>
  )
}

function OtherProfile({ no }: { no: number }) {
  const q = useQuery({
    queryKey: socialKeys.profile(no),
    queryFn: () => social.profile(no),
    refetchOnMount: 'always',
  })
  const qc = useQueryClient()
  const [freshAfter, setFreshAfter] = useState(() => Date.now())
  const [busy, setBusy] = useState<DockAction | 'remove' | null>(null)
  const [actErr, setActErr] = useState<string | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [blockOpen, setBlockOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)

  const busyRef = useRef(false)
  const aliveRef = useRef(true)
  const blockOpenedAtRef = useRef(0)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  // Öz nömrəsi ilə açıldıqda öz profil ekranına yönləndirilir.
  const isSelf = q.data?.relation === 'self'
  useEffect(() => {
    if (isSelf) router.replace('/profile')
  }, [isSelf])

  if (q.isLoading) {
    return (
      <Screen back title={t.profile.title}>
        <Loading />
      </Screen>
    )
  }

  if (q.error) {
    if (q.error instanceof ApiFailure && q.error.status === 404) {
      return <NotFound />
    }
    const errMessage = errorMessage(q.error) || t.system.profileFailed
    return (
      <Screen back title={t.profile.title}>
        <ErrorBox message={errMessage} onRetry={() => { void q.refetch() }} />
      </Screen>
    )
  }

  if (!q.data || isSelf) {
    return (
      <Screen back title={t.profile.title}>
        <Loading />
      </Screen>
    )
  }

  const p = q.data
  const { card, stats, milestones, friends_count } = p
  const username = card.username ? `@${card.username}` : null
  const fresh = q.dataUpdatedAt >= freshAfter
  const badge = relationBadge(p.relation, p.friends_since)
  const bodyKind = profileBody(p)
  const { dock: dockActs, sheet: sheetActs } = splitRelationActions(relationActions(p.relation))

  const list = milestones ?? []
  const visible = showAll ? list : list.slice(0, MILESTONE_PREVIEW)
  const streakCur = stats ? stats.streak_current : 0
  const streakTitle = streakCur > 0 ? t.diary.streak(streakCur) : t.profile.noStreak
  const streakLongest = stats ? t.profile.longest(stats.streak_longest) : ''
  const streakLabel = `${streakTitle}. ${streakLongest}`

  const runAction = async (kind: DockAction | 'remove', fn: () => Promise<void>) => {
    if (busyRef.current) return
    const startedAt = Date.now()
    busyRef.current = true
    setBusy(kind)
    setActErr(null)
    try {
      await fn()
      if (aliveRef.current) setFreshAfter(startedAt)
    } catch (e) {
      if (aliveRef.current) setActErr(errorMessage(e))
    } finally {
      busyRef.current = false
      if (aliveRef.current) setBusy(null)
    }
  }

  const onRequest = () =>
    runAction('request', async () => {
      const r = await social.request(no)
      await invalidateAfter(qc, { kind: 'request', no, relation: r.relation })
      await qc.invalidateQueries({ queryKey: ['search'] })
      AccessibilityInfo.announceForAccessibility(
        r.relation === 'friend' ? t.friends.nowFriends : t.friends.sentA11y,
      )
    })

  const onCancel = () =>
    runAction('cancel', async () => {
      const r = await social.cancel(no)
      await invalidateAfter(qc, { kind: 'cancel', no, relation: r.relation })
      await qc.invalidateQueries({ queryKey: ['search'] })
      AccessibilityInfo.announceForAccessibility(t.friends.cancelledA11y)
    })

  const onRespond = (accept: boolean) =>
    runAction(accept ? 'accept' : 'decline', async () => {
      const r = await social.respond(no, accept)
      await invalidateAfter(qc, { kind: 'respond', no, relation: r.relation })
      await qc.invalidateQueries({ queryKey: ['search'] })
      AccessibilityInfo.announceForAccessibility(
        accept ? t.friends.acceptedA11y(card.name) : t.friends.declinedA11y,
      )
    })

  const onUnblock = () =>
    runAction('unblock', async () => {
      await social.block(no, false)
      await invalidateAfter(qc, { kind: 'block', no })
      await qc.invalidateQueries({ queryKey: ['search'] })
      AccessibilityInfo.announceForAccessibility(t.profile.unblockedA11y)
    })

  const onRemove = () =>
    runAction('remove', async () => {
      await social.remove(no)
      await invalidateAfter(qc, { kind: 'remove', no, relation: 'none' })
      await qc.invalidateQueries({ queryKey: ['search'] })
      AccessibilityInfo.announceForAccessibility(t.profile.removedA11y)
      if (aliveRef.current) setRemoveOpen(false)
    })

  const closeRemove = () => {
    if (busyRef.current) return
    setRemoveOpen(false)
  }

  let dockButtons: ReactNode = null
  if (dockActs.includes('accept') && dockActs.includes('decline')) {
    dockButtons = (
      <View style={styles.dockRow}>
        <Button
          variant="quiet"
          testID="friend-decline"
          label={t.friends.decline}
          style={styles.declineBtn}
          loading={busy === 'decline'}
          disabled={busy !== null}
          onPress={() => { void onRespond(false) }}
        />
        <Button
          testID="friend-accept"
          icon="check"
          label={t.friends.accept}
          style={styles.acceptBtn}
          loading={busy === 'accept'}
          disabled={busy !== null}
          onPress={() => { void onRespond(true) }}
        />
      </View>
    )
  } else if (dockActs[0] === 'request') {
    dockButtons = (
      <Button
        testID="friend-request"
        icon="userPlus"
        label={t.friends.request}
        style={styles.primaryBtn}
        loading={busy === 'request'}
        disabled={busy !== null}
        onPress={() => { void onRequest() }}
      />
    )
  } else if (dockActs[0] === 'cancel') {
    dockButtons = (
      <Button
        variant="quiet"
        testID="friend-cancel"
        label={t.friends.cancel}
        loading={busy === 'cancel'}
        disabled={busy !== null}
        onPress={() => { void onCancel() }}
      />
    )
  } else if (dockActs[0] === 'unblock') {
    dockButtons = (
      <Button
        variant="ghost"
        testID="unblock"
        label={t.abuse.unblock}
        loading={busy === 'unblock'}
        disabled={busy !== null}
        onPress={() => { void onUnblock() }}
      />
    )
  }

  const dock = fresh && (dockButtons || actErr) ? (
    <Dock>
      <ErrorBox message={actErr} />
      {dockButtons}
    </Dock>
  ) : undefined

  return (
    <Screen
      back
      title=""
      right={
        fresh ? (
          <IconButton
            testID="profile-more"
            icon="more"
            label={t.common.more}
            disabled={busy !== null}
            onPress={() => { if (busy === null) setMoreOpen(true) }}
          />
        ) : undefined
      }
      dock={dock}
    >
      <View style={styles.header}>
        <Avatar size={72} uri={card.avatar_url} name={card.name} premium={card.premium} />
        <View style={styles.headerCol}>
          <NameLine card={card} level={2} h1 />
          {username ? <P dim>{username}</P> : null}
          <View style={styles.selfStart}>
            <CopyId no={card.no} testID="copy-id" />
          </View>
        </View>
      </View>

      {fresh ? (
        <>
          {badge ? <Badge tone={badge.tone} icon={badge.icon} label={badge.label} /> : null}

          {bodyKind === 'full' ? (
            <>
              {stats ? (
                <>
                  <Card testID="streak-card" tone={streakCur > 0 ? 'gold' : 'plain'}>
                    <View style={styles.streakRow} accessible accessibilityLabel={streakLabel}>
                      <MilestoneIcon kind="streak" />
                      <View style={styles.streakCol}>
                        <H level={2} look={3}>{streakTitle}</H>
                        <P dim small>{streakLongest}</P>
                      </View>
                    </View>
                  </Card>

                  <Card testID="stats">
                    <StatGrid
                      items={[
                        { value: fmtInt(stats.answered_total), label: t.profile.statSolved },
                        { value: fmtInt(stats.tests_finished), label: t.profile.statTests },
                        { value: fmtStudy(stats.study_minutes), label: t.profile.statStudy },
                        { value: fmtInt(stats.konspekt_opened), label: t.profile.statKonspekt },
                      ]}
                    />
                  </Card>
                </>
              ) : null}

              <P dim>{t.friends.count(friends_count ?? 0)}</P>

              <Section title={t.profile.milestones} testID="milestones">
                {list.length === 0 ? (
                  <P dim>{t.profile.otherNoMilestones}</P>
                ) : (
                  <>
                    <Group>
                      {visible.map((m) => (
                        <ListRow
                          key={m.id}
                          icon={milestoneIconName(m.kind)}
                          title={msTitle(m)}
                          sub={fmtDate(m.at)}
                        />
                      ))}
                    </Group>
                    {list.length > MILESTONE_PREVIEW && !showAll ? (
                      <Button
                        variant="quiet"
                        testID="milestones-all"
                        label={t.common.showAll(list.length)}
                        onPress={() => setShowAll(true)}
                      />
                    ) : null}
                  </>
                )}
              </Section>
            </>
          ) : bodyKind === 'private' ? (
            <Empty
              icon="lock"
              title={t.profile.privateTitle}
              sub={p.relation === 'outgoing' ? t.profile.privateSentSub : t.profile.privateSub}
              testID="profile-private"
            />
          ) : (
            <Empty
              icon="ban"
              title={t.profile.blockedTitle}
              sub={t.profile.blockedSub}
              testID="profile-blocked"
            />
          )}

          <Sheet
            visible={moreOpen}
            onClose={() => setMoreOpen(false)}
            title={card.name}
            testID="profile-more-sheet"
          >
            <Group>
              {sheetActs.includes('remove') ? (
                <ListRow
                  testID="friend-remove"
                  icon="x"
                  title={t.friends.remove}
                  onPress={() => {
                    setMoreOpen(false)
                    setActErr(null)
                    setRemoveOpen(true)
                  }}
                />
              ) : null}
              {p.relation !== 'self' ? (
                <ListRow
                  testID="profile-report"
                  icon="flag"
                  title={t.abuse.report}
                  onPress={() => {
                    setMoreOpen(false)
                    setReportOpen(true)
                  }}
                />
              ) : null}
              {sheetActs.includes('block') ? (
                <ListRow
                  testID="profile-block"
                  icon="ban"
                  title={t.abuse.block}
                  onPress={() => {
                    setMoreOpen(false)
                    blockOpenedAtRef.current = Date.now()
                    setBlockOpen(true)
                  }}
                />
              ) : null}
            </Group>
            <Button
              variant="quiet"
              testID="profile-more-cancel"
              label={t.common.cancel}
              onPress={() => setMoreOpen(false)}
            />
          </Sheet>

          <Sheet
            visible={removeOpen}
            onClose={closeRemove}
            title={t.friends.removeTitle(card.name)}
            testID="friend-remove-sheet"
          >
            <P dim>{t.friends.removeBody}</P>
            <ErrorBox message={actErr} />
            <Button
              variant="danger"
              testID="friend-remove-go"
              label={t.friends.remove}
              loading={busy === 'remove'}
              disabled={busy !== null}
              onPress={() => { void onRemove() }}
            />
            <Button
              variant="quiet"
              testID="friend-remove-cancel"
              label={t.common.cancel}
              onPress={closeRemove}
              disabled={busy === 'remove'}
            />
          </Sheet>

          <BlockSheet
            visible={blockOpen}
            card={card}
            onClose={() => setBlockOpen(false)}
            onDone={() => {
              setBlockOpen(false)
              setActErr(null)
              setFreshAfter(blockOpenedAtRef.current || Date.now())
            }}
          />

          <ReportSheet
            visible={reportOpen}
            target={{
              kind: 'profile',
              target: card.no,
              name: card.name,
              card: p.relation === 'blocked_by_me' ? undefined : card,
            }}
            onClose={() => setReportOpen(false)}
            onReported={() => {}}
          />
        </>
      ) : (
        <Loading />
      )}
    </Screen>
  )
}

export default function OtherProfileScreen() {
  const { no } = useLocalSearchParams<{ no: string }>()
  const n = parseProfileNoParam(no)
  if (n === null) return <NotFound />
  return <OtherProfile key={n} no={n} />
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    gap: space.lg,
    alignItems: 'center',
  },
  headerCol: {
    flex: 1,
    minWidth: 0,
    gap: space.xs,
  },
  selfStart: {
    alignSelf: 'flex-start',
  },
  streakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  streakCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  dockRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  declineBtn: {
    flex: 1,
  },
  acceptBtn: {
    flex: 2,
    minHeight: 54,
  },
  primaryBtn: {
    minHeight: 54,
  },
})
