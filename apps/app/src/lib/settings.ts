/**
 * Ayarlar məlumat qatı (CONTRACTS-WAVE-3, bölmə 5.3 "T9", 6, 10): profil adı və istifadəçi adı, məxfilik, bildiriş
 * ayarları, avatar, hesab təhlükəsizliyi, parol (ADR 0018), lokal seriya xatırlatması, çıxış.
 *
 * Native modullar (şəkil seçici, şəkil kiçiltmə, lokal bildiriş) çağırış anında və qorunaraq yüklənir (H6,
 * `haptics.ts` nümunəsi): modul binarda yoxdursa funksiya işləmir, tətbiq dayanmır. Düyməni göstərməzdən əvvəl
 * `canPickAvatar()` / `canScheduleReminders()` yoxla.
 */
import { useQuery } from '@tanstack/react-query'
import { Platform } from 'react-native'
import { ApiFailure, call } from './api'
import { DIAG_KEY, HOOKS_KEY } from './guest'
import { isBreached } from './passwordBreach'
import { textOfDay } from './motivation'
import { checkPassword, type PersonalInfo } from './passwordPolicy'
import { queryClient } from './queryClient'
import type { NotifyPrefs, Settings, Stats } from './social'
import { secureStorage } from './storage'
import { TOUR_KEY } from './tourState'
import { supabase } from './supabase'

/** `undefined` sahələri gövdəyə yazılmır; `null` yazılır (`username: null` = sil). */
function body(b: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined))
}

// ---- Avatar köməkçiləri (saf) ----

/** Serverin qəbul etdiyi ən böyük JPEG (deşifrədən sonra). */
export const AVATAR_MAX_BYTES = 262_144
/** Klientdə kiçiltmə ölçüsü və keyfiyyəti (bölmə 10). */
export const AVATAR_PX = 512
const AVATAR_QUALITY = 0.8
const AVATAR_PATH_RE = /^a\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/

/**
 * Göndəriləcək base64: `data:...;base64,` prefiksi və boşluqlar atılır, format və ölçü yoxlanır.
 * Server yenə özü yoxlayır (JPEG strukturu, ölçü 128..1024, EXIF silinir).
 */
export function avatarPayload(raw: string): { ok: true; image: string } | { ok: false; code: 'bad_image'; status: 400 } | { ok: false; code: 'too_large'; status: 413 } {
  const image = raw.replace(/^data:[^,]*,/, '').replace(/\s+/g, '')
  if (image.length === 0 || image.length % 4 !== 0 || !B64_RE.test(image)) return { ok: false, code: 'bad_image', status: 400 }
  const pad = image.endsWith('==') ? 2 : image.endsWith('=') ? 1 : 0
  if ((image.length / 4) * 3 - pad > AVATAR_MAX_BYTES) return { ok: false, code: 'too_large', status: 413 }
  return { ok: true, image }
}

/** Kvadrat olmayan şəkil üçün mərkəzdən kvadrat kəsim (vebdə `allowsEditing` kəsmir). Kvadratdırsa null. */
export function squareCrop(width: number, height: number): { originX: number; originY: number; width: number; height: number } | null {
  if (width === height) return null
  const s = Math.min(width, height)
  return { originX: Math.floor((width - s) / 2), originY: Math.floor((height - s) / 2), width: s, height: s }
}

/**
 * Öz profilimin (`auth.tsx` `profile.avatar_path`) ictimai ünvanı. Digər istifadəçilərin kartında ünvan serverdən
 * hazır gəlir (`avatar_url`). Yol formatı yanlışdırsa null.
 */
export function avatarUrl(path: string | null): string | null {
  if (!path || !AVATAR_PATH_RE.test(path)) return null
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
}

// ---- API funksiyaları ----

export type NotifyPatch = Partial<{ likes: boolean; comments: boolean; friendRequests: boolean; streakReminder: boolean; reminderHour: number }>
export type AccountSecurity = { has_password: boolean; email: string | null; phone: string | null }

