import { describe, expect, it } from 'vitest'
import { attemptsFor, isRetriable } from './retry'

describe('avtomatik təkrar: neçə cəhd', () => {
  it('girişsiz cavab yoxlaması təkrar olunmur (hər cəhd IP limitindən yeyir)', () => {
    expect(attemptsFor('public/diagnostic/answer')).toBe(1)
  })
  it('sual siyahısı və idempotent marşrutlar 3 cəhd', () => {
    expect(attemptsFor('public/diagnostic')).toBe(3)
    expect(attemptsFor('onboarding/complete')).toBe(3)
    expect(attemptsFor('account/tour')).toBe(3)
    expect(attemptsFor('progress')).toBe(3)
  })
  it('mövcud qaydalar dəyişmir', () => {
    expect(attemptsFor('answer')).toBe(2)
    expect(attemptsFor('session/start')).toBe(2)
    expect(attemptsFor('code/redeem')).toBe(1)
  })
})

describe('avtomatik təkrar: hansı xəta', () => {
  it('şəbəkə, vaxt aşımı və 5xx təkrar olunur', () => {
    expect(isRetriable('network', 0)).toBe(true)
    expect(isRetriable('timeout', 0)).toBe(true)
    expect(isRetriable('internal', 500)).toBe(true)
  })
  it('429 heç vaxt təkrar olunmur', () => {
    expect(isRetriable('rate_limited', 429)).toBe(false)
    expect(isRetriable('daily_limit', 429)).toBe(false)
    expect(isRetriable('internal', 429)).toBe(false)
  })
  it('texniki iş və girişsiz marşrutların konfiqurasiya xətaları təkrar olunmur', () => {
    expect(isRetriable('maintenance', 503)).toBe(false)
    expect(isRetriable('ip_unavailable', 503)).toBe(false)
    expect(isRetriable('diagnostic_not_configured', 503)).toBe(false)
  })
  it('4xx təkrar olunmur', () => {
    expect(isRetriable('bad_request', 400)).toBe(false)
    expect(isRetriable('not_found', 404)).toBe(false)
  })
})
