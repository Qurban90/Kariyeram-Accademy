import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, statusFor } from './errors.ts'
import type { Db } from './handlers.ts'
import { dispatch, type Ctx } from './router.ts'
import { avatar, decodeBase64, removeAvatar } from './settings.ts'
import { withAvatarUrls } from './social.ts'
import { restAvatars, type AvatarStore } from './supabase.ts'

const U = '00000000-0000-4000-8000-000000000001'
const OLD = 'a/11111111-1111-4111-8111-111111111111.jpg'
const BASE = 'https://ref.supabase.co/storage/v1/object/public/avatars/'

// Sintetik, quruluşca düzgün JPEG (512×512): EXIF APP1 ilə; server onu atmalıdır.
const seg = (m: number, body: number[]) => [0xff, m, ((body.length + 2) >> 8) & 255, (body.length + 2) & 255, ...body]
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const JPEG = Uint8Array.from([
  0xff, 0xd8, ...seg(0xe1, [...ascii('Exif'), 0, 0, ...ascii('GPS 40.40N 49.86E')]), ...seg(0xdb, [0, ...Array(64).fill(1)]),
  ...seg(0xc0, [8, 2, 0, 2, 0, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0]), ...seg(0xc4, [0, 1, ...Array(15).fill(0), 0]),
  ...seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]), 1, 2, 3, 0xff, 0xd9,
])
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64')

function fakeStore(opts: { failRemove?: boolean } = {}) {
  const files = new Map<string, Uint8Array>()
  const removed: string[] = []
  const store: AvatarStore = {
    async put(path, bytes) { files.set(path, bytes) },
    async remove(path) {
      removed.push(path)
      if (opts.failRemove) throw new Error('storage down')
      files.delete(path)
    },
    publicUrl: (path) => BASE + path,
  }
  return { store, files, removed }
}
function fakeDb(responses: Record<string, unknown | ((args: Record<string, unknown>) => unknown)>) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const db: Db = {
    async rpc(fn, args) {
      calls.push({ fn, args })
      const r = responses[fn]
      if (r instanceof Error) throw r
      return (typeof r === 'function' ? (r as (a: Record<string, unknown>) => unknown)(args) : r) as never
    },
  }
  return { db, calls }
}

