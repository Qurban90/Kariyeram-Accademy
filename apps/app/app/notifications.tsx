/**
 * Tətbiqdaxili bildirişlər ekranı (`/notifications`): Bülletendəki zəng düyməsindən açılır.
 * Gələn dostluq sorğuları xülasəsi, sonsuz səhifələnən bildiriş siyahısı və ilk yükləmədə
 * avtomatik oxundu işarələnməsi.
 */
import { router } from 'expo-router'
import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from 'react-native'
import { Avatar } from '../src/components/Avatar'
import {
  Empty,
  ErrorBox,
  Group,
  ListRow,
  Loading,
  Screen,
  Text,
  usePalette,
  useSheet,
} from '../src/components/ui'
import { t } from '../src/i18n/az'
import { relTime } from '../src/lib/dates'
import { errorMessage } from '../src/lib/errorMsg'
import { msShort } from '../src/lib/milestones'
import {
  useNotifications,
  useReadNotifications,
  useSocialSummary,
  type MilestoneKind,
  type SocialNotification,
} from '../src/lib/social'
import { font, radius, space, type Palette } from '../src/theme'

const MIN_MS = 60_000
const keyOf = (n: SocialNotification): string => String(n.id)

/** Bildiriş hadisəsinin növünü tanınan nailiyyət növlərinə daraldan tip qoruyucusu. */
function isMilestoneKind(v: string): v is MilestoneKind {
  return v === 'solved' || v === 'streak' || v === 'exam' || v === 'topic_done'
}

/** Bildiriş növünə uyğun tam cümləni qaytarır (hamısı icraçının adı ilə başlayır). */
function notifSentence(n: SocialNotification): string {
  const name = n.actor.name
  switch (n.kind) {
    case 'friend_request':
      return t.notif.friendRequest(name)
    case 'friend_accept':
      return t.notif.friendAccept(name)
    case 'like':
      return t.notif.like(name, n.count)
    case 'comment':
      return t.notif.comment(name)
  }
}

/** Bülleten ekranına qayıdır (geri tarixçə yoxdursa birbaşa Bülleteni açır). */
function goToFeed() {
  if (router.canGoBack()) router.back()
  else router.replace('/feed')
}

