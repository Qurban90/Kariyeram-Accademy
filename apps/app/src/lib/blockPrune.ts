/**
 * İstifadəçi bloklananda onun bülleten hadisələrini və şərhlərini keşdəki sonsuz siyahılardan
 * dərhal çıxaran saf funksiyalar (yenidən yükləmə uğursuz olsa da geri qayıtmırlar).
 */
import type { InfiniteData } from '@tanstack/react-query'
import type { CommentPage, FeedPage } from './social'

/**
 * Bülleten keşindən verilən tələbə nömrəli (`no`) müəllifin bütün hadisələrini çıxarır.
 * `pageParams` və hər səhifənin `next` kursoru qorunur; heç nə silinməzsə eyni obyekt qayıdır.
 */
export function pruneFeedActor(
  data: InfiniteData<FeedPage, unknown> | undefined,
  no: number,
): InfiniteData<FeedPage, unknown> | undefined {
  if (!data) return undefined
  let changed = false
  const pages = data.pages.map((page) => {
    const items = page.items.filter((item) => item.actor.no !== no)
    if (items.length === page.items.length) return page
    changed = true
    return { ...page, items }
  })
  return changed ? { ...data, pages } : data
}

/**
 * Şərh keşindən verilən tələbə nömrəli (`no`) müəllifin bütün şərhlərini çıxarır.
 * `pageParams` və hər səhifənin `next` kursoru qorunur; heç nə silinməzsə eyni obyekt qayıdır.
 */
export function pruneCommentsAuthor(
  data: InfiniteData<CommentPage, unknown> | undefined,
  no: number,
): InfiniteData<CommentPage, unknown> | undefined {
  if (!data) return undefined
  let changed = false
  const pages = data.pages.map((page) => {
    const items = page.items.filter((comment) => comment.author.no !== no)
    if (items.length === page.items.length) return page
    changed = true
    return { ...page, items }
  })
  return changed ? { ...data, pages } : data
}
