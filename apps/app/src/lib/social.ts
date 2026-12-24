/**
 * Sosial məlumat qatı: profil, axtarış, dostluq, bloklama, bülleten, like, şərh, şikayət, bildiriş
 * (CONTRACTS-WAVE-3, bölmə 5 və 6). Hamısı Edge API-dən (`call`, api.ts) keçir; başqa istifadəçiyə istinad yalnız
 * tələbə nömrəsi (`no`) ilədir, daxili UUID klientə gəlmir. İcazə, görünmə və saylar serverdədir: klient yalnız göstərir.
 *
 * UI üçün: funksiyalar `social.*`, sorğu hook-ları `use*`, keş açarları `socialKeys`, mutasiyadan sonra
 * `invalidateAfter`, optimist like `useLike` (geri qaytarma daxildir), bildirişləri oxundu etmək `useReadNotifications`.
 */
import { focusManager, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient, type QueryKey, type UseMutationOptions } from '@tanstack/react-query'
import * as Crypto from 'expo-crypto'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'
import { ApiFailure, call } from './api'
import { useAuth } from './auth'
import type { Profile } from './profileRead'
import { classifySearch } from './username'

// ---- Tiplər (bölmə 5.2; server cavabları) ----

/** Başqa istifadəçinin ictimai kartı. `name`: dost/açıq profil/özü üçün tam, qapalı profildə qısa ("Aysel M."). */
export type UserCard = { no: number; name: string; username: string | null; avatar_url: string | null; premium: boolean; role: 'teacher' | 'admin' | null; private: boolean }
/** Baxanın hədəfə münasibəti. "Hədəf məni bloklayıb / yoxdur" ayrıca vəziyyət deyil: server `404 not_found` qaytarır. */
export type Relation = 'self' | 'friend' | 'incoming' | 'outgoing' | 'none' | 'blocked_by_me'
/** `correct_total` yalnız `relation = 'self'` olanda rəqəmdir. `study_minutes = floor(study_ms / 60000)`. */
export type Stats = { answered_total: number; correct_total: number | null; study_minutes: number; konspekt_opened: number; tests_finished: number; active_days: number; streak_current: number; streak_longest: number; last_active_day: string | null; freeze_left?: number | null; freeze_today?: boolean | null }
export type MilestoneKind = 'solved' | 'streak' | 'exam' | 'topic_done'
export type Milestone = { id: number; kind: MilestoneKind; scope: string; level: number; payload: Record<string, unknown>; at: string }
/** `full: false` (qapalı profil, bloklanan): `stats`, `milestones`, `friends_count` null. */
export type ProfileView = { relation: Relation; card: UserCard; full: boolean; stats: Stats | null; milestones: Milestone[] | null; friends_count: number | null; friends_since: string | null }
export type FeedItem = { id: number; kind: MilestoneKind; level: number; payload: Record<string, unknown>; created_at: string; actor: UserCard & { me: boolean }; like_count: number; liked_by_me: boolean; comment_count: number }
/** Kontraktda `Comment` (DOM tipi ilə toqquşmasın deyə bu adla). */
export type FeedComment = { id: number; author: UserCard; body: string; created_at: string; mine: boolean }
export type NotificationKind = 'friend_request' | 'friend_accept' | 'like' | 'comment'
/** Kontraktda `Notification` (DOM tipi ilə toqquşmasın deyə bu adla). `preview`: şərhin ilk 80 simvolu (yalnız `comment`). */
export type SocialNotification = { id: number; kind: NotificationKind; actor: UserCard; count: number; event: { id: number; kind: string; level: number } | null; preview: string | null; created_at: string; read: boolean }
export type NotifyPrefs = { likes: boolean; comments: boolean; friend_requests: boolean; streak_reminder: boolean; reminder_hour: number }
export type Settings = { no: number; display_name: string; username: string | null; username_next_change_at: string | null; avatar_url: string | null; is_private: boolean; show_in_feed: boolean; show_on_board: boolean; notify: NotifyPrefs; premium: boolean; role: 'student' | 'teacher' | 'admin' }
export type ContentReportReason = 'spam' | 'harassment' | 'hate' | 'sexual' | 'impersonation' | 'other'
export type ReportKind = 'comment' | 'event' | 'profile'
export type FriendKind = 'friends' | 'incoming' | 'outgoing'
export type FriendPage = { items: { card: UserCard; since: string }[]; next: string | null; total: number }
export type FeedPage = { items: FeedItem[]; next: number | null }
export type CommentPage = { items: FeedComment[]; next: number | null }
export type NotificationPage = { items: SocialNotification[]; next: number | null; unread: number }
export type SearchResult = { result: (UserCard & { relation: Relation }) | null }
export type LikeResult = { event: number; liked: boolean; like_count: number }
export type SocialSummary = { unread: number; incoming: number }

