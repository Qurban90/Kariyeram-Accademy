/** Dostlar siyahısı (`/friends`): sorğulara keçid, ümumi say və sonsuz səhifələnən dost siyahısı. */
import { router } from 'expo-router'
import { useCallback } from 'react'
import { FriendList, type FriendItem } from '../../src/components/FriendList'
import { UserRow } from '../../src/components/social'
import { Badge, Empty, ErrorBox, Group, IconButton, ListRow, P, Screen } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { fmtDate } from '../../src/lib/dates'
import { useFriends, useSocialSummary } from '../../src/lib/social'

export default function FriendsScreen() {
  const q = useFriends('friends')
  const summary = useSocialSummary()

  const incoming = summary.data?.incoming
  const total = q.data?.pages[0]?.total
  const requestsSub = incoming !== undefined
    ? t.friends.requestsSub(incoming)
    : summary.isError
      ? t.friends.requestsFailed
      : t.common.loading

  const renderFriend = useCallback(
    (item: FriendItem) => (
      <UserRow
        testID={`friend-${item.card.no}`}
        card={item.card}
        sub={t.friends.sinceShort(fmtDate(item.since))}
        onPress={() => router.push({ pathname: '/profile/[no]', params: { no: String(item.card.no) } })}
      />
    ),
    [],
  )

  const header = (
    <>
      <Group>
        <ListRow
          testID="requests-open"
          icon="bell"
          title={t.friends.requests}
          sub={requestsSub}
          right={incoming !== undefined && incoming > 0 ? <Badge tone="gold" label={String(incoming)} /> : undefined}
          onPress={() => router.push('/friends/requests')}
        />
      </Group>
      {summary.isError && !summary.data ? (
        <ErrorBox message={t.friends.requestsFailed} onRetry={() => { void summary.refetch() }} />
      ) : null}
      {total !== undefined ? <P dim>{t.friends.count(total)}</P> : null}
    </>
  )

  const empty = (
    <Empty
      icon="users"
      title={t.friends.empty}
      sub={t.friends.emptySub}
      action={t.friends.find}
      onAction={() => router.push('/friends/find')}
      testID="friends-empty"
    />
  )

  return (
    <Screen
      back
      title={t.friends.title}
      scroll={false}
      padded={false}
      right={
        <IconButton
          testID="friends-add"
          icon="userPlus"
          label={t.friends.find}
          onPress={() => router.push('/friends/find')}
        />
      }
    >
      <FriendList
        kind="friends"
        query={q}
        header={header}
        empty={empty}
        renderItem={renderFriend}
      />
    </Screen>
  )
}
