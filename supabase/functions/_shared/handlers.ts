/**
 * Test və sessiya məntiqi (Deno-dan asılı deyil, vitest ilə test olunur).
 * Edge Function JWT-ni yoxlayır, sonra bu funksiyalar service_role ilə SQL RPC-ləri çağırır.
 */
// Yalnız lazım olan modullar (index.ts-in hamısı yox): CSV idxalı, lövhə və s. hər soyuq startda yüklənməsin.
import { assemble, type AssembleRequest, type Candidate } from '../../../packages/core/src/assemble.ts'
import { expectedMs, fromJSON, gradeFromAnswer, review, toJSON, type SrsCardJSON } from '../../../packages/core/src/srs.ts'
import { ApiError, unwrap } from './errors.ts'

export { ApiError }

export interface Db {
  rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T>
}

export interface StartBody {
  device: string
  /** Yoxdursa: çoxfənli qarışıq test (yalnız `mixed`, `topicIds` məcburi); fənləri baza mövzulardan tapır. */
  subject?: string
  mode: 'topic' | 'mixed' | 'mistakes' | 'exam'
  topicIds?: string[]
  size?: number
  timeLimitS?: number
}

interface CandidateRow {
  id: string
  topic_id: string
  level: 1 | 2 | 3
  trap: boolean
  card: SrsCardJSON | null
  last_correct: boolean | null
  last_seen: string | null
  /** Yalnız `mixed_candidates` qaytarır; `candidates_json` bir fənn üçündür. */
  subject_id?: string
}

const SIZES = new Set([10, 20, 30, 50, 100])

/** Kriptoqrafik təsadüfi 31-bit toxum (Math.random proqnozlaşdırıla bilər). Testlər üçün inyeksiya olunur. */
export function randomSeed(): number {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0]! & 0x7fffffff
}

/** Sınaqda bir suala düşən vaxt (saniyə). Klient vaxt göndərmir; köhnə kontraktdakı `timeLimitS` yalnız QISALDA bilər. */
export const EXAM_SECONDS_PER_QUESTION = 72

/**
 * Sınağın vaxt həddi: sual sayı × 72 s. Klientin istədiyi dəyər bundan böyükdürsə kəsilir (xəta verilmir: köhnə klient
 * sınmasın); kiçikdirsə qəbul olunur. Əks halda 10 suallıq sınağa 4 saat yazıb nəticəni lövhəyə və lentə çıxarmaq olardı.
 */
export function examSeconds(questions: number, asked?: number): number {
  const cap = questions * EXAM_SECONDS_PER_QUESTION
  return asked === undefined ? cap : Math.min(asked, cap)
}

export async function startSession(db: Db, student: string, b: StartBody, now = new Date(), seed = randomSeed()) {
  if (b.size !== undefined && !SIZES.has(b.size)) throw new ApiError('bad_size')
  if (b.subject === undefined) {
    if (b.mode !== 'mixed') throw new ApiError('bad_request')
    if (!b.topicIds?.length) throw new ApiError('bad_topicIds')
  }
  // Hər iki RPC jsonb qaytarır (cədvəl yox): PostgREST `max_rows` (1000) böyük fənnin suallarını səssiz kəsməsin.
  let topicIds = b.topicIds
  let rows: CandidateRow[]
  if (b.subject === undefined) {
    // Təkrarlar və UUID-nin böyük hərfli yazılışı eyni mövzudur; baza kiçik hərflə qaytarır.
    topicIds = [...new Set(topicIds!.map((t) => t.toLowerCase()))]
    rows = unwrap(await db.rpc<{ items: CandidateRow[] }>('mixed_candidates', { p_student: student, p_topic_ids: topicIds })).items
  } else {
    const args = { p_student: student, p_subject: b.subject, p_topic_ids: topicIds?.length ? topicIds : null }
    try {
      rows = await db.rpc<CandidateRow[]>('candidates_json', args)
    } catch (e) {
      if (!missingRpc(e)) throw e
      rows = await db.rpc<CandidateRow[]>('candidates', args)
    }
  }
  const pool: Candidate[] = rows.map((r) => ({
    id: r.id, subjectId: r.subject_id ?? b.subject ?? '', topicId: r.topic_id, level: r.level, trap: r.trap,
    card: r.card ? fromJSON(r.card) : undefined,
    lastCorrect: r.last_correct === null ? undefined : r.last_correct,
    lastSeen: r.last_seen ? Date.parse(r.last_seen) : undefined,
  }))
  const topics = topicIds?.length ? topicIds : [...new Set(pool.map((q) => q.topicId))]
  let req: AssembleRequest
  if (b.mode === 'topic') req = { mode: 'topic', topicIds: topics, size: b.size }
  else if (b.mode === 'mistakes') req = { mode: 'mistakes', topicIds, size: b.size ?? 50 }
  else if (b.mode === 'mixed') req = { mode: 'mixed', topicIds: topics, size: b.size ?? 20 }
  else req = { mode: 'exam', size: b.size ?? 50, blueprint: topics.map((t) => ({ topicId: t, share: 1 })), levelMix: { 1: 1, 2: 2, 3: 1 } }
  const ids = assemble(pool, req, now, seed).slice(0, 200)
  if (!ids.length) throw new ApiError(b.mode === 'mistakes' ? 'no_mistakes' : 'no_questions', 404)
  return unwrap(await db.rpc<Record<string, unknown>>('create_session', {
    p_student: student, p_device: b.device, p_mode: b.mode, p_subject: b.subject ?? null,
    p_question_ids: ids, p_seed: seed, p_time_limit_s: b.mode === 'exam' ? examSeconds(ids.length, b.timeLimitS) : null,
  }))
}