/** Admin moderasiyası (`admin/moderation/list`, bölmə 5.3). Ekran: `admin.tsx`, Şikayətlər. */
export type ModerationReport = {
  id: number; created_at: string; kind: ReportKind; reason: ContentReportReason; note: string | null; snapshot: string | null
  status: 'open' | 'actioned' | 'dismissed'; action: string | null
  target: { user_id: string; no: number; name: string; username: string | null; avatar_url: string | null }
  comment_id: number | null; event_id: number | null; reporter_no: number | null; open_count: number
  /** Şərh və ya nailiyyət indi gizlidirmi (profil şikayətində null). */
  hidden?: boolean | null
}
export type ModerationAction = 'hide' | 'unhide' | 'dismiss' | 'clear_avatar' | 'reset_username' | 'reset_name' | 'handled'
/**
 * Şikayət üçün mümkün əməllər (server qaydası, `admin_moderation_act`): profil gizlədilmir, onun şəkli, istifadəçi adı və adı silinir.
 * Bağlanmış şikayətdə yalnız gizlədilmiş məzmunu geri qaytarmaq olar.
 */
export function moderationActions(r: Pick<ModerationReport, 'kind' | 'status' | 'hidden' | 'target'>): ModerationAction[] {
  if (r.status !== 'open') return r.kind !== 'profile' && r.hidden ? ['unhide'] : []
  if (r.kind !== 'profile') return ['hide', 'dismiss']
  return [...(r.target.avatar_url ? ['clear_avatar' as const] : []), ...(r.target.username ? ['reset_username' as const] : []), 'reset_name', 'handled', 'dismiss']
}

/** `undefined` sahələri gövdəyə yazılmır (server "yoxdur" ilə "null"-u fərqləndirir). */
function body(b: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined))
}

// ---- API funksiyaları (bölmə 6) ----

export const social = {
  /** `no` yoxdursa öz profilim. Görünməyən (blok, razılıqsız, yoxdur) → `404 not_found`. */
  profile: (no?: number) => call<ProfileView>('profile/get', body({ no })),
  /** Yalnız dəqiq `#nömrə` və ya `@ad`. Yanlış sorğu serverə getmir: `ApiFailure('bad_q', 400)` (limit yeyilmir). */
  search: (q: string): Promise<SearchResult> => {
    const s = classifySearch(q)
    if (s.kind === 'bad') return Promise.reject(new ApiFailure('bad_q', 400))
    return call<SearchResult>('profile/search', { q: s.kind === 'no' ? String(s.no) : s.username })
  },
  /** İdempotent. Qarşı tərəfin gözləyən sorğusu varsa dərhal qəbul olur: `{ relation: 'friend' }`. */
  request: (no: number) => call<{ relation: Relation }>('friend/request', { no }),
  cancel: (no: number) => call<{ relation: 'none' }>('friend/cancel', { no }),
  remove: (no: number) => call<{ relation: 'none' }>('friend/remove', { no }),
  /** Gələn sorğuya cavab. Sorğu yoxdursa `404 not_found`. */
  respond: (no: number, accept: boolean) => call<{ relation: Relation }>('friend/respond', { no, accept }),
  /** Yalnız öz siyahım, 50-lik səhifə. Kursor köhnəlibsə `400 bad_cursor`. */
  friends: (kind: FriendKind, cursor?: string) => call<FriendPage>('friends/list', body({ kind, cursor })),
  block: (no: number, blocked: boolean) => call<{ blocked: boolean }>('block', { no, blocked }),
  blocks: () => call<{ items: UserCard[] }>('blocks/list', {}),
  /** Dostlar + özüm, 20-lik səhifə, ən yenidən. */
  feed: (before?: number) => call<FeedPage>('feed/list', body({ before })),
  /** İdempotent: `liked` istənilən vəziyyətdir (toggle deyil); cavabdakı say həqiqidir. UI `useLike` işlətsin. */
  like: (event: number, liked: boolean) => call<LikeResult>('feed/like', { event, liked }),
  comments: (event: number, before?: number) => call<CommentPage>('feed/comments', body({ event, before })),
  /** `clientId` = `newClientId()`; eyni şərhin təkrar göndərişində EYNİ dəyər (server eyni şərhi qaytarır). */
  comment: (event: number, text: string, clientId: string) => call<FeedComment>('feed/comment', { event, body: text, clientId }),
  /** Yalnız öz şərhim (başqasınınkı `403 forbidden`); olmayan şərh də `{ deleted: true }`. */
  deleteComment: (comment: number) => call<{ deleted: true }>('feed/comment/delete', { comment }),
  /** `target`: şərh/hadisə ID-si və ya profil üçün `no`. Eyni açıq şikayət təkrar yaranmır. */
  report: (r: { kind: ReportKind; target: number; reason: ContentReportReason; note?: string }) =>
    call<{ ok: true }>('report', body({ kind: r.kind, target: r.target, reason: r.reason, note: r.note })),
  notifications: (before?: number) => call<NotificationPage>('notifications/list', body({ before })),
  /** `upTo` yoxdursa hamısı oxunmuş olur. UI `useReadNotifications` işlətsin. */
  readNotifications: (upTo?: number) => call<{ unread: 0 }>('notifications/read', body({ upTo })),
  /** Tab nişanı: oxunmamış bildiriş və gələn sorğu sayı. */
  summary: () => call<SocialSummary>('social/summary', {}),
}

