import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// diag.ts yalnız native-də işləyir: react-native, config və storage saxta modullardır.
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }))
vi.mock('../config', () => ({ config: { supabaseUrl: 'http://sb', supabaseAnonKey: 'anon' }, configError: null }))
vi.mock('./storage', () => ({ secureStorage: {} }))

const fetchMock = vi.fn(async () => ({}))
beforeAll(() => { vi.stubGlobal('fetch', fetchMock) })
afterAll(() => { vi.unstubAllGlobals() })

import { CRUMB_COUNTS_START, DIAG_CAPS, NAV_STATIC_SEGMENTS, crumbGate, maskNavPath } from './diag'

/** Modulun təzə nüsxəsi: iz sayğacları modul səviyyəsindədir, testlər sıradan asılı olmasın. */
async function freshDiag() {
  vi.resetModules()
  return await import('./diag')
}

beforeEach(() => { fetchMock.mockClear() })

/** Göndərilmiş izin mərhələsi və təfərrüatı (`diag|yığım|işə salma|sıra|mərhələ|təfərrüat`). */
const sent = () => (fetchMock.mock.calls as unknown as [string][]).map(([url]) => {
  const msg = decodeURIComponent(url.split('message=eq.')[1] ?? '')
  const p = msg.split('|')
  return { seq: Number(p[3]), stage: p[4], detail: p[5] }
})

describe('nav izində nömrələrin gizlədilməsi (D-208)', () => {
  it('rəqəm seqmenti :n olur', () => {
    expect(maskNavPath('/profile/104829')).toBe('/profile/:n')
    expect(maskNavPath('/profile/104829/friends')).toBe('/profile/:n/friends')
  })
  it('UUID və uzun ID-yəbənzər seqment :id olur', () => {
    expect(maskNavPath('/test/0f8e2c4a-1b2c-4d3e-8f90-123456789abc')).toBe('/test/:id')
    expect(maskNavPath('/result/AbCdEf0123456789xyz')).toBe('/result/:id')
  })
  it('icazə siyahısı: qısa kod, e-poçt, JWT, faiz-kodlu mətn, hərfli token, kodlu ?/# sızmır', () => {
    expect(maskNavPath('/qr/AB12CD')).toBe('/qr/:p')
    expect(maskNavPath('/u/ali.mammadov@mail.az')).toBe('/u/:p')
    expect(maskNavPath('/live/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl')).toBe('/live/:p')
    expect(maskNavPath('/search/%C6%8Fli%20M%C9%99mm%C9%99dov')).toBe('/search/:p')
    expect(maskNavPath('/profile/abcdefghijklmnopqrstuvwxyz')).toBe('/profile/:p')
    expect(maskNavPath('/search%3Fq=ali@mail.az')).toBe('/search:q')
    expect(maskNavPath('/profile%23token=abc')).toBe('/profile:q')
  })
  it('sabit seqment siyahısı marşrut ağacı ilə uyğundur', () => {
    const root = fileURLToPath(new URL('../../app', import.meta.url))
    const files = readdirSync(root, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f))
    expect(files.length).toBeGreaterThan(20)
    for (const f of files) {
      for (const seg of f.replace(/\.tsx?$/, '').split(/[\\/]/)) {
        if (seg === '_layout' || seg.startsWith('+') || seg.startsWith('[')) continue
        expect(NAV_STATIC_SEGMENTS.has(seg), seg).toBe(true)
        expect(maskNavPath(`/${seg}`)).toBe(`/${seg}`)
      }
    }
  })
  it('qeyri-marşrut seqmenti tam gizlənir (əvvəl "user-:n" idi, indi :p); adi marşrut dəyişmir', () => {
    expect(maskNavPath('/u/user-104829')).toBe('/u/:p')
    expect(maskNavPath('/sign-in')).toBe('/sign-in')
    expect(maskNavPath('/onboarding')).toBe('/onboarding')
    expect(maskNavPath('/')).toBe('/')
    expect(maskNavPath('/(tabs)/review')).toBe('/(tabs)/review')
  })
  it('sorğu sətri və # atılır', () => {
    expect(maskNavPath('/search?q=Əli&no=104829')).toBe('/search:q')
    expect(maskNavPath('/profile/7#x')).toBe('/profile/:n:q')
  })
  it('crumb("nav") maskalanmış ünvanı göndərir, başqa mərhələlərin təfərrüatı dəyişmir', async () => {
    const { crumb } = await freshDiag()
    crumb('nav', '/profile/104829')
    crumb('home_data', 'fenn=3 movzu=120')
    expect(sent().map((x) => [x.stage, x.detail])).toEqual([['nav', '/profile/:n'], ['home_data', 'fenn=3 movzu=120']])
  })
})

describe('iz həddi (D-208)', () => {
  it('adi izlər 40-da dayanır; xəta izlərinin ayrıca kiçik həddi var', () => {
    let c = CRUMB_COUNTS_START
    let allowed = 0
    for (let i = 0; i < 100; i++) { const g = crumbGate(c, 'home_data'); c = g.counts; if (g.allow) allowed++ }
    expect(allowed).toBe(DIAG_CAPS.normal)
    // Adi hədd dolub, amma js_fatal hələ gedir.
    const f = crumbGate(c, 'js_fatal')
    expect(f.allow).toBe(true)
    let fatal = 0
    for (let i = 0; i < 50; i++) { const g = crumbGate(c, 'js_fatal'); c = g.counts; if (g.allow) fatal++ }
    expect(fatal).toBe(DIAG_CAPS.js_fatal)
    let errors = 0
    for (let i = 0; i < 50; i++) { const g = crumbGate(c, 'js_error'); c = g.counts; if (g.allow) errors++ }
    expect(errors).toBe(DIAG_CAPS.js_error)
  })
  it('crumb: bir işə salmada ən çox 40 adi iz; sonra js_fatal + js_stack yenə gedir; sıra nömrəsində boşluq atılanı göstərir', async () => {
    // Təzə modul: əvvəlki testlərin izləri saya düşmür.
    const { crumb } = await freshDiag()
    for (let i = 0; i < 100; i++) crumb('profile_ok', `i=${i}`)
    const normal = sent().filter((x) => x.stage === 'profile_ok')
    expect(normal).toHaveLength(DIAG_CAPS.normal)
    expect(crumb('app_start')).toBe(false)
    fetchMock.mockClear()
    // Xəta döngüsü: 50 dəfə js_error. Yalnız 3 xəta + 3 stek gedir.
    for (let i = 0; i < 50; i++) { if (crumb('js_error', 'boom')) crumb('js_stack', 'at x') }
    expect(sent().filter((x) => x.stage === 'js_error')).toHaveLength(DIAG_CAPS.js_error)
    expect(sent().filter((x) => x.stage === 'js_stack')).toHaveLength(DIAG_CAPS.js_error)
    // Döngüdən sonra fatal xəta öz həddi ilə yenə gedir.
    expect(crumb('js_fatal', 'undefined is not a function')).toBe(true)
    expect(crumb('js_stack', 'at y')).toBe(true)
    const last = sent().slice(-2)
    expect(last.map((x) => x.stage)).toEqual(['js_fatal', 'js_stack'])
    expect(last[1]!.seq).toBe(last[0]!.seq + 1)
    expect(last[0]!.seq).toBeGreaterThan(DIAG_CAPS.normal + 100)
  })
})
