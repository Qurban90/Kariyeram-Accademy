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

import {
  checkCommentBody, feedLikeState, invalidationKeys, likeMutationOptions, markNotificationsRead, newClientId, nextPageParam,
  optimisticLike, readNotificationsMutationOptions, relationActions, setFeedLike, social, socialKeys, unreadAfterRead,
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
