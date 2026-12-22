import { describe, expect, it } from 'vitest'
import { DELETE_ATTEMPTS, attemptsFor, authGoneEvidence, deleteAccountStep, isRetriable } from './retry'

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
  it('səsli dərs bileti: 2 cəhd (hər cəhd yeni biletdir, itəni özü köhnəlir)', () => {
    expect(attemptsFor('lesson/ticket')).toBe(2)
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

describe('hesab silmə: cavabın mənası (deleteAccountStep)', () => {
  const net = { code: 'network', status: 0 }
  const unauth = { code: 'unauthorized', status: 401 }

  it('uğur: bitdi, iz sıfırlanır', () => {
    expect(deleteAccountStep(null, false, 0)).toEqual({ outcome: 'done', maybeDeleted: false })
    expect(deleteAccountStep(null, true, 1)).toEqual({ outcome: 'done', maybeDeleted: false })
  })
  it('ilk cəhddə 401 (həqiqətən girişsiz): xəta', () => {
    expect(deleteAccountStep(unauth, false, 0)).toEqual({ outcome: 'fail', maybeDeleted: false })
    expect(deleteAccountStep({ ...unauth, userGone: false }, false, 0)).toEqual({ outcome: 'fail', maybeDeleted: false })
  })
  it('Gate 3: əvvəlki cəhd çatmış ola bilər, sonra sübutsuz 401 (məs. token yenilənməsi şəbəkədən düşüb): uğur DEYİL, unknown', () => {
    expect(deleteAccountStep(unauth, true, 1)).toEqual({ outcome: 'unknown', maybeDeleted: true })
    // UI-nın əl ilə təkrarı (yeni çağırış, cəhd 0) da eyni; iz qalır ki, sonrakı sübutlu 401 done olsun.
    expect(deleteAccountStep(unauth, true, 0)).toEqual({ outcome: 'unknown', maybeDeleted: true })
    expect(deleteAccountStep({ code: 'internal', status: 401 }, true, 0).outcome).toBe('unknown')
    expect(deleteAccountStep({ ...unauth, userGone: false }, true, 2)).toEqual({ outcome: 'unknown', maybeDeleted: true })
  })
  it('Gate 3: sübutlu 401 (API user_not_found + yenilənmə 4xx ilə rədd): hesab yoxdur → done', () => {
    const gone = { ...unauth, userGone: true }
    expect(deleteAccountStep(gone, true, 1)).toEqual({ outcome: 'done', maybeDeleted: false })
    expect(deleteAccountStep(gone, true, 0)).toEqual({ outcome: 'done', maybeDeleted: false })
    // İz olmasa da (səhifə yenilənib) hesabın yoxluğu sübutdur: silmə istəyi yerinə yetib.
    expect(deleteAccountStep(gone, false, 0)).toEqual({ outcome: 'done', maybeDeleted: false })
  })
  it('Gate 3: itən cavab → unknown → sübutlu təkrar → done (ardıcıllıq)', () => {
    let s = deleteAccountStep({ code: 'network', status: 0 }, false, 0)
    expect(s).toEqual({ outcome: 'retry', maybeDeleted: true })
    s = deleteAccountStep(unauth, s.maybeDeleted, 1)
    expect(s).toEqual({ outcome: 'unknown', maybeDeleted: true })
    s = deleteAccountStep({ ...unauth, userGone: true }, s.maybeDeleted, 0)
    expect(s).toEqual({ outcome: 'done', maybeDeleted: false })
  })
  it('şəbəkə, vaxt aşımı, 5xx: cavab bəlkə itib → iz qalır, cəhd varsa təkrar', () => {
    expect(deleteAccountStep(net, false, 0)).toEqual({ outcome: 'retry', maybeDeleted: true })
    expect(deleteAccountStep({ code: 'timeout', status: 0 }, false, 1)).toEqual({ outcome: 'retry', maybeDeleted: true })
    expect(deleteAccountStep({ code: 'internal', status: 500 }, true, DELETE_ATTEMPTS - 1)).toEqual({ outcome: 'fail', maybeDeleted: true })
  })
  it('mfa_required və digər 4xx: server cavab verib, hesab yerindədir → kod dəyişmədən xəta', () => {
    expect(deleteAccountStep({ code: 'mfa_required', status: 403 }, true, 1)).toEqual({ outcome: 'fail', maybeDeleted: false })
    expect(deleteAccountStep({ code: 'last_admin', status: 409 }, false, 0)).toEqual({ outcome: 'fail', maybeDeleted: false })
    expect(deleteAccountStep({ code: 'rate_limited', status: 429 }, true, 0)).toEqual({ outcome: 'fail', maybeDeleted: false })
    expect(deleteAccountStep({ code: 'maintenance', status: 503 }, false, 0)).toEqual({ outcome: 'fail', maybeDeleted: false })
  })
  it('cəhd sayı', () => {
    expect(DELETE_ATTEMPTS).toBe(3)
  })
})

describe('Gate 3: 401-dən sonra hesabın yoxluğuna sübut (authGoneEvidence)', () => {
  it('API user_not_found + yenilənmə GoTrue tərəfindən rədd → sübut', () => {
    expect(authGoneEvidence('user_not_found', { code: 'refresh_token_not_found', status: 400 })).toBe(true)
    expect(authGoneEvidence('user_not_found', { code: 'user_not_found', status: 403 })).toBe(true)
    expect(authGoneEvidence('user_not_found', { code: 'session_not_found', status: 403 })).toBe(true)
  })
  it('yenilənmə şəbəkədən düşüb, lokal sessiya yoxdur və ya xəta yoxdur → sübut yoxdur', () => {
    expect(authGoneEvidence('user_not_found', null)).toBe(false)
    expect(authGoneEvidence('user_not_found', undefined)).toBe(false)
    expect(authGoneEvidence('user_not_found', { status: 0 })).toBe(false)
    expect(authGoneEvidence('user_not_found', { code: undefined, status: 400 })).toBe(false)  // AuthSessionMissingError
    expect(authGoneEvidence('user_not_found', { code: 'unexpected_failure', status: 500 })).toBe(false)
  })
  it('API səbəbi başqadır (token müddəti, imza, ləğv olunmuş sessiya) → sübut yoxdur', () => {
    expect(authGoneEvidence(undefined, { code: 'refresh_token_not_found', status: 400 })).toBe(false)
    expect(authGoneEvidence('bad_jwt', { code: 'refresh_token_not_found', status: 400 })).toBe(false)
  })
})
