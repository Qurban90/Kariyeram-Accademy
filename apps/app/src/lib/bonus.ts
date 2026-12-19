/**
 * Dəyişkən mükafat (Instagram analizi 2, §2): nəticə ekranında hər dəfə yox, təxminən iki testdən birində
 * "Bonus: yadda saxla" kartı çıxır. Məzmun uydurulmur: testdə düz cavablanan sualın öz izahıdır (və varsa qanun maddəsi).
 * Seçim sessiya id-sinə bağlıdır ki, ekran yenidən açılanda kart dəyişməsin.
 */
import type { ReviewItem } from './api'

export interface Bonus { topic: string; text: string; lawRef: string | null; position: number }

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

export function clip(s: string, max = 260): string {
  const x = s.replace(/\s+/gu, ' ').trim()
  if (x.length <= max) return x
  const cut = x.slice(0, max)
  const dot = cut.lastIndexOf('. ')
  return dot > max * 0.5 ? cut.slice(0, dot + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`
}

export function pickBonus(items: readonly ReviewItem[], session: string): Bonus | null {
  const h = hash(session)
  if (h % 2 === 1) return null
  const pool = items.filter((x) => x.correct && (x.explanation ?? '').trim().length >= 40)
  if (!pool.length) return null
  const it = pool[(h >>> 1) % pool.length]!
  return { topic: it.topic, text: clip(it.explanation), lawRef: it.law_ref, position: it.position }
}