export const settingsApi = {
  get: () => call<Settings>('settings/get', {}),
  /** Yalnız verilən sahələr dəyişir. `username: null` = sil. Ad: dəqiqədə 3; istifadəçi adı: 14 gündə bir. */
  profile: (b: { displayName?: string; username?: string | null }) => call<Settings>('settings/profile', body(b)),
  privacy: (b: { isPrivate?: boolean; showInFeed?: boolean }) => call<Settings>('settings/privacy', body(b)),
  /** `reminderHour`: 0..23. Dəyişdikdən sonra `scheduleStreakReminders(settings.notify, stats)` yenidən çağır. */
  notify: (b: NotifyPatch) => call<Settings>('settings/notify', body(b)),
  /** `pickAvatar()`-ın nəticəsi. Pozuq və ya 256 KB-dan böyük şəkil serverə getmir (`bad_image`, `too_large`). */
  avatar: (jpegBase64: string): Promise<{ avatar_url: string }> => {
    const p = avatarPayload(jpegBase64)
    if (!p.ok) return Promise.reject(new ApiFailure(p.code, p.status))
    return call<{ avatar_url: string }>('settings/avatar', { image: p.image })
  },
  removeAvatar: () => call<{ avatar_url: null }>('settings/avatar/remove', {}),
  /** E-poçt və telefon maskalıdır; `has_password` "Parol təyin et" və "Parolu dəyiş" arasında seçim üçündür. */
  security: () => call<AccountSecurity>('account/security', {}),
  /** Sızmış parol yoxlaması: SHA-1 heşinin YALNIZ ilk 5 simvolu gedir (`passwordBreach.ts`). `null`: xidmət cavab vermədi. */
  passwordRange: (prefix: string) => call<{ range: string | null }>('account/password-check', { prefix }),
}

export const settingsKey = ['settings'] as const

/** Ayarlar ekranı. Mutasiyadan sonra: `invalidateAfter(qc, { kind: 'settings' })` + `refreshProfile()`. */
export const useSettings = () => useQuery({
  queryKey: settingsKey,
  queryFn: () => settingsApi.get(),
})

// ---- Native modullar (çağırış anında, qorunaraq) ----

type NativeName = 'expo-image-picker' | 'expo-image-manipulator' | 'expo-notifications'
type Loader = (name: NativeName) => unknown

// Metro: `try` içindəki `require` isteğe bağlı asılılıqdır (allowOptionalDependencies): paket quraşdırılmayıbsa
// yığım pozulmur, çağırış `null` qaytarır. Hər `require` ayrıca `try`-dadır və adı sabit sətirdir.
const defaultLoader: Loader = (name) => {
  switch (name) {
    case 'expo-image-picker': try { return require('expo-image-picker') } catch { return null }
    case 'expo-image-manipulator': try { return require('expo-image-manipulator') } catch { return null }
    case 'expo-notifications': try { return require('expo-notifications') } catch { return null }
  }
}
let loader: Loader = defaultLoader
const cache = new Map<NativeName, unknown>()

/** Yalnız testlər üçün: saxta modul yükləyicisi (`null` = defolt). Keşi təmizləyir. */
export function setNativeLoader(fn: Loader | null): void {
  loader = fn ?? defaultLoader
  cache.clear()
}

function load<T>(name: NativeName): T | null {
  if (!cache.has(name)) {
    let lib: unknown = null
    try { lib = loader(name) ?? null } catch { lib = null }
    cache.set(name, lib)
  }
  return (cache.get(name) as T | null) ?? null
}

