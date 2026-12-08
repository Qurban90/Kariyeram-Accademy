/**
 * Bir bülleten hadisəsinin şərhlər ekranı (`/feed/[event]`): hadisə xülasəsi,
 * yuxarıda şərh yazma qutusu (idempotent `clientId` ilə) və ən yenidən köhnəyə şərh siyahısı.
 */
import { useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import { CommentRow, FeedCard } from '../../src/components/FeedCard'
import { Button, Card, Empty, ErrorBox, Field, Group, Loading, P, Screen, Text, useSheet } from '../../src/components/ui'
import { errorText, t } from '../../src/i18n/az'
import { ApiFailure } from '../../src/lib/api'
import { errorMessage } from '../../src/lib/errorMsg'
import { eventAbout } from '../../src/lib/eventAbout'
import { msShort } from '../../src/lib/milestones'
import {
  checkCommentBody,
  invalidateAfter,
  newClientId,
  social,
  socialKeys,
  useComments,
  useFeed,
  type NotificationPage,
} from '../../src/lib/social'
import { font, space, type Palette } from '../../src/theme'

const EVENT_RE = /^[1-9][0-9]{0,9}$/
const MAX_BODY = 300
const WARN_LEFT = 20

function goBack() {
  if (router.canGoBack()) router.back()
  else router.replace('/feed')
}

function CommentsScreen({ event, kind, level }: { event: number; kind?: string; level?: string }) {
  const s = useSheet(makeStyles)
  const qc = useQueryClient()
  const feed = useFeed()
  const list = useComments(event)

  const [body, setBody] = useState('')
  const [clientId, setClientId] = useState(() => newClientId())
  const [sending, setSending] = useState(false)
  const [sendErr, setSendErr] = useState<string | null>(null)
  const [sendGone, setSendGone] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const sendingRef = useRef(false)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  const item = useMemo(
    () => feed.data?.pages.flatMap((p) => p.items).find((x) => x.id === event),
    [feed.data, event],
  )
  const about = useMemo(
    () => eventAbout(event, qc.getQueryData<InfiniteData<NotificationPage, unknown>>(socialKeys.notifications()), kind, level),
    [qc, event, kind, level],
  )
  const comments = useMemo(
    () => list.data?.pages.flatMap((p) => p.items) ?? [],
    [list.data],
  )

  const gone = sendGone || (list.error instanceof ApiFailure && list.error.status === 404)
  const left = MAX_BODY - [...body].length

  // Limit serverlə eyni (Unicode kod nöqtələri ilə) yoxlanır; qəbul olunmayan artıq simvol `clientId`-ni yeniləmir.
  // Yeni mətn yeni şərh sayılır; redaktəsiz təkrar cəhddə eyni `clientId` qalır ki, dublikat yaranmasın.
  const onChange = (v: string) => {
    const chars = [...v]
    const next = chars.length > MAX_BODY ? chars.slice(0, MAX_BODY).join('') : v
    if (next === body) return
    setBody(next)
    setSendErr(null)
    setClientId(newClientId())
  }

  const send = async () => {
    if (blocked || sendingRef.current) return
    const c = checkCommentBody(body)
    if (!c.ok) {
      setSendErr(c.code === 'bad_body' ? t.comments.badBody : errorText('link_not_allowed'))
      return
    }
    sendingRef.current = true
    setSending(true)
    setSendErr(null)
    try {
      await social.comment(event, c.body, clientId)
      if (aliveRef.current) {
        setBody('')
        setClientId(newClientId())
        AccessibilityInfo.announceForAccessibility(t.comments.sentA11y)
      }
      await invalidateAfter(qc, { kind: 'comment', event })
    } catch (e) {
      if (!aliveRef.current) return
      if (e instanceof ApiFailure && e.code === 'not_found') {
        setSendGone(true)
      } else if (e instanceof ApiFailure && e.code === 'bad_body') {
        setSendErr(t.comments.badBody)
      } else {
        setSendErr(errorMessage(e))
      }
    } finally {
      sendingRef.current = false
      if (aliveRef.current) setSending(false)
    }
  }

  return (
    <Screen back keyboard title={t.comments.title}>
      {item ? (
        <FeedCard
          item={item}
          compact
          onBlocked={() => {
            setBlocked(true)
            void qc.invalidateQueries({ queryKey: socialKeys.comments(event) })
          }}
        />
      ) : about !== null ? (
        <Card>
          <P>{t.comments.about(msShort(about.kind, about.level))}</P>
        </Card>
      ) : null}

      {!gone ? (
        <View style={s.composer}>
          <Field
            testID="comment-input"
            label={t.comments.inputLabel}
            placeholder={t.comments.ph}
            multiline
            value={body}
            onChangeText={onChange}
            editable={!sending}
            style={s.input}
          />
          <View style={s.actionRow}>
            <Text
              testID="comment-count"
              accessibilityLiveRegion={left <= WARN_LEFT ? 'polite' : 'none'}
              style={[s.count, left <= WARN_LEFT && s.countWarn]}
            >
              {t.comments.left(left)}
            </Text>
            <Button
              testID="comment-send"
              icon="send"
              label={t.comments.send}
              disabled={!body.trim() || sending || blocked}
              loading={sending}
              onPress={() => { void send() }}
              style={s.sendBtn}
            />
          </View>
          <ErrorBox message={sendErr} />
        </View>
      ) : null}

      {gone ? (
        <Empty
          icon="alert"
          title={t.feed.eventGone}
          action={t.comments.backToFeed}
          onAction={goBack}
          testID="comments-gone"
        />
      ) : list.isLoading ? (
        <Loading />
      ) : list.error && !list.data ? (
        <ErrorBox
          message={errorMessage(list.error)}
          onRetry={() => { void list.refetch() }}
        />
      ) : (
        <>
          {list.isRefetchError && !list.isFetchNextPageError ? (
            <ErrorBox
              message={errorMessage(list.error)}
              onRetry={() => { void list.refetch() }}
            />
          ) : null}
          {comments.length === 0 ? (
            <Empty
              icon="chat"
              title={t.comments.emptyTitle}
              sub={t.comments.emptySub}
              testID="comments-empty"
            />
          ) : (
            <View style={s.listWrap}>
              <Group>
                {comments.map((c) => (
                  <CommentRow key={c.id} comment={c} event={event} />
                ))}
              </Group>
              {list.isFetchNextPageError && !list.isFetchingNextPage ? (
                <ErrorBox
                  message={errorMessage(list.error)}
                  onRetry={() => { void list.fetchNextPage() }}
                />
              ) : list.hasNextPage ? (
                <Button
                  variant="ghost"
                  testID="comments-more"
                  label={t.comments.older}
                  loading={list.isFetchingNextPage}
                  onPress={() => { void list.fetchNextPage() }}
                />
              ) : null}
            </View>
          )}
        </>
      )}
    </Screen>
  )
}

export default function EventCommentsScreen() {
  const { event, kind, level } = useLocalSearchParams<{ event?: string; kind?: string; level?: string }>()
  const eventId = typeof event === 'string' && EVENT_RE.test(event) ? Number(event) : null
  if (eventId === null) {
    return (
      <Screen back title={t.comments.title}>
        <Empty
          icon="alert"
          title={t.feed.eventGone}
          action={t.comments.backToFeed}
          onAction={goBack}
          testID="comments-gone"
        />
      </Screen>
    )
  }
  return (
    <CommentsScreen
      key={eventId}
      event={eventId}
      kind={typeof kind === 'string' ? kind : undefined}
      level={typeof level === 'string' ? level : undefined}
    />
  )
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  composer: {
    gap: space.md,
  },
  input: {
    minHeight: 88,
    textAlignVertical: 'top',
    paddingTop: space.md,
    paddingBottom: space.md,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  count: {
    color: colors.ivoryFaint,
    fontSize: font.tiny,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  countWarn: {
    color: colors.warn,
  },
  sendBtn: {
    minHeight: 54,
  },
  listWrap: {
    gap: space.md,
  },
})
