import { beforeEach, describe, expect, it, vi } from 'vitest'

// api.ts və supabase.ts şəbəkə/native modulları yükləyir: saxta modullar.
const m = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown }, throws: false, selects: [] as string[] }))
vi.mock('./api', () => ({ api: {} }))
// queries.ts useAuth üçün auth.tsx-i (supabase, native) yükləyir; bu test hook çağırmır.
vi.mock('./auth', () => ({ useAuth: () => ({ session: null }) }))
// useLiveSessions ekran fokusunu expo-router-dən oxuyur (D-603); bu test hook çağırmır.
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }))
vi.mock('./supabase', () => ({
  supabase: {
    from: (t: string) => ({
      select: (cols: string) => {
        m.selects.push(`${t}:${cols}`)
        const chain = {
          limit: () => chain,
          order: () => chain,
          eq: (c: string, v: string) => { m.selects.push(`eq:${c}=${v}`); return chain },
          then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(m.result).then(ok, no),
          maybeSingle: async () => { if (m.throws) throw new Error('offline'); return m.result },
        }
        return chain
      },
    }),
  },
}))

import { QueryClient, QueryObserver } from '@tanstack/react-query'
import {
  LIVE_POLL, fetchVoicedLessons, focusRefreshNeeded, getSupportEmail, livePollOptions, liveRefreshOnReturn, markTestDataStale, normalizeSupportEmail,
  readSubjectIds, refreshAfterTest, refreshStale,
} from './queries'

describe('dəstək e-poçtu: dəyərin yoxlanması (saf)', () => {
  it('düzgün ünvan kənar boşluqsuz qaytarılır', () => {
    expect(normalizeSupportEmail('destek@karyeram.az')).toBe('destek@karyeram.az')
    expect(normalizeSupportEmail('  destek@karyeram.az \n')).toBe('destek@karyeram.az')
  })
  it('boş, null, səhv forma, uzun və ya sətir olmayan dəyər: null', () => {
    for (const v of [null, undefined, '', '   ', 'destek', 'a@b', 'a b@c.az', '@c.az', 42, {}, `${'a'.repeat(250)}@b.az`]) {
      expect(normalizeSupportEmail(v), String(v)).toBeNull()
    }
  })
})

describe('getSupportEmail (app_config.support_email, girişsiz də oxunur)', () => {
  beforeEach(() => { m.result = { data: null, error: null }; m.throws = false; m.selects.length = 0 })

  it('serverdəki dəyəri oxuyur', async () => {
    m.result = { data: { support_email: 'destek@karyeram.az' }, error: null }
    await expect(getSupportEmail()).resolves.toBe('destek@karyeram.az')
    expect(m.selects).toEqual(['app_config:support_email'])
  })
  it('sahib hələ təyin etməyib: null', async () => {
    m.result = { data: { support_email: null }, error: null }
    await expect(getSupportEmail()).resolves.toBeNull()
  })
  it('xəta (köhnə server: sütun yoxdur; şəbəkə): null, atmır', async () => {
    m.result = { data: null, error: { code: '42703', message: 'column app_config.support_email does not exist' } }
    await expect(getSupportEmail()).resolves.toBeNull()
    m.throws = true
    await expect(getSupportEmail()).resolves.toBeNull()
  })
})

describe('readSubjectIds (yarımçıq çoxfənli testin fənləri)', () => {
  beforeEach(() => { m.result = { data: null, error: null }; m.throws = false; m.selects.length = 0 })

  it('fənlər oxunur, tək fəndə (null) null', async () => {
    m.result = { data: { subject_ids: ['az-dili', 'informatika'] }, error: null }
    await expect(readSubjectIds('s')).resolves.toEqual(['az-dili', 'informatika'])
    expect(m.selects).toEqual(['test_sessions:subject_ids', 'eq:id=s'])
    m.result = { data: { subject_ids: null }, error: null }
    await expect(readSubjectIds('s')).resolves.toBeNull()
  })
  it('köhnə server (sütun yoxdur), icazə və ya şəbəkə xətası: null, atmır', async () => {
    m.result = { data: null, error: { code: '42703', message: 'column test_sessions.subject_ids does not exist' } }
    await expect(readSubjectIds('s')).resolves.toBeNull()
    m.throws = true
    await expect(readSubjectIds('s')).resolves.toBeNull()
  })
})

