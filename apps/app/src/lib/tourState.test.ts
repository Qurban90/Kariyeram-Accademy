import { beforeEach, describe, expect, it, vi } from 'vitest'

const setTourDone = vi.fn()
vi.mock('./api', () => ({ setTourDone: (done: boolean) => setTourDone(done) }))

import { secureStorage } from './storage'
import { TOUR_KEY, markTourDone, readTourFlag, resetTour, shouldShowTour } from './tourState'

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

describe('tur statusunun yazılması', () => {
  beforeEach(async () => {
    setTourDone.mockReset()
    await secureStorage.removeItem(TOUR_KEY)
  })

  it('markTourDone: əvvəl lokal açar, sonra server', async () => {
    setTourDone.mockImplementation(async () => {
      expect(await secureStorage.getItem(TOUR_KEY)).toBe('1')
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

  it('resetTour: lokal açar silinir, serverə done=false gedir, xəta atılmır', async () => {
    await secureStorage.setItem(TOUR_KEY, '1')
    setTourDone.mockRejectedValue(new Error('network'))
    await expect(resetTour()).resolves.toBeUndefined()
    expect(setTourDone).toHaveBeenCalledWith(false)
    expect(await readTourFlag()).toBeNull()
  })
})
