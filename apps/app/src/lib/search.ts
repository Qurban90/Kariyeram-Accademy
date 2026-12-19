/**
 * Fənlər ekranındakı axtarış (Instagram analizi 2, §1 "axtarış altda"): mövzu və konspekt adları cihazda süzülür,
 * serverə sorğu getmir. Azərbaycan hərfləri latın qarşılığına qatlanır ki, "komputer sebeke" də "Kompüter şəbəkələri"ni tapsın.
 */
const FOLD: Record<string, string> = { ə: 'e', ı: 'i', i̇: 'i', ö: 'o', ü: 'u', ğ: 'g', ş: 's', ç: 'c' }

export function fold(s: string): string {
  return s.toLocaleLowerCase('az').replace(/i̇|[əıöüğşç]/gu, (c) => FOLD[c] ?? c).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export interface SearchHit { kind: 'topic' | 'konspekt'; id: string; title: string; subject: string; score: number }

/** Hər söz başlıqda olmalıdır; sözün əvvəlindən uyğunluq daha yuxarıdadır. Ən çox `limit` nəticə. */
export function search(
  query: string,
  topics: readonly { id: string; name: string; subject_id: string }[],
  konspekts: readonly { id: string; title: string; subject_id: string }[],
  limit = 30,
): SearchHit[] {
  const words = fold(query).split(' ').filter((w) => w.length > 0)
  if (!words.length || words.join('').length < 2) return []
  const score = (title: string): number => {
    const f = ` ${fold(title)}`
    let sc = 0
    for (const w of words) {
      if (f.includes(` ${w}`)) sc += 2
      else if (f.includes(w)) sc += 1
      else return 0
    }
    // Başlıq sorğunun ilk sözü ilə başlayırsa bir az yuxarı.
    return f.startsWith(` ${words[0]}`) ? sc + 1 : sc
  }
  const hits: SearchHit[] = []
  for (const x of topics) { const sc = score(x.name); if (sc) hits.push({ kind: 'topic', id: x.id, title: x.name, subject: x.subject_id, score: sc }) }
  for (const x of konspekts) { const sc = score(x.title); if (sc) hits.push({ kind: 'konspekt', id: x.id, title: x.title, subject: x.subject_id, score: sc }) }
  return hits.sort((a, b) => b.score - a.score || a.title.length - b.title.length).slice(0, limit)
}
