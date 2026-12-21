/**
 * Veb: reklam yoxdur. Telefon üçün həyata keçirmə `adsRuntime.native.ts`-dədir (Metro telefonda onu seçir).
 * Bu fayl AdMob kitabxanasını və `ads.ts`-i idxal etmir: kitabxana react-native
 * daxili modullarına müraciət edir, vebdə yığılmır və veb bundle-ına düşməməlidir (audit D-209).
 * İxrac imzaları native faylla eynidir (native fayl bunu tip yoxlaması ilə tələb edir).
 */

export type RewardResult = 'earned' | 'closed' | 'unavailable'

export function initAds(): Promise<boolean> {
  return Promise.resolve(false)
}

/** Server açarı (app_config.ads_enabled): vebdə reklam olmadığı üçün həmişə `false`. */
export function serverAllowsAds(): Promise<boolean> {
  return Promise.resolve(false)
}

export function onTestFinished(_premium: boolean): void {}

export function maybeShowInterstitial(_premium: boolean): void {}

export const rewardedAvailable = (): boolean => false

export function showRewarded(): Promise<RewardResult> {
  return Promise.resolve('unavailable')
}
