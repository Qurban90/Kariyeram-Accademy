/** Gündəlikdəki test nəticələrindən zəif mövzular (səhv və boş cavabların payı ən yüksək olanlar). */
import { weakTopics, type Tally } from '@karyeram/core/src/scoring.ts'

interface Entry { kind: string; payload: Record<string, unknown> }
type TopicPayload = Record<string, { name: string; total: number; correct: number; wrong: number; blank: number }>
export interface WeakTopic { topicId: string; name: string; missRate: number; total: number }

export function weakFromDiary(entries: Entry[], limit = 5): WeakTopic[] {
  const agg: Record<string, Tally & { name: string }> = {}
  for (const e of entries) {
    if (e.kind !== 'test') continue
    const by = (e.payload.by_topic ?? {}) as TopicPayload
    for (const [id, x] of Object.entries(by)) {
      const a = (agg[id] ??= { name: x.name, total: 0, correct: 0, wrong: 0, blank: 0, percent: 0 })
      a.total += x.total; a.correct += x.correct; a.wrong += x.wrong; a.blank += x.blank
    }
  }
  return weakTopics(agg, 5).slice(0, limit).map((w) => ({ topicId: w.topicId, name: agg[w.topicId]!.name, missRate: w.missRate, total: w.total }))
}