// expo-image-picker / expo-image-manipulator (SDK 58) üçün lazım olan minimal forma (paketlər hələ quraşdırılmayıb).
type PickerLib = {
  launchImageLibraryAsync(o: { mediaTypes: 'images'; allowsEditing: boolean; aspect: [number, number]; exif: boolean; quality: number }):
    Promise<{ canceled: boolean; assets?: { uri: string; width: number; height: number }[] | null }>
}
type ManipContext = {
  crop(r: { originX: number; originY: number; width: number; height: number }): ManipContext
  resize(s: { width: number; height: number }): ManipContext
  renderAsync(): Promise<{ saveAsync(o: { format: string; compress: number; base64: boolean }): Promise<{ base64?: string | null }> }>
}
type ManipLib = { ImageManipulator: { manipulate(uri: string): ManipContext }; SaveFormat: { JPEG: string } }

/** Şəkil seçmək mümkündürmü (modul binarda var). */
export function canPickAvatar(): boolean {
  return load<PickerLib>('expo-image-picker') !== null && load<ManipLib>('expo-image-manipulator') !== null
}

/**
 * Qalereyadan şəkil: kvadrat kəsim, 512×512, JPEG 0.8, base64 (EXIF istənmir; server onsuz da silir).
 * Ləğv → null. Modul yoxdur → `ApiFailure('unavailable', 0)`. Şəkil açılmadı → `ApiFailure('bad_image', 400)`.
 * Nəticə `settingsApi.avatar(...)`-a verilir.
 */
export async function pickAvatar(): Promise<string | null> {
  const picker = load<PickerLib>('expo-image-picker')
  const manip = load<ManipLib>('expo-image-manipulator')
  if (!picker || !manip) throw new ApiFailure('unavailable', 0)
  let picked: Awaited<ReturnType<PickerLib['launchImageLibraryAsync']>>
  try {
    picked = await picker.launchImageLibraryAsync({ mediaTypes: 'images', allowsEditing: true, aspect: [1, 1], exif: false, quality: 1 })
  } catch {
    throw new ApiFailure('bad_image', 400)
  }
  const a = picked.assets?.[0]
  if (picked.canceled || !a) return null
  try {
    let ctx = manip.ImageManipulator.manipulate(a.uri)
    const crop = squareCrop(a.width, a.height)
    if (crop) ctx = ctx.crop(crop)
    const img = await ctx.resize({ width: AVATAR_PX, height: AVATAR_PX }).renderAsync()
    const out = await img.saveAsync({ format: manip.SaveFormat.JPEG, compress: AVATAR_QUALITY, base64: true })
    if (!out.base64) throw new Error('base64 yoxdur')
    return out.base64
  } catch {
    throw new ApiFailure('bad_image', 400)
  }
}

// ---- Lokal seriya xatırlatması (expo-notifications; vebdə yoxdur) ----

type NotifLib = {
  SchedulableTriggerInputTypes: { DATE: string }
  AndroidImportance?: { DEFAULT: number }
  getPermissionsAsync(): Promise<{ status: string; canAskAgain?: boolean }>
  requestPermissionsAsync(): Promise<{ status: string }>
  setNotificationChannelAsync?(id: string, c: { name: string; importance: number }): Promise<unknown>
  cancelAllScheduledNotificationsAsync(): Promise<void>
  scheduleNotificationAsync(r: { content: { title: string; body: string }; trigger: { type: string; date: Date; channelId?: string } }): Promise<string>
}

/**
 * Bildirişin mətni. Rəqəmsizdir (bölmə 10). UI mətnləri `az.ts`-dədir: B oradakı mətni üçüncü arqumentlə ötürə
 * bilər; verilməsə bu defolt işlənir.
 */
export type ReminderText = { title: string; body: string; channel: string; /** Verilibsə hər gün növbəti mətn göstərilir. */ bodies?: readonly string[] }
export const DEFAULT_REMINDER_TEXT: ReminderText = { title: 'Karyeram Accademy', body: 'Bu gün də bir neçə sual həll et.', channel: 'Xatırlatmalar' }
const CHANNEL_ID = 'streak-reminders'
const BAKU_MS = 4 * 3600_000
const DAY_MS = 86_400_000

