import { QueryClient, type InfiniteData } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// api.ts expo-router və supabase yükləyir, react-native və expo-crypto node-da açılmır: saxta modullar.
const { FakeFailure, call } = vi.hoisted(() => {
  class FakeFailure extends Error {
    constructor(public code: string, public status: number) { super(code) }
  }
  return { FakeFailure, call: vi.fn() }
})
vi.mock('./api', () => ({ ApiFailure: FakeFailure, call: (...a: unknown[]) => call(...a) }))
vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
  Platform: { OS: 'ios' },
}))
vi.mock('expo-crypto', () => ({ randomUUID: () => '11111111-2222-4333-8444-555555555555' }))
// auth.tsx supabase klientini yaradır: hook testdə çağırılmır, yalnız modul yüklənir.
vi.mock('./auth', () => ({ useAuth: () => ({ session: null, profile: null }) }))

import { moderationActions,
  checkCommentBody, feedLikeState, invalidationKeys, likeBegin, likeMutationOptions, likeSettle, markNotificationsRead, newClientId, nextPageParam,
  optimisticLike, readNotificationsMutationOptions, relationActions, setFeedLike, social, socialKeys, unreadAfterRead,
  SUMMARY_POLL, summaryAllowed, summaryPollAfter, summaryPollOnForeground, summaryRefreshOnForeground,
  type FeedItem, type FeedPage, type FriendPage, type NotificationPage, type UserCard,
} from './social'

const card = (no: number): UserCard => ({ no, name: `Tələbə ${no}`, username: null, avatar_url: null, premium: false, role: null, private: false })
const item = (id: number, liked = false, likes = 0): FeedItem => ({
  id, kind: 'solved', level: 50, payload: { total: 50 }, created_at: '2026-12-08T10:00:00Z',
  actor: { ...card(id + 100), me: false }, like_count: likes, liked_by_me: liked, comment_count: 0,
})
const feed = (...pages: FeedItem[][]): InfiniteData<FeedPage, number | undefined> => ({
  pages: pages.map((items, i) => ({ items, next: i < pages.length - 1 ? items[items.length - 1]!.id : null })),
  pageParams: pages.map((_, i) => (i === 0 ? undefined : pages[i - 1]![pages[i - 1]!.length - 1]!.id)),
})

beforeEach(() => { call.mockReset() })

describe('marşrut və gövdə (bölmə 5.3)', () => {
  it('hər funksiya düzgün marşruta düzgün gövdə göndərir', async () => {
    call.mockResolvedValue({})
    const cases: [() => Promise<unknown>, string, Record<string, unknown>][] = [
      [() => social.profile(), 'profile/get', {}],
      [() => social.profile(104829), 'profile/get', { no: 104829 }],
      [() => social.request(5), 'friend/request', { no: 5 }],
      [() => social.cancel(5), 'friend/cancel', { no: 5 }],
      [() => social.remove(5), 'friend/remove', { no: 5 }],
      [() => social.respond(5, true), 'friend/respond', { no: 5, accept: true }],
      [() => social.friends('incoming'), 'friends/list', { kind: 'incoming' }],
      [() => social.friends('friends', 'c1'), 'friends/list', { kind: 'friends', cursor: 'c1' }],
      [() => social.block(5, false), 'block', { no: 5, blocked: false }],
      [() => social.blocks(), 'blocks/list', {}],
      [() => social.feed(), 'feed/list', {}],
      [() => social.feed(77), 'feed/list', { before: 77 }],
      [() => social.like(9, true), 'feed/like', { event: 9, liked: true }],
      [() => social.comments(9), 'feed/comments', { event: 9 }],
      [() => social.comments(9, 40), 'feed/comments', { event: 9, before: 40 }],
      [() => social.comment(9, 'Təbriklər!', 'cid'), 'feed/comment', { event: 9, body: 'Təbriklər!', clientId: 'cid' }],
      [() => social.deleteComment(3), 'feed/comment/delete', { comment: 3 }],
      [() => social.report({ kind: 'comment', target: 3, reason: 'spam' }), 'report', { kind: 'comment', target: 3, reason: 'spam' }],
      [() => social.report({ kind: 'profile', target: 5, reason: 'other', note: 'x' }), 'report', { kind: 'profile', target: 5, reason: 'other', note: 'x' }],
      [() => social.notifications(), 'notifications/list', {}],
      [() => social.notifications(12), 'notifications/list', { before: 12 }],
      [() => social.readNotifications(), 'notifications/read', {}],
      [() => social.readNotifications(30), 'notifications/read', { upTo: 30 }],
      [() => social.summary(), 'social/summary', {}],
    ]
    for (const [fn, route, body] of cases) {
      call.mockClear()
      await fn()
      expect(call, route).toHaveBeenCalledTimes(1)
      expect(call.mock.calls[0]![0]).toBe(route)
      expect(call.mock.calls[0]![1]).toEqual(body)
    }
  })

  it('axtarış: düzgün sorğu normallaşdırılıb göndərilir', async () => {
    call.mockResolvedValue({ result: null })
    await social.search(' #104829 ')
    expect(call).toHaveBeenLastCalledWith('profile/search', { q: '104829' })
    await social.search('@Aysel.M')
    expect(call).toHaveBeenLastCalledWith('profile/search', { q: 'aysel.m' })
  })

  it('axtarış: yanlış sorğu serverə getmir (limit yeyilmir), bad_q atılır', async () => {
    await expect(social.search('ay')).rejects.toMatchObject({ code: 'bad_q', status: 400 })
    await expect(social.search('Aysel Məmmədova')).rejects.toMatchObject({ code: 'bad_q' })
    expect(call).not.toHaveBeenCalled()
  })
})

