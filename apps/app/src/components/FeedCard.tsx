/**
 * Bülleten hadisə kartı: müəllif sətri, nailiyyət mətni, "Təbrik et" (like), şərhlərə keçid
 * və bloklama vərəqi. Şərh ekranında `compact` rejimində alt əməl sətri olmadan göstərilir.
 */
import { useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Pressable, StyleSheet, View, type AccessibilityProps } from 'react-native'
import { t } from '../i18n/az'
import { ApiFailure } from '../lib/api'
import { fmtInt, relTime } from '../lib/dates'
import { errorMessage } from '../lib/errorMsg'
import { tapSelect } from '../lib/haptics'
import { msSentence, msSub } from '../lib/milestones'
import { invalidateAfter, social, socialKeys, useLike, type FeedComment, type FeedItem } from '../lib/social'
import { font, radius, space, touch, type Palette } from '../theme'
import { Avatar } from './Avatar'
import { BlockSheet } from './BlockSheet'
import { ReportSheet } from './ReportSheet'
import { MilestoneIcon, NameLine, cardLabel, handleOf } from './social'
import { Button, Card, Divider, ErrorBox, Group, Icon, IconButton, ListRow, P, Sheet, Text, usePalette, useSheet } from './ui'

const LIKE_ERR_MS = 4000

