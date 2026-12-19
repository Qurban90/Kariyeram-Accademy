/**
 * AdMob ilə iş (yalnız telefonda). Kitabxana çağırış anında və qorunaraq yüklənir (məhsul qaydası 11):
 * native hissə yoxdursa, reklam söndürülübsə və ya xəta olsa tətbiq dayanmır, sadəcə reklam olmur.
 * Qaydalar (harada, nə qədər tez-tez) `ads.ts`-dədir.
 */
import { Platform } from 'react-native'
import { crumb } from './diag'
import { adsOn, freshGate, interstitialDue, noteFinished, noteShown, unitsFor, type AdUnits, type Gate } from './ads'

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
  void initAds().then((ok) => { if (ok) ensureInterstitial() })
}

/** Nəticə ekranından çıxanda: vaxtıdırsa və reklam yüklənibsə göstərilir (naviqasiya gözləmir). */
export function maybeShowInterstitial(premium: boolean): void {
  if (premium || !inter || !inter.loaded) return
  const now = Date.now()
  if (!interstitialDue(gate, now)) return
  gate = noteShown(gate, now)
  inter.show().catch(() => { crumb('ads_show_fail') })
}

// Mükafatlı video (seriya qoruyucusu). Tələbə özü düyməyə basır; video sona qədər izlənəndə `true`.
export type RewardResult = 'earned' | 'closed' | 'unavailable'

/** Reklam bu cihazda göstərilə bilərmi (vebdə və söndürüləndə yox). */
export const rewardedAvailable = (): boolean => adsLib() !== null

/**
 * Mükafatlı videonu yükləyir və göstərir. `earned`: tələbə videonu bitirdi (mükafat serverdən istənir);
 * `closed`: erkən bağladı; `unavailable`: reklam yüklənmədi (şəbəkə, inventar yoxdur, vaxt aşımı 15 s).
 */
export async function showRewarded(): Promise<RewardResult> {
  const m = adsLib()
  if (!m || !(await initAds())) return 'unavailable'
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
    const timer = setTimeout(() => finish('unavailable'), 15_000)
    try {
      const ad = m.RewardedAd.createForAdRequest(adUnits().rewarded)
      offs.push(ad.addAdEventListener(m.RewardedAdEventType.LOADED, () => {
        clearTimeout(timer)
        ad.show().catch(() => finish('unavailable'))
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
