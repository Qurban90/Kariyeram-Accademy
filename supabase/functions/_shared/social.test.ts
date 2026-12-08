import { describe, expect, it } from 'vitest'
import { ApiError, statusFor } from './errors.ts'
import type { Db } from './handlers.ts'
import { dispatch, type Ctx } from './router.ts'
import type { AvatarStore } from './supabase.ts'

// Dalğa 3, S3: profil, axtarış, dostluq, blok, bildiriş marşrutları. Qaydalar DB-dədir (DB testləri 21, 22); burada
// gövdə validasiyası, RPC arqumentləri (aktor tokendən), xəta statusları və avatar yolunun ünvana çevrilməsi.

const U = '00000000-0000-4000-8000-000000000001'
const PATH = 'a/11111111-1111-4111-8111-111111111111.jpg'
const BASE = 'https://ref.supabase.co/storage/v1/object/public/avatars/'
const store: AvatarStore = { async put() {}, async remove() {}, publicUrl: (p) => BASE + p }

function ctx(responses: Record<string, unknown>) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const db: Db = {
    async rpc(fn, args) {
      calls.push({ fn, args })
      return responses[fn] as never
    },
  }
  const c: Ctx = { db, userId: U, live: {} as Ctx['live'], admin: {} as Ctx['admin'], avatars: store }
  return { c, calls }
}

const card = { no: 42, name: 'Aysel M.', username: null, avatar_path: PATH, premium: false, role: null, private: true }

