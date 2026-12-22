import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { INTRO_BG, INTRO_END_S, INTRO_MS, introLimitMs, introNext, shouldPlayIntro, type IntroEvent, type IntroPhase } from './intro'

const run = (events: IntroEvent[], canSkip: boolean, from: IntroPhase = 'waiting') => events.reduce((p, e) => introNext(p, e, canSkip), from)
const screen = { played: false, available: true, reduceMotion: false, width: 390, height: 844 }

describe('açılış videosu', () => {
  it('bir işə salmada bir dəfə, şaquli ekranda və modul varsa göstərilir', () => {
    expect(shouldPlayIntro(screen)).toBe(true)
    expect(shouldPlayIntro({ ...screen, played: true })).toBe(false)
    expect(shouldPlayIntro({ ...screen, available: false })).toBe(false)
    expect(shouldPlayIntro({ ...screen, reduceMotion: true })).toBe(false)
    expect(shouldPlayIntro({ ...screen, width: 844, height: 390 })).toBe(false)
  })
  it('ilk açılışda toxunuş videonu kəsmir, sona qədər oynayır', () => {
    expect(run(['started', 'tap', 'tap'], false)).toBe('playing')
    expect(run(['started', 'tap', 'ended'], false)).toBe('leaving')
  })
  it('ikinci açılışdan toxunuş sona keçirir, sonra tətbiq açılır', () => {
    expect(run(['started', 'tap'], true)).toBe('skipped')
    expect(run(['started', 'tap', 'tap'], true)).toBe('skipped')
    expect(run(['started', 'tap', 'held'], true)).toBe('leaving')
    expect(run(['tap', 'started'], true)).toBe('skipped')
  })
  it('xəta və ya ləngimə tətbiqi bağlı saxlamır', () => {
    expect(run(['failed'], false)).toBe('leaving')
    expect(run(['timeout'], false)).toBe('leaving')
    expect(run(['started', 'timeout'], false)).toBe('leaving')
    expect(run(['ended', 'tap', 'started'], true)).toBe('leaving')
    for (const p of ['waiting', 'playing', 'skipped'] as const) expect(introLimitMs(p)).toBeGreaterThan(0)
  })
  it('sistem splash-ı videonun ilk kadrı ilə eyni rəngdədir; keçid nöqtəsi videonun içindədir', () => {
    const app = JSON.parse(readFileSync(new URL('../../app.json', import.meta.url), 'utf8')) as { expo: { plugins: (string | [string, Record<string, unknown>])[] } }
    const splash = app.expo.plugins.find((p): p is [string, Record<string, unknown>] => Array.isArray(p) && p[0] === 'expo-splash-screen')
    expect(splash?.[1].backgroundColor).toBe(INTRO_BG)
    expect(INTRO_END_S * 1000).toBeLessThan(INTRO_MS)
  })
})
