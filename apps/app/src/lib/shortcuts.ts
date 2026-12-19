/**
 * Tab bardakı uzun basma qısayolları (Instagram analizi 2, §1): "Sınaq" tabında "Sürətli 10 sual" və "Son səhvlərim",
 * "Təkrar" tabında "Bugünkü təkrar". Saf funksiya: yalnız mümkün olan qısayollar qaytarılır (sual və ya səhv yoxdursa yox).
 */
import type { Mode } from './api'
import { bySubject, reviewSize, type TopicProgress } from './learning'

export type ShortcutKind = 'quick' | 'mistakes' | 'today'
export interface Shortcut { kind: ShortcutKind; subject: string; mode: Mode; size?: number; count: number }

export function shortcutsFor(tab: string, rows: TopicProgress[], order: string[]): Shortcut[] {
  const rank = (id: string) => { const i = order.indexOf(id); return i < 0 ? order.length : i }
  const subs = [...bySubject(rows.filter((r) => r.open)).values()].sort((a, b) => rank(a.subjectId) - rank(b.subjectId))
  const quick = subs.find((s) => s.openTotal > 0)
  const wrong = [...subs].filter((s) => s.seen - s.correct > 0).sort((a, b) => (b.seen - b.correct) - (a.seen - a.correct))[0]
  const due = [...subs].filter((s) => s.due > 0).sort((a, b) => b.due - a.due)[0]
  const out: Shortcut[] = []
  if (tab === 'exam') {
    if (quick) out.push({ kind: 'quick', subject: quick.subjectId, mode: 'mixed', size: 10, count: Math.min(10, quick.openTotal) })
    if (wrong) out.push({ kind: 'mistakes', subject: wrong.subjectId, mode: 'mistakes', size: 20, count: wrong.seen - wrong.correct })
  } else if (tab === 'review') {
    if (due) out.push({ kind: 'today', subject: due.subjectId, mode: 'mixed', size: reviewSize(due.due), count: due.due })
    if (wrong) out.push({ kind: 'mistakes', subject: wrong.subjectId, mode: 'mistakes', size: 20, count: wrong.seen - wrong.correct })
  }
  return out
}
