import { describe, expect, it } from 'vitest'
import { answer, ApiError, finish, randomSeed, startSession, type Db } from './handlers.ts'

function fakeDb(responses: Record<string, unknown>) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const db: Db = {
    async rpc(fn, args) {
      calls.push({ fn, args })
      const r = responses[fn]
      return (typeof r === 'function' ? (r as (a: unknown) => unknown)(args) : r) as never
    },
  }
  return { db, calls }
}

const rows = Array.from({ length: 40 }, (_, i) => ({ id: `q${i}`, topic_id: i < 20 ? 't1' : 't2', level: 2, trap: false, card: null, last_correct: null, last_seen: null }))

describe('api handlers', () => {
  it('session/start: namizədlərdən test yığır və serverə yalnız ID-lər göndərir', async () => {
    const { db, calls } = fakeDb({ candidates_json: rows, create_session: { session_id: 's1', total: 20 } })
    const r = await startSession(db, 'u1', { device: 'dev-12345678', subject: 'inf', mode: 'mixed', size: 20 }, new Date('2026-11-03'), 7)
    expect(r.session_id).toBe('s1')
    const cs = calls.find((c) => c.fn === 'create_session')!
    const ids = cs.args.p_question_ids as string[]
    expect(ids).toHaveLength(20)
    expect(new Set(ids).size).toBe(20)
    expect(cs.args.p_time_limit_s).toBeNull()
  })
  it('session/start: icazəsiz ölçü rədd edilir, imtahana vaxt limiti qoyulur', async () => {
    const { db } = fakeDb({ candidates_json: rows, create_session: { session_id: 's2', total: 10 } })
    await expect(startSession(db, 'u1', { device: 'd', subject: 'inf', mode: 'topic', size: 13 })).rejects.toBeInstanceOf(ApiError)
    const { db: db2, calls } = fakeDb({ candidates_json: rows, create_session: { session_id: 's3', total: 10 } })
    await startSession(db2, 'u1', { device: 'd', subject: 'inf', mode: 'exam', size: 10 }, new Date(), 1)
    expect(calls.find((c) => c.fn === 'create_session')!.args.p_time_limit_s).toBe(720)
  })
  it('session/start: səhv yoxdursa no_mistakes', async () => {
    const { db } = fakeDb({ candidates_json: rows })
    await expect(startSession(db, 'u1', { device: 'd', subject: 'inf', mode: 'mistakes' })).rejects.toMatchObject({ code: 'no_mistakes', status: 404 })
  })
  describe('session/start: çoxfənli qarışıq test (subject göndərilmir)', () => {
    const items = Array.from({ length: 60 }, (_, i) => ({
      id: `q${i}`, topic_id: `t${i % 4}`, subject_id: i % 4 < 2 ? 'az' : 'inf', level: 2, trap: false, card: null, last_correct: null, last_seen: null,
    }))
    it('fənləri server tapır: mixed_candidates çağırılır, create_session-a p_subject null gedir, cavab olduğu kimi qayıdır', async () => {
      const { db, calls } = fakeDb({ mixed_candidates: { items }, create_session: { session_id: 's1', total: 10, subjects: ['az', 'inf'] } })
      const r = await startSession(db, 'u1', { device: 'd', mode: 'mixed', topicIds: ['T0', 't1', 't2', 't3', 't0'], size: 10 }, new Date('2026-12-22'), 7)
      expect(r).toEqual({ session_id: 's1', total: 10, subjects: ['az', 'inf'] })
      expect(calls.map((c) => c.fn)).toEqual(['mixed_candidates', 'create_session'])
      expect(calls[0]!.args).toEqual({ p_student: 'u1', p_topic_ids: ['t0', 't1', 't2', 't3'] })
      const cs = calls[1]!.args
      expect(cs).toMatchObject({ p_student: 'u1', p_device: 'd', p_mode: 'mixed', p_subject: null, p_time_limit_s: null })
      const ids = cs.p_question_ids as string[]
      expect(ids).toHaveLength(10)
      const topicOf = (id: string) => items.find((x) => x.id === id)!.topic_id
      expect(new Set(ids.map(topicOf)).size).toBe(4)
      for (let i = 1; i < 8; i++) expect(topicOf(ids[i]!)).not.toBe(topicOf(ids[i - 1]!))
    })
    it('mövzu xətası bütün sorğunu dayandırır və statusu düzgündür', async () => {
      for (const [error, status] of [['not_found', 404], ['forbidden', 403], ['no_questions', 404]] as const) {
        const { db, calls } = fakeDb({ mixed_candidates: { error } })
        await expect(startSession(db, 'u1', { device: 'd', mode: 'mixed', topicIds: ['t1'] })).rejects.toMatchObject({ code: error, status })
        expect(calls.map((c) => c.fn)).toEqual(['mixed_candidates'])
      }
    })
    it('mixed olmayan rejimdə subject yoxdursa bad_request; mövzusuz mixed bad_topicIds', async () => {
      const { db, calls } = fakeDb({})
      for (const mode of ['topic', 'mistakes', 'exam'] as const)
        await expect(startSession(db, 'u1', { device: 'd', mode, topicIds: ['t1'] })).rejects.toMatchObject({ code: 'bad_request', status: 400 })
      await expect(startSession(db, 'u1', { device: 'd', mode: 'mixed' })).rejects.toMatchObject({ code: 'bad_topicIds', status: 400 })
      await expect(startSession(db, 'u1', { device: 'd', mode: 'mixed', topicIds: [] })).rejects.toMatchObject({ code: 'bad_topicIds', status: 400 })
      await expect(startSession(db, 'u1', { device: 'd', mode: 'mixed', topicIds: ['t1'], size: 13 })).rejects.toMatchObject({ code: 'bad_size' })
      expect(calls).toHaveLength(0)
    })
    it('köhnə forma dəyişmir: subject varsa bir fənnin namizədləri və p_subject əvvəlki kimidir', async () => {
      const { db, calls } = fakeDb({ candidates_json: rows, create_session: { session_id: 's1', total: 10 } })
      await startSession(db, 'u1', { device: 'd', subject: 'inf', mode: 'mixed', topicIds: ['t1', 't2'], size: 10 })
      expect(calls.map((c) => c.fn)).toEqual(['candidates_json', 'create_session'])
      expect(calls[0]!.args).toEqual({ p_student: 'u1', p_subject: 'inf', p_topic_ids: ['t1', 't2'] })
      expect(calls[1]!.args.p_subject).toBe('inf')
    })
  })
  it('session/start: bir fənli bütün rejimlər kəsilməyən candidates_json işlədir (cədvəl qaytaran candidates max_rows = 1000-də kəsilir)', async () => {
    // 1500 sual, 15 mövzu; 1000-ci sətirdən sonrakı mövzular da testə düşməlidir.
    const many = Array.from({ length: 1500 }, (_, i) => ({ id: `q${i}`, topic_id: `t${Math.floor(i / 100)}`, level: 2, trap: false, card: null, last_correct: i === 1499 ? false : null, last_seen: null }))
    const pick = async (b: { mode: 'topic' | 'mixed' | 'mistakes' | 'exam'; topicIds?: string[]; size?: number }) => {
      const { db, calls } = fakeDb({ candidates_json: many, candidates: many.slice(0, 1000), create_session: { session_id: 's', total: 1 } })
      await startSession(db, 'u1', { device: 'd', subject: 'qanun', ...b }, new Date('2026-12-22'), 5)
      expect(calls.map((c) => c.fn)).toEqual(['candidates_json', 'create_session'])
      return calls[1]!.args.p_question_ids as string[]
    }
    const late = (ids: string[]) => ids.filter((id) => Number(id.slice(1)) >= 1000).length
    expect(late(await pick({ mode: 'mixed', size: 30 }))).toBe(10)
    expect(late(await pick({ mode: 'exam', size: 30 }))).toBe(10)
    expect(late(await pick({ mode: 'topic', topicIds: ['t14'], size: 10 }))).toBe(10)
    expect(await pick({ mode: 'mistakes' })).toEqual(['q1499'])
  })
  it('session/start: köhnə baza (candidates_json yoxdur, 404) → əvvəlki candidates; başqa xəta gizlədilmir', async () => {
    const { db, calls } = fakeDb({
      candidates_json: () => { throw new Error('rpc candidates_json: 404 {"code":"PGRST202"}') }, candidates: rows, create_session: { session_id: 's', total: 10 },
    })
    await startSession(db, 'u1', { device: 'd', subject: 'inf', mode: 'mixed', size: 10 })
    expect(calls.map((c) => c.fn)).toEqual(['candidates_json', 'candidates', 'create_session'])
    const { db: db2 } = fakeDb({ candidates_json: () => { throw new Error('rpc candidates_json: 500 x') }, candidates: rows })
    await expect(startSession(db2, 'u1', { device: 'd', subject: 'inf', mode: 'mixed', size: 10 })).rejects.toThrow('500')
  })
  it('answer: düz cavabdan sonra FSRS kartı atomik (srs_apply) yenilənir', async () => {
    const { db, calls } = fakeDb({ submit_answer: { accepted: true, correct: true, done: false }, card_of: [], srs_apply: true })
    await answer(db, 'u1', { device: 'd', session: 's', question: 'q1', chosen: 2, ms: 12000, chars: 200 })
    const up = calls.find((c) => c.fn === 'srs_apply')!
    expect(up.args.p_last_correct).toBe(true)
    expect(up.args.p_prev).toBeNull()
    expect((up.args.p_card as { reps: number }).reps).toBe(1)
    expect(calls.some((c) => c.fn === 'upsert_card')).toBe(false)
  })
  it('answer: kart toqquşanda yenidən oxuyub təkrarlayır (itki yoxdur)', async () => {
    let applies = 0
    const { db, calls } = fakeDb({
      submit_answer: { accepted: true, correct: true, done: false },
      card_of: () => [{ card: { due: new Date().toISOString(), stability: 1, difficulty: 5, elapsed_days: 0, scheduled_days: 1, learning_steps: 0, reps: 1, lapses: 0, state: 2, last_review: null } }],
      srs_apply: () => ++applies >= 2,
    })
    await answer(db, 'u1', { device: 'd', session: 's', question: 'q1', chosen: 0, ms: 12000, chars: 200 })
    expect(calls.filter((c) => c.fn === 'srs_apply')).toHaveLength(2)
    expect(calls.filter((c) => c.fn === 'card_of')).toHaveLength(2)
    const second = calls.filter((c) => c.fn === 'srs_apply')[1]!
    expect(second.args.p_prev).toMatchObject({ reps: 1 })
  })
  it('answer: imtahanda kart dərhal yenilənmir; server xətası ApiError olur', async () => {
    const { db, calls } = fakeDb({ submit_answer: { accepted: true, done: false } })
    await answer(db, 'u1', { device: 'd', session: 's', question: 'q1', chosen: 0, ms: 5000, chars: 100 })
    expect(calls.some((c) => c.fn === 'srs_apply')).toBe(false)
    const { db: db2 } = fakeDb({ submit_answer: { error: 'daily_limit' } })
    await expect(answer(db2, 'u1', { device: 'd', session: 's', question: 'q', chosen: 0, ms: 1, chars: 1 })).rejects.toMatchObject({ code: 'daily_limit', status: 429 })
  })
  it('finish: imtahandan sonra bütün kartlar icmaldan bir toplu yazı ilə yenilənir', async () => {
    const prev = { due: new Date().toISOString(), stability: 1, difficulty: 5, elapsed_days: 0, scheduled_days: 1, learning_steps: 0, reps: 1, lapses: 0, state: 2, last_review: null }
    const { db, calls } = fakeDb({
      finish_session: { mode: 'exam', total: 2 },
      session_review: { items: [{ question_id: 'a', correct: true, stem: 'x' }, { question_id: 'b', correct: false, stem: 'y' }] },
      cards_of: [{ question_id: 'b', card: prev }], srs_apply_batch: [],
    })
    await finish(db, 'u1', { session: 's' })
    expect(calls.some((c) => c.fn === 'srs_apply' || c.fn === 'card_of')).toBe(false)
    const batch = calls.find((c) => c.fn === 'srs_apply_batch')!
    const items = batch.args.p_items as { question: string; prev: unknown; last_correct: boolean; card: { reps: number } }[]
    expect(items.map((x) => x.question)).toEqual(['a', 'b'])
    expect(items[0]!.prev).toBeNull()
    expect(items[0]!.card.reps).toBe(1)
    expect(items[1]!.prev).toMatchObject({ reps: 1 })
    expect(items[1]!.last_correct).toBe(false)
  })
  it('finish: 100 suallıq sınaqda RPC sayı sabitdir (suala görə artmır, D-205)', async () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ question_id: `q${i}`, correct: i % 2 === 0, stem: 'sual' }))
    const { db, calls } = fakeDb({ finish_session: { mode: 'exam', total: 100 }, session_review: { items }, cards_of: [], srs_apply_batch: [] })
    await finish(db, 'u1', { session: 's' })
    expect(calls.map((c) => c.fn)).toEqual(['finish_session', 'session_review', 'cards_of', 'srs_apply_batch'])
    expect((calls[2]!.args.p_questions as string[])).toHaveLength(100)
  })
  it('finish: toplu yazıda toqquşan sual tək-tək (CAS, oxu + yazı) yenidən yazılır', async () => {
    const { db, calls } = fakeDb({
      finish_session: { mode: 'exam', total: 2 },
      session_review: { items: [{ question_id: 'a', correct: true, stem: 'x' }, { question_id: 'b', correct: false, stem: 'y' }] },
      cards_of: [], srs_apply_batch: ['b'], card_of: [], srs_apply: true,
    })
    await finish(db, 'u1', { session: 's' })
    const single = calls.filter((c) => c.fn === 'srs_apply')
    expect(single).toHaveLength(1)
    expect(single[0]!.args.p_question).toBe('b')
  })
  it('finish: köhnə baza (cards_of yoxdur, 404) → əvvəlki ardıcıl yol işləyir', async () => {
    const { db, calls } = fakeDb({
      finish_session: { mode: 'exam', total: 2 },
      session_review: { items: [{ question_id: 'a', correct: true, stem: 'x' }, { question_id: 'b', correct: false, stem: 'y' }] },
      cards_of: () => { throw new Error('rpc cards_of: 404 {"code":"PGRST202"}') }, card_of: [], srs_apply: true,
    })
    await finish(db, 'u1', { session: 's' })
    expect(calls.filter((c) => c.fn === 'srs_apply')).toHaveLength(2)
    expect(calls.some((c) => c.fn === 'srs_apply_batch')).toBe(false)
  })
  it('finish: təkrar çağırış (already) kartları ikinci dəfə yeniləmir', async () => {
    const { db, calls } = fakeDb({ finish_session: { mode: 'exam', total: 2, already: true }, session_review: { items: [{ question_id: 'a', correct: true, stem: 'x' }] }, card_of: [], srs_apply: true })
    await finish(db, 'u1', { session: 's' })
    expect(calls.map((c) => c.fn)).toEqual(['finish_session'])
  })
  it('toxum: kriptoqrafik 31-bit tam ədəddir (Math.random deyil)', () => {
    for (let i = 0; i < 50; i++) {
      const s = randomSeed()
      expect(Number.isInteger(s)).toBe(true)
      expect(s).toBeGreaterThanOrEqual(0)
      expect(s).toBeLessThan(2 ** 31)
    }
    const seeds = new Set(Array.from({ length: 30 }, () => randomSeed()))
    expect(seeds.size).toBeGreaterThan(20)
  })
  it('session/start: defolt toxum create_session-a ötürülür', async () => {
    const { db, calls } = fakeDb({ candidates_json: rows, create_session: { session_id: 's4', total: 20 } })
    await startSession(db, 'u1', { device: 'dev-12345678', subject: 'inf', mode: 'mixed', size: 20 })
    const seed = calls.find((c) => c.fn === 'create_session')!.args.p_seed as number
    expect(Number.isInteger(seed)).toBe(true)
    expect(seed).toBeGreaterThanOrEqual(0)
    expect(seed).toBeLessThan(2 ** 31)
  })
})