/** Başqasının nailiyyətinə təbrik düyməsi; öz nailiyyətində yalnız say mətni göstərilir. */
function LikeButton({ item, onError }: { item: FeedItem; onError: (msg: string | null) => void }) {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  const like = useLike()
  const qc = useQueryClient()

  if (item.actor.me) {
    const ownText = t.feed.likesOwn(item.like_count)
    if (!ownText) return null
    return <Text style={s.ownLikes}>{ownText}</Text>
  }

  const liked = item.liked_by_me
  const onPress = () => {
    const next = !item.liked_by_me
    const expected = Math.max(0, item.like_count + (next ? 1 : -1))
    onError(null)
    if (next) tapSelect()
    AccessibilityInfo.announceForAccessibility(
      next ? t.feed.likedA11y(expected) : t.feed.unlikedA11y(expected),
    )
    like.mutate(
      { event: item.id, liked: next },
      {
        onError: (e) => {
          if (e instanceof ApiFailure && e.code === 'not_found') {
            onError(t.feed.eventGone)
            void qc.invalidateQueries({ queryKey: socialKeys.feed() })
            return
          }
          onError(
            e instanceof ApiFailure && e.code === 'rate_limited'
              ? errorMessage(e)
              : t.feed.likeFailed,
          )
        },
      },
    )
  }

  // `aria-pressed` vebdə (react-native-web) işləyir, amma RN 0.88 tiplərində ayrıca sahə deyil.
  const a11y: AccessibilityProps = Object.assign(
    {
      accessibilityRole: 'togglebutton' as const,
      accessibilityState: { checked: liked },
      accessibilityLabel: t.feed.like,
      accessibilityValue: { text: t.feed.likeCountA11y(item.like_count) },
    },
    { 'aria-pressed': liked },
  )

  return (
    <Pressable
      {...a11y}
      testID={`feed-like-${item.id}`}
      onPress={onPress}
      style={({ pressed }) => [
        s.likeBtn,
        liked ? s.likeBtnOn : s.likeBtnOff,
        pressed && (liked ? s.likePressedOn : s.pressed),
      ]}
    >
      <Icon
        name="star"
        size={18}
        color={liked ? colors.gold : colors.ivoryDim}
        strokeWidth={liked ? 2.2 : 1.75}
      />
      <View style={s.likeTextRow}>
        <Text style={liked ? s.likeTxtOn : s.likeTxtOff}>
          {liked ? t.feed.liked : t.feed.like}
        </Text>
        {item.like_count > 0 ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[liked ? s.likeTxtOn : s.likeTxtOff, s.tabular]}
          >
            {` · ${fmtInt(item.like_count)}`}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}

/** Siyahıda `memo`: başqa kartın təbriki və ya siyahının yenilənməsi dəyişməyən kartı yenidən çəkmir. */
export const FeedCard = memo(function FeedCard({
  item,
  compact,
  now,
  onBlocked,
}: {
  item: FeedItem
  compact?: boolean
  /** "5 dəq əvvəl" üçün indiki an; siyahı verir ki, yenilənəndə vaxtlar da dəyişsin. Yoxdursa çəkiliş anı. */
  now?: number
  onBlocked?: () => void
}) {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  const qc = useQueryClient()
  const [moreOpen, setMoreOpen] = useState(false)
  const [blockOpen, setBlockOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [likeErr, setLikeErr] = useState<string | null>(null)
  const errTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      if (errTimerRef.current !== null) {
        clearTimeout(errTimerRef.current)
        errTimerRef.current = null
      }
    }
  }, [])

  // Təbrik xətası 4 saniyə sonra özü silinir; yenisi gəlsə əvvəlki taymer ləğv olunur.
  const handleLikeErr = useCallback((msg: string | null) => {
    if (!aliveRef.current) return
    if (errTimerRef.current !== null) {
      clearTimeout(errTimerRef.current)
      errTimerRef.current = null
    }
    setLikeErr(msg)
    if (msg !== null) {
      errTimerRef.current = setTimeout(() => {
        errTimerRef.current = null
        if (aliveRef.current) setLikeErr(null)
      }, LIKE_ERR_MS)
    }
  }, [])

  const { actor } = item
  const sentence = msSentence(item.kind, item.level, item.payload, actor.me)
  const sub = msSub(item.kind, item.payload)
  const time = relTime(item.created_at, now)

  const openActor = () => {
    if (actor.me) {
      router.push('/profile')
    } else {
      router.push({ pathname: '/profile/[no]', params: { no: String(actor.no) } })
    }
  }

  return (
    <Card testID={`feed-${item.id}`}>
      <View style={s.headerRow}>
        <Avatar
          size={40}
          uri={actor.avatar_url}
          name={actor.name}
          premium={false}
          onPress={openActor}
          testID={`feed-actor-${item.id}`}
          label={t.feed.openProfile(actor.name)}
        />
        <View
          style={s.headerCol}
          accessible
          accessibilityLabel={`${cardLabel(actor)}. ${sentence}. ${time}`}
        >
          <NameLine card={actor} level={3} me={actor.me} />
          <Text style={s.rowSub}>{`${handleOf(actor)} · ${time}`}</Text>
        </View>
        {!actor.me ? (
          <IconButton
            testID={`feed-more-${item.id}`}
            icon="more"
            label={t.common.more}
            onPress={() => setMoreOpen(true)}
          />
        ) : null}
      </View>

      <View style={s.bodyRow}>
        <MilestoneIcon kind={item.kind} />
        <View style={s.bodyCol}>
          <Text testID={`feed-text-${item.id}`} style={s.sentence}>
            {sentence}
          </Text>
          {sub !== null ? <P dim small>{sub}</P> : null}
        </View>
      </View>

      {!compact ? (
        <>
          <Divider />
          <View style={s.actionRow}>
            <LikeButton item={item} onError={handleLikeErr} />
            <Pressable
              testID={`feed-comments-${item.id}`}
              accessibilityRole="button"
              accessibilityLabel={t.feed.commentsA11y(item.comment_count)}
              onPress={() =>
                router.push({ pathname: '/feed/[event]', params: { event: String(item.id) } })
              }
              style={({ pressed }) => [s.commentBtn, pressed && s.pressed]}
            >
              <Icon name="chat" size={18} color={colors.ivoryDim} />
              <Text style={s.commentTxt}>
                {item.comment_count > 0 ? t.feed.comments(item.comment_count) : t.feed.comment}
              </Text>
            </Pressable>
          </View>
          {likeErr !== null ? (
            <Text accessibilityLiveRegion="polite" style={s.likeErr}>
              {likeErr}
            </Text>
          ) : null}
        </>
      ) : null}

      {!actor.me ? (
        <>
          <Sheet
            visible={moreOpen}
            onClose={() => setMoreOpen(false)}
            title={actor.name}
            testID="feed-more-sheet"
          >
            <Group>
              <ListRow
                testID="feed-report"
                icon="flag"
                title={t.abuse.reportEvent}
                onPress={() => {
                  setMoreOpen(false)
                  setReportOpen(true)
                }}
              />
              <ListRow
                testID="feed-block"
                icon="ban"
                title={t.abuse.block}
                onPress={() => {
                  setMoreOpen(false)
                  setBlockOpen(true)
                }}
              />
            </Group>
            <Button
              variant="quiet"
              testID="feed-more-cancel"
              label={t.common.cancel}
              onPress={() => setMoreOpen(false)}
            />
          </Sheet>

          <BlockSheet
            visible={blockOpen}
            card={actor}
            onClose={() => setBlockOpen(false)}
            onBlocked={onBlocked}
            onDone={() => setBlockOpen(false)}
          />

          <ReportSheet
            visible={reportOpen}
            target={{ kind: 'event', target: item.id, name: item.actor.name, card: item.actor }}
            onClose={() => setReportOpen(false)}
            onReported={() => {
              void qc.invalidateQueries({ queryKey: socialKeys.feed() })
            }}
            onBlocked={onBlocked}
          />
        </>
      ) : null}
    </Card>
  )
})

