import { describe, expect, it } from 'vitest'
import { fold, search } from './search'

const topics = [
  { id: 't1', name: 'Kompüter şəbəkələri', subject_id: 'informatika' },
  { id: 't2', name: 'Konstitusiya: əsas hüquqlar', subject_id: 'qanun' },
  { id: 't3', name: 'Şəbəkə təhlükəsizliyi', subject_id: 'informatika' },
]
const kons = [{ id: 'k1', title: '10. Kompüter şəbəkələri (lokal şəbəkələr)', subject_id: 'informatika' }]

describe('axtarış', () => {
  it('Azərbaycan hərflərini qatlayır', () => {
    expect(fold('Şəbəkə ÇÖL ığü')).toBe('sebeke col igu')
  })
  it('hərfsiz yazı da tapır, mövzu və konspekt birlikdə gəlir', () => {
    const r = search('kompyuter', topics, kons)
    expect(r).toEqual([])
    const r2 = search('komputer sebeke', topics, kons)
    expect(r2.map((x) => x.id)).toEqual(['t1', 'k1'])
  })
  it('sözün əvvəlindən uyğunluq yuxarıdadır; 2 hərfdən qısa sorğu boşdur', () => {
    expect(search('şəbəkə', topics, kons)[0]!.id).toBe('t3')
    expect(search('ş', topics, kons)).toEqual([])
    expect(search('  ', topics, kons)).toEqual([])
  })
})