describe('səhifələmə (getNextPageParam: p => p.next ?? undefined)', () => {
  it('rəqəm və sətir kursoru, son səhifə', () => {
    const feedPage: FeedPage = { items: [], next: 40 }
    const friendPage: FriendPage = { items: [], next: 'abc', total: 0 }
    const last: FeedPage = { items: [], next: null }
    expect(nextPageParam(feedPage)).toBe(40)
    expect(nextPageParam(friendPage)).toBe('abc')
    expect(nextPageParam(last)).toBeUndefined()
  })
})

describe('like: saf reduktorlar', () => {
  it('vəziyyət oxunur, olmayan hadisə null', () => {
    const d = feed([item(10, true, 3), item(9)], [item(8)])
    expect(feedLikeState(d, 10)).toEqual({ liked_by_me: true, like_count: 3 })
    expect(feedLikeState(d, 8)).toEqual({ liked_by_me: false, like_count: 0 })
    expect(feedLikeState(d, 1)).toBeNull()
    expect(feedLikeState(undefined, 10)).toBeNull()
  })
  it('optimist dəyər: yalnız vəziyyət dəyişəndə say ±1, mənfi olmur', () => {
    expect(optimisticLike({ liked_by_me: false, like_count: 2 }, true)).toEqual({ liked_by_me: true, like_count: 3 })
    expect(optimisticLike({ liked_by_me: true, like_count: 3 }, false)).toEqual({ liked_by_me: false, like_count: 2 })
    expect(optimisticLike({ liked_by_me: true, like_count: 3 }, true)).toEqual({ liked_by_me: true, like_count: 3 })
    expect(optimisticLike({ liked_by_me: true, like_count: 0 }, false)).toEqual({ liked_by_me: false, like_count: 0 })
  })
  it('setFeedLike yalnız bir elementi dəyişir, qalanlar eyni obyektdir (yenidən render olmur)', () => {
    const d = feed([item(10), item(9)], [item(8)])
    const n = setFeedLike(d, 8, { liked_by_me: true, like_count: 1 })!
    expect(n.pages[1]!.items[0]).toMatchObject({ id: 8, liked_by_me: true, like_count: 1 })
    expect(n.pages[0]).toBe(d.pages[0])
    expect(n.pageParams).toBe(d.pageParams)
    expect(d.pages[1]!.items[0]!.liked_by_me).toBe(false) // köhnə obyekt dəyişmir
    expect(setFeedLike(d, 999, { liked_by_me: true, like_count: 1 })).toBe(d)
    expect(setFeedLike(undefined, 8, { liked_by_me: true, like_count: 1 })).toBeUndefined()
  })
})

