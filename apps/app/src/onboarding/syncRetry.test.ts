import { describe, it, expect } from 'vitest'
import { SYNC_MIN_GAP_MS, shouldAutoSync, showSyncPending } from './syncRetry'

describe('shouldAutoSync', () => {
  const NOW = 100_000

  it('minimum fasilə 30 saniyədir', () => {
    expect(SYNC_MIN_GAP_MS).toBe(30_000)
  })

  it("'wait' (köhnə baza və ya razılıqsız) heç vaxt sinxronizasiya etmir", () => {
    expect(shouldAutoSync({ action: 'wait', hasLocal: true, busy: false, lastAttemptAt: null, now: NOW })).toBe(false)
    expect(shouldAutoSync({ action: 'wait', hasLocal: true, busy: false, lastAttemptAt: NOW - SYNC_MIN_GAP_MS, now: NOW })).toBe(false)
  })

  it('lokal məlumat yoxdursa heç vaxt sinxronizasiya etmir', () => {
    expect(shouldAutoSync({ action: 'sync', hasLocal: false, busy: false, lastAttemptAt: null, now: NOW })).toBe(false)
    expect(shouldAutoSync({ action: 'clear', hasLocal: false, busy: false, lastAttemptAt: null, now: NOW })).toBe(false)
    expect(shouldAutoSync({ action: 'wait', hasLocal: false, busy: false, lastAttemptAt: null, now: NOW })).toBe(false)
  })

  it('gedən sorğu varsa (busy) bloklanır', () => {
    expect(shouldAutoSync({ action: 'sync', hasLocal: true, busy: true, lastAttemptAt: null, now: NOW })).toBe(false)
    expect(shouldAutoSync({ action: 'sync', hasLocal: true, busy: true, lastAttemptAt: NOW - SYNC_MIN_GAP_MS, now: NOW })).toBe(false)
    expect(shouldAutoSync({ action: 'clear', hasLocal: true, busy: true, lastAttemptAt: null, now: NOW })).toBe(false)
  })

  it('ilk cəhd (lastAttemptAt: null) icazəlidir', () => {
    expect(shouldAutoSync({ action: 'sync', hasLocal: true, busy: false, lastAttemptAt: null, now: NOW })).toBe(true)
  })

  it('29 999 ms keçibsə bloklanır, 30 000 ms və daha çoxda icazəlidir', () => {
    expect(shouldAutoSync({ action: 'sync', hasLocal: true, busy: false, lastAttemptAt: NOW - 29_999, now: NOW })).toBe(false)
    expect(shouldAutoSync({ action: 'sync', hasLocal: true, busy: false, lastAttemptAt: NOW - 30_000, now: NOW })).toBe(true)
    expect(shouldAutoSync({ action: 'sync', hasLocal: true, busy: false, lastAttemptAt: NOW - 60_000, now: NOW })).toBe(true)
  })

  it("'clear' lokal məlumatla icazəlidir (təmizləmək üçün)", () => {
    expect(shouldAutoSync({ action: 'clear', hasLocal: true, busy: false, lastAttemptAt: null, now: NOW })).toBe(true)
    expect(shouldAutoSync({ action: 'clear', hasLocal: true, busy: false, lastAttemptAt: NOW - 29_999, now: NOW })).toBe(false)
    expect(shouldAutoSync({ action: 'clear', hasLocal: true, busy: false, lastAttemptAt: NOW - 30_000, now: NOW })).toBe(true)
  })
})

describe('showSyncPending', () => {
  it("yalnız 'sync' + lokal məlumat + uğursuz cəhd olduqda true qaytarır", () => {
    expect(showSyncPending({ action: 'sync', hasLocal: true, failed: true })).toBe(true)
  })

  it('uğursuzluq yoxdursa və ya lokal məlumat yoxdursa göstərilmir', () => {
    expect(showSyncPending({ action: 'sync', hasLocal: true, failed: false })).toBe(false)
    expect(showSyncPending({ action: 'sync', hasLocal: false, failed: true })).toBe(false)
    expect(showSyncPending({ action: 'sync', hasLocal: false, failed: false })).toBe(false)
  })

  it("'clear' və 'wait' vəziyyətlərində heç vaxt göstərilmir", () => {
    expect(showSyncPending({ action: 'clear', hasLocal: true, failed: true })).toBe(false)
    expect(showSyncPending({ action: 'clear', hasLocal: true, failed: false })).toBe(false)
    expect(showSyncPending({ action: 'clear', hasLocal: false, failed: true })).toBe(false)
    expect(showSyncPending({ action: 'wait', hasLocal: true, failed: true })).toBe(false)
    expect(showSyncPending({ action: 'wait', hasLocal: true, failed: false })).toBe(false)
    expect(showSyncPending({ action: 'wait', hasLocal: false, failed: true })).toBe(false)
  })
})
