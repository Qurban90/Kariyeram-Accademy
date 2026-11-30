/**
 * Öyrənmə dövrəsinin saf məntiqi: serverdən gələn mövzu sayları fənn üzrə toplanır və tələbəyə göstəriləcək
 * tək "növbəti addım" seçilir. Rəqəmlərin hamısı bazadan gəlir (`progress` marşrutu): burada heç nə uydurulmur.
 */
export interface TopicProgress {
  topic_id: string
  subject_id: string
  /** Mövzu bu tələbəyə açıqdır (pulsuz mövzu, pulsuz mərhələ və ya aktiv abunə). */
  open: boolean
  /** Dərc olunmuş sual sayı. */
  total: number
  /** Tələbənin ən azı bir dəfə cavabladığı suallar. */
  seen: number
  /** Son cavabı düz olan suallar. */
  correct: number
  /** Təkrar vaxtı çatmış suallar (FSRS). */
  due: number
}

export interface SubjectProgress {
  subjectId: string
  topics: number
  openTopics: number
  total: number
  openTotal: number
  seen: number
  correct: number
  due: number
  /** Son cavabı düz olan sualların fənn bankındakı payı (0–100). */
  percent: number
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.min(100, Math.round((100 * part) / whole)) : 0)

export function bySubject(rows: TopicProgress[]): Map<string, SubjectProgress> {
  const out = new Map<string, SubjectProgress>()
  for (const r of rows) {
    const s = out.get(r.subject_id) ?? { subjectId: r.subject_id, topics: 0, openTopics: 0, total: 0, openTotal: 0, seen: 0, correct: 0, due: 0, percent: 0 }
    s.topics += 1
    s.total += r.total
    if (r.open) { s.openTopics += 1; s.openTotal += r.total }
    s.seen += r.seen; s.correct += r.correct; s.due += r.due
    out.set(r.subject_id, s)
  }
  for (const s of out.values()) s.percent = pct(s.correct, s.total)
  return out
}

/** Ümumi hazırlıq: bütün bankda son cavabı düz olan sualların payı. */
export function readiness(rows: TopicProgress[]): number {
  let total = 0, correct = 0
  for (const r of rows) { total += r.total; correct += r.correct }
  return pct(correct, total)
}

export type NextStep =
  | { kind: 'resume'; sessionId: string; subjectId: string; done: number; total: number }
  | { kind: 'review'; subjectId: string; due: number }
  | { kind: 'diagnostic'; subjectId: string }
  | { kind: 'practice'; subjectId: string }
  | { kind: 'empty' }

/**
 * Ekranda yalnız bir əsas əməl olur. Sıra: yarımçıq test → təkrar vaxtı çatmış suallar →
 * yeni tələbə üçün 10 suallıq yoxlama → ən az mənimsənilmiş açıq fəndə məşq.
 */
export function nextStep(input: {
  active: { id: string; subject_id: string; cursor: number; total: number } | null | undefined
  progress: TopicProgress[]
  subjects: { id: string; sort: number }[]
}): NextStep {
  const { active, progress, subjects } = input
  if (active) return { kind: 'resume', sessionId: active.id, subjectId: active.subject_id, done: active.cursor, total: active.total }

  const order = new Map(subjects.map((s, i) => [s.id, s.sort * 1000 + i]))
  const rank = (id: string) => order.get(id) ?? Number.MAX_SAFE_INTEGER
  const list = [...bySubject(progress).values()].filter((s) => s.openTotal > 0).sort((a, b) => rank(a.subjectId) - rank(b.subjectId))
  if (!list.length) return { kind: 'empty' }

  const due = [...list].sort((a, b) => b.due - a.due)[0]!
  if (due.due > 0) return { kind: 'review', subjectId: due.subjectId, due: due.due }

  if (list.every((s) => s.seen === 0)) return { kind: 'diagnostic', subjectId: list[0]!.subjectId }

  const weakest = [...list].sort((a, b) => a.percent - b.percent)[0]!
  return { kind: 'practice', subjectId: weakest.subjectId }
}

/** Serverin qəbul etdiyi sessiya ölçüləri (10, 20, 30, 50): təkrar növbəsini tutan ən kiçiyi. */
export function reviewSize(due: number): 10 | 20 | 30 | 50 {
  return due <= 10 ? 10 : due <= 20 ? 20 : due <= 30 ? 30 : 50
}