/** Lokal bildiriş planlamaq mümkündürmü (telefonda və modul binarda var). Vebdə ayar gizlənir. */
export function canScheduleReminders(): boolean {
  return Platform.OS !== 'web' && load<NotifLib>('expo-notifications') !== null
}

/**
 * Xatırlatma vaxtları (saf): növbəti 7 Bakı günü, hər gün `reminder_hour:00` (Bakı vaxtı, UTC+4). Keçmiş vaxt
 * atlanır; bu gün artıq aktivdirsə (`last_active_day` = Bakı bu günü) bu günkü atlanır. Söndürülüb: boş.
 */
export function reminderTimes(prefs: NotifyPrefs, stats: Pick<Stats, 'last_active_day'> | null, now: Date = new Date()): Date[] {
  const h = prefs.reminder_hour
  if (!prefs.streak_reminder || !Number.isInteger(h) || h < 0 || h > 23) return []
  const today = new Date(now.getTime() + BAKU_MS).toISOString().slice(0, 10)
  const midnight = Date.parse(`${today}T00:00:00Z`) - BAKU_MS
  const out: Date[] = []
  for (let d = 0; d < 7; d++) {
    const t = midnight + d * DAY_MS + h * 3600_000
    if (t <= now.getTime()) continue
    if (d === 0 && stats?.last_active_day === today) continue
    out.push(new Date(t))
  }
  return out
}

/**
 * Hər açılışda, testdən sonra və bildiriş ayarı dəyişəndə çağır (`settings.notify`, `useMyProfile().stats`).
 * Köhnə planı silir və yenisini qurur. İcazə yalnız heç soruşulmayıbsa bir dəfə soruşulur. Heç vaxt atmır.
 */
export async function scheduleStreakReminders(prefs: NotifyPrefs, stats: Stats | null, text: ReminderText = DEFAULT_REMINDER_TEXT, now: Date = new Date()): Promise<void> {
  if (Platform.OS === 'web') return
  const n = load<NotifLib>('expo-notifications')
  if (!n) return
  try {
    await n.cancelAllScheduledNotificationsAsync()
    const times = reminderTimes(prefs, stats, now)
    if (times.length === 0) return
    if (Platform.OS === 'android') await n.setNotificationChannelAsync?.(CHANNEL_ID, { name: text.channel, importance: n.AndroidImportance?.DEFAULT ?? 3 })
    let perm = await n.getPermissionsAsync()
    if (perm.status === 'undetermined' && perm.canAskAgain !== false) perm = await n.requestPermissionsAsync()
    if (perm.status !== 'granted') return
    for (const date of times) {
      await n.scheduleNotificationAsync({
        content: { title: text.title, body: text.bodies?.length ? textOfDay(text.bodies, date) : text.body },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL_ID },
      })
    }
  } catch {
    // Xatırlatma mütləq deyil: xəta tətbiqi dayandırmır.
  }
}

/** Bütün planlanmış xatırlatmaları silir (çıxış, hesab silmə, ayarı söndürmə). Heç vaxt atmır. */
export async function cancelReminders(): Promise<void> {
  if (Platform.OS === 'web') return
  try { await load<NotifLib>('expo-notifications')?.cancelAllScheduledNotificationsAsync() } catch { /* mütləq deyil */ }
}

// ---- Parol (H4, ADR 0018: Supabase Auth-un öz çağırışları; qayda `passwordPolicy.ts`-dədir) ----

type AuthErrorLike = { code?: string | null; status?: number | null; name?: string | null; message?: string | null }

/** Auth xətasını `ApiFailure`-a çevirir: kod saxlanır (`weak_password`, `same_password`, `reauthentication_not_valid`, `invalid_credentials`), şəbəkə → `network`. */
export function authFailure(e: AuthErrorLike): ApiFailure {
  if (e.name === 'AuthRetryableFetchError' || e.status === 0) return new ApiFailure('network', 0)
  const status = typeof e.status === 'number' && e.status >= 400 ? e.status : 400
  return new ApiFailure(typeof e.code === 'string' && e.code ? e.code : 'auth_error', status)
}

