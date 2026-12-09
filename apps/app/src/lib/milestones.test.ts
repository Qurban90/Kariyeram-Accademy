import { describe, expect, it } from 'vitest'
import { fmtPct, msSentence, msShort, msSub, msTitle } from './milestones'
import type { Milestone, MilestoneKind } from './social'

const mk = (kind: MilestoneKind, level: number, payload: Record<string, unknown> = {}): Milestone => ({
  id: 1,
  kind,
  scope: 'all',
  level,
  payload,
  at: '2026-11-05T10:00:00Z',
})

describe('faiz formatı (fmtPct)', () => {
  it('tam ədəddə kəsr gizlənir, onluqda vergül işlənir', () => {
    expect(fmtPct(85.96)).toBe('86')
    expect(fmtPct(86.54)).toBe('86,5')
    expect(fmtPct(100)).toBe('100')
    expect(fmtPct(86.5)).toBe('86,5')
    expect(fmtPct(0)).toBe('0')
    expect(fmtPct(0.06)).toBe('0,1')
  })
})

describe('nailiyyət cümləsi (msSentence)', () => {
  it('bütün 4 növ × me true/false', () => {
    expect(msSentence('solved', 100, {}, true)).toBe('100 sual həll etdin')
    expect(msSentence('solved', 100, {}, false)).toBe('100 sual həll etdi')

    expect(msSentence('streak', 7, {}, true)).toBe('7 gün ardıcıl sual həll etdin')
    expect(msSentence('streak', 7, {}, false)).toBe('7 gün ardıcıl sual həll etdi')

    const examPayload = { subject_name: 'Qanunvericilik', percent: 86.5, total: 50 }
    expect(msSentence('exam', 80, examPayload, true)).toBe('Qanunvericilik üzrə sınaq imtahanında 86,5% topladın')
    expect(msSentence('exam', 80, examPayload, false)).toBe('Qanunvericilik üzrə sınaq imtahanında 86,5% topladı')

    const topicPayload = { topic_name: 'Konstitusiya' }
    expect(msSentence('topic_done', 1, topicPayload, true)).toBe('«Konstitusiya» mövzusunu tam bitirdin')
    expect(msSentence('topic_done', 1, topicPayload, false)).toBe('«Konstitusiya» mövzusunu tam bitirdi')
  })

  it('sınaq və mövzu ehtiyat mətnləri (boş və ya səhv tipli payload)', () => {
    expect(msSentence('exam', 80, {}, true)).toBe('Sınaq imtahanında 80% topladın')
    expect(msSentence('exam', 80, {}, false)).toBe('Sınaq imtahanında 80% topladı')
    expect(msSentence('exam', 80, { percent: 86.5 }, true)).toBe('Sınaq imtahanında 86,5% topladın')
    expect(msSentence('exam', 80, { subject_name: 123, percent: 91.24 }, false)).toBe('Sınaq imtahanında 91,2% topladı')
    expect(msSentence('exam', 80, { subject_name: 'Məntiq', percent: '90' }, true)).toBe('Sınaq imtahanında 80% topladın')
    expect(msSentence('exam', 80, { subject_name: 'Məntiq', percent: Number.NaN }, false)).toBe('Sınaq imtahanında 80% topladı')

    expect(msSentence('topic_done', 1, {}, true)).toBe('Bir mövzunu tam bitirdin')
    expect(msSentence('topic_done', 1, {}, false)).toBe('Bir mövzunu tam bitirdi')
    expect(msSentence('topic_done', 1, { topic_name: 42 }, false)).toBe('Bir mövzunu tam bitirdi')
    expect(msSentence('topic_done', 1, { topic_name: '' }, true)).toBe('Bir mövzunu tam bitirdin')
  })
})

describe('alt sətir (msSub)', () => {
  it('sınaq və mövzu sahələri düzgün olanda mətn, əks halda null', () => {
    expect(msSub('exam', { total: 50 })).toBe('50 sual')
    expect(msSub('exam', {})).toBeNull()
    expect(msSub('exam', { total: '50' })).toBeNull()

    expect(msSub('topic_done', { subject_name: 'Məntiq', total: 40 })).toBe('Məntiq · 40 sual')
    expect(msSub('topic_done', { subject_name: 'Məntiq' })).toBeNull()
    expect(msSub('topic_done', { total: 40 })).toBeNull()
    expect(msSub('topic_done', { subject_name: 123, total: '40' })).toBeNull()

    expect(msSub('solved', { total: 100 })).toBeNull()
    expect(msSub('streak', { total: 7 })).toBeNull()
  })
})

describe('profil başlığı (msTitle)', () => {
  it('bütün 4 növ və ehtiyat mətnlər', () => {
    expect(msTitle(mk('solved', 50))).toBe('50 sual həll olunub')
    expect(msTitle(mk('streak', 7))).toBe('7 gün ardıcıl məşq')
    expect(msTitle(mk('exam', 80, { subject_name: 'Qanunvericilik', percent: 86.5 }))).toBe('Qanunvericilik: sınaqda 86,5%')
    expect(msTitle(mk('exam', 80, {}))).toBe('Sınaq imtahanı: 80% və yuxarı')
    expect(msTitle(mk('exam', 80, { subject_name: 'Məntiq', percent: '85' }))).toBe('Sınaq imtahanı: 80% və yuxarı')
    expect(msTitle(mk('topic_done', 1, { topic_name: 'Konstitusiya' }))).toBe('«Konstitusiya» tamamlandı')
    expect(msTitle(mk('topic_done', 1, {}))).toBe('Mövzu tamamlandı')
    expect(msTitle(mk('topic_done', 1, { topic_name: null }))).toBe('Mövzu tamamlandı')
  })
})

describe('qısa ad (msShort)', () => {
  it('bütün 4 növ', () => {
    expect(msShort('solved', 100)).toBe('100 sual')
    expect(msShort('streak', 7)).toBe('7 gün ardıcıl')
    expect(msShort('exam', 80)).toBe('Sınaq imtahanı: 80% və yuxarı')
    expect(msShort('topic_done', 1)).toBe('Mövzu tamamlandı')
  })
})
