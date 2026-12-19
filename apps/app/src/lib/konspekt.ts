/**
 * Mövzunun konspektini tapır ("Konspektdə oxu" keçidi üçün). Əvvəl `topic_id` bağlantısı yoxlanır;
 * bağlantı yoxdursa başlıq mövzu adı ilə müqayisə olunur ("10. Kompüter şəbəkələri (lokal şəbəkələr)" ↔ "Kompüter şəbəkələri").
 */
export interface KonspektItem { id: string; topic_id: string | null; title: string; kind: 'text' | 'pdf'; free: boolean }

/** Başlığın əvvəlindəki nömrəni ("10. ") və "Əlavə:" sözünü atır, mötərizəni çıxarır, kiçik hərfə salır. */
export function normTitle(s: string): string {
  return s
    .replace(/^\s*\d+\s*[.)]\s*/u, '')
    .replace(/^\s*əlavə\s*:\s*/iu, '')
    .replace(/\(.*?\)/gu, ' ')
    .toLocaleLowerCase('az')
    .replace(/\s+/gu, ' ')
    .trim()
}

export function findKonspekt<T extends KonspektItem>(items: readonly T[], topic: { id?: string | null; name?: string | null }): T | null {
  if (topic.id) {
    const byId = items.find((x) => x.topic_id === topic.id)
    if (byId) return byId
  }
  const name = topic.name ? normTitle(topic.name) : ''
  if (name.length < 3) return null
  return items.find((x) => normTitle(x.title) === name)
    ?? items.find((x) => { const n = normTitle(x.title); return n.startsWith(name) || name.startsWith(n) })
    ?? null
}