/** E-poçta (və ya SMS) təsdiq kodu göndərilir (`nonce`). */
export async function requestReauth(): Promise<void> {
  const { error } = await supabase.auth.reauthenticate()
  if (error) throw authFailure(error)
}

/**
 * Parol qoymaq və ya dəyişmək (ADR 0018). Sıra: lokal qaydalar (`weak_password`) → sızmış parol yoxlaması (`pwned_password`;
 * serverə heşin yalnız 5 simvolu gedir, xidmət cavab verməsə keçir) → GoTrue → digər cihazların sessiyaları bağlanır.
 * `nonce`: təsdiq kodu. Sessiya 24 saatdan təzədirsə server onu istəmir; köhnədirsə `reauthentication_needed` atılır.
 * `othersSignedOut: false`: parol dəyişib, amma digər cihazlardan çıxış təsdiqlənməyib.
 */
export async function setPassword(password: string, nonce?: string, personal: PersonalInfo = {}): Promise<{ othersSignedOut: boolean }> {
  if (checkPassword(password, personal)) throw new ApiFailure('weak_password', 422)
  if (await isBreached(password, settingsApi.passwordRange)) throw new ApiFailure('pwned_password', 422)
  const { error } = await supabase.auth.updateUser(nonce ? { password, nonce } : { password })
  if (error) throw authFailure(error)
  // Parol artıq dəyişib: buradakı xəta onu uğursuz göstərməməlidir. (GoTrue özü də digər sessiyaları bağlayır; bu, təsdiqdir.)
  const out = await supabase.auth.signOut({ scope: 'others' }).catch((e: unknown) => ({ error: e }))
  return { othersSignedOut: !out.error }
}

/** Parolla girişdə hesabın olub-olmadığını (və dayandırıldığını) bildirən kodlar: hamısı eyni `invalid_credentials` görünür. */
const REVEALING = new Set(['user_banned', 'user_not_found', 'email_not_confirmed', 'phone_not_confirmed', 'validation_failed'])

/**
 * Parolla giriş; istifadəçi ID-sini qaytarır. Parol qaydası burada YOXLANMIR (köhnə 8 simvolluq parol işləyir). Sonrakı axın OTP
 * girişi ilə eynidir (Gate: `device/claim`, razılıq). Səhv → `invalid_credentials`.
 */
export async function passwordSignIn(id: { email: string } | { phone: string }, password: string): Promise<string | null> {
  const { data, error } = 'email' in id
    ? await supabase.auth.signInWithPassword({ email: id.email, password })
    : await supabase.auth.signInWithPassword({ phone: id.phone, password })
  if (error) {
    const f = authFailure(error)
    throw REVEALING.has(f.code) ? new ApiFailure('invalid_credentials', 400) : f
  }
  return data.user?.id ?? null
}

// ---- Çıxış ----

/**
 * Çıxış: xatırlatmalar silinir, sorğu keşi təmizlənir, qonaq məlumatı (`karyeram.hooks`, `karyeram.diag`) və turun
 * lokal açarı (`karyeram.tour.done`, növbəti hesab öz turunu görsün) silinir, sonra Auth çıxışı. `global`: bütün cihazlarda. Cihaz ID-si və `karyeram.welcome.seen` qalır.
 * Hesab silindikdən sonra da `signOutEverywhere('local')` çağır. Auth xətası `ApiFailure` kimi atılır.
 */
export async function signOutEverywhere(scope: 'local' | 'global'): Promise<void> {
  await cancelReminders()
  queryClient.clear()
  await secureStorage.removeItem(HOOKS_KEY)
  await secureStorage.removeItem(DIAG_KEY)
  await secureStorage.removeItem(TOUR_KEY)
  const { error } = await supabase.auth.signOut({ scope })
  if (error) throw authFailure(error)
}
