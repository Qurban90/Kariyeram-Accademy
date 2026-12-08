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

describe('Dalğa 3 marşrutları (bölmə 5.3 idempotentlik sütunu)', () => {
  it('oxumalar və serverin idempotent saydığı yazılar 3 cəhd', () => {
    for (const r of [
      'profile/get', 'profile/search', 'friends/list', 'blocks/list', 'feed/list', 'feed/comments', 'notifications/list',
      'social/summary', 'settings/get', 'account/security', 'admin/moderation/list',
      'feed/like', 'feed/comment', 'feed/comment/delete', 'notifications/read', 'settings/privacy', 'settings/notify',
      'settings/avatar/remove', 'friend/request', 'friend/cancel', 'friend/remove', 'block',
    ]) expect(attemptsFor(r), r).toBe(3)
  })
  it('idempotent olmayan və ya limitli yazılar təkrar olunmur', () => {
    for (const r of ['friend/respond', 'settings/profile', 'settings/avatar', 'report', 'admin/moderation/act']) expect(attemptsFor(r), r).toBe(1)
  })
  it('yeni 429 kodları heç vaxt təkrar olunmur', () => {
    for (const c of ['username_cooldown', 'pending_limit', 'request_cooldown', 'rate_limited']) expect(isRetriable(c, 429)).toBe(false)
  })
  it('409 və 413 təkrar olunmur', () => {
    expect(isRetriable('username_taken', 409)).toBe(false)
    expect(isRetriable('too_large', 413)).toBe(false)
  })
})