describe('avatar axını (settings/avatar)', () => {
  it('EXIF atılır, təsadüfi a/<uuid>.jpg yüklənir, set_avatar, köhnə fayl silinir, cavabda yalnız ictimai URL', async () => {
    const { store, files, removed } = fakeStore()
    const { db, calls } = fakeDb({ set_avatar: (a: Record<string, unknown>) => ({ avatar_path: a.p_path, old_path: OLD }) })
    const r = await avatar(db, store, U, b64(JPEG))
    const [path, bytes] = [...files.entries()][0]!
    expect(path).toMatch(/^a\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.jpg$/)
    expect(Buffer.from(bytes).toString('latin1')).not.toMatch(/Exif|GPS/)
    expect(calls).toEqual([{ fn: 'set_avatar', args: { p_user: U, p_path: path } }])
    expect(removed).toEqual([OLD])
    expect(r).toEqual({ avatar_url: BASE + path })
    expect(JSON.stringify(r)).not.toContain(U)
  })
  it('iki yükləmə fərqli ad alır (ünvan təxmin olunmur, üzərinə yazılmır)', async () => {
    const { store, files } = fakeStore()
    const { db } = fakeDb({ set_avatar: { old_path: null } })
    await avatar(db, store, U, b64(JPEG))
    await avatar(db, store, U, b64(JPEG))
    expect(files.size).toBe(2)
  })
  it('RPC rədd etsə (limit, dayandırma) yeni fayl silinir və xəta statusu ilə qayıdır', async () => {
    for (const code of ['rate_limited', 'suspended', 'consent_required']) {
      const { store, files, removed } = fakeStore()
      const { db } = fakeDb({ set_avatar: { error: code } })
      await expect(avatar(db, store, U, b64(JPEG))).rejects.toMatchObject({ code, status: statusFor(code) })
      expect(files.size, code).toBe(0)
      expect(removed).toHaveLength(1)
    }
  })
  it('RPC çağırışı uğursuz olsa da yeni fayl silinir; silmə də uğursuzdursa yalnız jurnal', async () => {
    const { store, files } = fakeStore()
    const { db } = fakeDb({ set_avatar: new Error('rpc set_avatar: 500') })
    await expect(avatar(db, store, U, b64(JPEG))).rejects.toThrow(/500/)
    expect(files.size).toBe(0)
    const log = vi.fn()
    const s2 = fakeStore({ failRemove: true })
    await expect(avatar(fakeDb({ set_avatar: { error: 'rate_limited' } }).db, s2.store, U, b64(JPEG), log)).rejects.toMatchObject({ code: 'rate_limited' })
    expect(log).toHaveBeenCalledWith('avatar_remove_failed', expect.objectContaining({ why: 'rejected' }))
  })
  it('köhnə faylın silinməsi uğursuz olsa avatar yenə dəyişir (yalnız jurnal)', async () => {
    const log = vi.fn()
    const { store } = fakeStore({ failRemove: true })
    const r = await avatar(fakeDb({ set_avatar: { old_path: OLD } }).db, store, U, b64(JPEG), log)
    expect(r.avatar_url).toMatch(/^https:/)
    expect(log).toHaveBeenCalledWith('avatar_remove_failed', expect.objectContaining({ why: 'replaced' }))
  })
  it('pozuq şəkil, PNG, zədəli base64: bad_image (400), heç nə yüklənmir və RPC çağırılmır', async () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
    for (const img of [b64(png), 'bu base64 deyil', 'QUJD=', b64(JPEG.subarray(0, 40)), 'data:image/jpeg;base64,' + b64(JPEG)]) {
      const { store, files } = fakeStore()
      const { db, calls } = fakeDb({})
      await expect(avatar(db, store, U, img)).rejects.toMatchObject({ code: 'bad_image', status: 400 })
      expect(files.size + calls.length).toBe(0)
    }
  })
  it('256 KB-dan böyük: 413 too_large (deşifrədən əvvəl)', async () => {
    const { store, files } = fakeStore()
    await expect(avatar(fakeDb({}).db, store, U, 'A'.repeat(Math.ceil(262_145 / 3) * 4))).rejects.toMatchObject({ code: 'too_large', status: 413 })
    expect(files.size).toBe(0)
  })
  it('storage konfiqurasiya olunmayıbsa 503', async () => {
    await expect(avatar(fakeDb({}).db, undefined, U, b64(JPEG))).rejects.toMatchObject({ code: 'storage_not_configured', status: 503 })
  })
  it('avatar/remove: köhnə fayl silinir, idempotent', async () => {
    const { store, removed } = fakeStore()
    expect(await removeAvatar(fakeDb({ clear_avatar: { old_path: OLD } }).db, store, U)).toEqual({ avatar_url: null })
    expect(removed).toEqual([OLD])
    expect(await removeAvatar(fakeDb({ clear_avatar: { old_path: null } }).db, store, U)).toEqual({ avatar_url: null })
    expect(removed).toHaveLength(1)
  })
  // Rəy düzəlişi (S1–S2): RPC null qaytarsa çökmə yox, 500 internal; yüklənmiş fayl yetim qalmır.
  it('set_avatar null qaytarsa: 500 internal, yeni fayl silinir', async () => {
    for (const bad of [null, 'ok', 42]) {
      const { store, files, removed } = fakeStore()
      await expect(avatar(fakeDb({ set_avatar: bad }).db, store, U, b64(JPEG))).rejects.toMatchObject({ code: 'internal', status: 500 })
      expect(files.size).toBe(0)
      expect(removed).toHaveLength(1)
    }
  })
  it('avatar/remove: DB həlledicidir; fayl silinməsi uğursuz və ya Storage yoxdursa yenə uğurlu, jurnal yazılır; null RPC → 500', async () => {
    const log = vi.fn()
    const { store } = fakeStore({ failRemove: true })
    expect(await removeAvatar(fakeDb({ clear_avatar: { old_path: OLD } }).db, store, U, log)).toEqual({ avatar_url: null })
    expect(log).toHaveBeenCalledWith('avatar_remove_failed', expect.objectContaining({ why: 'cleared' }))
    const log2 = vi.fn()
    expect(await removeAvatar(fakeDb({ clear_avatar: { old_path: OLD } }).db, undefined, U, log2)).toEqual({ avatar_url: null })
    expect(log2).toHaveBeenCalledWith('avatar_orphan', expect.objectContaining({ why: 'storage_not_configured' }))
    await expect(removeAvatar(fakeDb({ clear_avatar: null }).db, store, U)).rejects.toMatchObject({ code: 'internal', status: 500 })
  })
  it('decodeBase64: ciddi format', () => {
    expect(decodeBase64('QUJD')).toEqual(Uint8Array.from([65, 66, 67]))
    for (const bad of ['', 'QUJ', 'QU JD', 'QUJD\n', 'QU-_', '====']) expect(decodeBase64(bad), bad).toBeNull()
  })
})

describe('withAvatarUrls', () => {
  it('avatar_path → avatar_url (iç-içə və massivdə); yanlış yol null olur, yol klientə getmir', () => {
    const P = 'a/22222222-2222-4222-8222-222222222222.jpg'
    const out = withAvatarUrls({ no: 7, avatar_path: P, items: [{ card: { avatar_path: null } }, { avatar_path: '../x.jpg' }] }, (p) => BASE + p)
    expect(out).toEqual({ no: 7, avatar_url: BASE + P, items: [{ card: { avatar_url: null } }, { avatar_url: null }] })
    expect(JSON.stringify(out)).not.toContain('avatar_path')
    expect(withAvatarUrls([1, 'x', null], (p) => p)).toEqual([1, 'x', null])
  })
})