describe('like: ardıcıl toxunuşların uzlaşması (saf: likeBegin / likeSettle)', () => {
  const off = { liked_by_me: false, like_count: 2 }
  const on = (n: number) => ({ liked_by_me: true, like_count: n })
  const offN = (n: number) => ({ liked_by_me: false, like_count: n })

  it('tək xəta: toxunuşdan əvvəlki vəziyyət', () => {
    const b = likeBegin(undefined, off)
    expect(b.seq).toBe(1)
    expect(likeSettle(b.track, b.seq, null).show).toEqual(off)
  })
  it('tək uğur: serverin vəziyyəti', () => {
    const b = likeBegin(undefined, off)
    expect(likeSettle(b.track, b.seq, on(5)).show).toEqual(on(5))
  })
  it('like → unlike, ikisi də xəta (hər iki sırada): əvvəlki vəziyyət', () => {
    const a = likeBegin(undefined, off)
    const b = likeBegin(a.track, on(3))
    let r = likeSettle(b.track, a.seq, null)
    expect(r.show).toBeNull() // son toxunuş hələ gedir
    r = likeSettle(r.track, b.seq, null)
    expect(r.show).toEqual(off)
    // Tərs sıra
    let s = likeSettle(b.track, b.seq, null)
    expect(s.show).toEqual(off)
    s = likeSettle(s.track, a.seq, null)
    expect(s.show).toEqual(off)
  })
  it('like xəta, unlike uğurlu: unlike-ın server vəziyyəti', () => {
    const a = likeBegin(undefined, off)
    const b = likeBegin(a.track, on(3))
    let r = likeSettle(b.track, a.seq, null)
    r = likeSettle(r.track, b.seq, offN(2))
    expect(r.show).toEqual(offN(2))
    // Tərs sıra: əvvəl unlike uğurlu, sonra like xəta → yenə unlike
    let s = likeSettle(b.track, b.seq, offN(2))
    expect(s.show).toEqual(offN(2))
    s = likeSettle(s.track, a.seq, null)
    expect(s.show).toEqual(offN(2))
  })
  it('unlike xəta, like gec uğurlu: like-ın server vəziyyəti (sonrakı uğur əvvəlki xətanı üstələyir)', () => {
    const a = likeBegin(undefined, off)
    const b = likeBegin(a.track, on(3))
    let r = likeSettle(b.track, b.seq, null)
    expect(r.show).toEqual(off) // hələ təsdiq yoxdur: toxunuşlardan əvvəlki vəziyyət
    r = likeSettle(r.track, a.seq, on(3))
    expect(r.show).toEqual(on(3))
  })
  it('köhnə uğur yeni uğurun üstünə yazılmır', () => {
    const a = likeBegin(undefined, off)
    const b = likeBegin(a.track, on(3))
    let r = likeSettle(b.track, b.seq, offN(2))
    r = likeSettle(r.track, a.seq, on(3))
    expect(r.show).toEqual(offN(2))
  })
  it('üç sürətli toxunuş, qarışıq nəticələr', () => {
    const a = likeBegin(undefined, off) // like
    const b = likeBegin(a.track, on(3)) // unlike
    const c = likeBegin(b.track, offN(2)) // like
    expect([a.seq, b.seq, c.seq]).toEqual([1, 2, 3])
    // 1 uğurlu, 2 xəta, 3 hələ gedir → optimist qalır; 3 xəta → 1-in təsdiqi
    let r = likeSettle(c.track, a.seq, on(3))
    expect(r.show).toBeNull()
    r = likeSettle(r.track, b.seq, null)
    expect(r.show).toBeNull()
    r = likeSettle(r.track, c.seq, null)
    expect(r.show).toEqual(on(3))
    // Başqa qarışıq: 3 xəta əvvəl, sonra 2 uğurlu, sonra 1 xəta → 2-nin təsdiqi
    let s = likeSettle(c.track, c.seq, null)
    expect(s.show).toEqual(off)
    s = likeSettle(s.track, b.seq, offN(2))
    expect(s.show).toEqual(offN(2))
    s = likeSettle(s.track, a.seq, null)
    expect(s.show).toEqual(offN(2))
    expect(s.track.pending).toEqual([])
  })
  it('yeni seriya: əsas vəziyyət yenidən keşdən götürülür', () => {
    const a = likeBegin(undefined, off)
    const r = likeSettle(a.track, a.seq, on(9))
    const n = likeBegin(r.track, on(9))
    expect(n.seq).toBe(2)
    expect(likeSettle(n.track, n.seq, null).show).toEqual(on(9))
  })
  it('hadisə keşdə yox idi: heç nə yazılmır', () => {
    const a = likeBegin(undefined, null)
    expect(likeSettle(a.track, a.seq, null).show).toBeNull()
  })
})

