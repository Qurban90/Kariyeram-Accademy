import { describe, expect, it } from 'vitest'
import { bySubject, homeAction, nextStep, readiness, reviewSize, type PathNode, type TopicProgress, pathOf, topicLevel } from './learning'

const row = (p: Partial<TopicProgress> & { topic_id: string; subject_id: string }): TopicProgress =>
  ({ open: true, total: 0, seen: 0, correct: 0, due: 0, ...p })

const subjects = [{ id: 'qanun', sort: 1 }, { id: 'informatika', sort: 2 }, { id: 'mentiq', sort: 3 }]

describe('irəliləyiş xülasəsi', () => {
  const rows = [
    row({ topic_id: 'a', subject_id: 'qanun', total: 100, seen: 40, correct: 30, due: 5 }),
    row({ topic_id: 'b', subject_id: 'qanun', total: 100, seen: 0, correct: 0, due: 0, open: false }),
    row({ topic_id: 'c', subject_id: 'informatika', total: 50, seen: 10, correct: 10, due: 0 }),
    row({ topic_id: 'd', subject_id: 'mentiq', total: 0 }),
  ]

  it('fənn üzrə toplayır: açıq və bağlı mövzular ayrı sayılır', () => {
    const q = bySubject(rows).get('qanun')!
    expect(q).toMatchObject({ topics: 2, openTopics: 1, total: 200, openTotal: 100, seen: 40, correct: 30, due: 5, percent: 15 })
    expect(bySubject(rows).get('mentiq')).toMatchObject({ topics: 1, total: 0, percent: 0 })
  })

  it('hazırlıq faizi: bütün bankda son cavabı düz olan sualların payı', () => {
    expect(readiness(rows)).toBe(16) // 40 / 250
    expect(readiness([])).toBe(0)
    expect(readiness([row({ topic_id: 'd', subject_id: 'mentiq' })])).toBe(0)
  })

  it('faiz heç vaxt 100-ü keçmir və yuvarlaqlaşdırma 0 sualda bölmə xətası vermir', () => {
    expect(bySubject([row({ topic_id: 'x', subject_id: 's', total: 3, seen: 3, correct: 3 })]).get('s')!.percent).toBe(100)
  })
})

describe('növbəti addım', () => {
  const fresh = [
    row({ topic_id: 'a', subject_id: 'qanun', total: 100 }),
    row({ topic_id: 'c', subject_id: 'informatika', total: 50 }),
  ]

  it('yarımçıq test hər şeydən öndədir', () => {
    const s = nextStep({ active: { id: 's1', subject_id: 'qanun', cursor: 3, total: 10 }, progress: fresh, subjects })
    expect(s).toEqual({ kind: 'resume', sessionId: 's1', subjectId: 'qanun', done: 3, total: 10 })
  })

  it('təkrar vaxtı çatmış sual varsa: ən çox yığılan fənn', () => {
    const rows = [
      row({ topic_id: 'a', subject_id: 'qanun', total: 100, seen: 20, correct: 10, due: 4 }),
      row({ topic_id: 'c', subject_id: 'informatika', total: 50, seen: 20, correct: 10, due: 9 }),
    ]
    expect(nextStep({ active: null, progress: rows, subjects })).toEqual({ kind: 'review', subjectId: 'informatika', due: 9 })
  })

  it('heç nə işləməyən tələbəyə: sıra ilə ilk açıq fəndən 10 suallıq yoxlama', () => {
    expect(nextStep({ active: null, progress: fresh, subjects })).toEqual({ kind: 'diagnostic', subjectId: 'qanun' })
  })

  it('yoxlama yalnız açıq sualı olan fəndən başlayır', () => {
    const rows = [row({ topic_id: 'a', subject_id: 'qanun', total: 100, open: false }), row({ topic_id: 'c', subject_id: 'informatika', total: 50 })]
    expect(nextStep({ active: null, progress: rows, subjects })).toEqual({ kind: 'diagnostic', subjectId: 'informatika' })
  })

  it('təkrar yoxdursa: ən az mənimsənilmiş açıq fəndə məşq', () => {
    const rows = [
      row({ topic_id: 'a', subject_id: 'qanun', total: 100, seen: 80, correct: 70 }),
      row({ topic_id: 'c', subject_id: 'informatika', total: 50, seen: 10, correct: 5 }),
    ]
    expect(nextStep({ active: null, progress: rows, subjects })).toEqual({ kind: 'practice', subjectId: 'informatika' })
  })

  it('bank boşdursa və ya hər şey bağlıdırsa: boş vəziyyət', () => {
    expect(nextStep({ active: null, progress: [], subjects })).toEqual({ kind: 'empty' })
    expect(nextStep({ active: null, progress: [row({ topic_id: 'a', subject_id: 'qanun', total: 9, open: false })], subjects })).toEqual({ kind: 'empty' })
  })
})

