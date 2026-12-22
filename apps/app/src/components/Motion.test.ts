/**
 * Hərəkətin vaxt büdcəsi (ADR 0014). Sahibin rəyi (2026-12-22): sorğu pəncərələri çox animasiyalıdır, vaxt azaldılsın.
 * Reanimated yüklənmir: saxta qurucu hər blokun gecikməsini, müddətini və yay işlədib-işlətmədiyini qeyd edir.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'

interface Rec { kind: string; delay: number; ms: number; spring: boolean; curve?: number[] }

vi.mock('react-native-reanimated', () => {
  const block = (kind: string) => {
    const make = () => {
      const r: Rec = { kind, delay: 0, ms: 300, spring: false }
      const b = {
        r,
        delay: (v: number) => { r.delay = v; return b },
        duration: (v: number) => { r.ms = v; return b },
        easing: (v: number[]) => { r.curve = v; return b },
        springify: () => { r.spring = true; return b },
        damping: () => b,
        stiffness: () => b,
      }
      return b
    }
    type B = ReturnType<typeof make>
    return { delay: (v: number): B => make().delay(v), duration: (v: number): B => make().duration(v), springify: (): B => make().springify() }
  }
  return {
    FadeIn: block('FadeIn'), FadeInDown: block('FadeInDown'), FadeInUp: block('FadeInUp'), SlideInDown: block('SlideInDown'), ZoomIn: block('ZoomIn'),
    Easing: { bezier: (...p: number[]) => p },
    cubicBezier: (...p: number[]) => p,
  }
})

import { motion } from '../theme'
import { ENTER_MS, MAX_DELAY_MS, enter, springCurve } from './Motion'

const rec = (b: unknown): Rec => (b as { r: Rec }).r
const total = (b: unknown) => rec(b).delay + rec(b).ms

describe('hərəkətin vaxt büdcəsi', () => {
  it('ümumi müddətlər: tez 90, əsas 140, yavaş 200 ms', () => {
    expect(motion).toEqual({ fast: 90, base: 140, slow: 200 })
  })

  it('hər giriş bloku ≤ 180 ms, yaysız və hədəfi aşmayan əyri ilə', () => {
    const all = [enter.fade(), enter.up(), enter.pop(), enter.sheet(), ...[0, 1, 2, 3, 50].map(enter.list)]
    for (const b of all) {
      const r = rec(b)
      expect(r.ms, r.kind).toBeLessThanOrEqual(180)
      expect(r.spring, r.kind).toBe(false)
      expect(Math.max(r.curve?.[1] ?? 9, r.curve?.[3] ?? 9), r.kind).toBeLessThanOrEqual(1)
    }
    const curve = springCurve as unknown as number[]
    expect(Math.max(curve[1] ?? 9, curve[3] ?? 9)).toBeLessThanOrEqual(1)
  })

  it('sorğu pəncərəsi gecikməsiz başlayır və 180 ms-də tam açıqdır; tam ekran sürüşməsi yoxdur', () => {
    expect(rec(enter.sheet()).delay).toBe(0)
    expect(total(enter.sheet())).toBeLessThanOrEqual(180)
    expect(total(enter.fade())).toBeLessThanOrEqual(total(enter.sheet()))
    expect(rec(enter.sheet()).kind).not.toBe('SlideInDown')
  })

  it('siyahı: 3 addım × 25 ms, sonrakı elementlər gözlətmir', () => {
    expect([0, 1, 2, 3, 4, 100].map((i) => rec(enter.list(i)).delay)).toEqual([0, 25, 50, 75, 75, 75])
  })

  it('çağıran tərəf nə yazsa da gecikmə həddi keçmir: nəticə bayramı da ≤ 500 ms-dir', () => {
    for (const b of [enter.fade(900), enter.up(900), enter.pop(900), enter.list(900)]) {
      expect(rec(b).delay).toBe(MAX_DELAY_MS)
      expect(total(b)).toBeLessThanOrEqual(ENTER_MS + MAX_DELAY_MS)
    }
    expect(ENTER_MS + MAX_DELAY_MS).toBeLessThanOrEqual(500)
    expect(rec(enter.up(-10)).delay).toBe(0)
  })

  it('kodda yay qurucusu və Modal-ın öz animasiyası (ikiqat hərəkət) yoxdur', () => {
    const root = fileURLToPath(new URL('../..', import.meta.url))
    const files = ['src', 'app'].flatMap((d) => readdirSync(join(root, d), { recursive: true, encoding: 'utf8' }).map((f) => join(root, d, f)))
      .filter((f) => f.endsWith('.tsx'))
    expect(files.length).toBeGreaterThan(50)
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      expect(src, f).not.toMatch(/\.springify\(|withSpring\(/)
      for (const m of src.matchAll(/animationType=(\S+)/g)) expect(m[1], f).toBe('"none"')
    }
  })
})