/** Şərhin təkrar açarı (UUID v4). Göndərişdən əvvəl bir dəfə yarat və təkrar cəhddə eynisini işlət. */
export function newClientId(): string {
  return Crypto.randomUUID()
}

// ---- Saf köməkçilər ----

/** `useInfiniteQuery` üçün: `p => p.next ?? undefined`. */
export function nextPageParam<T>(p: { next: T | null }): T | undefined {
  return p.next ?? undefined
}

export type RelationAction = 'request' | 'cancel' | 'accept' | 'decline' | 'remove' | 'block' | 'unblock' | 'report'

/**
 * Profil ekranında hansı əməllər göstərilir (birinci = əsas əməl). Server hər əməli yenidən yoxlayır.
 * accept/decline → `respond(no, true|false)`, unblock → `block(no, false)`, report → `report({ kind: 'profile', target: no })`.
 */
export function relationActions(r: Relation): RelationAction[] {
  switch (r) {
    case 'self': return []
    case 'none': return ['request', 'block', 'report']
    case 'outgoing': return ['cancel', 'block', 'report']
    case 'incoming': return ['accept', 'decline', 'block', 'report']
    case 'friend': return ['remove', 'block', 'report']
    case 'blocked_by_me': return ['unblock', 'report']
  }
}

/** Serverin keçid süzgəci (`_text_ok`) ilə eyni; `\y` (Postgres söz sərhədi) Unicode hərfləri də söz sayır. */
const LINK_RE = /(https?:\/\/|www\.|t\.me\/|\.(com|az|ru|net|org)(?![\p{L}\p{N}_]))/iu

/** Şərh mətninin ilkin yoxlanması: kənar boşluqlar atılır, 1..300 simvol, keçid yoxdur. `content_blocked` yalnız serverdə. */
export function checkCommentBody(raw: string): { ok: true; body: string } | { ok: false; code: 'bad_body' | 'link_not_allowed' } {
  const text = raw.trim()
  const n = [...text].length
  if (n < 1 || n > 300) return { ok: false, code: 'bad_body' }
  if (LINK_RE.test(text)) return { ok: false, code: 'link_not_allowed' }
  return { ok: true, body: text }
}

export type LikeState = { liked_by_me: boolean; like_count: number }
type FeedData = InfiniteData<FeedPage, number | undefined>
type NotificationData = InfiniteData<NotificationPage, number | undefined>

/** Bülleten keşində hadisənin like vəziyyəti; yoxdursa null. */
export function feedLikeState(data: FeedData | undefined, event: number): LikeState | null {
  for (const p of data?.pages ?? []) {
    const it = p.items.find((x) => x.id === event)
    if (it) return { liked_by_me: it.liked_by_me, like_count: it.like_count }
  }
  return null
}

/** Optimist dəyər: say yalnız vəziyyət dəyişəndə ±1 (heç vaxt mənfi deyil). */
export function optimisticLike(prev: LikeState, liked: boolean): LikeState {
  if (prev.liked_by_me === liked) return prev
  return { liked_by_me: liked, like_count: Math.max(0, prev.like_count + (liked ? 1 : -1)) }
}

