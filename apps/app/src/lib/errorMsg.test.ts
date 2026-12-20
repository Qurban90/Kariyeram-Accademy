import { describe, expect, it, vi } from 'vitest'

// api.ts şəbəkə və native modulları yükləyir: saxta modullar (ApiFailure və errorText həqiqidir).
vi.mock('expo-router', () => ({ router: { replace: () => {} } }))
vi.mock('../config', () => ({ config: { apiBase: 'http://api', supabaseAnonKey: 'anon', appVersion: '1.0.0', requestTimeoutMs: 5000 } }))
vi.mock('./device', () => ({ getDeviceId: async () => 'dev' }))
vi.mock('./supabase', () => ({ supabase: { auth: {} } }))

import { ApiFailure } from './api'
import { dbFailure, errorMessage } from './errorMsg'
import { queryRetry } from './queryClient'
import { errorText } from '../i18n/az'

describe('birbaşa oxuma xətası → ApiFailure (D-302)', () => {
  it('PostgREST şəbəkə xətası (status 0, "TypeError: Failed to fetch") → network, Azərbaycan dilində', () => {
    const f = dbFailure({ message: 'TypeError: Failed to fetch', code: '', status: 0 })
    expect(f.code).toBe('network')
    expect(f.message).toBe(errorText('network'))
    expect(f.message).not.toMatch(/TypeError/)
  })
  it('status olmadan şəbəkə mətni də network sayılır', () => {
    expect(dbFailure({ message: 'TypeError: Network request failed', code: '' }).code).toBe('network')
  })
  it('401 və vaxtı bitmiş JWT → unauthorized', () => {
    expect(dbFailure({ message: 'x', status: 401 }).code).toBe('unauthorized')
    expect(dbFailure({ message: 'JWT expired', code: 'PGRST301' }).code).toBe('unauthorized')
  })
  it('qalan xəta → internal (xam mətn göstərilmir)', () => {
    const f = dbFailure({ message: 'permission denied for table x', code: '42501', status: 403 })
    expect(f.code).toBe('internal')
    expect(f.message).toBe(errorText('internal'))
  })
})

describe('errorMessage (D-302)', () => {
  it('ApiFailure öz mətnini saxlayır', () => {
    expect(errorMessage(new ApiFailure('time_up', 409))).toBe(errorText('time_up'))
  })
  it('TypeError: Failed to fetch → internet mətni, "TypeError" sözü yoxdur', () => {
    const m = errorMessage(new TypeError('Failed to fetch'))
    expect(m).toBe(errorText('network'))
    expect(m).not.toMatch(/TypeError/)
  })
  it('naməlum xəta → ümumi mətn', () => {
    expect(errorMessage(new Error('boom'))).toBe(errorText('internal'))
    expect(errorMessage(42)).toBe(errorText('internal'))
  })
})

describe('react-query təkrar qaydası (D-302)', () => {
  it('şəbəkə və vaxt aşımı təkrarlanmır (alt qat artıq təkrar edib)', () => {
    expect(queryRetry(0, new ApiFailure('network', 0))).toBe(false)
    expect(queryRetry(0, new ApiFailure('timeout', 0))).toBe(false)
  })
  it('4xx təkrarlanmır, 5xx və naməlum xəta 2 dəfəyə qədər', () => {
    expect(queryRetry(0, new ApiFailure('forbidden', 403))).toBe(false)
    expect(queryRetry(0, new ApiFailure('internal', 500))).toBe(true)
    expect(queryRetry(1, new Error('x'))).toBe(true)
    expect(queryRetry(2, new Error('x'))).toBe(false)
  })
})
