/**
 * Dostlar və dostluq sorğuları ekranları üçün ortaq sonsuz siyahı (`FlatList`).
 * Sətirləri tək qruplaşdırılmış səth kimi göstərir (`ui.tsx` → `Group` görünüşü) və səhifələmə,
 * ilk yükləmə, növbəti səhifə xətası və `bad_cursor` bərpasını idarə edir.
 */
import { useCallback, useEffect, useMemo, useRef, type ReactElement, type ReactNode } from 'react'
import { ActivityIndicator, FlatList, StyleSheet, View, type ListRenderItemInfo } from 'react-native'
import { ApiFailure } from '../lib/api'
import { errorMessage } from '../lib/errorMsg'
import type { FriendKind, FriendPage, useFriends } from '../lib/social'
import { radius, space, type Palette } from '../theme'
import { ErrorBox, Loading, usePalette, useSheet } from './ui'

export type FriendItem = FriendPage['items'][number]
export type FriendsQuery = ReturnType<typeof useFriends>

const keyOf = (item: FriendItem): string => String(item.card.no)

/** Qruplaşdırılmış sətirlər arasında incə ayırıcı xətt (`ui.tsx` → `groupLine` rəngi). */
function RowSeparator() {
  const s = useSheet(makeStyles)
  return (
    <View style={s.sepWrap}>
      <View style={s.sepLine} />
    </View>
  )
}

export function FriendList({
  kind,
  query,
  header,
  empty,
  renderItem,
  extraData,
}: {
  kind: FriendKind
  query: FriendsQuery
  header?: ReactNode
  empty: ReactElement
  renderItem: (item: FriendItem) => ReactNode
  extraData?: unknown
}) {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  const retriedRef = useRef<Set<string>>(new Set())

  const { data, error, isLoading, isFetching, isFetchingNextPage, isFetchNextPageError, hasNextPage, fetchNextPage, refetch } = query
  const badCursor = error instanceof ApiFailure && error.code === 'bad_cursor'

  // Kursor köhnəlibsə (`bad_cursor`), siyahını bir dəfə başdan yeniləyirik (sonsuz dövrə düşmədən).
  useEffect(() => {
    if (badCursor) {
      if (!retriedRef.current.has(kind)) {
        retriedRef.current.add(kind)
        void refetch()
      }
    } else if (!isFetching) {
      retriedRef.current.delete(kind)
    }
  }, [badCursor, isFetching, kind, refetch])

  const items = useMemo<FriendItem[]>(
    // Gözlənilməz formalı səhifədə (`items` yoxdur) dost siyahısı çökməsin (D-304).
    () => data?.pages.flatMap((p) => p?.items ?? []) ?? [],
    [data],
  )

  const listExtra = useMemo(
    () => ({ count: items.length, extraData }),
    [items.length, extraData],
  )

  const renderRow = useCallback(
    ({ item, index }: ListRenderItemInfo<FriendItem>) => (
      <View
        style={[
          s.row,
          index === 0 && s.rowFirst,
          index === items.length - 1 && s.rowLast,
        ]}
      >
        {renderItem(item)}
      </View>
    ),
    [items.length, renderItem, s],
  )

  const handleEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage && !error) {
      void fetchNextPage()
    }
  }, [error, fetchNextPage, hasNextPage, isFetchingNextPage])

  // İlk yükləmə və ya ilkin xəta zamanı başlıq yuxarıda qalır, siyahı yerində Loading/ErrorBox göstərilir.
  if (isLoading || (!data && !error)) {
    return (
      <View style={s.stateWrap}>
        {header ? <View style={s.headerInner}>{header}</View> : null}
        <Loading />
      </View>
    )
  }

  if (error && !data) {
    return (
      <View style={s.stateWrap}>
        {header ? <View style={s.headerInner}>{header}</View> : null}
        <ErrorBox message={errorMessage(error)} onRetry={() => { void refetch() }} />
      </View>
    )
  }

  const headerEl = header ? <View style={s.headerList}>{header}</View> : undefined

  const footerEl = isFetchingNextPage ? (
    <View style={s.footerSpin} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.gold} />
    </View>
  ) : error ? (
    <View style={s.footerErr}>
      <ErrorBox
        message={errorMessage(error)}
        onRetry={() => {
          if (isFetchNextPageError) void fetchNextPage()
          else void refetch()
        }}
      />
    </View>
  ) : undefined

  return (
    <FlatList
      style={s.list}
      data={items}
      extraData={listExtra}
      keyExtractor={keyOf}
      renderItem={renderRow}
      ItemSeparatorComponent={RowSeparator}
      ListHeaderComponent={headerEl}
      ListEmptyComponent={empty}
      ListFooterComponent={footerEl}
      contentContainerStyle={s.content}
      onEndReached={handleEndReached}
      onEndReachedThreshold={0.5}
      initialNumToRender={12}
      windowSize={9}
    />
  )
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  list: {
    flex: 1,
  },
  content: {
    padding: space.lg,
    paddingBottom: space.xxl,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
  },
  stateWrap: {
    flex: 1,
    padding: space.lg,
    paddingBottom: space.xxl,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
    gap: space.md,
  },
  headerInner: {
    gap: space.md,
  },
  headerList: {
    gap: space.md,
    marginBottom: space.md,
  },
  row: {
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  rowFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
  },
  rowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: radius.md,
    borderBottomRightRadius: radius.md,
  },
  sepWrap: {
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.line,
  },
  sepLine: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginLeft: space.lg,
  },
  footerSpin: {
    marginTop: space.md,
    paddingVertical: space.md,
    alignItems: 'center',
  },
  footerErr: {
    marginTop: space.md,
  },
})