describe('like: optimist mutasiya və geri qaytarma', () => {
  const setup = () => {
    const qc = new QueryClient()
    qc.setQueryData(socialKeys.feed(), feed([item(10, false, 2), item(9, true, 5)]))
    return { qc, o: likeMutationOptions(qc) }
  }
  const state = (qc: QueryClient, ev: number) => feedLikeState(qc.getQueryData(socialKeys.feed()), ev)

  it('onMutate dərhal dəyişir, xətada əvvəlki vəziyyət qayıdır', async () => {
    const { qc, o } = setup()
    const ctx = await o.onMutate!({ event: 10, liked: true }, {} as never)
    expect(state(qc, 10)).toEqual({ liked_by_me: true, like_count: 3 })
    await o.onError!(new Error('x'), { event: 10, liked: true }, ctx, {} as never)
    expect(state(qc, 10)).toEqual({ liked_by_me: false, like_count: 2 })
    expect(state(qc, 9)).toEqual({ liked_by_me: true, like_count: 5 })
  })

  it('uğurda serverin həqiqi sayı yazılır', async () => {
    const { qc, o } = setup()
    const ctx = await o.onMutate!({ event: 10, liked: true }, {} as never)
    await o.onSuccess!({ event: 10, liked: true, like_count: 7 }, { event: 10, liked: true }, ctx, {} as never)
    expect(state(qc, 10)).toEqual({ liked_by_me: true, like_count: 7 })
  })

  it('ardıcıl iki toxunuş: köhnə cavab yenisinin üstünə yazılmır, köhnənin xətası geri qaytarmır', async () => {
    const { qc, o } = setup()
    const c1 = await o.onMutate!({ event: 10, liked: true }, {} as never)
    const c2 = await o.onMutate!({ event: 10, liked: false }, {} as never)
    expect(state(qc, 10)).toEqual({ liked_by_me: false, like_count: 2 })
    await o.onSuccess!({ event: 10, liked: true, like_count: 3 }, { event: 10, liked: true }, c1, {} as never)
    expect(state(qc, 10)).toEqual({ liked_by_me: false, like_count: 2 })
    await o.onError!(new Error('x'), { event: 10, liked: true }, c1, {} as never)
    expect(state(qc, 10)).toEqual({ liked_by_me: false, like_count: 2 })
    await o.onSuccess!({ event: 10, liked: false, like_count: 2 }, { event: 10, liked: false }, c2, {} as never)
    expect(state(qc, 10)).toEqual({ liked_by_me: false, like_count: 2 })
  })

  it('like → unlike, ikisi də xəta: keş əvvəlki (server) vəziyyətə qayıdır (hər iki sırada)', async () => {
    for (const order of [[0, 1], [1, 0]] as const) {
      const { qc, o } = setup()
      const v = [{ event: 10, liked: true }, { event: 10, liked: false }]
      const c = [await o.onMutate!(v[0]!, {} as never), await o.onMutate!(v[1]!, {} as never)]
      for (const i of order) await o.onError!(new Error('x'), v[i]!, c[i], {} as never)
      expect(state(qc, 10), order.join()).toEqual({ liked_by_me: false, like_count: 2 })
    }
  })

  it('like → unlike → like (üç toxunuş): birinci uğurlu, qalanları xəta → serverin təsdiqlədiyi vəziyyət', async () => {
    const { qc, o } = setup()
    const v = [{ event: 10, liked: true }, { event: 10, liked: false }, { event: 10, liked: true }]
    const c = [await o.onMutate!(v[0]!, {} as never), await o.onMutate!(v[1]!, {} as never), await o.onMutate!(v[2]!, {} as never)]
    await o.onError!(new Error('x'), v[1]!, c[1], {} as never)
    expect(state(qc, 10)).toEqual({ liked_by_me: true, like_count: 3 }) // son toxunuş hələ gedir: optimist qalır
    await o.onSuccess!({ event: 10, liked: true, like_count: 4 }, v[0]!, c[0]!, {} as never)
    await o.onError!(new Error('x'), v[2]!, c[2], {} as never)
    expect(state(qc, 10)).toEqual({ liked_by_me: true, like_count: 4 })
  })

  it('mutationFn feed/like çağırır', async () => {
    const { o } = setup()
    call.mockResolvedValue({ event: 10, liked: true, like_count: 3 })
    await o.mutationFn!({ event: 10, liked: true }, {} as never)
    expect(call).toHaveBeenLastCalledWith('feed/like', { event: 10, liked: true })
  })
})