export async function nextQuestion(db: Db, student: string, b: { device: string; session: string }) {
  return unwrap(await db.rpc<Record<string, unknown>>('next_question', { p_student: student, p_device: b.device, p_session: b.session }))
}

export interface AnswerBody {
  device: string
  session: string
  question: string
  chosen: number | null
  ms: number
  /** Sual və variantların ümumi uzunluğu (gözlənilən vaxt üçün; klient sualı onsuz da görür). */
  chars: number
}

export async function answer(db: Db, student: string, b: AnswerBody, now = new Date()) {
  // Kartın oxunması (`card_of`) cavabdan asılı deyil və heç nə yazmır: `submit_answer` ilə PARALEL gedir, beləcə məşq
  // cavabı 3 ardıcıl baza gedişi yox, 2 gediş çəkir (cavab ‖ kart, sonra `srs_apply`). Kart bu arada dəyişsə, `srs_apply`-ın
  // köhnə dəyər yoxlaması (CAS) yazını rədd edir və `updateCard` yenidən oxuyur. Oxuma uğursuz olsa cavab yenə qəbul olunur.
  const submitted = db.rpc<Record<string, unknown>>('submit_answer', {
    p_student: student, p_device: b.device, p_session: b.session, p_question: b.question, p_chosen: b.chosen, p_ms: Math.round(b.ms),
  })
  const cardRead = db.rpc<CandidateRow[]>('card_of', { p_student: student, p_question: b.question }).then((rows) => rows ?? [], () => null)
  const r = unwrap(await submitted)
  // İmtahan rejimində server "correct" qaytarmır; FSRS-i bitirəndə icmaldan yeniləyirik.
  if (typeof r.correct === 'boolean') await updateCard(db, student, b.question, r.correct, b.ms, b.chars, now, await cardRead)
  return r
}

async function updateCard(db: Db, student: string, question: string, correct: boolean, ms: number, chars: number, now: Date,
  preread: CandidateRow[] | null = null) {
  // Atomik yeniləmə: kart oxunur, TS-də hesablanır və köhnə dəyərlə (CAS) yazılır.
  // Bu arada başqa yazı olubsa srs_apply false qaytarır → yenidən oxuyub təkrarlayırıq (itkinin qarşısı).
  // `preread`: çağıranın artıq oxuduğu kart (yalnız birinci cəhddə işlənir).
  for (let attempt = 0; attempt < 3; attempt++) {
    const rows = attempt === 0 && preread ? preread : await db.rpc<CandidateRow[]>('card_of', { p_student: student, p_question: question })
    const prevJson = rows[0]?.card ?? null
    const prev = prevJson ? fromJSON(prevJson) : undefined
    const grade = gradeFromAnswer({ correct, ms, expectedMs: expectedMs(chars, 0) }, prev)
    const applied = await db.rpc<boolean>('srs_apply', {
      p_student: student, p_question: question, p_card: toJSON(review(prev, grade, now)), p_last_correct: correct, p_prev: prevJson,
    })
    if (applied) return
  }
  // Nadir hal: 3 dəfə ardıcıl toqquşma. Kart növbəti cavabda yenilənəcək; cavabın özü artıq qəbul olunub.
}

