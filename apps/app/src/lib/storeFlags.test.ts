/**
 * Mağaza yığımının açarları (test auditi 2026-12-24): çat, Google/Apple düymələri və reklam yalnız açıq dəyərlə işləyir.
 * Dəyişənlər yığım zamanı oxunur, ona görə modul hər dəfə təzədən yüklənir.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { createElement, type ReactNode } from 'react'
// @ts-expect-error react-dom üçün tip paketi yoxdur, yalnız bu testdə işlənir
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const crumbs: string[] = []
const pass = (p: { children?: ReactNode; testID?: string }) => createElement('div', { 'data-testid': p.testID }, typeof p.children === 'function' ? null : p.children)
vi.mock('react-native', () => ({ Platform: { OS: 'android' }, View: pass, Pressable: pass, StyleSheet: { create: (x: unknown) => x, hairlineWidth: 1 } }))
vi.mock('react-native-svg', () => ({ default: pass, Path: pass }))
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }))
vi.mock('../components/Text', () => ({ Text: pass }))
vi.mock('../components/Theme', () => ({ usePalette: () => ({}), useSheet: () => ({}) }))
vi.mock('./diag', () => ({ crumb: (c: string) => { crumbs.push(c) } }))
vi.mock('./supabase', () => ({ supabase: { from: () => ({ select: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { ads_enabled: true }, error: null }) }) }) }) } }))

const set = (k: string, v: string | undefined) => vi.stubEnv(k, v as string)
beforeEach(() => { vi.resetModules(); crumbs.length = 0 })
afterEach(() => { vi.unstubAllEnvs() })

describe('canlı dərsin çatı', () => {
  it('yalnız "on" açır; dəyər yoxdursa və ya başqadırsa gizlidir', async () => {
    for (const [v, want] of [[undefined, false], ['', false], ['off', false], ['1', false], ['on', true]] as const) {
      vi.resetModules(); set('EXPO_PUBLIC_LIVE_CHAT', v)
      expect((await import('../config')).config.liveChat, String(v)).toBe(want)
    }
  })
  it('ekranda çatın hər üç yeri bu açara baxır', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'app', 'live', '[id].tsx'), 'utf8')
    expect(src).toMatch(/panel === 'chat' && config\.liveChat \?/)
    expect(src).toMatch(/\{config\.liveChat && <Ctl testID="ctl-chat"/)
    expect(src).toMatch(/\{config\.liveChat && <Button[^\n]*chatOn/)
  })
})

describe('Google/Apple düymələri', () => {
  const html = async (v: string | undefined) => {
    vi.resetModules(); set('EXPO_PUBLIC_SOCIAL_LOGIN', v)
    return renderToStaticMarkup(createElement((await import('../components/SocialLogin')).SocialLogin))
  }
  it('"off" olanda heç nə göstərilmir', async () => { expect(await html('off')).toBe('') })
  it('"off" deyilsə iki düymə var (testin özü boş keçmir)', async () => {
    const h = await html('on')
    for (const id of ['google', 'apple']) expect(h).toContain(`${id}-sign-in`)
  })
  it('mağaza yığımı "off" verir', () => {
    const yml = readFileSync(join(__dirname, '..', '..', '..', '..', '.github', 'workflows', 'android-apk.yml'), 'utf8')
    expect(yml).toContain("EXPO_PUBLIC_SOCIAL_LOGIN: ${{ inputs.build_type == 'store' && 'off' || 'on' }}")
  })
})

describe('telefonda reklam işləyicisi', () => {
  const req = createRequire(__filename)
  const file = req.resolve('react-native-google-mobile-ads')
  let show = 0, init = 0
  const fakeAd = () => { const on: Record<string, () => void> = {}; return { addAdEventListener: (e: string, f: () => void) => { on[e] = f; return () => {} }, load: () => { on['loaded']?.() }, show: async () => { show++ } } }
  const sdk = Object.assign(() => ({ setRequestConfiguration: async () => {}, initialize: async () => { init++ } }), {})
  beforeEach(() => {
    show = 0; init = 0
    req.cache[file] = { id: file, filename: file, loaded: true, exports: {
      default: sdk, AdsConsent: { gatherConsent: async () => ({ canRequestAds: true }) }, MaxAdContentRating: { PG: 'PG' },
      AdEventType: { LOADED: 'loaded', CLOSED: 'closed', ERROR: 'error' }, InterstitialAd: { createForAdRequest: fakeAd },
    } } as unknown as NodeJS.Module
  })
  afterEach(() => { delete req.cache[file] })
  const load = async (v: string | undefined) => { vi.resetModules(); set('EXPO_PUBLIC_ADS', v); return import('./adsRuntime.native') }
  const finishThree = async (m: Awaited<ReturnType<typeof load>>, premium: boolean) => {
    for (let i = 0; i < 3; i++) m.onTestFinished(premium)
    await new Promise((r) => setTimeout(r, 20))
    m.maybeShowInterstitial(premium)
  }

  it('ADS=1 deyilsə kitabxana yüklənmir, SDK işə düşmür, reklam göstərilmir', async () => {
    for (const v of ['0', undefined, '', 'true']) {
      const m = await load(v)
      expect(m.adsLib(), String(v)).toBeNull()
      expect(await m.initAds()).toBe(false)
      expect(m.rewardedAvailable()).toBe(false)
      expect(await m.showRewarded()).toBe('unavailable')
      await finishThree(m, false)
    }
    expect([init, show]).toEqual([0, 0])
  })
  it('ADS=1: pulsuz hesabda reklam işləyir (testin özü boş keçmir)', async () => {
    const m = await load('1')
    await finishThree(m, false)
    expect([init, show]).toEqual([1, 1])
  })
  it('ADS=1: paketi olan tələbəyə göstərilmir, reklam artıq yüklənmiş olsa da', async () => {
    const m = await load('1')
    for (let i = 0; i < 3; i++) m.onTestFinished(false)
    await new Promise((r) => setTimeout(r, 20))
    m.maybeShowInterstitial(true)
    expect(show).toBe(0)
  })
})