/** Bir hadisənin like vəziyyətini dəyişir (dəyişməz yeniləmə; toxunulmayan səhifələr eyni obyekt qalır). */
export function setFeedLike(data: FeedData | undefined, event: number, s: LikeState): FeedData | undefined {
  if (!data) return data
  let changed = false
  const pages = data.pages.map((p) => {
    if (!p.items.some((x) => x.id === event)) return p
    changed = true
    return { ...p, items: p.items.map((x) => (x.id === event ? { ...x, liked_by_me: s.liked_by_me, like_count: s.like_count } : x)) }
  })
  return changed ? { ...data, pages } : data
}

/**
 * Oxundu etmədən sonra qalan oxunmamış say (saf, optimist). `upTo` yoxdursa 0. Varsa: keşdə `id > upTo` olan oxunmamış
 * bildirişlərin sayı (yüklənməmiş köhnə bildirişlərin hamısı `id < upTo`-dur, server onları da oxunmuş edir).
 * `upTo` var, amma siyahı keşdə yoxdur: null (bilinmir, server cavabını gözlə).
 */
export function unreadAfterRead(data: NotificationData | undefined, upTo?: number): number | null {
  if (upTo === undefined) return 0
  if (!data) return null
  let n = 0
  for (const p of data.pages) for (const x of p.items) if (!x.read && x.id > upTo) n++
  return n
}

/** Səhifələrdəki `unread` sahəsini verilən saya qoyur (dəyişməz yeniləmə). */
function setNotificationUnread(data: NotificationData | undefined, unread: number): NotificationData | undefined {
  if (!data) return data
  return { ...data, pages: data.pages.map((p) => ({ ...p, unread })) }
}

/** Bildirişləri oxunmuş edir: `upTo` yoxdursa hamısı (unread = 0), varsa `id ≤ upTo` (unread = `unreadAfterRead`). */
export function markNotificationsRead(data: NotificationData | undefined, upTo?: number): NotificationData | undefined {
  if (!data) return data
  const pages = data.pages.map((p) => ({
    ...p,
    items: p.items.map((x) => (x.read || (upTo !== undefined && x.id > upTo) ? x : { ...x, read: true })),
  }))
  return setNotificationUnread({ ...data, pages }, unreadAfterRead(data, upTo) ?? 0)
}

// ---- Keş açarları və invalidasiya (bölmə 6 cədvəli) ----

export const socialKeys = {
  profile: (no?: number) => ['profile', no ?? 'me'] as const,
  feed: () => ['feed'] as const,
  comments: (event: number) => ['comments', event] as const,
  /** `kind` yoxdursa üç siyahının hamısı (invalidasiya üçün). */
  friends: (kind?: FriendKind): readonly unknown[] => (kind ? ['friends', kind] : ['friends']),
  blocks: () => ['blocks'] as const,
  notifications: () => ['notifications'] as const,
  summary: () => ['social-summary'] as const,
}
/** `settings.ts` → `useSettings` ilə eyni açar. */
const SETTINGS_KEY = ['settings'] as const

/** Hansı mutasiya baş verdi. Dostluq mutasiyalarında `relation` serverin cavabıdır. */
export type SocialMutation =
  | { kind: 'comment' | 'deleteComment'; event: number }
  | { kind: 'request' | 'cancel' | 'respond' | 'remove'; no: number; relation: Relation }
  | { kind: 'block'; no: number }
  | { kind: 'readNotifications' }
  | { kind: 'settings' }
  | { kind: 'sessionFinish' }

/** Uğurlu mutasiyadan sonra köhnələn açarlar. */
export function invalidationKeys(m: SocialMutation): QueryKey[] {
  const me = socialKeys.profile()
  switch (m.kind) {
    case 'comment':
    case 'deleteComment':
      return [socialKeys.comments(m.event), socialKeys.feed()]
    case 'request':
    case 'cancel':
    case 'respond':
    case 'remove': {
      const keys: QueryKey[] = [socialKeys.profile(m.no), socialKeys.friends(), socialKeys.summary()]
      // Dostluq yarandı və ya bitdi: bülleten və öz dost sayım dəyişir.
      if (m.relation === 'friend' || m.kind === 'remove') keys.push(socialKeys.feed(), me)
      return keys
    }
    case 'block':
      // Blok dostluğu, sorğuları, bildirişləri və qarşılıqlı like/şərhləri silir.
      return [socialKeys.profile(m.no), socialKeys.friends(), socialKeys.blocks(), socialKeys.feed(), socialKeys.notifications(), socialKeys.summary(), me]
    case 'readNotifications':
      return [socialKeys.summary()]
    case 'settings':
      return [SETTINGS_KEY, me]
    case 'sessionFinish':
      return [me]
  }
}

