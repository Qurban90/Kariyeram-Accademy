/**
 * Sınaq rejiminin lokal jurnalı (palet və bitirmə təsdiqi üçün): hansı mövqedə cavab verilib, hansı boş qalıb, hansı işarələnib.
 * Server sualları ardıcıl verir və cavabları özü saxlayır; bu jurnal yalnız göstərmək üçündür, tətbiq bağlananda itir.
 */
export type CellState = 'answered' | 'blank' | 'marked' | 'current' | 'ahead' | 'passed'

export interface ExamLog { answers: Map<number, 'answered' | 'blank'>; marks: Set<number> }

const logs = new Map<string, ExamLog>()

export function examLog(session: string): ExamLog {
  let l = logs.get(session)
  if (!l) { l = { answers: new Map(), marks: new Set() }; logs.set(session, l) }
  return l
}

export function recordAnswer(session: string, position: number, chosen: number | null): void {
  examLog(session).answers.set(position, chosen === null ? 'blank' : 'answered')
}

export function toggleMark(session: string, position: number): boolean {
  const m = examLog(session).marks
  if (m.has(position)) { m.delete(position); return false }
  m.add(position); return true
}

/** Paletin xanaları: işarə cavabdan üstündür; jurnalda olmayan keçmiş mövqe (tətbiq yenidən açılıb) "passed"-dir. */
export function cells(log: ExamLog, total: number, current: number): CellState[] {
  const out: CellState[] = []
  for (let p = 1; p <= total; p++) {
    if (p === current) out.push('current')
    else if (log.marks.has(p) && p < current) out.push('marked')
    else if (p > current) out.push('ahead')
    else out.push(log.answers.get(p) ?? 'passed')
  }
  return out
}

/** Bitirmə təsdiqi üçün saylar: cavablı + boş = cəm; işarəlilər cavablıların və boşların içindədir. */
export function tally(log: ExamLog, total: number, current: number, currentChosen: boolean) {
  let answered = 0
  for (let p = 1; p < current; p++) if (log.answers.get(p) !== 'blank') answered++
  if (currentChosen) answered++
  const blankList: number[] = []
  for (let p = 1; p <= total; p++) {
    const done = p < current ? log.answers.get(p) !== 'blank' : p === current && currentChosen
    if (!done) blankList.push(p)
  }
  const marked = [...log.marks].filter((p) => p <= current).sort((a, b) => a - b)
  return { answered, blank: total - answered, marked, blankList }
}