describe('bildirişlər: oxundu (optimist unread = 0)', () => {
  const n = (id: number, read = false) => ({ id, kind: 'like' as const, actor: card(id), count: 1, event: null, preview: null, created_at: '2026-12-08T10:00:00Z', read })
  const pages = (): InfiniteData<NotificationPage, number | undefined> => ({
    pages: [{ items: [n(30), n(29, true), n(28)], next: 28, unread: 4 }, { items: [n(27)], next: null, unread: 4 }],
    pageParams: [undefined, 28],
  })

  it('hamısı: hər element oxunmuş, unread 0', () => {
    const d = markNotificationsRead(pages())!
    expect(d.pages.flatMap((p) => p.items).every((x) => x.read)).toBe(true)
    expect(d.pages.map((p) => p.unread)).toEqual([0, 0])
  })
  it('upTo: yalnız id ≤ upTo; unread = keşdə upTo-dan yeni oxunmamışların sayı', () => {
    const d = markNotificationsRead(pages(), 28)!
    expect(d.pages[0]!.items.map((x) => x.read)).toEqual([false, true, true])
    expect(d.pages[1]!.items[0]!.read).toBe(true)
    // Yüklənməmiş köhnə bildirişlər (id < 27) də upTo-dan kiçikdir, server onları da oxunmuş edir: qalan yalnız #30.
    expect(d.pages.map((p) => p.unread)).toEqual([1, 1])
  })
  it('unreadAfterRead (saf): hamısı → 0; upTo → upTo-dan yeni oxunmamışlar; keş yoxdur → null', () => {
    expect(unreadAfterRead(pages())).toBe(0)
    expect(unreadAfterRead(pages(), 28)).toBe(1)
    expect(unreadAfterRead(pages(), 30)).toBe(0)
    expect(unreadAfterRead(pages(), 1)).toBe(3)
    expect(unreadAfterRead(undefined, 28)).toBeNull()
    expect(unreadAfterRead(undefined)).toBe(0)
  })
  it('mutasiya upTo ilə: nişan dərhal optimist say, server cavabı ilə uzlaşır', async () => {
    const qc = new QueryClient()
    qc.setQueryData(socialKeys.notifications(), pages())
    qc.setQueryData(socialKeys.summary(), { unread: 4, incoming: 2 })
    const o = readNotificationsMutationOptions(qc)
    const ctx = await o.onMutate!(28, {} as never)
    expect(qc.getQueryData(socialKeys.summary())).toEqual({ unread: 1, incoming: 2 })
    // Server: arada yeni bildiriş gəlib, qalan 2-dir.
    await o.onSuccess!({ unread: 2 } as never, 28, ctx, {} as never)
    expect(qc.getQueryData(socialKeys.summary())).toEqual({ unread: 2, incoming: 2 })
    expect((qc.getQueryData(socialKeys.notifications()) as InfiniteData<NotificationPage>).pages.map((p) => p.unread)).toEqual([2, 2])
  })
  it('mutasiya upTo ilə: xətada nişan və siyahı geri qayıdır', async () => {
    const qc = new QueryClient()
    qc.setQueryData(socialKeys.notifications(), pages())
    qc.setQueryData(socialKeys.summary(), { unread: 4, incoming: 2 })
    const o = readNotificationsMutationOptions(qc)
    const ctx = await o.onMutate!(28, {} as never)
    await o.onError!(new Error('x'), 28, ctx, {} as never)
    expect(qc.getQueryData(socialKeys.summary())).toEqual({ unread: 4, incoming: 2 })
    expect((qc.getQueryData(socialKeys.notifications()) as InfiniteData<NotificationPage>).pages[0]!.items.map((x) => x.read)).toEqual([false, true, false])
  })
  it('mutasiya upTo ilə, siyahı keşdə yoxdur: nişan serveri gözləyir', async () => {
    const qc = new QueryClient()
    qc.setQueryData(socialKeys.summary(), { unread: 4, incoming: 2 })
    const o = readNotificationsMutationOptions(qc)
    const ctx = await o.onMutate!(28, {} as never)
    expect(qc.getQueryData(socialKeys.summary())).toEqual({ unread: 4, incoming: 2 })
    await o.onSuccess!({ unread: 3 } as never, 28, ctx, {} as never)
    expect(qc.getQueryData(socialKeys.summary())).toEqual({ unread: 3, incoming: 2 })
  })
  it('mutasiya: siyahı və nişan dərhal sıfırlanır, xətada geri qayıdır', async () => {
    const qc = new QueryClient()
    qc.setQueryData(socialKeys.notifications(), pages())
    qc.setQueryData(socialKeys.summary(), { unread: 4, incoming: 2 })
    const o = readNotificationsMutationOptions(qc)
    const ctx = await o.onMutate!(undefined, {} as never)
    expect(qc.getQueryData(socialKeys.summary())).toEqual({ unread: 0, incoming: 2 })
    await o.onError!(new Error('x'), undefined, ctx, {} as never)
    expect(qc.getQueryData(socialKeys.summary())).toEqual({ unread: 4, incoming: 2 })
    expect((qc.getQueryData(socialKeys.notifications()) as InfiniteData<NotificationPage>).pages[0]!.unread).toBe(4)
  })
})