/** Mutasiyadan sonra çağır. Ayarlardan sonra əlavə olaraq `useAuth().refreshProfile()` çağırılmalıdır. */
export async function invalidateAfter(qc: QueryClient, m: SocialMutation): Promise<void> {
  await Promise.all(invalidationKeys(m).map((queryKey) => qc.invalidateQueries({ queryKey })))
}

// ---- Optimist mutasiyalar ----

type LikeVars = { event: number; liked: boolean }
type LikeCtx = { prev: LikeState | null; seq: number }

/**
 * Bir hadisənin ardıcıl like toxunuşlarının izi. `seq`: son verilən nömrə. `confirmed`: ən böyük nömrəli uğurlu
 * cavabın vəziyyəti, hələ yoxdursa seriyadan (ilk optimist dəyişiklikdən) əvvəlki vəziyyət. `pending`: cavabı
 * gözlənilən nömrələr.
 */
export type LikeTrack = { seq: number; confirmed: LikeState | null; confirmedSeq: number; pending: number[] }

/**
 * Toxunuş başlayır (saf). Gözlənilən sorğu yoxdursa yeni seriya: əsas vəziyyət keşdəki indiki dəyərdir
 * (`shown`; hadisə keşdə yoxdursa null).
 */
export function likeBegin(t: LikeTrack | undefined, shown: LikeState | null): { track: LikeTrack; seq: number } {
  const seq = (t?.seq ?? 0) + 1
  const fresh = !t || t.pending.length === 0
  return {
    seq,
    track: {
      seq,
      confirmed: fresh ? shown : t.confirmed,
      confirmedSeq: fresh ? seq - 1 : t.confirmedSeq,
      pending: [...(fresh ? [] : t.pending), seq],
    },
  }
}

/**
 * Cavab gəldi (saf). `result`: serverin vəziyyəti, xətada null. Sonrakı (böyük nömrəli) uğur əvvəlkini üstələyir,
 * köhnə uğur yenisinin üstünə yazılmır. `show`: keşə yazılacaq vəziyyət; null = toxunma (son toxunuş hələ gedir,
 * optimist dəyər qalır; və ya heç nə bilinmir). Son toxunuş bitibsə keş həmişə `confirmed`-ə yaxınlaşır: neçə
 * sorğu, hansı sırada xəta versə də.
 */
export function likeSettle(t: LikeTrack, seq: number, result: LikeState | null): { track: LikeTrack; show: LikeState | null } {
  const pending = t.pending.filter((x) => x !== seq)
  const newer = result !== null && seq > t.confirmedSeq
  const track: LikeTrack = {
    seq: t.seq,
    confirmed: newer ? result : t.confirmed,
    confirmedSeq: newer ? seq : t.confirmedSeq,
    pending,
  }
  return { track, show: pending.includes(t.seq) ? null : track.confirmed }
}

/** Hər keş (QueryClient) və hadisə üçün like izi. */
const likeTracks = new WeakMap<QueryClient, Map<number, LikeTrack>>()

/**
 * Like: bülleten keşində dərhal dəyişir. Cavablar `likeSettle` ilə uzlaşdırılır: son toxunuş bitəndə keş serverin
 * son təsdiqlədiyi vəziyyətə (yoxdursa toxunuşlardan əvvəlkinə) qayıdır; uğurda serverin həqiqi sayı yazılır.
 * Invalidasiya yoxdur (bölmə 6). Xəta mətni UI-dadır (`errorText(e.code)`).
 */
