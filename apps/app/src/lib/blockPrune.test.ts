import type { InfiniteData } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { pruneCommentsAuthor, pruneFeedActor } from './blockPrune'
import type { CommentPage, FeedComment, FeedItem, FeedPage, UserCard } from './social'

function makeCard(no: number): UserCard {
  return {
    no,
    name: `Tələbə ${no}`,
    username: `telebe.${no}`,
    avatar_url: null,
    premium: false,
    role: null,
    private: false,
  }
}

function makeFeedItem(id: number, actorNo: number, me = false): FeedItem {
  return {
    id,
    kind: 'solved',
    level: 50,
    payload: { total: 50 },
    created_at: '2026-12-08T10:00:00Z',
    actor: { ...makeCard(actorNo), me },
    like_count: 2,
    liked_by_me: false,
    comment_count: 1,
  }
}

function makeComment(id: number, authorNo: number, mine = false): FeedComment {
  return {
    id,
    author: makeCard(authorNo),
    body: `Şərh ${id}`,
    created_at: '2026-12-08T10:05:00Z',
    mine,
  }
}

describe('bülleten keşindən bloklanan müəllifin çıxarılması (pruneFeedActor)', () => {
  it('undefined daxil olduqda undefined qaytarır', () => {
    expect(pruneFeedActor(undefined, 202)).toBeUndefined()
  })

  it('iki səhifədən yalnız bloklanan müəllifi çıxarır, qalan sıranı, pageParams və next dəyərlərini qoruyur', () => {
    const a1 = makeFeedItem(10, 101, true)
    const b1 = makeFeedItem(9, 202)
    const c1 = makeFeedItem(8, 303)
    const b2 = makeFeedItem(7, 202)
    const d2 = makeFeedItem(6, 404)
    const data: InfiniteData<FeedPage, unknown> = {
      pages: [
        { items: [a1, b1, c1], next: 8 },
        { items: [b2, d2], next: null },
      ],
      pageParams: [undefined, 8],
    }

    const pruned = pruneFeedActor(data, 202)
    expect(pruned).toEqual({
      pages: [
        { items: [a1, c1], next: 8 },
        { items: [d2], next: null },
      ],
      pageParams: [undefined, 8],
    })
    expect(pruned).not.toBe(data)
    expect(pruned?.pageParams).toBe(data.pageParams)
    // Orijinal keş obyekti dəyişməz qalır.
    expect(data.pages.map((p) => p.items.map((x) => x.id))).toEqual([[10, 9, 8], [7, 6]])
  })

  it('bloklanan müəllif siyahıda yoxdursa eyni obyekt istinadını qaytarır', () => {
    const data: InfiniteData<FeedPage, unknown> = {
      pages: [
        { items: [makeFeedItem(10, 101), makeFeedItem(9, 303)], next: 9 },
        { items: [makeFeedItem(8, 404)], next: null },
      ],
      pageParams: [undefined, 9],
    }

    expect(pruneFeedActor(data, 999)).toBe(data)
  })

  it('yalnız bir səhifə dəyişəndə toxunulmayan səhifə eyni istinad qalır', () => {
    const data: InfiniteData<FeedPage, unknown> = {
      pages: [
        { items: [makeFeedItem(10, 101)], next: 10 },
        { items: [makeFeedItem(9, 202), makeFeedItem(8, 303)], next: null },
      ],
      pageParams: [undefined, 10],
    }

    const pruned = pruneFeedActor(data, 202)
    expect(pruned?.pages[0]).toBe(data.pages[0])
    expect(pruned?.pages[1]?.items.map((x) => x.id)).toEqual([8])
    expect(pruned?.pages[1]?.next).toBeNull()
  })
})

describe('şərh keşindən bloklanan müəllifin çıxarılması (pruneCommentsAuthor)', () => {
  it('undefined daxil olduqda undefined qaytarır', () => {
    expect(pruneCommentsAuthor(undefined, 202)).toBeUndefined()
  })

  it('iki səhifədən yalnız bloklanan müəllifin şərhlərini çıxarır, qalan sıranı, pageParams və next dəyərlərini qoruyur', () => {
    const c1 = makeComment(20, 101, true)
    const c2 = makeComment(19, 202)
    const c3 = makeComment(18, 303)
    const c4 = makeComment(17, 202)
    const c5 = makeComment(16, 404)
    const data: InfiniteData<CommentPage, unknown> = {
      pages: [
        { items: [c1, c2, c3], next: 18 },
        { items: [c4, c5], next: null },
      ],
      pageParams: [undefined, 18],
    }

    const pruned = pruneCommentsAuthor(data, 202)
    expect(pruned).toEqual({
      pages: [
        { items: [c1, c3], next: 18 },
        { items: [c5], next: null },
      ],
      pageParams: [undefined, 18],
    })
    expect(pruned).not.toBe(data)
    expect(pruned?.pageParams).toBe(data.pageParams)
    // Orijinal keş obyekti dəyişməz qalır.
    expect(data.pages.map((p) => p.items.map((x) => x.id))).toEqual([[20, 19, 18], [17, 16]])
  })

  it('bloklanan müəllifin şərhi yoxdursa eyni obyekt istinadını qaytarır', () => {
    const data: InfiniteData<CommentPage, unknown> = {
      pages: [
        { items: [makeComment(20, 101), makeComment(19, 303)], next: 19 },
        { items: [makeComment(18, 404)], next: null },
      ],
      pageParams: [undefined, 19],
    }

    expect(pruneCommentsAuthor(data, 999)).toBe(data)
  })

  it('yalnız bir səhifə dəyişəndə toxunulmayan səhifə eyni istinad qalır', () => {
    const data: InfiniteData<CommentPage, unknown> = {
      pages: [
        { items: [makeComment(20, 101)], next: 20 },
        { items: [makeComment(19, 202), makeComment(18, 303)], next: null },
      ],
      pageParams: [undefined, 20],
    }

    const pruned = pruneCommentsAuthor(data, 202)
    expect(pruned?.pages[0]).toBe(data.pages[0])
    expect(pruned?.pages[1]?.items.map((x) => x.id)).toEqual([18])
    expect(pruned?.pages[1]?.next).toBeNull()
  })
})
