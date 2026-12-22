/** Qarışıq test (bir neçə fəndən mövzu seçimi): saf məntiq. Mövzu və fənn adları nümunədir. */
import { beforeEach, describe, expect, it } from 'vitest'
import type { TopicProgress } from './learning'
import {
  MIX_KEY, MIX_MAX, activeSubjects, againBody, chosenIn, initialOpen, mixBody, mixButton, mixGroups, parseMix, pickOf, readMix,
  rememberPick, roomTopicIds, saveMix, sessionSubjects, subjectsLabel, testParams, toggleAll, toggleOne, topicOfReview,
} from './mix'
import { secureStorage } from './storage'

const subjects = [{ id: 'inf', name: 'İnformatika', sort: 2 }, { id: 'az', name: 'Azərbaycan dili', sort: 1 }, { id: 'bos', name: 'Boş fənn', sort: 3 }]
const topics = [
  { id: 'a2', subject_id: 'az', name: 'Leksika', sort: 2, free: false },
  { id: 'a1', subject_id: 'az', name: 'Orfoepiya', sort: 1, free: true },
  { id: 'i1', subject_id: 'inf', name: 'Hardware', sort: 1, free: true },
  { id: 'i2', subject_id: 'inf', name: 'Software', sort: 2, free: false },
]
const pr = (topic_id: string, subject_id: string, total: number, seen = 0, correct = 0, open = false): TopicProgress => ({ topic_id, subject_id, open, total, seen, correct, due: 0 })
const progress = [pr('a1', 'az', 12, 4, 3), pr('a2', 'az', 30), pr('i1', 'inf', 5), pr('i2', 'inf', 40)]
const all = () => mixGroups(subjects, topics, progress, () => true)

describe('mixGroups: fənn qrupları', () => {
  it('fənlər və mövzular öz sırası ilədir, mövzusu olmayan fənn göstərilmir', () => {
    const g = all()
    expect(g.map((x) => x.id)).toEqual(['az', 'inf'])
    expect(g[0]!.rows.map((r) => r.id)).toEqual(['a1', 'a2'])
    expect(g[0]!.rows[0]).toMatchObject({ name: 'Orfoepiya', open: true, total: 12, seen: 4, correct: 3 })
  })
  it('girişi olmayan fəndə yalnız pulsuz mövzu açıqdır', () => {
    const g = mixGroups(subjects, topics, progress, (s) => s === 'inf')
    expect(g[0]!.rows.map((r) => r.open)).toEqual([true, false])
    expect(g[1]!.rows.map((r) => r.open)).toEqual([true, true])
  })
  it('server mövzunu açıq deyirsə, abunə siyahısı oxunmasa da açıqdır', () => {
    const g = mixGroups(subjects, topics, [pr('a2', 'az', 30, 0, 0, true), pr('i2', 'inf', 40)], () => false)
    expect(g.flatMap((x) => x.rows).map((r) => [r.id, r.open])).toEqual([['a2', true], ['i2', false]])
  })
  it('dərc olunmuş sualı olmayan mövzu gizlədilir; irəliləyiş alınmayıbsa hamısı qalır (say bilinmir)', () => {
    const g = mixGroups(subjects, topics, progress.filter((p) => p.topic_id !== 'a2').concat(pr('a2', 'az', 0)), () => true)
    expect(g[0]!.rows.map((r) => r.id)).toEqual(['a1'])
    const u = mixGroups(subjects, topics, undefined, () => true)
    expect(u.flatMap((x) => x.rows)).toHaveLength(4)
    expect(u[0]!.rows[0]!.total).toBeNull()
  })
})

describe('seçim', () => {
  it('chosenIn: bağlı və artıq olmayan mövzular atılır, sıra ekrandakı kimidir', () => {
    const g = mixGroups(subjects, topics, progress, () => false)
    expect(chosenIn(g, new Set(['i1', 'silinib', 'a2', 'a1']))).toEqual(['a1', 'i1'])
  })
  it('toggleOne əlavə edir və çıxarır, köhnə çoxluğu dəyişmir', () => {
    const a = new Set(['a1'])
    expect([...toggleOne(a, 'i1')]).toEqual(['a1', 'i1'])
    expect([...toggleOne(a, 'a1')]).toEqual([])
    expect([...a]).toEqual(['a1'])
  })
  it('toggleAll: yalnız açıq mövzuları seçir; hamısı seçilibsə yalnız bu fənni boşaldır', () => {
    const g = mixGroups(subjects, topics, progress, (s) => s === 'inf')
    expect([...toggleAll(new Set(['i1']), g[0]!)].sort()).toEqual(['a1', 'i1'])
    expect([...toggleAll(new Set(['i1']), g[1]!)].sort()).toEqual(['i1', 'i2'])
    expect([...toggleAll(new Set(['a1', 'i1', 'i2']), g[1]!)]).toEqual(['a1'])
  })
})