export function likeMutationOptions(qc: QueryClient): UseMutationOptions<LikeResult, Error, LikeVars, LikeCtx> {
  const key = socialKeys.feed()
  let tracks = likeTracks.get(qc)
  if (!tracks) { tracks = new Map(); likeTracks.set(qc, tracks) }
  const map = tracks
  const settle = (event: number, seq: number, result: LikeState | null) => {
    const t = map.get(event)
    if (!t) return
    const r = likeSettle(t, seq, result)
    if (r.track.pending.length === 0) map.delete(event)
    else map.set(event, r.track)
    if (r.show) qc.setQueryData<FeedData>(key, (d) => setFeedLike(d, event, r.show!))
  }
  return {
    mutationFn: ({ event, liked }) => social.like(event, liked),
    onMutate: async ({ event, liked }) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = feedLikeState(qc.getQueryData<FeedData>(key), event)
      const b = likeBegin(map.get(event), prev)
      map.set(event, b.track)
      if (prev) qc.setQueryData<FeedData>(key, (d) => setFeedLike(d, event, optimisticLike(prev, liked)))
      return { prev, seq: b.seq }
    },
    onError: (_e, { event }, ctx) => {
      if (ctx) settle(event, ctx.seq, null)
    },
    onSuccess: (res, { event }, ctx) => {
      const state = { liked_by_me: res.liked, like_count: res.like_count }
      if (ctx) settle(event, ctx.seq, state)
      else qc.setQueryData<FeedData>(key, (d) => setFeedLike(d, res.event, state))
    },
  }
}

/** `const like = useLike(); like.mutate({ event, liked: !item.liked_by_me })` */
export function useLike() {
  const qc = useQueryClient()
  return useMutation(likeMutationOptions(qc))
}

type ReadCtx = { list: NotificationData | undefined; summary: SocialSummary | undefined }

/**
 * Bildirişləri oxundu et. Siyahı və tab nişanı dərhal dəyişir: `upTo` yoxdursa unread = 0, varsa keşdə `upTo`-dan yeni
 * oxunmamışların sayı (`unreadAfterRead`; siyahı keşdə yoxdursa nişan serveri gözləyir). Uğurda serverin qaytardığı
 * qalan say yazılır; xətada hər ikisi geri qayıdır; sonra `['social-summary']` yenilənir.
 */
export function readNotificationsMutationOptions(qc: QueryClient): UseMutationOptions<{ unread: 0 }, Error, number | undefined, ReadCtx> {
  const listKey = socialKeys.notifications()
  const sumKey = socialKeys.summary()
  return {
    mutationFn: (upTo) => social.readNotifications(upTo),
    onMutate: async (upTo) => {
      await Promise.all([qc.cancelQueries({ queryKey: listKey }), qc.cancelQueries({ queryKey: sumKey })])
      const ctx: ReadCtx = { list: qc.getQueryData<NotificationData>(listKey), summary: qc.getQueryData<SocialSummary>(sumKey) }
      const unread = unreadAfterRead(ctx.list, upTo)
      if (ctx.list) qc.setQueryData<NotificationData>(listKey, markNotificationsRead(ctx.list, upTo))
      if (ctx.summary && unread !== null) qc.setQueryData<SocialSummary>(sumKey, { ...ctx.summary, unread })
      return ctx
    },
    onSuccess: (res) => {
      // Server qalan oxunmamış sayı qaytarır (`upTo` ilə 0 olmaya bilər; tip köhnə kontraktdan `0` qalıb).
      const unread = (res as { unread: unknown }).unread
      if (typeof unread !== 'number' || !Number.isInteger(unread) || unread < 0) return
      qc.setQueryData<SocialSummary>(sumKey, (s) => (s ? { ...s, unread } : s))
      qc.setQueryData<NotificationData>(listKey, (d) => setNotificationUnread(d, unread))
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.list) qc.setQueryData(listKey, ctx.list)
      if (ctx?.summary) qc.setQueryData(sumKey, ctx.summary)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: sumKey }),
  }
}

/** `const read = useReadNotifications(); read.mutate(undefined)` (hamısı) və ya `read.mutate(upTo)`. */
export function useReadNotifications() {
  const qc = useQueryClient()
  return useMutation(readNotificationsMutationOptions(qc))
}

// ---- Sorğu hook-ları ----

export const useProfile = (no?: number) => useQuery({
  queryKey: socialKeys.profile(no),
  queryFn: () => social.profile(no),
})

/** Öz profilim: statistika, seriya, nailiyyətlər (`progress.ts`-in əvəzi; seriyanı klientdə hesablama). */
export const useMyProfile = () => useProfile()

export const useFeed = () => useInfiniteQuery({
  queryKey: socialKeys.feed(),
  queryFn: ({ pageParam }) => social.feed(pageParam),
  initialPageParam: undefined as number | undefined,
  getNextPageParam: nextPageParam<number>,
})

