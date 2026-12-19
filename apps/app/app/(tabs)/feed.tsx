/**
 * Bülleten tab ekranı: dostların və öz nailiyyətlərinin sonsuz siyahısı, bildiriş zəngi,
 * məxfilik/dost tapma qeydləri, ilk yükləmə skeleti və xəta/boş vəziyyətlər.
 */
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View, type ListRenderItemInfo } from 'react-native'
import { FeedCard } from '../../src/components/FeedCard'
import { Button, Card, Empty, ErrorBox, Group, IconButton, ListRow, P, Screen, Text, usePalette, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { errorMessage } from '../../src/lib/errorMsg'
import { useSettings } from '../../src/lib/settings'
import { nextCompact, setTabCompact } from '../../src/lib/tabBarMode'
import { useFeed, useMyProfile, useSocialSummary, type FeedItem } from '../../src/lib/social'
import { space, type Palette } from '../../src/theme'

const FEED_STALE_MS = 30_000
const SKELETON_ROWS = [0, 1, 2] as const

const keyOf = (item: FeedItem): string => String(item.id)

/** Yuxarı sağdakı bildiriş düyməsi və oxunmamış say nişanı (nişan ekran oxuyucusundan gizlidir). */
function BellButton() {
  const s = useSheet(makeStyles)
  const unread = useSocialSummary().data?.unread ?? 0

  return (
    <View style={s.bellWrap}>
      <IconButton
        testID="open-notifications"
        icon="bell"
        label={unread > 0 ? t.notif.openA11y(unread) : t.notif.title}
        onPress={() => router.push('/notifications')}
      />
      {unread > 0 ? (
        <View
          style={s.count}
          pointerEvents="none"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
        >
          <Text style={s.countTxt}>{unread > 99 ? '99+' : unread}</Text>
        </View>
      ) : null}
    </View>
  )
}

/** İlk yükləmə zamanı göstərilən animasiyasız statik kart skeleti. */
function FeedSkeleton() {
  const s = useSheet(makeStyles)
  return (
    <View
      style={s.skeleton}
      accessible
      accessibilityLabel={t.common.loading}
      accessibilityLiveRegion="polite"
    >
      {SKELETON_ROWS.map((i) => (
        <Card key={i}>
          <View style={s.skelRow}>
            <View style={s.skelCircle} />
            <View style={s.skelBars}>
              <View style={s.skelBarTop} />
              <View style={s.skelBarBot} />
            </View>
          </View>
        </Card>
      ))}
    </View>
  )
}

export default function FeedScreen() {
  const lastY = useRef(0)
  const compactNow = useRef(false)
  // Ekrandan çıxanda tab bar adi halına qayıdır (başqa tablarda yığcam qalmasın).
  useFocusEffect(useCallback(() => () => { compactNow.current = false; lastY.current = 0; setTabCompact(false) }, []))
  const colors = usePalette()
  const s = useSheet(makeStyles)
  const feed = useFeed()
  const me = useMyProfile()
  const settings = useSettings()
  const summary = useSocialSummary()

  const items = useMemo(
    () => feed.data?.pages.flatMap((p) => p.items) ?? [],
    [feed.data],
  )

  // Fokus yeniləməsində aktual `dataUpdatedAt` və `isFetching` oxunur, fokus effekti təkrar işə düşmür.
  const feedStateRef = useRef({ updatedAt: feed.dataUpdatedAt, fetching: feed.isFetching })
  useEffect(() => {
    feedStateRef.current = { updatedAt: feed.dataUpdatedAt, fetching: feed.isFetching }
  }, [feed.dataUpdatedAt, feed.isFetching])

  useFocusEffect(
    useCallback(() => {
      const { updatedAt, fetching } = feedStateRef.current
      if (!fetching && Date.now() - updatedAt > FEED_STALE_MS) {
        void feed.refetch()
      }
      void summary.refetch()
    }, [feed.refetch, summary.refetch]),
  )

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<FeedItem>) => <FeedCard item={item} />,
    [],
  )

  const handleEndReached = useCallback(() => {
    if (feed.hasNextPage && !feed.isFetchingNextPage && !feed.isFetchNextPageError) {
      void feed.fetchNextPage()
    }
  }, [feed.fetchNextPage, feed.hasNextPage, feed.isFetchNextPageError, feed.isFetchingNextPage])

  const friendsCount = me.data?.friends_count
  const showHiddenNote = settings.data?.show_in_feed === false
  const showFindFriends = friendsCount === 0 && items.length > 0
  const showRefetchErr = feed.isRefetchError && items.length > 0
  const hasHeader = showHiddenNote || showFindFriends || showRefetchErr

  const headerEl = hasHeader ? (
    <View style={s.header}>
      {showHiddenNote ? (
        <Group>
          <ListRow
            testID="feed-hidden-note"
            icon="lock"
            title={t.feed.hiddenTitle}
            sub={t.feed.hiddenSub}
            onPress={() => router.push('/settings/privacy')}
          />
        </Group>
      ) : null}
      {showFindFriends ? (
        <Group>
          <ListRow
            testID="feed-find-friends"
            icon="userPlus"
            title={t.feed.findTitle}
            sub={t.feed.findSub}
            onPress={() => router.push('/friends/find')}
          />
        </Group>
      ) : null}
      {showRefetchErr ? (
        <ErrorBox
          message={errorMessage(feed.error)}
          onRetry={() => { void feed.refetch() }}
        />
      ) : null}
    </View>
  ) : undefined

  const emptyEl = feed.isLoading ? (
    <FeedSkeleton />
  ) : feed.error && !feed.data ? (
    <Empty
      icon="alert"
      title={t.feed.errorTitle}
      sub={errorMessage(feed.error)}
      action={t.common.retry}
      onAction={() => { void feed.refetch() }}
      testID="feed-error"
    />
  ) : friendsCount === 0 ? (
    <View style={s.emptyStack}>
      <Empty
        icon="users"
        title={t.feed.noFriendsTitle}
        sub={t.feed.noFriendsSub}
        action={t.friends.find}
        onAction={() => router.push('/friends/find')}
        testID="feed-empty-friends"
      />
      <Button
        variant="quiet"
        icon="qr"
        testID="feed-empty-qr"
        label={t.qr.mine}
        onPress={() => router.push('/qr')}
      />
    </View>
  ) : (
    <Empty
      icon="trophy"
      title={t.feed.noEventsTitle}
      sub={t.feed.noEventsSub}
      action={t.feed.goSolve}
      onAction={() => router.navigate('/')}
      testID="feed-empty-events"
    />
  )

  const footerEl = feed.isFetchingNextPage ? (
    <View style={s.footerSpin} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.gold} />
    </View>
  ) : feed.isFetchNextPageError ? (
    <ErrorBox
      message={errorMessage(feed.error)}
      onRetry={() => { void feed.fetchNextPage() }}
    />
  ) : !feed.hasNextPage && items.length > 0 && !feed.isLoading ? (
    <P dim small testID="feed-end" style={s.endTxt}>
      {t.feed.end}
    </P>
  ) : undefined

  return (
    <Screen
      tab
      avatar
      title={t.feed.title}
      scroll={false}
      padded={false}
      right={<BellButton />}
    >
      <FlatList
        style={s.list}
        data={items}
        keyExtractor={keyOf}
        renderItem={renderItem}
        ListHeaderComponent={headerEl}
        ListEmptyComponent={emptyEl}
        ListFooterComponent={footerEl}
        contentContainerStyle={s.content}
        onEndReachedThreshold={0.5}
        onEndReached={handleEndReached}
        // Uzun lent: aşağı sürüşəndə tab bar yığcamlaşır, yuxarı sürüşəndə qayıdır.
        scrollEventThrottle={32}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y
          compactNow.current = nextCompact(lastY.current, y, compactNow.current)
          setTabCompact(compactNow.current)
          lastY.current = y
        }}
        refreshControl={
          <RefreshControl
            refreshing={feed.isRefetching && !feed.isFetchingNextPage}
            onRefresh={() => { void feed.refetch() }}
            tintColor={colors.gold}
            colors={[colors.gold]}
          />
        }
      />
    </Screen>
  )
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  bellWrap: {
    position: 'relative',
  },
  count: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
  },
  countTxt: {
    color: colors.onGold,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  list: {
    flex: 1,
  },
  content: {
    padding: space.lg,
    gap: space.md,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: space.xxl,
  },
  header: {
    gap: space.md,
    marginBottom: space.md,
  },
  emptyStack: {
    gap: space.md,
  },
  skeleton: {
    gap: space.md,
  },
  skelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  skelCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceHi,
    flexShrink: 0,
  },
  skelBars: {
    flex: 1,
    gap: space.sm,
  },
  skelBarTop: {
    height: 12,
    width: '60%',
    borderRadius: 6,
    backgroundColor: colors.surfaceHi,
  },
  skelBarBot: {
    height: 16,
    width: '85%',
    borderRadius: 6,
    backgroundColor: colors.surfaceHi,
  },
  footerSpin: {
    paddingVertical: space.md,
    alignItems: 'center',
  },
  endTxt: {
    textAlign: 'center',
  },
})