/** Şərh siyahısında bir şərh sətri: müəllif, vaxt, mətn, silmə və ya bloklama vərəqləri. */
export function CommentRow({ comment, event }: { comment: FeedComment; event: number }) {
  const s = useSheet(makeStyles)
  const qc = useQueryClient()
  const [moreOpen, setMoreOpen] = useState(false)
  const [delOpen, setDelOpen] = useState(false)
  const [delErr, setDelErr] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [blockOpen, setBlockOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const deletingRef = useRef(false)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  const openAuthor = () => {
    if (comment.mine) {
      router.push('/profile')
    } else {
      router.push({ pathname: '/profile/[no]', params: { no: String(comment.author.no) } })
    }
  }

  const closeDel = () => {
    if (deletingRef.current) return
    setDelOpen(false)
    setDelErr(null)
  }

  const doDelete = async () => {
    if (deletingRef.current) return
    deletingRef.current = true
    setDeleting(true)
    setDelErr(null)
    try {
      await social.deleteComment(comment.id)
      await invalidateAfter(qc, { kind: 'deleteComment', event })
      if (aliveRef.current) setDelOpen(false)
    } catch (e) {
      if (aliveRef.current) setDelErr(errorMessage(e))
    } finally {
      deletingRef.current = false
      if (aliveRef.current) setDeleting(false)
    }
  }

  return (
    <View style={s.commentRow} testID={`comment-${comment.id}`}>
      <Pressable
        testID={`comment-author-${comment.id}`}
        accessibilityRole="button"
        accessibilityLabel={t.feed.openProfile(comment.author.name)}
        onPress={openAuthor}
        style={s.commentAvatarHit}
      >
        <Avatar
          size={32}
          uri={comment.author.avatar_url}
          name={comment.author.name}
          premium={false}
        />
      </Pressable>
      <View style={s.commentCol}>
        <NameLine card={comment.author} level={3} me={comment.mine} />
        <Text style={s.commentTime}>{relTime(comment.created_at)}</Text>
        <Text selectable style={s.commentBody}>
          {comment.body}
        </Text>
      </View>
      <IconButton
        testID={`comment-more-${comment.id}`}
        icon="more"
        label={t.common.more}
        onPress={() => setMoreOpen(true)}
      />

      <Sheet
        visible={moreOpen}
        onClose={() => setMoreOpen(false)}
        title={t.comments.title}
        testID="comment-more-sheet"
      >
        <Group>
          {comment.mine ? (
            <ListRow
              testID="comment-delete"
              icon="x"
              title={t.comments.delete}
              onPress={() => {
                setMoreOpen(false)
                setDelErr(null)
                setDelOpen(true)
              }}
            />
          ) : null}
          {!comment.mine ? (
            <ListRow
              testID="comment-report"
              icon="flag"
              title={t.abuse.report}
              onPress={() => {
                setMoreOpen(false)
                setReportOpen(true)
              }}
            />
          ) : null}
          {!comment.mine ? (
            <ListRow
              testID="comment-block"
              icon="ban"
              title={t.abuse.block}
              onPress={() => {
                setMoreOpen(false)
                setBlockOpen(true)
              }}
            />
          ) : null}
        </Group>
        <Button
          variant="quiet"
          testID="comment-more-cancel"
          label={t.common.cancel}
          onPress={() => setMoreOpen(false)}
        />
      </Sheet>

      {comment.mine ? (
        <Sheet
          visible={delOpen}
          onClose={closeDel}
          title={t.comments.deleteTitle}
          testID="comment-delete-sheet"
        >
          <P dim>{t.comments.deleteBody}</P>
          <ErrorBox message={delErr} />
          <Button
            variant="danger"
            testID="comment-delete-go"
            label={t.common.delete}
            loading={deleting}
            disabled={deleting}
            onPress={() => { void doDelete() }}
          />
          <Button
            variant="quiet"
            testID="comment-delete-cancel"
            label={t.common.cancel}
            disabled={deleting}
            onPress={closeDel}
          />
        </Sheet>
      ) : (
        <>
          <BlockSheet
            visible={blockOpen}
            card={comment.author}
            onClose={() => setBlockOpen(false)}
            onDone={() => {
              setBlockOpen(false)
              void qc.invalidateQueries({ queryKey: socialKeys.comments(event) })
            }}
          />
          <ReportSheet
            visible={reportOpen}
            target={{ kind: 'comment', target: comment.id, name: comment.author.name, card: comment.author }}
            onClose={() => setReportOpen(false)}
            onReported={() => {
              void qc.invalidateQueries({ queryKey: ['comments', event] })
            }}
          />
        </>
      )}
    </View>
  )
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'center',
  },
  headerCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowSub: {
    color: colors.ivoryDim,
    fontSize: font.small,
    lineHeight: 19,
  },
  bodyRow: {
    flexDirection: 'row',
    gap: space.md,
    marginTop: space.sm,
    alignItems: 'center',
  },
  bodyCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  sentence: {
    color: colors.ivory,
    fontSize: font.h3,
    lineHeight: 23,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.sm,
    flexWrap: 'wrap',
  },
  likeBtn: {
    minHeight: touch,
    minWidth: touch,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  likeBtnOn: {
    backgroundColor: colors.goldWash,
    borderColor: colors.goldLine,
  },
  likeBtnOff: {
    borderColor: colors.lineStrong,
  },
  likePressedOn: {
    opacity: 0.85,
  },
  likeTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  likeTxtOn: {
    color: colors.goldBright,
    fontSize: font.small,
    fontWeight: '600',
  },
  likeTxtOff: {
    color: colors.ivory,
    fontSize: font.small,
    fontWeight: '500',
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  ownLikes: {
    color: colors.ivoryDim,
    fontSize: font.small,
    fontVariant: ['tabular-nums'],
  },
  commentBtn: {
    minHeight: touch,
    minWidth: touch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    marginLeft: 'auto',
  },
  commentTxt: {
    color: colors.ivoryDim,
    fontSize: font.small,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    backgroundColor: colors.surfaceHi,
  },
  likeErr: {
    color: colors.bad,
    fontSize: font.small,
  },
  commentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.md,
  },
  commentAvatarHit: {
    width: 44,
    height: 44,
    margin: -6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  commentTime: {
    color: colors.ivoryDim,
    fontSize: font.tiny,
    lineHeight: 16,
  },
  commentBody: {
    color: colors.ivory,
    fontSize: font.body,
    lineHeight: 22,
    marginTop: 2,
  },
})