export const useComments = (event: number) => useInfiniteQuery({
  queryKey: socialKeys.comments(event),
  queryFn: ({ pageParam }) => social.comments(event, pageParam),
  initialPageParam: undefined as number | undefined,
  getNextPageParam: nextPageParam<number>,
})

export const useFriends = (kind: FriendKind) => useInfiniteQuery({
  queryKey: socialKeys.friends(kind),
  queryFn: ({ pageParam }) => social.friends(kind, pageParam),
  initialPageParam: undefined as string | undefined,
  getNextPageParam: nextPageParam<string>,
})

export const useBlocks = () => useQuery({
  queryKey: socialKeys.blocks(),
  queryFn: () => social.blocks(),
})

export const useNotifications = () => useInfiniteQuery({
  queryKey: socialKeys.notifications(),
  queryFn: ({ pageParam }) => social.notifications(pageParam),
  initialPageParam: undefined as number | undefined,
  getNextPageParam: nextPageParam<number>,
})

/** Tətbiq ön plandadırmı (vebdə həmişə true; orada react-query səhifə görünüşünü özü izləyir). */
function useAppActive(): boolean {
  const [active, setActive] = useState(Platform.OS === 'web' || AppState.currentState === 'active')
  useEffect(() => {
    if (Platform.OS === 'web') return
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'))
    return () => sub.remove()
  }, [])
  return active
}

// ---- Tab nişanının sorğusu (`social/summary`): şərt və dayanma qaydası ----

/**
 * Sorğu ritmi (D-603, pulsuz planda Edge çağırışlarını azaltmaq üçün): ön planda 5 dəqiqədən bir; ön plana/fokusa
 * qayıdışda yalnız say `staleMs`-dən (60 s) köhnədirsə dərhal yenilənir. Ardıcıl 5 xətada dayanır; dayanıbsa ən tez
 * 10 dəqiqədən sonra ön plana qayıdışda bərpa olunur.
 */
export const SUMMARY_POLL = { intervalMs: 300_000, staleMs: 60_000, maxFailures: 5, resumeAfterMs: 600_000 } as const

/** `failures`: ardıcıl xəta sayı. `stoppedAt`: dayandığı an (ms); null = işləyir. */
export type SummaryPollState = { failures: number; stoppedAt: number | null }

/**
 * Sorğu ümumiyyətlə işləyə bilərmi (saf): giriş var, razılıq və onboarding bitib, profil Dalğa 3 sxemi ilə oxunub
 * (`legacy_schema`/köhnə sxemdə server marşrutları yoxdur, hər dəqiqə 404 olardı).
 */
export function summaryAllowed(signedIn: boolean, profile: Pick<Profile, 'onboarded_at' | 'onboarding_done_at' | 'legacy_schema' | 'social_schema'> | null): boolean {
  return signedIn && profile !== null && !!profile.onboarded_at && !!profile.onboarding_done_at && !profile.legacy_schema && profile.social_schema
}

/**
 * Sorğunun nəticəsindən sonra yeni vəziyyət (saf). `error` null = uğur (sayğac sıfırlanır). 404/`not_found` (server
 * marşrutu yoxdur) dərhal dayandırır; digər xətalar ardıcıl `maxFailures` dəfədən sonra.
 */
export function summaryPollAfter(s: SummaryPollState, error: { code: string; status: number } | null, now: number): SummaryPollState {
  if (!error) return s.failures === 0 && s.stoppedAt === null ? s : { failures: 0, stoppedAt: null }
  const failures = s.failures + 1
  const stop = error.status === 404 || error.code === 'not_found' || failures >= SUMMARY_POLL.maxFailures
  return { failures, stoppedAt: stop ? (s.stoppedAt ?? now) : null }
}

/** Ön plana qayıdış (saf): dayanıbsa və `resumeAfterMs` keçibsə yenidən başlayır; əks halda eyni obyekt. */
export function summaryPollOnForeground(s: SummaryPollState, now: number): SummaryPollState {
  if (s.stoppedAt === null || now - s.stoppedAt < SUMMARY_POLL.resumeAfterMs) return s
  return { failures: 0, stoppedAt: null }
}

/**
 * Ön plana qayıdışda sayı yeniləmək lazımdırmı (saf): heç alınmayıbsa (`dataUpdatedAt` 0) və ya son uğurlu sorğudan
 * `staleMs` keçibsə. Tez-tez tətbiqdən çıxıb-qayıtmaq hər dəfə Edge çağırışı etməsin.
 */