describe('keş açarları və invalidasiya (bölmə 6 cədvəli)', () => {
  it('açarlar', () => {
    expect(socialKeys.profile()).toEqual(['profile', 'me'])
    expect(socialKeys.profile(5)).toEqual(['profile', 5])
    expect(socialKeys.feed()).toEqual(['feed'])
    expect(socialKeys.comments(9)).toEqual(['comments', 9])
    expect(socialKeys.friends()).toEqual(['friends'])
    expect(socialKeys.friends('incoming')).toEqual(['friends', 'incoming'])
    expect(socialKeys.blocks()).toEqual(['blocks'])
    expect(socialKeys.notifications()).toEqual(['notifications'])
    expect(socialKeys.summary()).toEqual(['social-summary'])
  })
  it('şərh və silmə', () => {
    expect(invalidationKeys({ kind: 'comment', event: 9 })).toEqual([['comments', 9], ['feed']])
    expect(invalidationKeys({ kind: 'deleteComment', event: 9 })).toEqual([['comments', 9], ['feed']])
  })
  it('dostluq: bülleten yalnız dost olanda və ya silinəndə', () => {
    const base = [['profile', 5], ['friends'], ['social-summary']]
    expect(invalidationKeys({ kind: 'request', no: 5, relation: 'outgoing' })).toEqual(base)
    expect(invalidationKeys({ kind: 'cancel', no: 5, relation: 'none' })).toEqual(base)
    expect(invalidationKeys({ kind: 'respond', no: 5, relation: 'none' })).toEqual(base)
    expect(invalidationKeys({ kind: 'respond', no: 5, relation: 'friend' })).toEqual([...base, ['feed'], ['profile', 'me']])
    expect(invalidationKeys({ kind: 'request', no: 5, relation: 'friend' })).toEqual([...base, ['feed'], ['profile', 'me']])
    expect(invalidationKeys({ kind: 'remove', no: 5, relation: 'none' })).toEqual([...base, ['feed'], ['profile', 'me']])
  })
  it('blok, bildiriş, ayarlar, test bitməsi', () => {
    expect(invalidationKeys({ kind: 'block', no: 5 })).toEqual([['profile', 5], ['friends'], ['blocks'], ['feed'], ['notifications'], ['social-summary'], ['profile', 'me']])
    expect(invalidationKeys({ kind: 'readNotifications' })).toEqual([['social-summary']])
    expect(invalidationKeys({ kind: 'settings' })).toEqual([['settings'], ['profile', 'me']])
    expect(invalidationKeys({ kind: 'sessionFinish' })).toEqual([['profile', 'me']])
  })
})