describe('yeni xəta kodlarının statusu (kontrakt 7)', () => {
  it('409 və 429', () => {
    for (const c of ['username_taken', 'unblock_first', 'friend_limit']) expect(statusFor(c), c).toBe(409)
    for (const c of ['username_cooldown', 'pending_limit', 'request_cooldown', 'rate_limited']) expect(statusFor(c), c).toBe(429)
    for (const c of ['bad_username', 'username_reserved', 'name_reserved', 'content_blocked', 'link_not_allowed', 'bad_image', 'self_target', 'bad_notify'])
      expect(statusFor(c), c).toBe(400)
  })
})

describe('ayar marşrutları (router)', () => {
  const ctx = (responses: Record<string, unknown>) => {
    const { db, calls } = fakeDb(responses)
    const { store } = fakeStore()
    return { c: { db, userId: U, live: {} as Ctx['live'], admin: {} as Ctx['admin'], avatars: store } satisfies Ctx, calls }
  }
  const S = { no: 5, display_name: 'Aysel', username: 'aysel', avatar_path: OLD, notify: {} }

  it('settings/get: istifadəçi tokendən, avatar_path → avatar_url', async () => {
    const { c, calls } = ctx({ settings_get: S })
    const r = await dispatch('settings/get', c, { p_user: 'başqası' }) as Record<string, unknown>
    expect(calls[0]).toEqual({ fn: 'settings_get', args: { p_user: U } })
    expect(r.avatar_url).toBe(BASE + OLD)
    expect(r).not.toHaveProperty('avatar_path')
  })
  it('settings/profile: username yoxdursa toxunulmur, null = sil, sətir 3..20; ad 2..80', async () => {
    const { c, calls } = ctx({ settings_profile: S })
    await dispatch('settings/profile', c, { displayName: '  Aysel M  ' })
    expect(calls[0]!.args).toEqual({ p_user: U, p_display_name: 'Aysel M', p_set_username: false, p_username: null })
    await dispatch('settings/profile', c, { username: null })
    expect(calls[1]!.args).toEqual({ p_user: U, p_display_name: null, p_set_username: true, p_username: null })
    await dispatch('settings/profile', c, { username: 'Aysel_99' })
    expect(calls[2]!.args).toMatchObject({ p_set_username: true, p_username: 'Aysel_99' })
    await expect(dispatch('settings/profile', c, { username: 'ab' })).rejects.toMatchObject({ code: 'bad_username' })
    await expect(dispatch('settings/profile', c, { username: 'a'.repeat(21) })).rejects.toMatchObject({ code: 'bad_username' })
    await expect(dispatch('settings/profile', c, { username: 5 })).rejects.toMatchObject({ code: 'bad_username' })
    await expect(dispatch('settings/profile', c, { displayName: 'A' })).rejects.toMatchObject({ code: 'bad_displayName' })
    await expect(dispatch('settings/profile', c, { displayName: 'x'.repeat(81) })).rejects.toMatchObject({ code: 'bad_displayName' })
    expect(calls).toHaveLength(3)
  })
  it('settings/profile: bazanın xətası statusu ilə', async () => {
    const { c } = ctx({ settings_profile: { error: 'username_taken' } })
    await expect(dispatch('settings/profile', c, { username: 'ali' })).rejects.toMatchObject({ code: 'username_taken', status: 409 })
    const c2 = ctx({ settings_profile: { error: 'username_cooldown' } }).c
    await expect(dispatch('settings/profile', c2, { username: 'ali' })).rejects.toMatchObject({ code: 'username_cooldown', status: 429 })
  })
  it('settings/privacy və settings/notify: tiplər, camelCase → snake_case, yoxdursa null/açar yox', async () => {
    const { c, calls } = ctx({ settings_privacy: S, settings_notify: S })
    await dispatch('settings/privacy', c, { showInFeed: false })
    expect(calls[0]!.args).toEqual({ p_user: U, p_is_private: null, p_show_in_feed: false })
    await expect(dispatch('settings/privacy', c, { isPrivate: 'true' })).rejects.toMatchObject({ code: 'bad_isPrivate' })
    await dispatch('settings/notify', c, { friendRequests: false, reminderHour: 0, streakReminder: true })
    expect(calls[1]!.args).toEqual({ p_user: U, p_notify: { friend_requests: false, streak_reminder: true, reminder_hour: 0 } })
    await expect(dispatch('settings/notify', c, { reminderHour: 24 })).rejects.toMatchObject({ code: 'bad_reminderHour' })
    await expect(dispatch('settings/notify', c, { reminderHour: 7.5 })).rejects.toMatchObject({ code: 'bad_reminderHour' })
    await expect(dispatch('settings/notify', c, { likes: 1 })).rejects.toMatchObject({ code: 'bad_likes' })
    expect(calls).toHaveLength(2)
  })
  it('settings/avatar: image sətir olmalıdır; settings/avatar/remove, account/security', async () => {
    const { c, calls } = ctx({ clear_avatar: { old_path: null }, account_security: { has_password: false, email: 'ay***@x.az', phone: null } })
    for (const image of [undefined, 5, '', 'x'.repeat(400_001)]) {
      await expect(dispatch('settings/avatar', c, { image })).rejects.toBeInstanceOf(ApiError)
    }
    expect(await dispatch('settings/avatar/remove', c, {})).toEqual({ avatar_url: null })
    expect(await dispatch('account/security', c, {})).toEqual({ has_password: false, email: 'ay***@x.az', phone: null })
    expect(calls.map((x) => x.fn)).toEqual(['clear_avatar', 'account_security'])
  })
})

