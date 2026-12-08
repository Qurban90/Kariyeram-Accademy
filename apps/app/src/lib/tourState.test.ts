import { beforeEach, describe, expect, it, vi } from 'vitest'

const setTourDone = vi.fn()
const session = vi.hoisted(() => ({ userId: null as string | null }))
vi.mock('./api', () => ({ setTourDone: (done: boolean) => setTourDone(done) }))
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: session.userId ? { user: { id: session.userId } } : null }, error: null }) } },
}))

import { secureStorage } from './storage'
import { TOUR_KEY, markTourDone, readTourFlag, resetTour, resetTourStrict, scopedTourValue, shouldShowTour, tourFlagFor } from './tourState'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

describe('turun avtomatik açılması (shouldShowTour)', () => {
  it('yalnız profil və lokal açar ikisi də boşdursa açılır', () => {
    expect(shouldShowTour(null, null)).toBe(true)
    expect(shouldShowTour(undefined, null)).toBe(true)
    expect(shouldShowTour('', '')).toBe(true)
  })

  it('profildə tarix varsa açılmır', () => {
    expect(shouldShowTour('2026-12-08T10:00:00Z', null)).toBe(false)
  })

  it('lokal açar varsa açılmır (server hələ bilmir, məs. şəbəkə xətası)', () => {
    expect(shouldShowTour(null, '1')).toBe(false)
    expect(shouldShowTour('2026-12-08T10:00:00Z', '1')).toBe(false)
  })
})

describe('lokal açar hesaba bağlıdır (tourFlagFor, saf)', () => {
  it('boş açar: yoxdur', () => {
    expect(tourFlagFor(null, A)).toEqual({ flag: null, rewrite: false })
    expect(tourFlagFor('', A)).toEqual({ flag: null, rewrite: false })
  })
  it('bu istifadəçi üçün yazılıb: var', () => {
    expect(tourFlagFor(scopedTourValue(A), A)).toEqual({ flag: '1', rewrite: false })
  })
  it('başqa istifadəçi üçün yazılıb: yoxdur (ikinci hesab turu görür)', () => {
    expect(tourFlagFor(scopedTourValue(A), B)).toEqual({ flag: null, rewrite: false })
  })
  it('köhnə ümumi dəyər "1": cari istifadəçi üçün bir dəfə keçərli, sonra onun adına yazılır', () => {
    expect(tourFlagFor('1', A)).toEqual({ flag: '1', rewrite: true })
  })
  it('sessiya yoxdur: hesaba bağlı dəyər sayılmır, köhnə "1" yenidən yazılmır', () => {
    expect(tourFlagFor(scopedTourValue(A), null)).toEqual({ flag: null, rewrite: false })
    expect(tourFlagFor('1', null)).toEqual({ flag: '1', rewrite: false })
  })
  it('tanınmayan dəyər: yoxdur', () => {
    expect(tourFlagFor('u:', A)).toEqual({ flag: null, rewrite: false })
    expect(tourFlagFor('bəlkə', A)).toEqual({ flag: null, rewrite: false })
  })
})

describe('tur statusunun yazılması', () => {
  beforeEach(async () => {
    setTourDone.mockReset()
    session.userId = A
    await secureStorage.removeItem(TOUR_KEY)
  })

  it('markTourDone: əvvəl lokal açar (hesaba bağlı), sonra server', async () => {
    setTourDone.mockImplementation(async () => {
      expect(await secureStorage.getItem(TOUR_KEY)).toBe(scopedTourValue(A))
      return { tour_done_at: '2026-12-08T10:00:00Z' }
    })
    await markTourDone()
    expect(setTourDone).toHaveBeenCalledWith(true)
    expect(await readTourFlag()).toBe('1')
  })

  it('markTourDone: şəbəkə xətası atılmır, lokal açar qalır', async () => {
    setTourDone.mockRejectedValue(new Error('network'))
    await expect(markTourDone()).resolves.toBeUndefined()
    expect(await readTourFlag()).toBe('1')
  })

  it('ikinci hesab eyni telefonda: birincinin açarı onu turdan saxlamır', async () => {
    setTourDone.mockResolvedValue({ tour_done_at: 'x' })
    await markTourDone()
    session.userId = B
    expect(await readTourFlag()).toBeNull()
    session.userId = A
    expect(await readTourFlag()).toBe('1')
  })

  it('köhnə "1" dəyəri oxunanda cari istifadəçinin adına yenidən yazılır', async () => {
    await secureStorage.setItem(TOUR_KEY, '1')
    expect(await readTourFlag()).toBe('1')
    expect(await secureStorage.getItem(TOUR_KEY)).toBe(scopedTourValue(A))
    session.userId = B
    expect(await readTourFlag()).toBeNull()
  })

  it('resetTour: lokal açar silinir, serverə done=false gedir, xəta atılmır', async () => {
    await secureStorage.setItem(TOUR_KEY, scopedTourValue(A))
    setTourDone.mockRejectedValue(new Error('network'))
    await expect(resetTour()).resolves.toBeUndefined()
    expect(setTourDone).toHaveBeenCalledWith(false)
    expect(await readTourFlag()).toBeNull()
  })

  it('resetTourStrict: server xətası atılır, lokal açar yenə silinir', async () => {
    await secureStorage.setItem(TOUR_KEY, scopedTourValue(A))
    const err = new Error('network')
    setTourDone.mockRejectedValue(err)
    await expect(resetTourStrict()).rejects.toBe(err)
    expect(setTourDone).toHaveBeenCalledWith(false)
    expect(await readTourFlag()).toBeNull()
  })

  it('resetTourStrict: uğurda heç nə atılmır', async () => {
    setTourDone.mockResolvedValue({ tour_done_at: null })
    await expect(resetTourStrict()).resolves.toBeUndefined()
    expect(setTourDone).toHaveBeenCalledWith(false)
  })
})
