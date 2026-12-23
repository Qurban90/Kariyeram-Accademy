import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// api.ts, supabase.ts, queryClient.ts native/şəbəkə modulları yükləyir: testdə saxta modullar.
const m = vi.hoisted(() => {
  class FakeFailure extends Error {
    constructor(public code: string, public status: number) { super(code) }
  }
  const order: string[] = []
  return {
    FakeFailure, order,
    call: vi.fn(),
    signOut: vi.fn(async (_o: unknown) => { order.push('signOut'); return { error: null as unknown } }),
    reauthenticate: vi.fn(async () => ({ error: null as unknown })),
    updateUser: vi.fn(async (_o: unknown) => ({ data: {}, error: null as unknown })),
    signInWithPassword: vi.fn(async (_o: unknown) => ({ data: {}, error: null as unknown })),
    clear: vi.fn(() => { order.push('clear') }),
    removeItem: vi.fn(async (k: string) => { order.push(`remove:${k}`) }),
  }
})
vi.mock('./api', () => ({ ApiFailure: m.FakeFailure, call: (...a: unknown[]) => m.call(...a) }))
vi.mock('./supabase', () => ({
  supabase: {
    auth: { signOut: m.signOut, reauthenticate: m.reauthenticate, updateUser: m.updateUser, signInWithPassword: m.signInWithPassword },
    storage: { from: (b: string) => ({ getPublicUrl: (p: string) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/${b}/${p}` } }) }) },
  },
}))
vi.mock('./queryClient', () => ({ queryClient: { clear: m.clear } }))
vi.mock('./storage', () => ({ secureStorage: { removeItem: m.removeItem, getItem: async () => null, setItem: async () => {} } }))
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }))
vi.mock('expo-crypto', () => ({ randomUUID: () => 'x' }))

import {
  AVATAR_MAX_BYTES, authFailure, avatarPayload, avatarUrl, canPickAvatar, cancelReminders, passwordSignIn, pickAvatar,
  reminderTimes, requestReauth, scheduleStreakReminders, setNativeLoader, setPassword, settingsApi, settingsKey, signOutEverywhere, squareCrop,
} from './settings'
import { setCryptoLoader } from './passwordBreach'
import type { NotifyPrefs, Stats } from './social'

beforeEach(() => {
  m.call.mockReset(); m.order.length = 0
  m.signOut.mockClear(); m.updateUser.mockClear(); m.signInWithPassword.mockClear(); m.reauthenticate.mockClear()
  setNativeLoader(null)
  setCryptoLoader(() => null)
})

describe('ayarlar: marşrut və gövdə (bölmə 5.3, T9)', () => {
  it('hər funksiya', async () => {
    m.call.mockResolvedValue({})
    const cases: [() => Promise<unknown>, string, Record<string, unknown>][] = [
      [() => settingsApi.get(), 'settings/get', {}],
      [() => settingsApi.profile({ displayName: 'Aysel M' }), 'settings/profile', { displayName: 'Aysel M' }],
      [() => settingsApi.profile({ username: 'aysel' }), 'settings/profile', { username: 'aysel' }],
      [() => settingsApi.profile({ username: null }), 'settings/profile', { username: null }],
      [() => settingsApi.privacy({ isPrivate: true }), 'settings/privacy', { isPrivate: true }],
      [() => settingsApi.privacy({ showInFeed: false, isPrivate: undefined }), 'settings/privacy', { showInFeed: false }],
      [() => settingsApi.notify({ likes: false, reminderHour: 21 }), 'settings/notify', { likes: false, reminderHour: 21 }],
      [() => settingsApi.removeAvatar(), 'settings/avatar/remove', {}],
      [() => settingsApi.security(), 'account/security', {}],
    ]
    for (const [fn, route, body] of cases) {
      m.call.mockClear()
      await fn()
      expect(m.call.mock.calls[0]![0]).toBe(route)
      expect(m.call.mock.calls[0]![1]).toEqual(body)
    }
    expect(settingsKey).toEqual(['settings'])
  })

  it('avatar: base64 göndərilir, data URL prefiksi atılır', async () => {
    m.call.mockResolvedValue({ avatar_url: 'u' })
    await settingsApi.avatar('data:image/jpeg;base64,/9j/AAAA')
    expect(m.call).toHaveBeenLastCalledWith('settings/avatar', { image: '/9j/AAAA' })
  })

  it('avatar: böyük və ya pozuq şəkil serverə getmir', async () => {
    await expect(settingsApi.avatar('A'.repeat(400_000))).rejects.toMatchObject({ code: 'too_large', status: 413 })
    await expect(settingsApi.avatar('')).rejects.toMatchObject({ code: 'bad_image', status: 400 })
    await expect(settingsApi.avatar('@@@notbase64')).rejects.toMatchObject({ code: 'bad_image' })
    expect(m.call).not.toHaveBeenCalled()
  })
})

describe('avatar köməkçiləri', () => {
  it('deşifrədən sonrakı ölçü: 256 KB-a qədər keçir', () => {
    expect(AVATAR_MAX_BYTES).toBe(262_144)
    expect(avatarPayload('QUJD')).toEqual({ ok: true, image: 'QUJD' })
    expect(avatarPayload('QUI=')).toEqual({ ok: true, image: 'QUI=' })
    expect(avatarPayload(' QU\nJD ')).toEqual({ ok: true, image: 'QUJD' })
    expect(avatarPayload('A'.repeat(349_524)).ok).toBe(true) // 262 143 bayt
    expect(avatarPayload('A'.repeat(349_528))).toEqual({ ok: false, code: 'too_large', status: 413 }) // 262 146 bayt
    expect(avatarPayload('QUJ')).toEqual({ ok: false, code: 'bad_image', status: 400 }) // uzunluq 4-ə bölünmür
  })
  it('kvadrat kəsim: mərkəzdən, kvadratdırsa null', () => {
    expect(squareCrop(1000, 1000)).toBeNull()
    expect(squareCrop(1200, 800)).toEqual({ originX: 200, originY: 0, width: 800, height: 800 })
    expect(squareCrop(801, 1200)).toEqual({ originX: 0, originY: 199, width: 801, height: 801 })
  })
  it('ictimai ünvan yalnız düzgün yol üçün', () => {
    expect(avatarUrl('a/0f8e2a6c-1b2d-4c3e-8f9a-0123456789ab.jpg')).toBe('https://x.supabase.co/storage/v1/object/public/avatars/a/0f8e2a6c-1b2d-4c3e-8f9a-0123456789ab.jpg')
    for (const p of [null, '', 'a/../x.jpg', 'b/0f8e2a6c-1b2d-4c3e-8f9a-0123456789ab.jpg', 'a/0f8e2a6c-1b2d-4c3e-8f9a-0123456789ab.png']) expect(avatarUrl(p)).toBeNull()
  })
})

describe('native modul yoxdursa tətbiq dayanmır (H6)', () => {
  it('şəkil seçici yoxdur: canPickAvatar false, pickAvatar unavailable atır', async () => {
    setNativeLoader(() => null)
    expect(canPickAvatar()).toBe(false)
    await expect(pickAvatar()).rejects.toMatchObject({ code: 'unavailable' })
  })
  it('bildiriş modulu yoxdur: planlama və ləğv səssiz keçir', async () => {
    setNativeLoader(() => null)
    await expect(scheduleStreakReminders(prefs(), stats(null))).resolves.toBeUndefined()
    await expect(cancelReminders()).resolves.toBeUndefined()
  })
})

describe('şəkil seçimi (saxta modullarla)', () => {
  const libs = (result: unknown, w = 1200, h = 800) => {
    const steps: string[] = []
    const ctx = {
      crop: (r: unknown) => { steps.push(`crop:${JSON.stringify(r)}`); return ctx },
      resize: (s: unknown) => { steps.push(`resize:${JSON.stringify(s)}`); return ctx },
      renderAsync: async () => ({ saveAsync: async (o: unknown) => { steps.push(`save:${JSON.stringify(o)}`); return { uri: 'f', width: 512, height: 512, base64: 'QUJD' } } }),
    }
    const picker = { launchImageLibraryAsync: vi.fn(async () => result ?? { canceled: false, assets: [{ uri: 'file://a.jpg', width: w, height: h }] }) }
    const manip = { ImageManipulator: { manipulate: (_u: string) => ctx }, SaveFormat: { JPEG: 'jpeg' } }
    setNativeLoader((n) => (n === 'expo-image-picker' ? picker : n === 'expo-image-manipulator' ? manip : null))
    return { steps, picker }
  }
  it('kəsir, 512 px-ə kiçildir, JPEG 0.8 base64 qaytarır; EXIF istənmir', async () => {
    const { steps, picker } = libs(null)
    expect(canPickAvatar()).toBe(true)
    await expect(pickAvatar()).resolves.toBe('QUJD')
    expect(picker.launchImageLibraryAsync).toHaveBeenCalledWith(expect.objectContaining({ mediaTypes: 'images', allowsEditing: true, aspect: [1, 1], exif: false }))
    expect(steps).toEqual([
      'crop:{"originX":200,"originY":0,"width":800,"height":800}',
      'resize:{"width":512,"height":512}',
      'save:{"format":"jpeg","compress":0.8,"base64":true}',
    ])
  })
  it('ləğv: null', async () => {
    libs({ canceled: true, assets: null })
    await expect(pickAvatar()).resolves.toBeNull()
  })
})

describe('parol (H4, ADR 0018, Supabase Auth)', () => {
  const PW = 'sari gemi 27'
  /** SHA-1("sari gemi 27") node:crypto ilə; ilk 5 simvol serverə gedir. */
  const HASH = createHash('sha1').update(PW).digest('hex').toUpperCase()
  const crypto = () => ({ digestStringAsync: async (_a: string, d: string) => createHash('sha1').update(d).digest('hex') })

  it('Auth xətası ApiFailure-a çevrilir (kod saxlanır)', () => {
    expect(authFailure({ code: 'weak_password', status: 422, name: 'AuthApiError' })).toMatchObject({ code: 'weak_password', status: 422 })
    expect(authFailure({ code: 'reauthentication_not_valid', status: 400 })).toMatchObject({ code: 'reauthentication_not_valid', status: 400 })
    expect(authFailure({ name: 'AuthRetryableFetchError', status: 0 })).toMatchObject({ code: 'network', status: 0 })
    expect(authFailure({ message: 'x' })).toMatchObject({ code: 'auth_error', status: 400 })
  })
  it('requestReauth; setPassword kodsuz (təzə sessiya) və kodla; sonra digər cihazların sessiyası bağlanır', async () => {
    await requestReauth()
    expect(m.reauthenticate).toHaveBeenCalledTimes(1)
    await expect(setPassword(PW)).resolves.toEqual({ othersSignedOut: true })
    expect(m.updateUser).toHaveBeenLastCalledWith({ password: PW })
    expect(m.signOut).toHaveBeenLastCalledWith({ scope: 'others' })
    await setPassword(PW, '123456')
    expect(m.updateUser).toHaveBeenLastCalledWith({ password: PW, nonce: '123456' })
  })
  it('digər cihazlardan çıxış alınmasa parol yenə qoyulmuş sayılır və bu bildirilir', async () => {
    m.signOut.mockResolvedValueOnce({ error: { status: 500 } })
    await expect(setPassword(PW)).resolves.toEqual({ othersSignedOut: false })
    m.signOut.mockRejectedValueOnce(new Error('şəbəkə'))
    await expect(setPassword(PW)).resolves.toEqual({ othersSignedOut: false })
  })
  it('server xətası atılır və digər sessiyalara toxunulmur', async () => {
    for (const code of ['same_password', 'reauthentication_needed']) {
      m.updateUser.mockResolvedValueOnce({ data: {}, error: { code, status: 422 } })
      await expect(setPassword(PW)).rejects.toMatchObject({ code })
    }
    expect(m.signOut).not.toHaveBeenCalled()
  })
  it('zəif və şəxsi məlumatlı parol heç yerə getmir', async () => {
    await expect(setPassword('short', '1')).rejects.toMatchObject({ code: 'weak_password' })
    await expect(setPassword('nigar gemi 27', undefined, { name: 'Nigar Əliyeva' })).rejects.toMatchObject({ code: 'weak_password' })
    expect(m.updateUser).not.toHaveBeenCalled()
    expect(m.call).not.toHaveBeenCalled()
  })
  it('sızmış parol rədd olunur; serverə YALNIZ 5 hex simvol gedir', async () => {
    setCryptoLoader(crypto)
    m.call.mockResolvedValue({ range: `${HASH.slice(5)}:12` })
    await expect(setPassword(PW)).rejects.toMatchObject({ code: 'pwned_password' })
    expect(m.updateUser).not.toHaveBeenCalled()
    expect(m.call.mock.calls).toEqual([['account/password-check', { prefix: HASH.slice(0, 5) }]])
  })
  it('yoxlama xidməti işləmirsə və ya limit dolubsa parol keçir (fail-open)', async () => {
    setCryptoLoader(crypto)
    m.call.mockRejectedValueOnce(new m.FakeFailure('rate_limited', 429))
    await setPassword(PW)
    m.call.mockResolvedValueOnce({ range: null })
    await setPassword(PW)
    expect(m.updateUser).toHaveBeenCalledTimes(2)
  })
  it('passwordSignIn: köhnə qısa parol serverə olduğu kimi gedir; hesabın ID-si qayıdır', async () => {
    m.signInWithPassword.mockResolvedValueOnce({ data: { user: { id: 'u1' } }, error: null })
    await expect(passwordSignIn({ email: 'a@b.az' }, 'abc12345')).resolves.toBe('u1')
    expect(m.signInWithPassword).toHaveBeenLastCalledWith({ email: 'a@b.az', password: 'abc12345' })
    await passwordSignIn({ phone: '+994500000001' }, 'abc12345')
    expect(m.signInWithPassword).toHaveBeenLastCalledWith({ phone: '+994500000001', password: 'abc12345' })
  })
  it('giriş xətası hesabın olub-olmadığını bildirmir: hamısı invalid_credentials', async () => {
    for (const code of ['invalid_credentials', 'user_banned', 'user_not_found', 'email_not_confirmed', 'phone_not_confirmed', 'validation_failed']) {
      m.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { code, status: 403 } })
      await expect(passwordSignIn({ email: 'a@b.az' }, 'x'), code).rejects.toMatchObject({ code: 'invalid_credentials' })
    }
    m.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { code: 'over_request_rate_limit', status: 429 } })
    await expect(passwordSignIn({ email: 'a@b.az' }, 'x')).rejects.toMatchObject({ code: 'over_request_rate_limit', status: 429 })
  })
})

describe('çıxış (signOutEverywhere)', () => {
  it('xatırlatmalar, keş, qonaq məlumatı, sonra Auth çıxışı', async () => {
    setNativeLoader(() => null)
    await signOutEverywhere('global')
    expect(m.order).toEqual(['clear', 'remove:karyeram.hooks', 'remove:karyeram.diag', 'remove:karyeram.tour.done', 'signOut'])
    expect(m.signOut).toHaveBeenLastCalledWith({ scope: 'global' })
  })
  it('Auth xətası ApiFailure kimi atılır', async () => {
    setNativeLoader(() => null)
    m.signOut.mockResolvedValueOnce({ error: { name: 'AuthRetryableFetchError', status: 0 } })
    await expect(signOutEverywhere('local')).rejects.toMatchObject({ code: 'network' })
  })
})

const prefs = (o: Partial<NotifyPrefs> = {}): NotifyPrefs => ({ likes: true, comments: true, friend_requests: true, streak_reminder: true, reminder_hour: 20, ...o })
const stats = (last: string | null): Stats => ({ answered_total: 1, correct_total: 1, study_minutes: 1, konspekt_opened: 0, tests_finished: 0, active_days: 1, streak_current: 1, streak_longest: 1, last_active_day: last })

describe('seriya xatırlatmasının vaxtları (Bakı vaxtı, UTC+4)', () => {
  // 2026-12-08 10:00 Bakı = 06:00 UTC
  const now = new Date('2026-12-08T06:00:00Z')
  it('növbəti 7 gün, reminder_hour-da', () => {
    const t = reminderTimes(prefs(), stats(null), now)
    expect(t).toHaveLength(7)
    expect(t[0]!.toISOString()).toBe('2026-12-08T16:00:00.000Z')
    expect(t[6]!.toISOString()).toBe('2026-12-14T16:00:00.000Z')
  })
  it('bu gün artıq aktivdirsə bu günkü atlanır', () => {
    const t = reminderTimes(prefs(), stats('2026-12-08'), now)
    expect(t).toHaveLength(6)
    expect(t[0]!.toISOString()).toBe('2026-12-09T16:00:00.000Z')
  })
  it('saat keçibsə bu günkü atlanır; gecə yarısı sərhədi Bakı tarixi ilə', () => {
    expect(reminderTimes(prefs({ reminder_hour: 9 }), stats(null), now)[0]!.toISOString()).toBe('2026-12-09T05:00:00.000Z')
    // 2026-12-08 23:30 UTC = 2026-12-09 03:30 Bakı: "bu gün" 9 dekabrdır
    const late = new Date('2026-12-08T23:30:00Z')
    expect(reminderTimes(prefs(), stats('2026-12-09'), late)[0]!.toISOString()).toBe('2026-12-10T16:00:00.000Z')
  })
  it('söndürülübsə və ya saat yanlışdırsa boş', () => {
    expect(reminderTimes(prefs({ streak_reminder: false }), stats(null), now)).toEqual([])
    expect(reminderTimes(prefs({ reminder_hour: 24 }), stats(null), now)).toEqual([])
    expect(reminderTimes(prefs({ reminder_hour: -1 }), stats(null), now)).toEqual([])
  })
})

describe('xatırlatmaların planlanması (saxta expo-notifications)', () => {
  const notif = (status: string) => {
    const lib = {
      SchedulableTriggerInputTypes: { DATE: 'date' },
      AndroidImportance: { DEFAULT: 3 },
      getPermissionsAsync: vi.fn(async () => ({ status, canAskAgain: true })),
      requestPermissionsAsync: vi.fn(async () => ({ status: 'granted' })),
      setNotificationChannelAsync: vi.fn(async () => null),
      cancelAllScheduledNotificationsAsync: vi.fn(async () => {}),
      scheduleNotificationAsync: vi.fn(async (_r: unknown) => 'id'),
    }
    setNativeLoader((n) => (n === 'expo-notifications' ? lib : null))
    return lib
  }
  it('köhnələri ləğv edir və 7 bildiriş planlayır', async () => {
    const lib = notif('granted')
    await scheduleStreakReminders(prefs(), stats(null), undefined, new Date('2026-12-08T06:00:00Z'))
    expect(lib.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1)
    expect(lib.scheduleNotificationAsync).toHaveBeenCalledTimes(7)
    const first = lib.scheduleNotificationAsync.mock.calls[0]![0] as { content: { body: string }; trigger: { type: string; date: Date } }
    expect(first.trigger.type).toBe('date')
    expect(first.trigger.date.toISOString()).toBe('2026-12-08T16:00:00.000Z')
    expect(first.content.body).not.toMatch(/[0-9]/) // mətn rəqəmsizdir
  })
  it('mətnlər verilibsə hər gün başqası göstərilir', async () => {
    const lib = notif('granted')
    const bodies = ['a', 'b', 'c']
    await scheduleStreakReminders(prefs(), stats(null), { title: 'T', body: 'x', channel: 'c', bodies }, new Date('2026-12-08T06:00:00Z'))
    const got = lib.scheduleNotificationAsync.mock.calls.map((c) => (c[0] as { content: { body: string } }).content.body)
    expect(new Set(got)).toEqual(new Set(bodies))
    got.slice(1).forEach((b, i) => expect(b).not.toBe(got[i]))
  })
  it('icazə heç soruşulmayıbsa bir dəfə soruşulur; rədd edilibsə planlanmır və yenidən soruşulmur', async () => {
    const lib = notif('undetermined')
    await scheduleStreakReminders(prefs(), stats(null), undefined, new Date('2026-12-08T06:00:00Z'))
    expect(lib.requestPermissionsAsync).toHaveBeenCalledTimes(1)
    const denied = notif('denied')
    await scheduleStreakReminders(prefs(), stats(null), undefined, new Date('2026-12-08T06:00:00Z'))
    expect(denied.requestPermissionsAsync).not.toHaveBeenCalled()
    expect(denied.scheduleNotificationAsync).not.toHaveBeenCalled()
  })
  it('söndürülübsə yalnız ləğv edir', async () => {
    const lib = notif('granted')
    await scheduleStreakReminders(prefs({ streak_reminder: false }), stats(null))
    expect(lib.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1)
    expect(lib.scheduleNotificationAsync).not.toHaveBeenCalled()
  })
})
