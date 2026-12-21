/** Öz profil ekranı: başlıq, seriya, server statistikası, dostlara keçid, nailiyyətlər və ayarlar. */
import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Avatar } from '../../src/components/Avatar'
import { CopyId, MilestoneIcon, NameLine, StatGrid, milestoneIconName } from '../../src/components/social'
import {
  Badge, Button, Card, Empty, ErrorBox, Group, H, IconButton, ListRow, Loading, P, Screen, Section,
} from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { fmtDate, fmtInt, fmtStudy } from '../../src/lib/dates'
import { msTitle } from '../../src/lib/milestones'
import { isPremium } from '../../src/lib/premium'
import { useEnrollments } from '../../src/lib/queries'
import { selfCardFromAuth } from '../../src/lib/selfCard'
import { avatarUrl, useSettings } from '../../src/lib/settings'
import { useMyProfile, useSocialSummary, type ProfileView, type UserCard } from '../../src/lib/social'
import { colors, space } from '../../src/theme'

const MILESTONE_PREVIEW = 6

/** Kimliyə bağlı vərdiş: ilk açılışda seçilən hədəf profildə "Gələcək ..." kimi göstərilir (seçilməyibsə heç nə). */
const identityOf = (goal: string | undefined): string | null => (goal ? t.profile.identity[goal] ?? null : null)

/** Öz profilin kimlik başlığı və əsas düymələri (statistika yüklənməsə belə göstərilir). */
function ProfileHeader({ card, isPrivate, identity }: { card: UserCard; isPrivate: boolean; identity?: string | null }) {
  const username = card.username ? `@${card.username}` : null

  return (
    <>
      <View style={styles.header}>
        <Avatar size={72} uri={card.avatar_url} name={card.name} premium={card.premium} />
        <View style={styles.headerCol}>
          <NameLine card={card} level={2} />
          {identity ? <P small testID="profile-identity" style={styles.identity}>{identity}</P> : null}
          {username ? (
            <P dim>{username}</P>
          ) : (
            <Button
              small
              variant="quiet"
              testID="set-username"
              label={t.username.add}
              onPress={() => router.push('/settings/profile')}
              style={styles.selfStart}
            />
          )}
          <View style={styles.selfStart}>
            <CopyId no={card.no} testID="copy-id" />
          </View>
          {isPrivate ? <Badge icon="lock" label={t.profile.privateBadge} /> : null}
        </View>
      </View>

      <View style={styles.actions}>
        <Button
          variant="ghost"
          icon="pencil"
          testID="edit-profile"
          label={t.profile.edit}
          onPress={() => router.push('/settings/profile')}
          style={styles.actionBtn}
        />
        <Button
          variant="ghost"
          icon="qr"
          testID="my-qr"
          label={t.qr.mine}
          onPress={() => router.push('/qr')}
          style={styles.actionBtn}
        />
      </View>
    </>
  )
}

