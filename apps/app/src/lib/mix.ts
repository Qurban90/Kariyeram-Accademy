/**
 * Qarışıq test (müdirin tələbi, 2026-12-22): tələbə bir neçə fəndən mövzu seçir və onlardan bir test alır.
 * Saf məntiq: seçim, fənn qrupları, düymənin vəziyyəti, sorğu gövdəsi, "yenidən" və son seçimin cihazda saxlanması.
 * Çoxfənli testdə ekranlara `subject` parametri boş ötürülür; fənlər nəticənin özündən tapılır (`sessionSubjects`).
 */
import { t } from '../i18n/az'
import type { Mode } from './api'
import { reviewSize, type TopicProgress } from './learning'
import { secureStorage } from './storage'

export const MIX_SIZES = [10, 20, 30, 50] as const
export type MixSize = (typeof MIX_SIZES)[number]
/** Serverin bir sorğuda qəbul etdiyi mövzu sayı (`session/start`, `topicIds`). */
export const MIX_MAX = 50
const DEFAULT_SIZE: MixSize = 20
/** Mövzu sayı bundan çox deyilsə bütün fənlər açıq başlayır; çoxdursa siyahı fənn-fənn açılır. */
const SHORT_LIST = 12

export interface MixRow {
  id: string
  name: string
  open: boolean
  /** Dərc olunmuş sual sayı; irəliləyiş alınmayıbsa null (bilinmir). */
  total: number | null
  seen: number
  correct: number
}
export interface MixGroup { id: string; name: string; rows: MixRow[] }
export interface MixPick { topics: string[]; size: MixSize }
interface TopicRef { id: string; subject_id: string }

/* ───────────────────────── Siyahı və seçim ───────────────────────── */

/** Fənn qrupları. `access`: fənnə giriş var (yoxdursa pulsuz və serverin `progress`-də açıq dediyi mövzular açıqdır). Sualı olmayan mövzu göstərilmir. */
export function mixGroups(
  subjects: readonly { id: string; name: string; sort: number }[],
  topics: readonly { id: string; subject_id: string; name: string; sort: number; free: boolean }[],
  progress: readonly TopicProgress[] | undefined,
  access: (subject: string) => boolean,
): MixGroup[] {
  const stat = progress ? new Map(progress.map((r) => [r.topic_id, r])) : null
  return [...subjects].sort((a, b) => a.sort - b.sort).map((s) => {
    const can = access(s.id)
    const rows = topics.filter((x) => x.subject_id === s.id).sort((a, b) => a.sort - b.sort).map((x): MixRow => {
      const p = stat?.get(x.id)
      return { id: x.id, name: x.name, open: can || x.free || p?.open === true, total: stat ? p?.total ?? 0 : null, seen: p?.seen ?? 0, correct: p?.correct ?? 0 }
    }).filter((r) => r.total !== 0)
    return { id: s.id, name: s.name, rows }
  }).filter((g) => g.rows.length > 0)
}

/** Göndəriləcək mövzular: yalnız siyahıda olan və açıq olanlar (yadda qalmış köhnə seçim süzülür), ekrandakı sıra ilə. */
export function chosenIn(groups: readonly MixGroup[], selected: ReadonlySet<string>): string[] {
  return groups.flatMap((g) => g.rows).filter((r) => r.open && selected.has(r.id)).map((r) => r.id)
}

export function toggleOne(selected: ReadonlySet<string>, id: string): Set<string> {
  const n = new Set(selected)
  if (!n.delete(id)) n.add(id)
  return n
}

const openIds = (g: MixGroup) => g.rows.filter((r) => r.open).map((r) => r.id)

export function allChosen(selected: ReadonlySet<string>, g: MixGroup): boolean {
  const ids = openIds(g)
  return ids.length > 0 && ids.every((id) => selected.has(id))
}

