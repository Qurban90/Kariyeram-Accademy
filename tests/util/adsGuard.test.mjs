import { describe, expect, it } from 'vitest'
import { TEST_PUBLISHER, checkAds } from '../../.github/scripts/ads-guard.mjs'

// Uydurma, amma formatı düzgün ID-lər (real hesab deyil).
const PUB = '1234567890123456'
const real = { appId: `ca-app-pub-${PUB}~1111111111`, interstitial: `ca-app-pub-${PUB}/2222222222`, rewarded: `ca-app-pub-${PUB}/3333333333` }
const test = {
  appId: `ca-app-pub-${TEST_PUBLISHER}~3347511713`,
  interstitial: `ca-app-pub-${TEST_PUBLISHER}/8691691433`,
  rewarded: `ca-app-pub-${TEST_PUBLISHER}/5224354917`,
}

describe('ads-guard: pilot', () => {
  it('ADS boşdursa reklam açıqdır, ID-siz test reklamı (xəta yox)', () => {
    const r = checkAds({ buildType: 'pilot', ads: '' })
    expect(r).toMatchObject({ ads: '1', errors: [] })
    expect(r.notes.join(' ')).toMatch(/TEST/)
  })
  it('build növü boşdursa (push hadisəsi) pilot sayılır', () => {
    expect(checkAds({ ads: undefined })).toMatchObject({ ads: '1', errors: [] })
  })
  it('ADS=0 reklamı söndürür', () => {
    expect(checkAds({ buildType: 'pilot', ads: '0' })).toMatchObject({ ads: '0', errors: [] })
  })
  it('real ID ilə pilot keçir, amma xəbərdarlıq var', () => {
    const r = checkAds({ buildType: 'pilot', ads: '1', ...real })
    expect(r).toMatchObject({ ads: '1', errors: [] })
    expect(r.notes.join(' ')).toMatch(/test cihazı/)
  })
})

describe('ads-guard: store', () => {
  it('ADS yazılmayıbsa dayanır (səssiz seçim yoxdur)', () => {
    const r = checkAds({ buildType: 'store', ads: '', ...real })
    expect(r.ads).toBeNull()
    expect(r.errors[0]).toMatch(/ADS = 1/)
  })
  it('ADS=0: reklamsız store yığımı keçir', () => {
    expect(checkAds({ buildType: 'store', ads: '0' })).toMatchObject({ ads: '0', errors: [] })
  })
  it('ADS=1 + üç real ID keçir', () => {
    expect(checkAds({ buildType: 'store', ads: '1', ...real })).toMatchObject({ ads: '1', errors: [] })
  })
  it('ADS=1 + ID yoxdursa hər dəyişən üçün xəta', () => {
    const r = checkAds({ buildType: 'store', ads: '1' })
    expect(r.ads).toBeNull()
    expect(r.errors.filter((x) => /verilməyib/.test(x))).toHaveLength(3)
  })
  it('Google test ID-ləri rədd olunur', () => {
    const r = checkAds({ buildType: 'store', ads: '1', ...test })
    expect(r.ads).toBeNull()
    expect(r.errors.filter((x) => /TEST ID/.test(x))).toHaveLength(3)
  })
  it('bir test vahidi də kifayətdir ki, dayansın', () => {
    const r = checkAds({ buildType: 'store', ads: '1', ...real, rewarded: test.rewarded })
    expect(r.ads).toBeNull()
    expect(r.errors.join(' ')).toMatch(/ADMOB_REWARDED_ANDROID Google-un TEST/)
  })
  it('format səhvi: tətbiq ID-si yerinə vahid ID-si (/ ilə ~ qarışıb)', () => {
    const r = checkAds({ buildType: 'store', ads: '1', ...real, appId: real.interstitial })
    expect(r.errors.join(' ')).toMatch(/ADMOB_ANDROID_APP_ID formatı səhvdir/)
  })
  it('fərqli hesabdan olan ID-lər rədd olunur', () => {
    const r = checkAds({ buildType: 'store', ads: '1', ...real, rewarded: 'ca-app-pub-9999999999999999/4444444444' })
    expect(r.errors.join(' ')).toMatch(/fərqli hesablardandır/)
  })
  it('yığım növü və ADS-dəki boşluqlar kəsilir', () => {
    expect(checkAds({ buildType: ' store ', ads: ' 1 ', ...real })).toMatchObject({ ads: '1', errors: [] })
  })
  it('ID-lərdəki boşluq kəsilmir, xətadır (tətbiq onu tanımayıb test vahidinə keçərdi)', () => {
    for (const [key, name] of [['appId', 'ADMOB_ANDROID_APP_ID'], ['interstitial', 'ADMOB_INTERSTITIAL_ANDROID'], ['rewarded', 'ADMOB_REWARDED_ANDROID']]) {
      for (const bad of [`${real[key]} `, ` ${real[key]}`, `${real[key]}\n`, `\t${real[key]}`]) {
        const r = checkAds({ buildType: 'store', ads: '1', ...real, [key]: bad })
        expect(r.ads).toBeNull()
        expect(r.errors.join(' ')).toContain(`${name}-də boşluq var`)
      }
    }
  })
  it('yalnız boşluqdan ibarət ID "verilməyib" sayılır', () => {
    const r = checkAds({ buildType: 'store', ads: '1', ...real, rewarded: '  ' })
    expect(r.errors.join(' ')).toMatch(/ADMOB_REWARDED_ANDROID verilməyib/)
  })
})

describe('ads-guard: pozuq giriş', () => {
  it('ADS yalnız 0/1', () => {
    expect(checkAds({ buildType: 'pilot', ads: 'true' }).errors[0]).toMatch(/yalnız 1/)
    expect(checkAds({ buildType: 'store', ads: 'yes' }).ads).toBeNull()
  })
  it('naməlum yığım növü', () => {
    expect(checkAds({ buildType: 'prod', ads: '1' }).errors[0]).toMatch(/naməlum yığım növü/)
  })
})
