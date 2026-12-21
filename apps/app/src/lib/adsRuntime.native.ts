/**
 * AdMob ilə iş (yalnız telefonda; veb üçün boş həyata keçirmə `adsRuntime.ts`-dədir, Metro vebdə onu seçir və reklam
 * kitabxanası veb bundle-ına düşmür, audit D-209). Kitabxana çağırış anında və qorunaraq yüklənir (məhsul qaydası 11):
 * native hissə yoxdursa, reklam söndürülübsə və ya xəta olsa tətbiq dayanmır, sadəcə reklam olmur.
 * Qaydalar (harada, nə qədər tez-tez) `ads.ts`-dədir.
 *
 * Uzaqdan söndürmə (audit D-1005, 4): `app_config.ads_enabled = false` olanda yeni APK-sız reklam göstərilmir
 * (SDK işə salınmır, razılıq forması da açılmır). Oxuna bilməsə son bilinən dəyər, o da yoxdursa açıq sayılır.
 */
import { Platform } from 'react-native'
import { crumb } from './diag'
import { REMOTE_TTL_MS, adsOn, freshGate, interstitialDue, noteFinished, noteShown, remoteAdsFlag, unitsFor, type AdUnits, type Gate } from './ads'
import type * as WebApi from './adsRuntime'
import { supabase } from './supabase'

type Lib = typeof import('react-native-google-mobile-ads')
let lib: Lib | null | undefined

const ENV = {
  on: process.env.EXPO_PUBLIC_ADS,
  interstitial: Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_IOS : process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_ANDROID,
  rewarded: Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_REWARDED_IOS : process.env.EXPO_PUBLIC_ADMOB_REWARDED_ANDROID,
}

/** Reklam kitabxanası (veb və söndürülmüş halda `null`). */
export function adsLib(): Lib | null {
  if (Platform.OS === 'web' || !adsOn(ENV)) return null
  if (lib === undefined) {
    try { lib = require('react-native-google-mobile-ads') as Lib } catch { lib = null; crumb('ads_load_fail') }
  }
  return lib
}

export const adUnits = (): AdUnits => unitsFor(Platform.OS === 'ios' ? 'ios' : 'android', ENV)

// Server açarı (app_config.ads_enabled). `remoteOn` son bilinən dəyərdir; `REMOTE_TTL_MS`-dən bir yenilənir.
let remoteOn = true
let remoteAt: number | null = null
let remoteLoad: Promise<boolean> | null = null

/** Server reklama icazə verirmi. Şəbəkə xətası və ya köhnə server (sütun yoxdur) reklamı söndürmür. */
export function serverAllowsAds(): Promise<boolean> {
  if (remoteAt !== null && Date.now() - remoteAt < REMOTE_TTL_MS) return Promise.resolve(remoteOn)
  remoteLoad ??= (async () => {
    try {
      const { data, error } = await supabase.from('app_config').select('ads_enabled').limit(1).maybeSingle()
      const v = error ? null : remoteAdsFlag(data)
      if (v !== null) remoteOn = v
    } catch { /* son bilinən dəyər qalır */ }
    remoteAt = Date.now()
    if (!remoteOn) crumb('ads_remote_off')
    return remoteOn
  })().finally(() => { remoteLoad = null })
  return remoteLoad
}

let ready: Promise<boolean> | null = null

/**
 * Razılıq (Google UMP: tələb olunan ölkələrdə forma göstərir), sonra SDK-nın işə salınması. Bir dəfə işləyir.
 * Reklam məzmunu təhsil tətbiqinə uyğun saxlanır (PG reytinqi).
 */
export function initAds(): Promise<boolean> {
  const m = adsLib()
  if (!m) return Promise.resolve(false)
  if (!ready) {
    ready = (async () => {
      try {
        const consent = await m.AdsConsent.gatherConsent().catch(() => null)
        if (consent && !consent.canRequestAds) { crumb('ads_no_consent'); return false }
        await m.default().setRequestConfiguration({ maxAdContentRating: m.MaxAdContentRating.PG })
        await m.default().initialize()
        crumb('ads_ready')
        return true
      } catch {
        crumb('ads_init_fail')
        return false
      }
    })()
  }
  return ready
}

// Tam ekran reklam: bir nüsxə əvvəlcədən yüklənir, nəticə ekranından çıxanda vaxtıdırsa göstərilir.
let gate: Gate = freshGate()
let inter: { show: () => Promise<void>; loaded: boolean; load: () => void } | null = null
let interLoaded = false

function ensureInterstitial(): void {
  const m = adsLib()
  if (!m || inter) return
  try {
    const ad = m.InterstitialAd.createForAdRequest(adUnits().interstitial)
    ad.addAdEventListener(m.AdEventType.LOADED, () => { interLoaded = true })
    ad.addAdEventListener(m.AdEventType.CLOSED, () => { interLoaded = false; try { ad.load() } catch { /* növbəti dəfə */ } })
    ad.addAdEventListener(m.AdEventType.ERROR, () => { interLoaded = false })
    inter = { show: () => ad.show(), get loaded() { return interLoaded }, load: () => ad.load() }
    ad.load()
  } catch {
    inter = null
    crumb('ads_inter_fail')
  }
}

