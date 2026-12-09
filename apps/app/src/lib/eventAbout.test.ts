import type { InfiniteData } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { eventAbout, MILESTONE_LEVELS, validAbout } from './eventAbout'
import type { MilestoneKind, NotificationPage, SocialNotification, UserCard } from './social'

const ACTOR: UserCard = {
  no: 104829,
  name: 'Aysel Məmmədova',
  username: 'aysel.m',
  avatar_url: null,
  premium: false,
  role: null,
  private: false,
}

function notif(id: number, event: SocialNotification['event']): SocialNotification {
  return {
    id,
    kind: event ? 'comment' : 'friend_accept',
    actor: ACTOR,
    count: 1,
    event,
    preview: null,
    created_at: '2026-12-08T10:00:00Z',
    read: false,
  }
}

function notifCache(...pages: SocialNotification[][]): InfiniteData<NotificationPage, unknown> {
  return {
    pages: pages.map((items, i) => ({
      items,
      next: i < pages.length - 1 ? i + 1 : null,
      unread: 0,
    })),
    pageParams: pages.map((_, i) => (i === 0 ? undefined : i)),
  }
}

describe('hadisə xülasəsinin yoxlanması (validAbout)', () => {
  it('MILESTONE_LEVELS serverdəki səviyyələrlə eynidir', () => {
    expect(MILESTONE_LEVELS).toEqual({
      solved: [50, 200, 500, 1000, 2500, 5000],
      streak: [7, 30, 100],
      exam: [80, 90, 100],
      topic_done: [1],
    })
  })

  it('hər nailiyyət növü üçün düzgün ədəd və sətir parametrlərini qəbul edir', () => {
    const kinds: MilestoneKind[] = ['solved', 'streak', 'exam', 'topic_done']
    for (const kind of kinds) {
      for (const level of MILESTONE_LEVELS[kind]) {
        expect(validAbout(kind, level)).toEqual({ kind, level })
        expect(validAbout(kind, String(level))).toEqual({ kind, level })
      }
    }
  })

  it('icazə siyahısında olmayan səviyyələr üçün null qaytarır', () => {
    expect(validAbout('solved', 51)).toBeNull()
    expect(validAbout('solved', '51')).toBeNull()
    expect(validAbout('streak', 8)).toBeNull()
    expect(validAbout('streak', '8')).toBeNull()
    expect(validAbout('exam', 75)).toBeNull()
    expect(validAbout('topic_done', 2)).toBeNull()
    expect(validAbout('streak', 50)).toBeNull()
    expect(validAbout('solved', 7)).toBeNull()
  })

  it('tam olmayan, qeyri-standart sətir, boş və mənfi səviyyələri rədd edir', () => {
    expect(validAbout('solved', 50.5)).toBeNull()
    expect(validAbout('solved', Number.NaN)).toBeNull()
    expect(validAbout('solved', Number.POSITIVE_INFINITY)).toBeNull()
    expect(validAbout('solved', '50.0')).toBeNull()
    expect(validAbout('solved', '1e3')).toBeNull()
    expect(validAbout('solved', ' 50')).toBeNull()
    expect(validAbout('solved', '50 ')).toBeNull()
    expect(validAbout('solved', '050')).toBeNull()
    expect(validAbout('solved', '')).toBeNull()
    expect(validAbout('solved', -50)).toBeNull()
    expect(validAbout('solved', '-50')).toBeNull()
    expect(validAbout('solved', '+50')).toBeNull()
    expect(validAbout('solved', 0)).toBeNull()
    expect(validAbout('solved', '0')).toBeNull()
    expect(validAbout('solved', undefined)).toBeNull()
    expect(validAbout('solved', null)).toBeNull()
  })

  it('naməlum növ üçün null qaytarır', () => {
    expect(validAbout('unknown', 50)).toBeNull()
    expect(validAbout('toString', 50)).toBeNull()
    expect(validAbout('__proto__', 50)).toBeNull()
    expect(validAbout('', 50)).toBeNull()
    expect(validAbout(undefined, '50')).toBeNull()
    expect(validAbout(null, 50)).toBeNull()
    expect(validAbout(123, 50)).toBeNull()
  })
})

describe('hadisə xülasəsinin mənbə sırası (eventAbout)', () => {
  it('keş olmadıqda hər növ üçün düzgün URL parametrlərini qəbul edir', () => {
    expect(eventAbout(10, undefined, 'solved', '200')).toEqual({ kind: 'solved', level: 200 })
    expect(eventAbout(10, undefined, 'streak', '30')).toEqual({ kind: 'streak', level: 30 })
    expect(eventAbout(10, undefined, 'exam', '90')).toEqual({ kind: 'exam', level: 90 })
    expect(eventAbout(10, undefined, 'topic_done', '1')).toEqual({ kind: 'topic_done', level: 1 })
    expect(eventAbout(10, undefined, 'solved', '51')).toBeNull()
  })

  it('bildiriş keşi URL parametrlərindən üstündür', () => {
    const cache = notifCache(
      [notif(1, null), notif(2, { id: 99, kind: 'exam', level: 80 })],
      [notif(3, { id: 42, kind: 'streak', level: 30 })],
    )
    expect(eventAbout(42, cache, 'solved', '5000')).toEqual({ kind: 'streak', level: 30 })
    expect(eventAbout(42, cache, undefined, undefined)).toEqual({ kind: 'streak', level: 30 })
  })

  it('bildirişdə səviyyə və ya növ etibarsızdırsa URL parametrlərinə keçir', () => {
    const badLevel = notifCache([notif(1, { id: 42, kind: 'solved', level: 51 })])
    expect(eventAbout(42, badLevel, 'exam', '100')).toEqual({ kind: 'exam', level: 100 })
    expect(eventAbout(42, badLevel, 'streak', '8')).toBeNull()

    const badKind = notifCache([notif(2, { id: 42, kind: 'custom', level: 50 })])
    expect(eventAbout(42, badKind, 'solved', '500')).toEqual({ kind: 'solved', level: 500 })
  })
})
