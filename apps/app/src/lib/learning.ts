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

export type HomeAction =
  | { kind: 'resume'; sessionId: string; multi: boolean }
  | { kind: 'topic'; node: PathNode }
  | { kind: 'practice' }

/**
 * Əsas ekrandakı "Davam et" (ADR 0019) yalnız ekranda görünən fənnə aiddir: həmin fənnin yarımçıq testi (qarışıq testdə
 * fənlərdən biridirsə), yoxdursa yolda "buradasan" mövzusu, hamısı mənimsənibsə fənn üzrə məşq. Açıq mövzu yoxdursa `null`.
 */
export function homeAction(i: { active: { id: string; subjects: readonly string[] } | null; subject: string; nodes: readonly PathNode[] }): HomeAction | null {
  if (i.active?.subjects.includes(i.subject)) return { kind: 'resume', sessionId: i.active.id, multi: i.active.subjects.length > 1 }
  const node = i.nodes.find((n) => n.current)
  if (node) return { kind: 'topic', node }
  return i.nodes.some((n) => n.open) ? { kind: 'practice' } : null
}

/** Serverin qəbul etdiyi sessiya ölçüləri (10, 20, 30, 50): təkrar növbəsini tutan ən kiçiyi. */
export function reviewSize(due: number): 10 | 20 | 30 | 50 {
  return due <= 10 ? 10 : due <= 20 ? 20 : due <= 30 ? 30 : 50
}

/** Mövzunun vəziyyəti (bilik xəritəsi və yol): 0 başlanmayıb, 1 başlanıb, 2 yarıdan çox, 3 mənimsənib (≥80% düz). */
export type TopicLevel = 0 | 1 | 2 | 3

export function topicLevel(r: Pick<TopicProgress, 'total' | 'seen' | 'correct'> | undefined): TopicLevel {
  if (!r || r.total <= 0 || r.seen === 0) return 0
  const p = r.correct / r.total
  return p >= 0.8 ? 3 : p >= 0.5 ? 2 : 1
}

export interface PathNode {
  id: string
  name: string
  level: TopicLevel
  open: boolean
  total: number
  correct: number
  /** Tələbənin "buradasan" nöqtəsi: sırada mənimsənməmiş ilk açıq mövzu. */
  current: boolean
  /** Solma (0..1): işlənmiş sualların neçə hissəsinin FSRS təkrar vaxtı çatıb. Bilik xəritəsində xana bu qədər solur. */
  fade: number
}

/**
 * Solan bilik xəritəsi (Instagram analizi 2, §2: Tamagotchi əvəzi). Maskot yoxdur: mövzunun xanası təkrar edilmədikcə solur.
 * Rəqəm uydurulmur: FSRS-in "təkrar vaxtı çatıb" sayı (`due`) işlənmiş suallara (`seen`) bölünür.
 */
export function fadeOf(r: Pick<TopicProgress, 'seen' | 'due'> | undefined): number {
  if (!r || r.seen <= 0 || r.due <= 0) return 0
  return Math.min(1, r.due / r.seen)
}

/** Xana "solur" sayılır (kəsik xətli çərçivə və siyahıdakı say): işlənmiş sualların ən azı dörddə biri təkrar gözləyir. */
export const FADING = 0.25

/** Fənnin mövzu yolu: mövzular sıra ilə, hər birinin vəziyyəti və tək "buradasan" nöqtəsi. Sualı olmayan mövzu yolda yoxdur. */
export function pathOf(topics: { id: string; name: string; sort: number }[], rows: TopicProgress[]): PathNode[] {
  const by = new Map(rows.map((r) => [r.topic_id, r]))
  const nodes = [...topics]
    .sort((a, b) => a.sort - b.sort)
    .filter((tp) => (by.get(tp.id)?.total ?? 0) > 0)
    .map((tp) => {
      const r = by.get(tp.id)!
      return { id: tp.id, name: tp.name, level: topicLevel(r), open: r.open, total: r.total, correct: r.correct, current: false, fade: fadeOf(r) }
    })
  const cur = nodes.find((n) => n.open && n.level < 3)
  if (cur) cur.current = true
  return nodes
}
