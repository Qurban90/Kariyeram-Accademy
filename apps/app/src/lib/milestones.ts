/**
 * Nailiyyət mətnləri (Bülleten, profil, bildiriş) — saf funksiyalar.
 * `payload` sahələri həmişə iş vaxtında yoxlanır: yoxdursa və ya tipi səhvdirsə ehtiyat mətn işlənir.
 */
import { t } from '../i18n/az'
import type { Milestone, MilestoneKind } from './social'

const str = (p: Record<string, unknown>, k: string): string | null => {
  const v = p[k]
  return typeof v === 'string' && v.length > 0 ? v : null
}

const num = (p: Record<string, unknown>, k: string): number | null => {
  const v = p[k]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

const exhaustive = (x: never): never => x

/** Faiz dəyərini bir onluğa yuvarlaqlaşdırır (% işarəsiz): 85.96 → "86", 86.54 → "86,5". */
export function fmtPct(x: number): string {
  if (!Number.isFinite(x)) return '0'
  const tenths = Math.round(x * 10)
  if (tenths === 0) return '0'
  const neg = tenths < 0
  const abs = Math.abs(tenths)
  const whole = Math.floor(abs / 10)
  const frac = abs % 10
  const out = frac === 0 ? String(whole) : `${whole},${frac}`
  return neg ? `-${out}` : out
}

/** Bülleten və bildiriş cümləsi (`me`: 2-ci şəxs "etdin", əks halda 3-cü şəxs "etdi"). */
export function msSentence(kind: MilestoneKind, level: number, payload: Record<string, unknown>, me: boolean): string {
  switch (kind) {
    case 'solved':
      return t.ms.solved(level, me)
    case 'streak':
      return t.ms.streak(level, me)
    case 'exam': {
      const subject = str(payload, 'subject_name')
      const pct = num(payload, 'percent')
      return subject !== null && pct !== null
        ? t.ms.exam(subject, fmtPct(pct), me)
        : t.ms.examFallback(fmtPct(pct ?? level), me)
    }
    case 'topic_done': {
      const topic = str(payload, 'topic_name')
      return topic !== null ? t.ms.topic(topic, me) : t.ms.topicFallback(me)
    }
    default:
      return exhaustive(kind)
  }
}

/** Bülleten kartı alt sətri (sınaq və mövzu üçün əlavə kontekst; məlumat yoxdursa null). */
export function msSub(kind: MilestoneKind, payload: Record<string, unknown>): string | null {
  switch (kind) {
    case 'exam': {
      const total = num(payload, 'total')
      return total !== null ? t.ms.examSub(total) : null
    }
    case 'topic_done': {
      const subject = str(payload, 'subject_name')
      const total = num(payload, 'total')
      return subject !== null && total !== null ? t.ms.topicSub(subject, total) : null
    }
    case 'solved':
    case 'streak':
      return null
    default:
      return exhaustive(kind)
  }
}

/** Profil nailiyyət siyahısının başlığı. */
export function msTitle(m: Milestone): string {
  switch (m.kind) {
    case 'solved':
      return t.ms.titleSolved(m.level)
    case 'streak':
      return t.ms.titleStreak(m.level)
    case 'exam': {
      const subject = str(m.payload, 'subject_name')
      const pct = num(m.payload, 'percent')
      return subject !== null && pct !== null ? t.ms.titleExam(subject, fmtPct(pct)) : t.ms.shortExam(m.level)
    }
    case 'topic_done': {
      const topic = str(m.payload, 'topic_name')
      return topic !== null ? t.ms.titleTopic(topic) : t.ms.shortTopic
    }
    default:
      return exhaustive(m.kind)
  }
}

/** Qısa ad (şərh başlığı, bildiriş və ehtiyat mətn üçün). */
export function msShort(kind: MilestoneKind, level: number): string {
  switch (kind) {
    case 'solved':
      return t.ms.shortSolved(level)
    case 'streak':
      return t.ms.shortStreak(level)
    case 'exam':
      return t.ms.shortExam(level)
    case 'topic_done':
      return t.ms.shortTopic
    default:
      return exhaustive(kind)
  }
}