/** Nəticə ekranı açıldı: test sayılır və reklam əvvəlcədən yüklənir. Paketi olan tələbə üçün heç nə etmir. */
export function onTestFinished(premium: boolean): void {
  if (premium || !adsLib()) return
  gate = noteFinished(gate)
  void serverAllowsAds().then((on) => (on ? initAds() : false)).then((ok) => { if (ok) ensureInterstitial() })
}

/** Nəticə ekranından çıxanda: vaxtıdırsa və reklam yüklənibsə göstərilir (naviqasiya gözləmir). */
export function maybeShowInterstitial(premium: boolean): void {
  if (premium || !remoteOn || !inter || !inter.loaded) return
  const now = Date.now()
  if (!interstitialDue(gate, now)) return
  gate = noteShown(gate, now)
  inter.show().catch(() => { crumb('ads_show_fail') })
}

// Mükafatlı video (seriya qoruyucusu). Tələbə özü düyməyə basır; video sona qədər izlənəndə `true`.
export type RewardResult = 'earned' | 'closed' | 'unavailable'

/**
 * Reklam bu cihazda göstərilə bilərmi (vebdə, yığımda söndürüləndə və server açarı bağlı olduğu bilinəndə yox).
 * Server açarı hələ oxunmayıbsa açıq sayılır (`remoteOn`-un defoltu).
 */
export const rewardedAvailable = (): boolean => adsLib() !== null && remoteOn

// Vaxt hədləri. Yükləmə: 15 s. Göstərmə: mükafatlı video adətən ~30–60 s-dir; 3 dəqiqə real reklamı kəsmir, amma
// SDK CLOSED/ERROR göndərməsə düymə əbədi fırlanmır. Server açarının oxunması: 5 s (razılıq forması bura daxil deyil).
const LOAD_TIMEOUT_MS = 15_000
const SHOW_WATCHDOG_MS = 3 * 60_000
const REMOTE_WAIT_MS = 5_000

/** `p` `ms` ərzində bitməsə (və ya xəta versə) `fallback` qaytarır. `p`-nin özü dayandırılmır. */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms)
    p.then((v) => { clearTimeout(t); resolve(v) }, () => { clearTimeout(t); resolve(fallback) })
  })
}

/**
 * Mükafatlı videonu yükləyir və göstərir. `earned`: tələbə videonu bitirdi (mükafat serverdən istənir);
 * `closed`: erkən bağladı; `unavailable`: reklam yüklənmədi və ya göstərilmədi (şəbəkə, inventar yoxdur, server
 * açarı 5 s-də oxunmadı, yükləmə 15 s-dən uzun çəkdi, göstərmə alınmadı).
 *
 * `initAds()` vaxtla məhdudlaşdırılmır: Google-un razılıq forması (UMP) tələbənin cavabını gözləyə bilər və bu,
 * normaldır; vaxt həddi formanı açıq qoyub "reklam yoxdur" deyərdi. SDK-nın `initialize()`-i isə adapterlərin öz
 * vaxt həddi ilə bitir.
 */
export async function showRewarded(): Promise<RewardResult> {
  const m = adsLib()
  if (!m || !(await within(serverAllowsAds(), REMOTE_WAIT_MS, false)) || !(await initAds())) return 'unavailable'
  return new Promise<RewardResult>((resolve) => {
    let earned = false
    let done = false
    const offs: Array<() => void> = []
    const finish = (r: RewardResult) => {
      if (done) return
      done = true
      clearTimeout(timer)
      offs.forEach((f) => { try { f() } catch { /* dinləyici artıq yoxdur */ } })
      resolve(r)
    }
    let timer = setTimeout(() => finish('unavailable'), LOAD_TIMEOUT_MS)
    try {
      const ad = m.RewardedAd.createForAdRequest(adUnits().rewarded)
      offs.push(ad.addAdEventListener(m.RewardedAdEventType.LOADED, () => {
        // Yükləmə həddi əvəzinə göstərmə nəzarətçisi: CLOSED/ERROR gəlməsə də nəticə qayıdır.
        clearTimeout(timer)
        timer = setTimeout(() => finish(earned ? 'earned' : 'unavailable'), SHOW_WATCHDOG_MS)
        try {
          Promise.resolve(ad.show()).catch(() => finish('unavailable'))
        } catch {
          // show() sinxron xəta atsa da (məs. reklam artıq istifadə olunub) düymə dayanmır.
          crumb('ads_show_fail')
          finish('unavailable')
        }
      }))
      offs.push(ad.addAdEventListener(m.RewardedAdEventType.EARNED_REWARD, () => { earned = true }))
      offs.push(ad.addAdEventListener(m.AdEventType.CLOSED, () => finish(earned ? 'earned' : 'closed')))
      offs.push(ad.addAdEventListener(m.AdEventType.ERROR, () => finish(earned ? 'earned' : 'unavailable')))
      ad.load()
    } catch {
      crumb('ads_rewarded_fail')
      finish('unavailable')
    }
  })
}

// Veb faylı (`adsRuntime.ts`) ilə eyni ixrac imzası: ekranlar tip yoxlamasında veb faylını görür.
void ({ initAds, serverAllowsAds, onTestFinished, maybeShowInterstitial, rewardedAvailable, showRewarded } satisfies
  typeof WebApi)