describe('initialOpen: hansı fənlər açıq başlayır', () => {
  const big = (id: string, n: number) => ({ id, name: id, rows: Array.from({ length: n }, (_, i) => ({ id: `${id}${i}`, name: 'x', open: true, total: 5, seen: 0, correct: 0 })) })
  it('qısa siyahıda hamısı açıqdır', () => expect([...initialOpen(all(), [])]).toEqual(['az', 'inf']))
  it('uzun siyahıda: seçim varsa seçim olan fənlər, yoxdursa birincisi', () => {
    const g = [big('p', 13), big('q', 33)]
    expect([...initialOpen(g, [])]).toEqual(['p'])
    expect([...initialOpen(g, ['q4'])]).toEqual(['q'])
  })
})

describe('mixButton: düymənin vəziyyəti', () => {
  it('seçim yoxdur', () => expect(mixButton(all(), [], 20)).toEqual({ kind: 'none' }))
  it('hazırdır: mövzu və sual sayı', () => expect(mixButton(all(), ['a2', 'i2'], 20)).toEqual({ kind: 'ready', topics: 2, questions: 20, grow: null }))
  it('bankda az sual varsa düymə olmayan sayı vəd etmir', () => expect(mixButton(all(), ['a1', 'i1'], 50)).toMatchObject({ questions: 17 }))
  it('sual sayı bilinmirsə seçilən ölçü göstərilir', () => {
    expect(mixButton(mixGroups(subjects, topics, undefined, () => true), ['a1'], 30)).toMatchObject({ questions: 30 })
  })
  it('mövzu sual sayından çoxdursa hər mövzuya sual düşən ölçü təklif olunur', () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ id: `t${i}`, name: 'x', open: true, total: 9, seen: 0, correct: 0 }))
    const g = [{ id: 's', name: 's', rows }]
    const ids = rows.map((r) => r.id)
    expect(mixButton(g, ids.slice(0, 11), 10)).toMatchObject({ kind: 'ready', topics: 11, questions: 10, grow: 20 })
    expect(mixButton(g, ids.slice(0, 33), 20)).toMatchObject({ grow: 50 })
    expect(mixButton(g, ids.slice(0, MIX_MAX), 50)).toMatchObject({ kind: 'ready', grow: null })
    // Server ən çox 50 mövzu qəbul edir.
    expect(mixButton(g, ids.slice(0, 53), 50)).toEqual({ kind: 'over', extra: 3 })
  })
})

describe('sorğu gövdəsi', () => {
  it('bir neçə fənn: subject göndərilmir', () => {
    const b = mixBody(['a1', 'i1'], 20, ['az', 'inf'])
    expect(b).toEqual({ mode: 'mixed', topicIds: ['a1', 'i1'], size: 20 })
    expect('subject' in b).toBe(false)
  })
  it('tək fənn: köhnə forma (yenilənməmiş server də qəbul edir)', () => {
    expect(mixBody(['a1'], 10, ['az'])).toEqual({ subject: 'az', mode: 'mixed', topicIds: ['a1'], size: 10 })
  })
  it('testParams: çoxfənlidə subject boşdur, tək mövzuda topic verilir', () => {
    expect(testParams(mixBody(['a1', 'i1'], 20, ['az', 'inf']), { session_id: 's', subjects: ['az', 'inf'] }, 'mix')).toEqual({ session: 's', subject: '', from: 'mix', topic: '' })
    expect(testParams({ mode: 'mixed', topicIds: ['a1'], size: 10 }, { session_id: 's', subjects: ['az'] }, 'mix')).toEqual({ session: 's', subject: 'az', from: 'mix', topic: 'a1' })
    // Köhnə server `subjects` göndərmir.
    expect(testParams({ subject: 'az', mode: 'topic', topicIds: ['a1'] }, { session_id: 's' }, 'home')).toEqual({ session: 's', subject: 'az', from: 'home', topic: 'a1' })
  })
})

describe('otaqda "Qarışıq" rejimi', () => {
  const open = ['a1', 'a2']
  it('seçim varsa yalnız açıq seçilənlər', () => expect(roomTopicIds('mixed', new Set(['a2', 'x']), open, true)).toEqual(['a2']))
  it('seçim boşdursa bütün mövzular (abunəsiz: yalnız açıqlar)', () => {
    expect(roomTopicIds('mixed', new Set(), open, true)).toBeUndefined()
    expect(roomTopicIds('mixed', new Set(), open, false)).toEqual(open)
  })
  it('mövzu testi seçim tələb edir; digər rejimlər seçimə baxmır', () => {
    expect(roomTopicIds('topic', new Set(), open, true)).toBeNull()
    expect(roomTopicIds('topic', new Set(['a1']), open, true)).toEqual(['a1'])
    expect(roomTopicIds('exam', new Set(['a1']), open, true)).toBeUndefined()
    expect(roomTopicIds('mistakes', new Set(['a1']), open, false)).toEqual(open)
  })
})