describe('S3 marşrutları: validasiya və arqumentlər', () => {
  it('no: yalnız tam ədəd 1..9 999 999 999; UUID, sətir, 0, kəsr rədd (bad_no), RPC çağırılmır', async () => {
    const { c, calls } = ctx({ friend_request: { relation: 'outgoing' } })
    for (const bad of [U, '42', 0, -1, 1.5, 10_000_000_000, null, undefined]) {
      await expect(dispatch('friend/request', c, { no: bad })).rejects.toMatchObject({ code: 'bad_no', status: 400 })
    }
    expect(calls).toHaveLength(0)
  })

  it('friend/*: aktor tokendən, gövdədəki istifadəçiyə baxılmır', async () => {
    const { c, calls } = ctx({ friend_request: { relation: 'outgoing' }, friend_cancel: { relation: 'none' }, friend_remove: { relation: 'none' },
      friend_respond: { relation: 'friend' } })
    expect(await dispatch('friend/request', c, { no: 42, user: 'başqası', p_user: 'x' })).toEqual({ relation: 'outgoing' })
    expect(await dispatch('friend/cancel', c, { no: 42 })).toEqual({ relation: 'none' })
    expect(await dispatch('friend/remove', c, { no: 42 })).toEqual({ relation: 'none' })
    expect(await dispatch('friend/respond', c, { no: 42, accept: true })).toEqual({ relation: 'friend' })
    expect(calls.map((x) => [x.fn, x.args])).toEqual([
      ['friend_request', { p_user: U, p_no: 42 }], ['friend_cancel', { p_user: U, p_no: 42 }], ['friend_remove', { p_user: U, p_no: 42 }],
      ['friend_respond', { p_user: U, p_no: 42, p_accept: true }],
    ])
    await expect(dispatch('friend/respond', c, { no: 42, accept: 'yes' })).rejects.toMatchObject({ code: 'bad_accept' })
  })

  it('profile/search: q 1..32 (trim), normallaşdırma DB-də; kartın avatar yolu ünvana çevrilir', async () => {
    const { c, calls } = ctx({ profile_search: { result: { ...card, relation: 'none' } } })
    const r = await dispatch('profile/search', c, { q: '  #42 ' }) as { result: Record<string, unknown> }
    expect(calls[0]).toEqual({ fn: 'profile_search', args: { p_viewer: U, p_q: '#42' } })
    expect(r.result.avatar_url).toBe(BASE + PATH)
    expect(r.result).not.toHaveProperty('avatar_path')
    for (const q of ['', '   ', 'x'.repeat(33), 42, null]) {
      await expect(dispatch('profile/search', c, { q })).rejects.toMatchObject({ code: 'bad_q' })
    }
  })

  it('profile/search: boş nəticə olduğu kimi', async () => {
    const { c } = ctx({ profile_search: { result: null } })
    expect(await dispatch('profile/search', c, { q: '@ali' })).toEqual({ result: null })
  })

  it('friends/list: kind siyahıdan, kursor ≤ 40 simvol, iç-içə kartlarda avatar_url', async () => {
    const { c, calls } = ctx({ friends_list: { items: [{ card, since: '2026-12-08T10:00:00Z' }], next: '123_42', total: 1 } })
    const r = await dispatch('friends/list', c, { kind: 'incoming', cursor: '123_42' }) as { items: { card: Record<string, unknown> }[] }
    expect(calls[0]).toEqual({ fn: 'friends_list', args: { p_user: U, p_kind: 'incoming', p_cursor: '123_42' } })
    expect(r.items[0]!.card.avatar_url).toBe(BASE + PATH)
    await dispatch('friends/list', c, { kind: 'friends' })
    expect(calls[1]!.args.p_cursor).toBeNull()
    await expect(dispatch('friends/list', c, { kind: 'all' })).rejects.toMatchObject({ code: 'bad_kind' })
    await expect(dispatch('friends/list', c, { kind: 'friends', cursor: '1'.repeat(41) })).rejects.toMatchObject({ code: 'bad_cursor' })
    await expect(dispatch('friends/list', c, { kind: 'friends', cursor: 5 })).rejects.toMatchObject({ code: 'bad_cursor' })
  })

  it('block və blocks/list', async () => {
    const { c, calls } = ctx({ block_set: { blocked: true }, blocks_list: { items: [card] } })
    expect(await dispatch('block', c, { no: 7, blocked: true })).toEqual({ blocked: true })
    expect(calls[0]).toEqual({ fn: 'block_set', args: { p_user: U, p_no: 7, p_blocked: true } })
    await expect(dispatch('block', c, { no: 7 })).rejects.toMatchObject({ code: 'bad_blocked' })
    const r = await dispatch('blocks/list', c, { user: 'başqası' }) as { items: Record<string, unknown>[] }
    expect(calls[1]).toEqual({ fn: 'blocks_list', args: { p_user: U } })
    expect(r.items[0]!.avatar_url).toBe(BASE + PATH)
  })

  it('notifications/list, notifications/read, social/summary', async () => {
    const { c, calls } = ctx({
      notifications_list: { items: [{ id: 5, kind: 'friend_request', actor: card, count: 1, event: null, preview: null, created_at: 'x', read: false }], next: null, unread: 1 },
      notifications_read: { unread: 0 }, social_summary: { unread: 1, incoming: 2 },
    })
    const r = await dispatch('notifications/list', c, { before: 10 }) as { items: { actor: Record<string, unknown> }[] }
    expect(r.items[0]!.actor.avatar_url).toBe(BASE + PATH)
    expect(await dispatch('notifications/read', c, {})).toEqual({ unread: 0 })
    expect(await dispatch('social/summary', c, {})).toEqual({ unread: 1, incoming: 2 })
    expect(calls.map((x) => x.args)).toEqual([{ p_user: U, p_before: 10 }, { p_user: U, p_up_to: null }, { p_user: U }])
    await expect(dispatch('notifications/list', c, { before: 0 })).rejects.toMatchObject({ code: 'bad_before' })
    await expect(dispatch('notifications/read', c, { upTo: 'all' })).rejects.toMatchObject({ code: 'bad_upTo' })
  })
})

describe('S3 xəta kodları (kontrakt 7)', () => {
  it('DB xətası düzgün HTTP statusu ilə', async () => {
    const cases: [string, number][] = [
      ['self_target', 400], ['bad_q', 400], ['bad_cursor', 400], ['not_found', 404], ['unblock_first', 409], ['friend_limit', 409],
      ['pending_limit', 429], ['request_cooldown', 429], ['rate_limited', 429], ['suspended', 403], ['consent_required', 403],
    ]
    for (const [code, status] of cases) {
      expect(statusFor(code)).toBe(status)
      const { c } = ctx({ friend_request: { error: code } })
      const e = await dispatch('friend/request', c, { no: 42 }).catch((x) => x)
      expect(e).toBeInstanceOf(ApiError)
      expect(e).toMatchObject({ code, status })
    }
  })
})

