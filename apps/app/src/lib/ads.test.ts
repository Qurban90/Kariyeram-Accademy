import { describe, expect, it } from 'vitest'
import { COOLDOWN_MS, EVERY, TEST_UNITS, adsOn, freshGate, interstitialDue, noteFinished, noteShown, remoteAdsFlag, unitsFor } from './ads'

describe('adsOn', () => {
  it('yalnız "1" reklamı açır', () => {
    expect(adsOn({ on: '1' })).toBe(true)
    expect(adsOn({ on: '0' })).toBe(false)
    expect(adsOn({})).toBe(false)
    expect(adsOn({ on: 'true' })).toBe(false)
  })
})

describe('unitsFor', () => {
  it('ID verilməyibsə Google test vahidləri', () => {
    expect(unitsFor('android', {})).toEqual(TEST_UNITS.android)
    expect(unitsFor('ios', {})).toEqual(TEST_UNITS.ios)
  })
  it('düzgün formatlı real ID işlənir, zədəlisi rədd olunur', () => {
    const u = unitsFor('android', { rewarded: 'ca-app-pub-123/456', interstitial: 'ca-app-pub-123~456' })
    expect(u.rewarded).toBe('ca-app-pub-123/456')
    expect(u.interstitial).toBe(TEST_UNITS.android.interstitial)
  })
})

describe('tam ekran reklam qaydası', () => {
  const finish = (g: ReturnType<typeof freshGate>, n: number) => { for (let i = 0; i < n; i++) g = noteFinished(g); return g }

  it(`ilk ${EVERY - 1} testdən sonra göstərilmir, ${EVERY}-cüdən sonra göstərilir`, () => {
    expect(interstitialDue(finish(freshGate(), EVERY - 1), 0)).toBe(false)
    expect(interstitialDue(finish(freshGate(), EVERY), 0)).toBe(true)
  })

  it('göstəriləndən sonra sayğac sıfırlanır və ara gözlənilir', () => {
    let g = noteShown(finish(freshGate(), EVERY), 1_000)
    expect(g.sinceShown).toBe(0)
    g = finish(g, EVERY)
    expect(interstitialDue(g, 1_000 + COOLDOWN_MS - 1)).toBe(false)
    expect(interstitialDue(g, 1_000 + COOLDOWN_MS)).toBe(true)
  })
})

describe('remoteAdsFlag (app_config.ads_enabled, uzaqdan söndürmə)', () => {
  it('yalnız boolean dəyər qərar verir', () => {
    expect(remoteAdsFlag({ ads_enabled: false })).toBe(false)
    expect(remoteAdsFlag({ ads_enabled: true })).toBe(true)
  })
  it('sətir, sütun və ya düzgün tip yoxdursa null (qərar dəyişmir)', () => {
    expect(remoteAdsFlag(null)).toBeNull()
    expect(remoteAdsFlag(undefined)).toBeNull()
    expect(remoteAdsFlag({})).toBeNull()
    expect(remoteAdsFlag({ ads_enabled: 'false' })).toBeNull()
    expect(remoteAdsFlag({ ads_enabled: 0 })).toBeNull()
    expect(remoteAdsFlag('x')).toBeNull()
  })
})