describe('canlı dərs siyahısının sorğu ritmi (D-603)', () => {
  it('fokus/ön plana qayıdışda yalnız köhnə siyahı dərhal yenilənir', () => {
    expect(liveRefreshOnReturn(0, 1_000)).toBe(true)
    expect(liveRefreshOnReturn(100_000, 100_000 + LIVE_POLL.staleMs - 1)).toBe(false)
    expect(liveRefreshOnReturn(100_000, 100_000 + LIVE_POLL.staleMs)).toBe(true)
  })
  it('aralıq 1 dəqiqədən çox deyil (dərsin başlaması ~1 dəqiqəyə görünür)', () => {
    expect(LIVE_POLL.intervalMs).toBeLessThanOrEqual(60_000)
    expect(LIVE_POLL.staleMs).toBeLessThan(LIVE_POLL.intervalMs)
  })
  it('son cəhd xəta idisə (oflayn) tez tab keçidi yeni sorğu göndərmir; xəta köhnələndə göndərir', () => {
    const now = 1_000_000
    // Heç uğurlu cavab olmayıb, amma 5 s əvvəl xəta alınıb: təkrar yox.
    expect(liveRefreshOnReturn(0, now, now - 5_000)).toBe(false)
    // Xəta staleMs-dən köhnədir: yenidən cəhd.
    expect(liveRefreshOnReturn(0, now, now - LIVE_POLL.staleMs)).toBe(true)
    // Köhnə məlumat + təzə xəta: təzə cəhd sayılır, təkrar yox.
    expect(liveRefreshOnReturn(now - 10 * LIVE_POLL.staleMs, now, now - 1_000)).toBe(false)
    // Təzə məlumat + köhnə xəta: təkrar yox.
    expect(liveRefreshOnReturn(now - 1_000, now, now - 10 * LIVE_POLL.staleMs)).toBe(false)
    // Heç cəhd yoxdur: dərhal.
    expect(liveRefreshOnReturn(0, now, 0)).toBe(true)
  })
  it('sorğu ritmi: yalnız ekran fokusda + ön plandadırsa 60 s, fonda yox; köhnəlmə 45 s (defolt 30 s deyil)', () => {
    // Rəqəmlər sabitə yox, qərarın özünə yoxlanır: sabit dəyişsə (məs. 30 s-ə qaytarılsa) test düşür.
    expect(livePollOptions(true)).toEqual({ refetchInterval: 60_000, refetchIntervalInBackground: false, staleTime: 45_000 })
    expect(livePollOptions(false)).toEqual({ refetchInterval: false, refetchIntervalInBackground: false, staleTime: 45_000 })
  })
})

describe('səsli dərslərin siyahısı (voiced_lessons)', () => {
  beforeEach(() => { m.result = { data: null, error: null }; m.selects.length = 0 })
  const row = { id: 'hw', subject_id: 'informatika', title: 'Hardware', sub: 'Qurğular', sort: 1, free: true }

  it('fənn üzrə oxuyur', async () => {
    m.result = { data: [row], error: null }
    await expect(fetchVoicedLessons('informatika')).resolves.toEqual([row])
    expect(m.selects[0]).toMatch(/^voiced_lessons:id, /)
    expect(m.selects[1]).toBe('eq:subject_id=informatika')
  })
  it('cədvəl hələ yoxdursa (köhnə server): boş siyahı, xəta yox', async () => {
    for (const code of ['PGRST205', '42P01']) {
      m.result = { data: null, error: { code, message: 'x' } }
      await expect(fetchVoicedLessons('qanun'), code).resolves.toEqual([])
    }
  })
  it('başqa xəta gizlədilmir', async () => {
    m.result = { data: null, error: { code: '42501', message: 'permission denied' } }
    await expect(fetchVoicedLessons('qanun')).rejects.toBeTruthy()
  })
})

describe('fokusda yeniləmə (30 s qaydası)', () => {
  const NOW = 1_000_000
  const ok = (dataUpdatedAt: number, isInvalidated = false) => ({ status: 'success' as const, dataUpdatedAt, isInvalidated })

  it('təzə məlumat yenilənmir; köhnə, xətalı, yüklənməmiş və testdən sonra köhnəlmiş sayılan yenilənir', () => {
    expect(focusRefreshNeeded(ok(NOW - 29_999), NOW)).toBe(false)
    expect(focusRefreshNeeded(ok(NOW - 30_000), NOW)).toBe(true)
    expect(focusRefreshNeeded(ok(NOW - 1, true), NOW)).toBe(true)
    expect(focusRefreshNeeded({ status: 'error', dataUpdatedAt: NOW - 1, isInvalidated: false }, NOW)).toBe(true)
    expect(focusRefreshNeeded({ status: 'pending', dataUpdatedAt: 0, isInvalidated: false }, NOW)).toBe(true)
  })

  it('tab keçidi sorğu göndərmir; testdən qayıdanda bir dəfə göndərir; nəticədən sonra dərhal yenilənir', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } })
    const calls: string[] = []
    const watch = (key: string, enabled = true) => new QueryObserver(qc, {
      queryKey: [key], enabled, queryFn: () => { calls.push(key); return Promise.resolve(key) },
    }).subscribe(() => undefined)
    const off = [watch('progress'), watch('diary'), watch('active-session'), watch('other', false)]
    await vi.waitFor(() => expect(qc.getQueryData(['active-session'])).toBe('active-session'))
    calls.length = 0

    const keys = [['progress'], ['diary'], ['other']]
    await refreshStale(qc, keys)
    expect(calls).toEqual([])

    await markTestDataStale(qc)
    expect(calls).toEqual([])
    await Promise.all([refreshStale(qc, keys), refreshStale(qc, keys)])
    expect(calls.sort()).toEqual(['diary', 'progress'])

    calls.length = 0
    await refreshAfterTest(qc)
    expect(calls.sort()).toEqual(['active-session', 'diary', 'progress'])
    off.forEach((f) => f()); qc.clear()
  })
})