export function summaryRefreshOnForeground(dataUpdatedAt: number, now: number): boolean {
  return dataUpdatedAt <= 0 || now - dataUpdatedAt >= SUMMARY_POLL.staleMs
}

// Tətbiq seansı boyu bir vəziyyət (bütün `useSocialSummary` nüsxələri üçün ortaq).
let summaryPoll: SummaryPollState = { failures: 0, stoppedAt: null }
const summaryPollSubs = new Set<() => void>()
function setSummaryPoll(next: SummaryPollState): void {
  if (next === summaryPoll) return
  summaryPoll = next
  for (const f of summaryPollSubs) f()
}
function subscribeSummaryPoll(f: () => void): () => void {
  summaryPollSubs.add(f)
  return () => { summaryPollSubs.delete(f) }
}
const getSummaryPoll = () => summaryPoll

function failureOf(e: unknown): { code: string; status: number } {
  return e instanceof ApiFailure ? { code: e.code, status: e.status } : { code: 'internal', status: 0 }
}

/**
 * Tab nişanı: 5 dəqiqədən bir yalnız ön planda (telefonda arxa planda interval sönür; vebdə gizli tabda react-query
 * intervalı işlətmir). Ön plana/fokusa qayıdanda say 60 s-dən köhnədirsə dərhal yenilənir (telefonda AppState, vebdə
 * `refetchOnWindowFocus` + `staleTime`). Sayı dəyişən öz əməllər (`invalidateAfter`, `useReadNotifications`) keşi
 * özü yeniləyir. Girişsiz, razılıq və
 * onboarding bitməmiş, köhnə sxemli profildə heç işləmir. 404/`not_found` və ya ardıcıl 5 xətadan sonra seans boyu
 * dayanır: yalnız ≥ 10 dəqiqədən sonra ön plana qayıdışda və ya açıq `refetch()`-də (uğurlu olsa) bərpa olunur.
 * react-query özü təkrar etmir (`call` şəbəkə/5xx xətasını artıq 3 dəfə yoxlayır; 4xx heç vaxt təkrar olunmur).
 */
export function useSocialSummary() {
  const { session, profile } = useAuth()
  const allowed = summaryAllowed(session !== null, profile)
  const poll = useSyncExternalStore(subscribeSummaryPoll, getSummaryPoll, getSummaryPoll)
  const active = useAppActive()
  const running = allowed && poll.stoppedAt === null
  const q = useQuery({
    queryKey: socialKeys.summary(),
    queryFn: async () => {
      try {
        const r = await social.summary()
        setSummaryPoll(summaryPollAfter(summaryPoll, null, Date.now()))
        return r
      } catch (e) {
        setSummaryPoll(summaryPollAfter(summaryPoll, failureOf(e), Date.now()))
        throw e
      }
    },
    enabled: running,
    retry: false,
    // Fokus, yenidən montaj və şəbəkə bərpası yalnız köhnə sayı yeniləyir (defolt 30 s əvəzinə 60 s).
    staleTime: SUMMARY_POLL.staleMs,
    refetchOnWindowFocus: true,
    refetchInterval: running && active ? SUMMARY_POLL.intervalMs : false,
    refetchIntervalInBackground: false,
  })
  const wasActive = useRef(active)
  const qc = useQueryClient()
  const { refetch } = q
  // Telefon: ön plana qayıdış. Dayanıbsa və vaxt çatıbsa bərpa (enabled true olur, sorğu özü gedir); işləyirsə və say
  // köhnədirsə yenilə.
  useEffect(() => {
    if (active && !wasActive.current && allowed) {
      const now = Date.now()
      const next = summaryPollOnForeground(summaryPoll, now)
      if (next !== summaryPoll) setSummaryPoll(next)
      else if (next.stoppedAt === null && summaryRefreshOnForeground(qc.getQueryState(socialKeys.summary())?.dataUpdatedAt ?? 0, now)) {
        void refetch({ cancelRefetch: false })
      }
    }
    wasActive.current = active
  }, [active, allowed, refetch, qc])
  // Veb: pəncərə fokusa qayıdanda dayanmış sorğunu bərpa etmək (işləyən sorğunu react-query özü yeniləyir).
  useEffect(() => {
    if (Platform.OS !== 'web' || !allowed) return
    return focusManager.subscribe((focused) => {
      if (focused) setSummaryPoll(summaryPollOnForeground(summaryPoll, Date.now()))
    })
  }, [allowed])
  return q
}