/** "Hamısını seç": fənnin açıq mövzularını seçir; hamısı artıq seçilibsə bu fənnin seçimini boşaldır. */
export function toggleAll(selected: ReadonlySet<string>, g: MixGroup): Set<string> {
  const n = new Set(selected)
  const off = allChosen(selected, g)
  for (const id of openIds(g)) { if (off) n.delete(id); else n.add(id) }
  return n
}

/** Ekran açılanda hansı fənlər açıqdır: qısa siyahıda hamısı, uzun siyahıda seçim olanlar, seçim yoxdursa birincisi. */
export function initialOpen(groups: readonly MixGroup[], chosen: readonly string[]): Set<string> {
  if (groups.reduce((a, g) => a + g.rows.length, 0) <= SHORT_LIST) return new Set(groups.map((g) => g.id))
  const on = new Set(chosen)
  const withPick = groups.filter((g) => g.rows.some((r) => on.has(r.id)))
  return new Set((withPick.length ? withPick : groups.slice(0, 1)).map((g) => g.id))
}

export type MixButton =
  | { kind: 'none' }
  | { kind: 'over'; extra: number }
  /** `questions`: bankda az sual varsa seçilən ölçüdən kiçikdir. `grow`: hər mövzuya sual düşməsi üçün lazım olan ölçü. */
  | { kind: 'ready'; topics: number; questions: number; grow: MixSize | null }

export function mixButton(groups: readonly MixGroup[], chosen: readonly string[], size: MixSize): MixButton {
  if (!chosen.length) return { kind: 'none' }
  if (chosen.length > MIX_MAX) return { kind: 'over', extra: chosen.length - MIX_MAX }
  const on = new Set(chosen)
  const totals = groups.flatMap((g) => g.rows).filter((r) => on.has(r.id)).map((r) => r.total)
  const have = totals.reduce<number>((a, n) => a + (n ?? Infinity), 0)
  const grow = chosen.length > size ? MIX_SIZES.find((n) => n >= chosen.length) ?? null : null
  return { kind: 'ready', topics: chosen.length, questions: Math.min(size, have), grow }
}

/** Fənn otağı: rejimə görə göndəriləcək mövzular. `undefined` = bütün fənn, `null` = əvvəl mövzu seçilməlidir. */
export function roomTopicIds(mode: Mode, picked: ReadonlySet<string>, open: readonly string[], access: boolean): string[] | undefined | null {
  if (mode === 'topic' || mode === 'mixed') {
    const ids = open.filter((id) => picked.has(id))
    if (ids.length) return ids
    if (mode === 'topic') return null
  }
  // Abunəsiz: yalnız pulsuz mövzular (server də yoxlayır).
  return access ? undefined : [...open]
}

/* ───────────────────────── Sorğu və marşrut ───────────────────────── */

export interface StartBody { subject?: string; mode: Mode; topicIds?: string[]; size?: number }

/**
 * `session/start` gövdəsi. Bir neçə fəndə `subject` göndərilmir (server fənləri mövzulardan tapır); tək fəndə köhnə
 * forma işlənir ki, hələ yenilənməmiş server də qəbul etsin.
 */
export function mixBody(topicIds: string[], size: MixSize, subjects: readonly string[]): StartBody {
  return subjects.length === 1 ? { subject: subjects[0]!, mode: 'mixed', topicIds, size } : { mode: 'mixed', topicIds, size }
}

/** Test ekranının parametrləri. Çoxfənli testdə `subject` boşdur. Tək mövzuda `topic` verilir: adı və konspekti göstərilir. */
export function testParams(b: StartBody, r: { session_id: string; subjects?: string[] }, from: string) {
  return {
    session: r.session_id,
    subject: b.subject ?? (r.subjects?.length === 1 ? r.subjects[0]! : ''),
    from,
    topic: b.topicIds?.length === 1 ? b.topicIds[0]! : '',
  }
}

/* ───────────────────────── Sessiyanın fənləri ───────────────────────── */

type ByTopic = Record<string, { subject?: string | null }>

