/**
 * Reklam (AdMob) qaydaları: harada və nə qədər tez-tez. Native kitabxana burada yüklənmir (`adsRuntime.ts`),
 * ona görə bu fayl vahid testlə yoxlanır.
 *
 * Qayda (sahibin qərarı 2026-12-19): banner yoxdur. Test və sınaq ekranında reklam yoxdur. Tam ekran video reklam
 * yalnız nəticə ekranından çıxanda, ən azı `EVERY` test bitəndən sonra və `COOLDOWN_MS` ara ilə. Mükafatlı videonu
 * tələbə özü seçir (seriya qoruyucusu). Paketi olan tələbəyə avtomatik reklam göstərilmir.
 */

/**
 * Google-un rəsmi test vahidləri (kitabxananın `TestIds`-i ilə eyni): video tam ekran və mükafatlı video.
 * Real ID verilməyibsə bunlar işlənir.
 */
export const TEST_UNITS = {
  android: { interstitial: 'ca-app-pub-3940256099942544/8691691433', rewarded: 'ca-app-pub-3940256099942544/5224354917' },
  ios: { interstitial: 'ca-app-pub-3940256099942544/5135589807', rewarded: 'ca-app-pub-3940256099942544/1712485313' },
} as const

export type AdUnits = { interstitial: string; rewarded: string }
export type AdEnv = { on?: string; interstitial?: string; rewarded?: string }

/** Reklam yalnız `EXPO_PUBLIC_ADS=1` olanda açılır (veb və testlərdə söndürülür). */
export function adsOn(env: AdEnv): boolean {
  return env.on === '1'
}

/**
 * Real vahid ID-si `ca-app-pub-…/…` formatındadırsa o, əks halda Google-un test vahidi. Mağaza (`store`) yığımında
 * real ID-lər CI-də məcburidir (`.github/scripts/ads-guard.mjs`), ona görə bu ehtiyat yalnız pilot/lokal yığımda işləyir.
 */
export function unitsFor(platform: 'android' | 'ios', env: AdEnv): AdUnits {
  const ok = (v: string | undefined) => (v && /^ca-app-pub-\d+\/\d+$/.test(v) ? v : null)
  const test = TEST_UNITS[platform]
  return { interstitial: ok(env.interstitial) ?? test.interstitial, rewarded: ok(env.rewarded) ?? test.rewarded }
}

/**
 * Uzaqdan söndürmə açarı (`app_config.ads_enabled`, audit D-1005): yalnız açıq `false` reklamı söndürür, `true` açır.
 * Sətir yoxdursa, sütun yoxdursa (köhnə server) və ya dəyər başqa tipdədirsə `null`: qərar dəyişmir (son bilinən dəyər).
 */
export function remoteAdsFlag(row: unknown): boolean | null {
  if (!row || typeof row !== 'object') return null
  const v = (row as { ads_enabled?: unknown }).ads_enabled
  return typeof v === 'boolean' ? v : null
}

/** Açar bu qədər vaxtdan bir yenidən oxunur (söndürmə ən gec bu müddətdə və ya növbəti açılışda tətbiq olunur). */
export const REMOTE_TTL_MS = 5 * 60_000

export const EVERY = 3
export const COOLDOWN_MS = 8 * 60_000

export type Gate = { sinceShown: number; lastShownAt: number | null }
export const freshGate = (): Gate => ({ sinceShown: 0, lastShownAt: null })

/** Bir test bitdi (nəticə ekranı açıldı). */
export function noteFinished(g: Gate): Gate {
  return { ...g, sinceShown: g.sinceShown + 1 }
}

/** Tam ekran reklamın vaxtıdırmı: ən azı `EVERY` test və son reklamdan `COOLDOWN_MS` keçib. */
export function interstitialDue(g: Gate, now: number): boolean {
  return g.sinceShown >= EVERY && (g.lastShownAt === null || now - g.lastShownAt >= COOLDOWN_MS)
}

/** Reklam göstəriləndə sayğac sıfırlanır. */
export function noteShown(g: Gate, now: number): Gate {
  return { sinceShown: 0, lastShownAt: now }
}