/** Bir bildiriş sətri: bütün sətir toxunulur, oxunmamış bildirişlər qızılı vurğu ilə seçilir. */
const NotificationRow = memo(function NotificationRow({ n, read, now }: { n: SocialNotification; read: boolean; now: number }) {
  const s = useSheet(makeStyles)
  const name = n.actor.name
  const full = notifSentence(n)
  const rest = full.slice(name.length)
  const sub = n.kind === 'like'
    ? (n.event && isMilestoneKind(n.event.kind) ? msShort(n.event.kind, n.event.level) : '')
    : n.kind === 'comment'
      ? t.notif.preview(n.preview)
      : ''
  const time = relTime(n.created_at, now)
  const canOpen = n.kind === 'friend_request' || n.kind === 'friend_accept' || n.event !== null

  const onPress = () => {
    if (n.kind === 'friend_request' || n.kind === 'friend_accept') {
      router.push({ pathname: '/profile/[no]', params: { no: String(n.actor.no) } })
      return
    }
    if (n.event) {
      router.push({
        pathname: '/feed/[event]',
        params: {
          event: String(n.event.id),
          kind: n.event.kind,
          level: String(n.event.level),
        },
      })
    }
  }

  return (
    <Pressable
      testID={`notif-${n.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${read ? '' : t.notif.unreadA11y + '. '}${full}. ${sub ? sub + '. ' : ''}${time}`}
      disabled={!canOpen}
      aria-disabled={!canOpen}
      onPress={canOpen ? onPress : undefined}
      style={({ pressed }) => [
        s.row,
        !read && s.rowUnread,
        pressed && canOpen && s.rowPressed,
      ]}
    >
      {!read ? (
        <View
          style={s.unreadDot}
          pointerEvents="none"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
        />
      ) : null}
      <Avatar
        size={40}
        uri={n.actor.avatar_url}
        name={n.actor.name}
        premium={false}
      />
      <View style={s.col}>
        <Text style={s.sentence}>
          <Text style={s.actorName}>{name}</Text>
          {rest}
        </Text>
        {sub ? (
          <Text style={s.sub} numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
        <Text style={s.time}>{time}</Text>
      </View>
    </Pressable>
  )
})

export default function NotificationsScreen() {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  const q = useNotifications()
  const read = useReadNotifications()
  const incoming = useSocialSummary().data?.incoming

  // Bu ziyarətin ilk uğurlu yükləməsindəki oxunma vəziyyəti saxlanır ki, yeni bildirişlər dərhal solmasın.
  const firstRead = useRef<Map<number, boolean> | null>(null)
  const markedRef = useRef(false)
  const { mutate: markRead } = read

  const items = useMemo(
    // Gözlənilməz formalı səhifədə (`items` yoxdur) ekran çökməsin (D-304).
    () => q.data?.pages.flatMap((p) => p?.items ?? []) ?? [],
    [q.data],
  )

  // İlk səhifə uğurla gələndə ilkin oxunma vəziyyətini götürür və oxunmamış varsa bir dəfə oxundu göndərir.
  useEffect(() => {
    if (!q.data || q.error || q.isFetching) return
    const firstPage = q.data.pages[0]
    if (!firstPage) return
    if (firstRead.current === null) {
      firstRead.current = new Map(items.map((item) => [item.id, item.read]))
    }
    const newest = items[0]
    if (!markedRef.current && firstPage.unread > 0 && newest) {
      for (const item of items) {
        if (!firstRead.current.has(item.id)) {
          firstRead.current.set(item.id, item.read)
        }
      }
      markedRef.current = true
      markRead(newest.id)
    }
  }, [items, markRead, q.data, q.error, q.isFetching])

  // Vaxt yazıları yalnız siyahı yenilənəndə (dəqiqə dəqiqliyi ilə) dəyişir: dəyişməyən sətir yenidən çəkilmir (memo).
  const now = Math.floor(q.dataUpdatedAt / MIN_MS) * MIN_MS
  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<SocialNotification>) => (
      <NotificationRow
        n={item}
        read={firstRead.current?.get(item.id) ?? item.read}
        now={now}
      />
    ),
    [now],
  )

  const handleEndReached = useCallback(() => {
    if (q.hasNextPage && !q.isFetchingNextPage && !q.isFetchNextPageError) {
      void q.fetchNextPage()
    }
  }, [q.fetchNextPage, q.hasNextPage, q.isFetchNextPageError, q.isFetchingNextPage])

  const hasRequests = incoming !== undefined && incoming > 0
  const showRefetchErr = q.isRefetchError && !q.isFetchNextPageError && items.length > 0
  const headerEl = hasRequests || showRefetchErr ? (
    <View style={s.header}>
      {incoming !== undefined && incoming > 0 ? (
        <Group>
          <ListRow
            testID="notif-requests"
            icon="userPlus"
            title={t.friends.requests}
            sub={t.friends.requestsSub(incoming)}
            onPress={() => router.push('/friends/requests')}
          />
        </Group>
      ) : null}
      {showRefetchErr ? (
        <ErrorBox
          message={errorMessage(q.error)}
          onRetry={() => { void q.refetch() }}
        />
      ) : null}
    </View>
  ) : undefined

  const emptyEl = q.isLoading || (!q.data && !q.error) ? (
    <Loading />
  ) : q.error && !q.data ? (
    <Empty
      icon="alert"
      title={t.notif.title}
      sub={errorMessage(q.error)}
      action={t.common.retry}
      onAction={() => { void q.refetch() }}
      testID="notif-error"
    />
  ) : (
    <Empty
      icon="bell"
      title={t.notif.emptyTitle}
      sub={t.notif.emptySub}
      action={t.notif.toFeed}
      onAction={goToFeed}
      testID="notif-empty"
    />
  )

  const footerEl = q.isFetchingNextPage ? (
    <View style={s.footerSpin} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.gold} />
    </View>
  ) : q.isFetchNextPageError ? (
    <ErrorBox
      message={errorMessage(q.error)}
      onRetry={() => { void q.fetchNextPage() }}
    />
  ) : undefined

  return (
    <Screen back title={t.notif.title} scroll={false} padded={false}>
      <FlatList
        style={s.list}
        data={items}
        keyExtractor={keyOf}
        renderItem={renderItem}
        ListHeaderComponent={headerEl}
        ListEmptyComponent={emptyEl}
        ListFooterComponent={footerEl}
        contentContainerStyle={s.content}
        initialNumToRender={10}
        windowSize={9}
        onEndReachedThreshold={0.5}
        onEndReached={handleEndReached}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching && !q.isFetchingNextPage}
            onRefresh={() => { void q.refetch() }}
            tintColor={colors.gold}
            colors={[colors.gold]}
          />
        }
      />
    </Screen>
  )
}

const makeStyles = (colors: Palette) => StyleSheet.create({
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
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rowUnread: {
    backgroundColor: colors.goldWash,
    borderColor: colors.goldLine,
  },
  rowPressed: {
    backgroundColor: colors.surfaceHi,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    // Oxunmamış nişanı məna daşıyır: bəzək qızılısı (`gold`) açıq qızılı sətirdə 1.8:1 idi, `goldBright` 4.8:1-dir (D-701).
    backgroundColor: colors.goldBright,
    flexShrink: 0,
  },
  col: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  sentence: {
    color: colors.ivory,
    fontSize: font.body,
    lineHeight: 22,
  },
  actorName: {
    color: colors.ivory,
    fontWeight: '600',
  },
  sub: {
    color: colors.ivoryDim,
    fontSize: font.small,
    lineHeight: 19,
  },
  time: {
    color: colors.ivoryFaint,
    fontSize: font.tiny,
    lineHeight: 16,
  },
  footerSpin: {
    paddingVertical: space.md,
    alignItems: 'center',
  },
})