describe('təkrar sessiyasının ölçüsü', () => {
  it('serverin qəbul etdiyi ölçülərdən ən yaxın böyüyü seçilir', () => {
    expect(reviewSize(1)).toBe(10)
    expect(reviewSize(10)).toBe(10)
    expect(reviewSize(14)).toBe(20)
    expect(reviewSize(21)).toBe(30)
    expect(reviewSize(400)).toBe(50)
  })
})

describe('topicLevel və pathOf', () => {
  const row = (topic_id: string, total: number, seen: number, correct: number, open = true) =>
    ({ topic_id, subject_id: 'qanun', open, total, seen, correct, due: 0 })

  it('vəziyyət hədləri: başlanmayıb, başlanıb, yarıdan çox, mənimsənib', () => {
    expect(topicLevel(undefined)).toBe(0)
    expect(topicLevel(row('a', 10, 0, 0))).toBe(0)
    expect(topicLevel(row('a', 10, 3, 2))).toBe(1)
    expect(topicLevel(row('a', 10, 6, 5))).toBe(2)
    expect(topicLevel(row('a', 10, 9, 8))).toBe(3)
    expect(topicLevel(row('a', 0, 0, 0))).toBe(0)
  })

  it('yol sıra ilə gedir, sualsız mövzunu atır, "buradasan" mənimsənməmiş ilk açıq mövzudur', () => {
    const topics = [{ id: 'c', name: 'C', sort: 3 }, { id: 'a', name: 'A', sort: 1 }, { id: 'b', name: 'B', sort: 2 }, { id: 'z', name: 'Z', sort: 4 }]
    const nodes = pathOf(topics, [row('a', 10, 10, 9), row('b', 10, 2, 1, false), row('c', 10, 0, 0)])
    expect(nodes.map((n) => n.id)).toEqual(['a', 'b', 'c'])
    expect(nodes.filter((n) => n.current).map((n) => n.id)).toEqual(['c'])
    expect(nodes[0]!.level).toBe(3)
  })

  it('hamısı mənimsənibsə "buradasan" yoxdur', () => {
    const nodes = pathOf([{ id: 'a', name: 'A', sort: 1 }], [row('a', 5, 5, 5)])
    expect(nodes.some((n) => n.current)).toBe(false)
  })
})

describe('homeAction: Əsas ekrandakı tək düymə', () => {
  const node = (id: string, o: Partial<PathNode> = {}) => ({ id, name: id, open: true, current: false, ...o }) as PathNode
  const nodes = [node('a'), node('b', { current: true })]
  it('görünən fənnin yarımçıq testi birincidir; başqa fənninki nəzərə alınmır', () => {
    expect(homeAction({ active: { id: 's', subjects: ['x'] }, subject: 'x', nodes })).toEqual({ kind: 'resume', sessionId: 's', multi: false })
    expect(homeAction({ active: { id: 's', subjects: ['x', 'y'] }, subject: 'y', nodes })).toEqual({ kind: 'resume', sessionId: 's', multi: true })
    expect(homeAction({ active: { id: 's', subjects: ['y'] }, subject: 'x', nodes })).toEqual({ kind: 'topic', node: nodes[1] })
  })
  it('hamısı mənimsənibsə məşq; açıq mövzu yoxdursa düymə yoxdur', () => {
    expect(homeAction({ active: null, subject: 'x', nodes: [node('a')] })).toEqual({ kind: 'practice' })
    expect(homeAction({ active: null, subject: 'x', nodes: [node('a', { open: false })] })).toBeNull()
    expect(homeAction({ active: null, subject: 'x', nodes: [] })).toBeNull()
  })
})
