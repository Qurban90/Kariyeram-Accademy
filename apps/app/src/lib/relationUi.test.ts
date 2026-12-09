import { describe, expect, it, vi } from 'vitest'

// api.ts expo-router və supabase yükləyir, react-native və expo-crypto node-da açılmır: saxta modullar.
const { FakeFailure, call } = vi.hoisted(() => {
  class FakeFailure extends Error {
    constructor(public code: string, public status: number) { super(code) }
  }
  return { FakeFailure, call: vi.fn() }
})
vi.mock('./api', () => ({ ApiFailure: FakeFailure, call: (...a: unknown[]) => call(...a) }))
// social.ts auth.tsx-i (supabase) yükləyir; useAuth yalnız hook daxilindədir, bu test onları çağırmır.
vi.mock('./auth', () => ({ useAuth: () => ({ session: null, profile: null }) }))
vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
  Platform: { OS: 'ios' },
}))
vi.mock('expo-crypto', () => ({ randomUUID: () => '11111111-2222-4333-8444-555555555555' }))

import { t } from '../i18n/az'
import { fmtDate } from './dates'
import { profileBody, relationBadge, searchBadgeLabel, splitRelationActions } from './relationUi'
import { relationActions } from './social'

describe('splitRelationActions', () => {
  it('hər 6 münasibət üçün əməlləri Dock və vərəqə bölür, report-u atır', () => {
    expect(splitRelationActions(relationActions('none'))).toEqual({
      dock: ['request'],
      sheet: ['block'],
    })
    expect(splitRelationActions(relationActions('outgoing'))).toEqual({
      dock: ['cancel'],
      sheet: ['block'],
    })
    expect(splitRelationActions(relationActions('incoming'))).toEqual({
      dock: ['accept', 'decline'],
      sheet: ['block'],
    })
    expect(splitRelationActions(relationActions('friend'))).toEqual({
      dock: [],
      sheet: ['remove', 'block'],
    })
    expect(splitRelationActions(relationActions('blocked_by_me'))).toEqual({
      dock: ['unblock'],
      sheet: [],
    })
    expect(splitRelationActions(relationActions('self'))).toEqual({
      dock: [],
      sheet: [],
    })
  })

  it('əməllərin sırasını saxlayır', () => {
    expect(splitRelationActions(['decline', 'report', 'block', 'accept', 'remove'])).toEqual({
      dock: ['decline', 'accept'],
      sheet: ['block', 'remove'],
    })
  })
})

describe('searchBadgeLabel', () => {
  it('hər 6 münasibət üçün axtarış nişanı', () => {
    expect(searchBadgeLabel('friend')).toBe(t.friends.badgeFriend)
    expect(searchBadgeLabel('outgoing')).toBe(t.friends.sent)
    expect(searchBadgeLabel('incoming')).toBe(t.friends.incoming)
    expect(searchBadgeLabel('self')).toBe(t.friends.badgeSelf)
    expect(searchBadgeLabel('blocked_by_me')).toBe(t.friends.badgeBlocked)
    expect(searchBadgeLabel('none')).toBeNull()
  })
})

describe('relationBadge', () => {
  it('dost: tarixlə və tarixsiz', () => {
    const since = new Date(2026, 10, 5, 12, 0).toISOString()
    expect(relationBadge('friend', since)).toEqual({
      label: t.friends.since(fmtDate(since)),
      tone: 'gold',
      icon: 'users',
    })
    expect(relationBadge('friend', since)?.label).toBe('Dostsunuz · 5 noyabr 2026')
    expect(relationBadge('friend', null)).toEqual({
      label: t.friends.badgeFriend,
      tone: 'gold',
      icon: 'users',
    })
  })

  it('göndərilən, gələn və nişansız münasibətlər', () => {
    expect(relationBadge('outgoing', null)).toEqual({ label: t.friends.sent, tone: 'neutral' })
    expect(relationBadge('incoming', null)).toEqual({ label: t.friends.incoming, tone: 'gold' })
    expect(relationBadge('none', null)).toBeNull()
    expect(relationBadge('self', null)).toBeNull()
    expect(relationBadge('blocked_by_me', null)).toBeNull()
  })
})

describe('profileBody', () => {
  it('blocked, full və private nəticələri', () => {
    expect(profileBody({ relation: 'blocked_by_me', full: false })).toBe('blocked')
    expect(profileBody({ relation: 'blocked_by_me', full: true })).toBe('blocked')
    expect(profileBody({ relation: 'friend', full: true })).toBe('full')
    expect(profileBody({ relation: 'none', full: true })).toBe('full')
    expect(profileBody({ relation: 'none', full: false })).toBe('private')
    expect(profileBody({ relation: 'outgoing', full: false })).toBe('private')
    expect(profileBody({ relation: 'incoming', full: false })).toBe('private')
  })
})
