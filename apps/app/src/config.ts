/** Mühit konfiqurasiyası. EXPO_PUBLIC_* dəyişənləri build zamanı paketə yazılır: burada SİR saxlanmır. */
import Constants from 'expo-constants'

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? ''
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? ''
// Giriş üsulları: "phone,email" (defolt) və ya yalnız "email" / "phone". SMS provayderi qoşulmayıbsa "email".
const methods = (process.env.EXPO_PUBLIC_AUTH_METHODS ?? 'phone,email').split(',').map((x: string) => x.trim())

export const config = {
  supabaseUrl: url.replace(/\/+$/, ''),
  /** Anon açar ictimaidir (RLS qoruyur); service_role heç vaxt klientə düşməməlidir. */
  supabaseAnonKey: anonKey,
  apiBase: `${url.replace(/\/+$/, '')}/functions/v1/api`,
  brand: 'Karyeram Accademy',
  authPhone: methods.includes('phone'),
  authEmail: methods.includes('email') || !methods.includes('phone'),
  /** Google/Apple düymələri: hələ yalnız "tezliklə" deyir. Mağaza yığımında "off" (işləməyən düymə rədd səbəbidir). */
  socialLogin: process.env.EXPO_PUBLIC_SOCIAL_LOGIN !== 'off',
  /**
   * Canlı dərsin yazışması (çat). Birinci buraxılışda gizlidir (sahibin qərarı 2026-12-24): çatda şikayət və bloklama yoxdur,
   * Google Play isə istifadəçi məzmunu üçün bunu tələb edir. "on" yalnız sınaq üçündür.
   */
  liveChat: process.env.EXPO_PUBLIC_LIVE_CHAT === 'on',
  /** app.json "version": serverə x-app-version başlığı ilə gedir (minimum versiya yoxlaması). */
  appVersion: Constants.expoConfig?.version ?? '0.0.0',
  /** Sorğu vaxt limiti (ms). */
  requestTimeoutMs: 15_000,
  /** Müəllimin əlaqə nömrəsi (material və kurs üçün). */
  contactPhone: process.env.EXPO_PUBLIC_CONTACT_PHONE ?? '0103758593',
  contactPhoneDisplay: process.env.EXPO_PUBLIC_CONTACT_PHONE_DISPLAY ?? '010 375 85 93',
  /** Dəstək e-poçtu (hesab silmə səhifəsində göstərilir). Mühitdə verilməsə operatorun ünvanı (D-903, sahibin qərarı 2026-12-20). */
  supportEmail: (process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '').trim() || 'karyeramaccademy@gmail.com',
} as const

export const configError = !url || !anonKey
  ? 'EXPO_PUBLIC_SUPABASE_URL və EXPO_PUBLIC_SUPABASE_ANON_KEY təyin edilməyib (apps/app/.env).'
  : null