describe('sessiyanın fənləri və "yenidən"', () => {
  const tally = (subject?: string) => ({ name: 'x', total: 1, correct: 0, wrong: 1, blank: 0, ...(subject ? { subject } : {}) })
  it('fənlər by_topic-dən, köhnə serverdə mövzu siyahısından tapılır', () => {
    expect(sessionSubjects('', { a1: tally('az'), a2: tally('az'), i1: tally('inf') }, [])).toEqual(['az', 'inf'])
    expect(sessionSubjects('', { a1: tally(), i1: tally() }, topics)).toEqual(['az', 'inf'])
    expect(sessionSubjects('az', { a1: tally() }, [])).toEqual(['az'])
    expect(sessionSubjects('', {}, [])).toEqual([])
  })
  it('ünvandakı fənn yanlış təkdirsə nəticə üstündür (davam etdirilən çoxfənli test)', () => {
    expect(sessionSubjects('az', { a1: tally('az'), i1: tally('inf') }, [])).toEqual(['az', 'inf'])
  })
  it('againBody: yaddakı seçim tam qaytarılır (sual düşməyən mövzu da)', () => {
    rememberPick('s1', { topicIds: ['a1', 'a2', 'i1'], size: 10 })
    expect(againBody(pickOf('s1'), { a1: tally('az'), i1: tally('inf') }, 2, topics)).toEqual({ mode: 'mixed', topicIds: ['a1', 'a2', 'i1'], size: 10 })
  })
  it('againBody: seçim yadda yoxdursa nəticədəki mövzular və ən yaxın ölçü', () => {
    expect(pickOf('başqa')).toBeUndefined()
    expect(againBody(undefined, { a1: tally('az'), i1: tally('inf') }, 17, topics)).toEqual({ mode: 'mixed', topicIds: ['a1', 'i1'], size: 20 })
    expect(againBody(undefined, { a1: tally('az') }, 10, topics)).toEqual({ subject: 'az', mode: 'mixed', topicIds: ['a1'], size: 10 })
    expect(againBody(undefined, {}, 0, topics)).toBeNull()
  })
  it('activeSubjects: null və köhnə server tək fənn deməkdir', () => {
    expect(activeSubjects({ subject_id: 'az', subject_ids: null })).toEqual(['az'])
    expect(activeSubjects({ subject_id: 'az' })).toEqual(['az'])
    expect(activeSubjects({ subject_id: 'az', subject_ids: ['az', 'inf'] })).toEqual(['az', 'inf'])
  })
  it('subjectsLabel: iki ad yazılır, çox olanda say', () => {
    expect(subjectsLabel(['A', 'B'])).toBe('A, B')
    expect(subjectsLabel(['A', 'B', 'C'])).toBe('3 fənn')
  })
})

describe('topicOfReview: səhvin mövzusu (server yalnız ad göndərir)', () => {
  const same = [{ id: 'x', subject_id: 'az', name: 'Əlavə' }, { id: 'y', subject_id: 'inf', name: 'Əlavə' }]
  it('iki fəndə eyni ad: nəticənin mövzuları ilə ayrılır, ayrılmasa təxmin edilmir', () => {
    expect(topicOfReview(same, 'Əlavə', ['y'])?.id).toBe('y')
    expect(topicOfReview(same, 'Əlavə')).toBeUndefined()
    expect(topicOfReview(topics, 'Leksika')?.id).toBe('a2')
  })
})

describe('son seçim cihazda', () => {
  beforeEach(async () => { await secureStorage.removeItem(MIX_KEY) })
  it('yazılıb oxunur', async () => {
    await saveMix({ topics: ['a1', 'i1'], size: 30 })
    expect(await readMix()).toEqual({ topics: ['a1', 'i1'], size: 30 })
  })
  it('heç vaxt seçilməyib və ya zədəlidir: boş seçim, 20 sual', async () => {
    expect(await readMix()).toEqual({ topics: [], size: 20 })
    for (const raw of ['{', 'null', '[]', '{"topics":"a"}', '{"topics":[1,null,""],"size":7}']) expect(parseMix(raw), raw).toEqual({ topics: [], size: 20 })
    expect(parseMix('{"topics":["a1","a1",5],"size":50}')).toEqual({ topics: ['a1'], size: 50 })
  })
})
