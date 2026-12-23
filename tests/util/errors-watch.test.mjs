import { describe, expect, it } from 'vitest'
import { SQL, verdict } from '../../.github/scripts/errors-watch.mjs'

describe('gündəlik xəta yoxlaması', () => {
  it('həddi keçəndə qırmızı; açılış vaxtı ayrıca', () => {
    const rows = [{ kind: 'error', name: 'js:TypeError', n: 15, avg: 0 }, { kind: 'error', name: 'api:answer', n: 6, avg: 0 }, { kind: 'start', name: 'home', n: 4, avg: 2300 }]
    expect(verdict(rows, 21).ok).toBe(true)
    const v = verdict(rows, 20)
    expect(v.ok).toBe(false)
    expect(v.lines).toEqual(['Xəta: 21 (hədd 20)', '  js:TypeError: 15', '  api:answer: 6', 'Açılış: orta 2.3 san, 4 dəfə'])
  })
  it('boş gün xəta deyil; açıq jurnala xəta mətni düşmür, gün sayı SQL-ə yalnız rəqəm kimi girir', () => {
    expect(verdict([], 0).ok).toBe(true)
    expect(verdict([{ kind: 'error', name: 'a b@c.az', n: 1, avg: 0, detail: 'gizli' }], 5).lines.join()).not.toMatch(/gizli|@/)
    expect(SQL('1; drop table x')).toContain('::date - 0 and')
    expect(SQL(2)).not.toContain('detail')
  })
})