describe('münasibət → icazəli əməllər (əsas əməl birinci)', () => {
  it('hər vəziyyət', () => {
    expect(relationActions('self')).toEqual([])
    expect(relationActions('none')).toEqual(['request', 'block', 'report'])
    expect(relationActions('outgoing')).toEqual(['cancel', 'block', 'report'])
    expect(relationActions('incoming')).toEqual(['accept', 'decline', 'block', 'report'])
    expect(relationActions('friend')).toEqual(['remove', 'block', 'report'])
    expect(relationActions('blocked_by_me')).toEqual(['unblock', 'report'])
  })
})

describe('şərh mətni (ilkin yoxlama; son söz serverin)', () => {
  it('1..300 simvol, kənar boşluqlar atılır', () => {
    expect(checkCommentBody('  Təbriklər! ')).toEqual({ ok: true, body: 'Təbriklər!' })
    expect(checkCommentBody('   ')).toEqual({ ok: false, code: 'bad_body' })
    expect(checkCommentBody('a'.repeat(301))).toEqual({ ok: false, code: 'bad_body' })
    expect(checkCommentBody('ə'.repeat(300))).toEqual({ ok: true, body: 'ə'.repeat(300) })
  })
  it('keçid (link) qadağandır: serverin regex-i ilə eyni', () => {
    for (const s of ['bax https://x.io', 'HTTP://a', 'www.site', 't.me/kanal', 'sayt.az', 'mail.ru-da', 'x.COM', 'a.org.', 'b.net!']) {
      expect(checkCommentBody(s), s).toEqual({ ok: false, code: 'link_not_allowed' })
    }
  })
  it('söz sərhədi Unicode hərflərini nəzərə alır (Postgres \\y kimi)', () => {
    for (const s of ['yaxşı.azərbaycan', 'a.comment', 'sual.networking', 'əla.azə', 'bu gün 5.org1']) {
      expect(checkCommentBody(s), s).toEqual({ ok: true, body: s })
    }
  })
})

describe('şərhin təkrar açarı', () => {
  it('UUID qaytarır (təkrar göndərişdə eyni dəyəri UI saxlayır)', () => {
    expect(newClientId()).toMatch(/^[0-9a-f-]{36}$/)
  })
})