describe('S4 bülleten marşrutları', () => {
  const K = '22222222-2222-4222-8222-222222222222'
  it('feed/list: before istəyə bağlı, aktor kartında avatar_url', async () => {
    const { c, calls } = ctx({ feed_list: { items: [{ id: 9, kind: 'solved', level: 50, payload: {}, created_at: 'x', actor: { ...card, me: false }, like_count: 1, liked_by_me: false, comment_count: 0 }], next: null } })
    const r = await dispatch('feed/list', c, {}) as { items: { actor: Record<string, unknown> }[] }
    expect(calls[0]).toEqual({ fn: 'feed_list', args: { p_viewer: U, p_before: null } })
    expect(r.items[0]!.actor.avatar_url).toBe(BASE + PATH)
    await dispatch('feed/list', c, { before: 9 })
    expect(calls[1]!.args.p_before).toBe(9)
    await expect(dispatch('feed/list', c, { before: '9' })).rejects.toMatchObject({ code: 'bad_before' })
  })

  it('feed/like: liked boolean məcburidir (toggle yox), event tam ədəd; aktor tokendən', async () => {
    const { c, calls } = ctx({ feed_like: { event: 9, liked: true, like_count: 3 } })
    expect(await dispatch('feed/like', c, { event: 9, liked: true, user: 'başqası' })).toEqual({ event: 9, liked: true, like_count: 3 })
    expect(calls[0]).toEqual({ fn: 'feed_like', args: { p_user: U, p_event: 9, p_liked: true } })
    await expect(dispatch('feed/like', c, { event: 9 })).rejects.toMatchObject({ code: 'bad_liked' })
    for (const event of [0, -1, 1.5, '9', Number.MAX_SAFE_INTEGER + 1]) {
      await expect(dispatch('feed/like', c, { event, liked: true })).rejects.toMatchObject({ code: 'bad_event' })
    }
    expect(calls).toHaveLength(1)
  })

  it('feed/comment: body 1..300 kod nöqtəsi (trim; emoji bir sayılır), clientId UUID', async () => {
    const { c, calls } = ctx({ feed_comment_add: { id: 5, author: card, body: 'ok', created_at: 'x', mine: true } })
    const r = await dispatch('feed/comment', c, { event: 9, body: '  salam  ', clientId: K }) as { author: Record<string, unknown> }
    expect(calls[0]).toEqual({ fn: 'feed_comment_add', args: { p_user: U, p_event: 9, p_body: 'salam', p_client_id: K } })
    expect(r.author.avatar_url).toBe(BASE + PATH)
    await dispatch('feed/comment', c, { event: 9, body: '😀'.repeat(300), clientId: K })
    expect(calls).toHaveLength(2)
    for (const body of ['', '   ', 'ə'.repeat(301), '😀'.repeat(301), 5, null]) {
      await expect(dispatch('feed/comment', c, { event: 9, body, clientId: K })).rejects.toMatchObject({ code: 'bad_body', status: 400 })
    }
    await expect(dispatch('feed/comment', c, { event: 9, body: 'x', clientId: 'abc' })).rejects.toMatchObject({ code: 'bad_clientId' })
    expect(calls).toHaveLength(2)
  })

  it('feed/comments və feed/comment/delete', async () => {
    const { c, calls } = ctx({ feed_comments: { items: [], next: null }, feed_comment_delete: { deleted: true } })
    expect(await dispatch('feed/comments', c, { event: 9, before: 4 })).toEqual({ items: [], next: null })
    expect(await dispatch('feed/comment/delete', c, { comment: 4 })).toEqual({ deleted: true })
    expect(calls.map((x) => x.args)).toEqual([{ p_viewer: U, p_event: 9, p_before: 4 }, { p_user: U, p_comment: 4 }])
    await expect(dispatch('feed/comment/delete', c, { comment: 'x' })).rejects.toMatchObject({ code: 'bad_comment' })
  })

  it('xətalar: forbidden 403, not_found 404, link_not_allowed/content_blocked/self_target 400, rate_limited 429', async () => {
    for (const [fn, route, body, code, status] of [
      ['feed_comment_delete', 'feed/comment/delete', { comment: 4 }, 'forbidden', 403],
      ['feed_like', 'feed/like', { event: 9, liked: true }, 'not_found', 404],
      ['feed_like', 'feed/like', { event: 9, liked: true }, 'self_target', 400],
      ['feed_comment_add', 'feed/comment', { event: 9, body: 'x', clientId: K }, 'link_not_allowed', 400],
      ['feed_comment_add', 'feed/comment', { event: 9, body: 'x', clientId: K }, 'content_blocked', 400],
      ['feed_comment_add', 'feed/comment', { event: 9, body: 'x', clientId: K }, 'rate_limited', 429],
    ] as const) {
      const { c } = ctx({ [fn]: { error: code } })
      await expect(dispatch(route, c, body)).rejects.toMatchObject({ code, status })
    }
  })
})