export async function finish(db: Db, student: string, b: { session: string }, now = new Date()) {
  const res = unwrap(await db.rpc<Record<string, unknown>>('finish_session', { p_student: student, p_session: b.session }))
  // Təkrar çağırış (already) kartları yenidən yeniləməməlidir: FSRS bir cavabı iki dəfə saymasın.
  if (res.mode === 'exam' && !res.already) {
    const rev = await db.rpc<{ items: ReviewItem[] }>('session_review', { p_student: student, p_session: b.session })
    await updateCards(db, student, rev.items ?? [], now)
  }
  return res
}

interface ReviewItem { question_id: string; correct: boolean; stem: string }
const EXAM_MS = 30_000

/** Köhnə server (migrasiya hələ tətbiq olunmayıb): PostgREST funksiyanı tapmır (PGRST202 / 404). */
const missingRpc = (e: unknown) => e instanceof Error && /PGRST202|: 404 /.test(e.message)

/**
 * Sınaq kartlarının toplu yenilənməsi (D-205): sual sayından asılı olmayaraq 2 sorğu (`cards_of` + `srs_apply_batch`),
 * əvvəl hər sual üçün 2 ardıcıl sorğu idi. FSRS hesabı burada qalır; CAS yoxlaması bazada hər sətir üçün saxlanır.
 * Toqquşan (nadir) suallar tək-tək `updateCard` ilə (oxu + 3 cəhd) yenidən yazılır.
 */
async function updateCards(db: Db, student: string, items: ReviewItem[], now: Date) {
  if (!items.length) return
  const ids = items.map((it) => it.question_id)
  // Təkrarlanan ID (gözlənilmir) eyni tranzaksiyada öz-özü ilə toqquşardı: köhnə ardıcıl yol.
  if (new Set(ids).size !== ids.length) {
    for (const it of items) await updateCard(db, student, it.question_id, it.correct, EXAM_MS, it.stem.length, now)
    return
  }
  let rows: { question_id: string; card: SrsCardJSON | null }[]
  try {
    rows = (await db.rpc<{ question_id: string; card: SrsCardJSON | null }[]>('cards_of', { p_student: student, p_questions: ids })) ?? []
  } catch (e) {
    if (!missingRpc(e)) throw e
    for (const it of items) await updateCard(db, student, it.question_id, it.correct, EXAM_MS, it.stem.length, now)
    return
  }
  const prevOf = new Map(rows.map((r) => [r.question_id, r.card]))
  const payload = items.map((it) => {
    const prevJson = prevOf.get(it.question_id) ?? null
    const prev = prevJson ? fromJSON(prevJson) : undefined
    const grade = gradeFromAnswer({ correct: it.correct, ms: EXAM_MS, expectedMs: expectedMs(it.stem.length, 0) }, prev)
    return { question: it.question_id, card: toJSON(review(prev, grade, now)), last_correct: it.correct, prev: prevJson }
  })
  const failed = (await db.rpc<string[] | null>('srs_apply_batch', { p_student: student, p_items: payload })) ?? []
  for (const q of failed) {
    const it = items.find((x) => x.question_id === q)
    if (it) await updateCard(db, student, it.question_id, it.correct, EXAM_MS, it.stem.length, now)
  }
}

export const reviewSession = async (db: Db, student: string, b: { session: string }) =>
  unwrap(await db.rpc<Record<string, unknown>>('session_review', { p_student: student, p_session: b.session }))
export const claimDevice = async (db: Db, student: string, b: { device: string }) =>
  db.rpc<Record<string, unknown>>('claim_device', { p_student: student, p_device: b.device })
export const redeemCode = async (db: Db, student: string, b: { code: string }) =>
  unwrap(await db.rpc<Record<string, unknown>>('redeem_code', { p_student: student, p_code: b.code }))