/**
 * Bitmiş testin fənləri: nəticədəki mövzuların fənni (yeni server `by_topic[].subject` verir, köhnədə mövzu siyahısından).
 * Heç biri tapılmasa ünvandakı fənn. Beləliklə gündəlikdən və ya "davam et"dən açılan nəticə də düzgün tanınır.
 */
export function sessionSubjects(param: string | undefined, byTopic: ByTopic, topics: readonly TopicRef[]): string[] {
  const of = new Map(topics.map((x) => [x.id, x.subject_id]))
  const out = new Set<string>()
  for (const [id, x] of Object.entries(byTopic)) { const s = x.subject || of.get(id); if (s) out.add(s) }
  return out.size ? [...out] : param ? [param] : []
}

/** Yarımçıq testin fənləri. `subject_ids` boşdursa (tək fənn və ya köhnə server) `subject_id`. */
export function activeSubjects(a: { subject_id: string; subject_ids?: string[] | null }): string[] {
  return a.subject_ids?.length ? a.subject_ids : [a.subject_id]
}

export function subjectsLabel(names: readonly string[]): string {
  return names.length <= 2 ? names.join(', ') : t.mix.subjects(names.length)
}

/** Səhvin mövzusu: server yalnız ad göndərir. Eyni ad iki fəndədirsə testin öz mövzuları ilə ayrılır; ayrılmırsa təxmin edilmir. */
export function topicOfReview<T extends TopicRef & { name: string }>(topics: readonly T[], name: string, inTest?: readonly string[]): T | undefined {
  const same = topics.filter((x) => x.name === name)
  const hit = inTest ? same.filter((x) => inTest.includes(x.id)) : []
  const list = hit.length ? hit : same
  return new Set(list.map((x) => x.subject_id)).size <= 1 ? list[0] : undefined
}

/* ───────────────────────── "Eyni mövzulardan yenidən" ───────────────────────── */

/** Bu açılışda başlanan testlərin seçimi (sessiya → mövzular): sual düşməyən mövzu nəticədə görünmür, seçim isə itməməlidir. */
const picks = new Map<string, { topicIds: string[]; size: number }>()
export const rememberPick = (session: string, p: { topicIds: string[]; size: number }): void => { picks.set(session, p) }
export const pickOf = (session: string) => picks.get(session)

/** Eyni seçimlə yeni test. Seçim yadda deyilsə (tətbiq bağlanıb, gündəlikdən açılıb) nəticədəki mövzular götürülür. */
export function againBody(pick: { topicIds: string[]; size: number } | undefined, byTopic: ByTopic, total: number, topics: readonly TopicRef[]): StartBody | null {
  const topicIds = (pick?.topicIds ?? Object.keys(byTopic)).slice(0, MIX_MAX)
  if (!topicIds.length) return null
  const size = MIX_SIZES.find((n) => n === pick?.size) ?? reviewSize(total)
  return mixBody(topicIds, size, sessionSubjects(undefined, byTopic, topics))
}

/* ───────────────────────── Son seçim (yalnız cihazda) ───────────────────────── */

export const MIX_KEY = 'karyeram.mix'

export function parseMix(raw: string | null | undefined): MixPick {
  let json: unknown = null
  try { json = raw ? JSON.parse(raw) : null } catch { /* zədəli yazı: boş seçim */ }
  const v = (json ?? {}) as { topics?: unknown; size?: unknown }
  const list: unknown[] = Array.isArray(v.topics) ? v.topics : []
  return {
    topics: [...new Set(list.filter((x): x is string => typeof x === 'string' && x.length > 0))],
    size: MIX_SIZES.find((n) => n === v.size) ?? DEFAULT_SIZE,
  }
}

export async function readMix(): Promise<MixPick> {
  try { return parseMix(await secureStorage.getItem(MIX_KEY)) } catch { return parseMix(null) }
}

export async function saveMix(p: MixPick): Promise<void> {
  try { await secureStorage.setItem(MIX_KEY, JSON.stringify(p)) } catch { /* yaddaş bloklanıb: növbəti dəfə boş seçimlə açılır */ }
}