describe('restAvatars (Storage REST)', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('yükləmə: POST, image/jpeg, x-upsert false, service açarı; ictimai URL', async () => {
    const f = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', f)
    const s = restAvatars({ url: 'https://ref.supabase.co', serviceKey: 'k' })
    await s.put('a/x.jpg', Uint8Array.from([1, 2]))
    const [url, init] = f.mock.calls[0]!
    expect(url).toBe('https://ref.supabase.co/storage/v1/object/avatars/a/x.jpg')
    expect(init.method).toBe('POST')
    expect(init.headers['content-type']).toBe('image/jpeg')
    expect(init.headers['x-upsert']).toBe('false')
    expect(s.publicUrl('a/x.jpg')).toBe('https://ref.supabase.co/storage/v1/object/public/avatars/a/x.jpg')
    f.mockResolvedValueOnce(new Response('dup', { status: 409 }))
    await expect(s.put('a/x.jpg', Uint8Array.from([1]))).rejects.toThrow(/409/)
  })
})

describe('profile/get (S2: yalnız özü) və session/finish milestones', () => {
  const ctx = (responses: Record<string, unknown>) => {
    const { db, calls } = fakeDb(responses)
    const { store } = fakeStore()
    return { c: { db, userId: U, live: {} as Ctx['live'], admin: {} as Ctx['admin'], avatars: store } satisfies Ctx, calls }
  }
  const view = {
    relation: 'self', full: true, friends_count: 0, friends_since: null, milestones: [],
    card: { no: 104829, name: 'Aysel M', username: null, avatar_path: OLD, premium: false, role: null, private: false },
    stats: { answered_total: 3, correct_total: 2, study_minutes: 1, konspekt_opened: 0, tests_finished: 0, active_days: 1, streak_current: 1, streak_longest: 1, last_active_day: '2026-12-08' },
  }
  it('no yoxdursa özü; baxan tokendən; kartda avatar_url, yol yoxdur', async () => {
    const { c, calls } = ctx({ profile_view: view })
    const r = await dispatch('profile/get', c, { viewer: 'başqası' }) as { card: Record<string, unknown> }
    expect(calls[0]).toEqual({ fn: 'profile_view', args: { p_viewer: U, p_no: null } })
    expect(r.card.avatar_url).toBe(BASE + OLD)
    expect(r.card).not.toHaveProperty('avatar_path')
  })
  it('no: 1..9 999 999 999 tam ədəd; olmayan/başqası 404', async () => {
    const { c, calls } = ctx({ profile_view: { error: 'not_found' } })
    for (const no of [0, -1, 1.5, '104829', 10_000_000_000]) await expect(dispatch('profile/get', c, { no })).rejects.toMatchObject({ code: 'bad_no' })
    expect(calls).toHaveLength(0)
    await expect(dispatch('profile/get', c, { no: 104830 })).rejects.toMatchObject({ code: 'not_found', status: 404 })
    expect(calls[0]!.args).toEqual({ p_viewer: U, p_no: 104830 })
  })
  it('session/finish: RPC-nin milestones massivi olduğu kimi ötürülür (adi rejimdə kartlara toxunulmur)', async () => {
    const ms = [{ id: 7, kind: 'solved', scope: '', level: 50, payload: { total: 50 }, at: '2026-12-08T10:00:00Z' }]
    const { c, calls } = ctx({ finish_session: { total: 10, correct: 7, percent: 70, mode: 'topic', milestones: ms } })
    const r = await dispatch('session/finish', c, { session: '11111111-1111-4111-8111-111111111111' }) as Record<string, unknown>
    expect(r.milestones).toEqual(ms)
    expect(calls.map((x) => x.fn)).toEqual(['finish_session'])
  })
})
