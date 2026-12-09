import { beforeEach, describe, expect, it, vi } from 'vitest'

// api.ts və supabase.ts şəbəkə/native modulları yükləyir: saxta modullar.
const m = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown }, throws: false, selects: [] as string[] }))
vi.mock('./api', () => ({ api: {} }))
// queries.ts useAuth üçün auth.tsx-i (supabase, native) yükləyir; bu test hook çağırmır.
vi.mock('./auth', () => ({ useAuth: () => ({ session: null }) }))
vi.mock('./supabase', () => ({
  supabase: {
    from: (t: string) => ({
      select: (cols: string) => {
        m.selects.push(`${t}:${cols}`)
        const chain = {
          limit: () => chain,
          maybeSingle: async () => { if (m.throws) throw new Error('offline'); return m.result },
        }
        return chain
      },
    }),
  },
}))

import { getSupportEmail, normalizeSupportEmail } from './queries'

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