/** Serverdən gələn seriya, statistika, dostlar və nailiyyətlər bölməsi. */
function ProfileStats({
  data,
  incoming,
  showAll,
  onShowAll,
}: {
  data: ProfileView
  incoming: number
  showAll: boolean
  onShowAll: () => void
}) {
  const { stats, milestones, friends_count } = data
  const list = milestones ?? []
  const visible = showAll ? list : list.slice(0, MILESTONE_PREVIEW)

  const streakCur = stats ? stats.streak_current : 0
  const streakTitle = streakCur > 0 ? t.diary.streak(streakCur) : t.profile.noStreak
  const streakLongest = stats ? t.profile.longest(stats.streak_longest) : ''
  const streakLabel = `${streakTitle}. ${streakLongest}`

  return (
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
                { value: fmtInt(stats.answered_total), label: t.profile.statSolved, testID: 'stat-solved' },
                { value: fmtInt(stats.correct_total ?? 0), label: t.profile.statCorrect, testID: 'stat-correct' },
                { value: fmtStudy(stats.study_minutes), label: t.profile.statStudy, testID: 'stat-study' },
                { value: fmtInt(stats.konspekt_opened), label: t.profile.statKonspekt, testID: 'stat-konspekt' },
              ]}
            />
            <P dim small>{t.profile.testsFinished(stats.tests_finished)}</P>
          </Card>
        </>
      ) : null}

      <Group>
        <ListRow
          testID="friends-open"
          icon="users"
          title={t.friends.title}
          sub={t.friends.count(friends_count ?? 0)}
          right={incoming > 0 ? <Badge tone="gold" label={t.friends.incomingBadge(incoming)} /> : undefined}
          onPress={() => router.push('/friends')}
        />
        <ListRow
          testID="find-friends"
          icon="search"
          title={t.friends.find}
          sub={t.friends.findSub}
          onPress={() => router.push('/friends/find')}
        />
      </Group>

      <Section title={t.profile.milestones} testID="milestones">
        {list.length === 0 ? (
          <Empty
            icon="trophy"
            title={t.profile.noMilestones}
            sub={t.profile.noMilestonesSub}
            action={t.profile.goSolve}
            onAction={() => router.navigate('/')}
            testID="milestones-empty"
          />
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
                onPress={onShowAll}
              />
            ) : null}
          </>
        )}
      </Section>
    </>
  )
}

/** Profil: tab kimi (ADR 0013, alt paneldə) və ya köhnə `/profile` marşrutu kimi (geri düyməsi ilə) açılır. */
export function ProfileScreen({ tab }: { tab?: boolean }) {
  const [showAll, setShowAll] = useState(false)
  const { profile } = useAuth()
  const enr = useEnrollments()
  const me = useMyProfile()
  const summary = useSocialSummary()
  const settings = useSettings()

  const card: UserCard | null =
    me.data?.card ?? (profile ? selfCardFromAuth(profile, isPremium(enr.data, new Date()), avatarUrl(profile.avatar_path ?? null)) : null)
  const incoming = summary.data?.incoming ?? 0
  const isPrivate = settings.data?.is_private === true

  return (
    <Screen
      back={!tab}
      tab={tab}
      band={tab ? null : undefined}
      collapse={tab}
      title={t.profile.title}
      right={<IconButton testID="open-settings" icon="sliders" label={t.settings.title} onPress={() => router.push('/settings')} />}
    >
      {card ? <ProfileHeader card={card} isPrivate={isPrivate} identity={identityOf(profile?.study_prefs?.goal)} /> : <Loading />}

      {me.isLoading ? (
        card ? <Loading /> : null
      ) : me.error || !me.data ? (
        <ErrorBox message={t.profile.statsFailed} onRetry={() => { void me.refetch() }} />
      ) : (
        <ProfileStats
          data={me.data}
          incoming={incoming}
          showAll={showAll}
          onShowAll={() => setShowAll(true)}
        />
      )}

      <Group>
        <ListRow testID="open-feed" icon="feed" title={t.me.feed} sub={t.me.feedSub}
          right={incoming > 0 || (summary.data?.unread ?? 0) > 0 ? <Badge tone="bad" label={String((summary.data?.unread ?? 0) || incoming)} /> : undefined}
          onPress={() => router.push('/feed')} />
        <ListRow testID="open-pack" icon="key" title={t.me.pack} sub={t.me.packSub} onPress={() => router.push('/pack')} />
        <ListRow
          testID="open-settings-row"
          icon="sliders"
          title={t.settings.title}
          sub={t.settings.rowSub}
          onPress={() => router.push('/settings')}
        />
      </Group>
    </Screen>
  )
}

const styles = StyleSheet.create({
  identity: { color: colors.goldBright, fontWeight: '700' },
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
  actions: {
    flexDirection: 'row',
    gap: space.sm,
  },
  actionBtn: {
    flex: 1,
    // Dar ekranda (320 px) "Redaktə et" iki sətrə düşməsin (D-306).
    paddingHorizontal: space.md,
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
})

export default function Profile() {
  return <ProfileScreen />
}