describe('tab nişanı sorğusu: nə vaxt işləyir və nə vaxt dayanır (saf)', () => {
  const ok = { onboarded_at: 'x', onboarding_done_at: 'x', legacy_schema: false, social_schema: true }
  const t0 = 1_000_000
  const fresh = { failures: 0, stoppedAt: null }

  it('summaryAllowed: girişsiz, razılıqsız, onboarding-siz, köhnə sxemdə işləmir', () => {
    expect(summaryAllowed(true, ok)).toBe(true)
    expect(summaryAllowed(false, ok)).toBe(false)
    expect(summaryAllowed(true, null)).toBe(false)
    expect(summaryAllowed(true, { ...ok, onboarded_at: null })).toBe(false)
    expect(summaryAllowed(true, { ...ok, onboarding_done_at: null })).toBe(false)
    expect(summaryAllowed(true, { ...ok, legacy_schema: true })).toBe(false)
    expect(summaryAllowed(true, { ...ok, social_schema: false })).toBe(false)
  })
  it('uğur sayğacı sıfırlayır', () => {
    expect(summaryPollAfter({ failures: 3, stoppedAt: null }, null, t0)).toEqual(fresh)
  })
  it('404 / not_found: dərhal dayanır', () => {
    expect(summaryPollAfter(fresh, { code: 'not_found', status: 404 }, t0)).toEqual({ failures: 1, stoppedAt: t0 })
    expect(summaryPollAfter(fresh, { code: 'internal', status: 404 }, t0).stoppedAt).toBe(t0)
    expect(summaryPollAfter(fresh, { code: 'not_found', status: 0 }, t0).stoppedAt).toBe(t0)
  })
  it(`ardıcıl ${SUMMARY_POLL.maxFailures} xətadan sonra dayanır`, () => {
    let s: { failures: number; stoppedAt: number | null } = fresh
    for (let i = 1; i < SUMMARY_POLL.maxFailures; i++) {
      s = summaryPollAfter(s, { code: 'network', status: 0 }, t0 + i)
      expect(s).toEqual({ failures: i, stoppedAt: null })
    }
    s = summaryPollAfter(s, { code: 'internal', status: 500 }, t0 + 99)
    expect(s).toEqual({ failures: SUMMARY_POLL.maxFailures, stoppedAt: t0 + 99 })
  })
  it('dayanıbsa ön plana qayıdış yalnız ≥ 10 dəqiqədən sonra bərpa edir', () => {
    const stopped = { failures: 5, stoppedAt: t0 }
    expect(summaryPollOnForeground(stopped, t0 + SUMMARY_POLL.resumeAfterMs - 1)).toBe(stopped)
    expect(summaryPollOnForeground(stopped, t0 + SUMMARY_POLL.resumeAfterMs)).toEqual(fresh)
    const running = { failures: 2, stoppedAt: null }
    expect(summaryPollOnForeground(running, t0 + 10 * SUMMARY_POLL.resumeAfterMs)).toBe(running)
  })
  it('ön plana qayıdış: say yalnız heç alınmayıbsa və ya ≥ 60 s köhnədirsə yenilənir', () => {
    expect(summaryRefreshOnForeground(0, t0)).toBe(true)
    expect(summaryRefreshOnForeground(t0, t0)).toBe(false)
    expect(summaryRefreshOnForeground(t0, t0 + SUMMARY_POLL.staleMs - 1)).toBe(false)
    expect(summaryRefreshOnForeground(t0, t0 + SUMMARY_POLL.staleMs)).toBe(true)
    expect(summaryRefreshOnForeground(t0, t0 + SUMMARY_POLL.intervalMs)).toBe(true)
  })
  it('sabitlər (D-603: interval 5 dəq, fokus həddi 60 s)', () => {
    expect(SUMMARY_POLL).toEqual({ intervalMs: 300_000, staleMs: 60_000, maxFailures: 5, resumeAfterMs: 600_000 })
    // Fokus həddi intervaldan qısa olmalıdır, yoxsa ön plana qayıdış heç vaxt yeniləməz.
    expect(SUMMARY_POLL.staleMs).toBeLessThan(SUMMARY_POLL.intervalMs)
    // Bir saatda ön planda interval ilə ən çox 12 sorğu (əvvəl 60).
    expect(3_600_000 / SUMMARY_POLL.intervalMs).toBe(12)
  })
})

describe('moderasiya əməlləri (admin_moderation_act)', () => {
  const target = { user_id: 'u', no: 1, name: 'A', username: 'a', avatar_url: 'https://x/y.jpg' }
  it('açıq şərh və nailiyyət gizlədilə bilər, profil yox', () => {
    expect(moderationActions({ kind: 'comment', status: 'open', hidden: false, target })).toEqual(['hide', 'dismiss'])
    expect(moderationActions({ kind: 'profile', status: 'open', hidden: null, target })).toEqual(['clear_avatar', 'reset_username', 'reset_name', 'handled', 'dismiss'])
    expect(moderationActions({ kind: 'profile', status: 'open', target: { ...target, username: null, avatar_url: null } })).toEqual(['reset_name', 'handled', 'dismiss'])
  })
  it('baxılmış şikayətdə yalnız gizli məzmun qaytarılır', () => {
    expect(moderationActions({ kind: 'event', status: 'actioned', hidden: true, target })).toEqual(['unhide'])
    expect(moderationActions({ kind: 'event', status: 'dismissed', hidden: false, target })).toEqual([])
    expect(moderationActions({ kind: 'profile', status: 'actioned', hidden: null, target })).toEqual([])
  })
})
