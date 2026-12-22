import { describe, expect, it } from 'vitest'
import { ROAD, beamPoints, roadLayout } from './homeRoad'

describe('roadLayout', () => {
  it('"buradasan" düyünü soldadır, qonşuları sağda', () => {
    const r = roadLayout({ count: 4, current: 1, width: 328 })
    expect(r.points.map((p) => p.side)).toEqual(['right', 'left', 'right', 'left'])
    expect(r.points[1]).toEqual({ x: 22, y: ROAD.row * 1.5, side: 'left' })
    expect(r.points[0]!.x).toBe(306)
    expect(r.height).toBe(4 * ROAD.row)
  })

  it('keçilmiş hissə "buradasan" düyünündə bitir', () => {
    const r = roadLayout({ count: 3, current: 1, width: 328 })
    expect(r.passed).not.toBeNull()
    expect(r.all.startsWith(r.passed!)).toBe(true)
    expect(r.passed!.endsWith(`V${ROAD.row * 1.5}`)).toBe(true)
    expect(r.all.length).toBeGreaterThan(r.passed!.length)
  })

  it('ilk düyün "buradasan"dırsa keçilmiş yol yoxdur; əvvəldə mövzu varsa yuxarıdan gələn hissə keçilib', () => {
    expect(roadLayout({ count: 3, current: 0, width: 328 }).passed).toBeNull()
    const r = roadLayout({ count: 3, current: 0, width: 328, before: true })
    expect(r.passed).toBe(`M22 0V${ROAD.row / 2}`)
    expect(r.all.startsWith('M22 0V')).toBe(true)
  })

  it('hamısı mənimsənibsə bütün yol keçilib; davamı varsa aşağı uzanır', () => {
    const r = roadLayout({ count: 2, current: -1, width: 328, after: true })
    expect(r.passed).toBe(r.all)
    expect(r.all.endsWith(`V${2 * ROAD.row}`)).toBe(true)
    expect(r.points.map((p) => p.side)).toEqual(['left', 'right'])
  })

  it('boş və ya çox dar sahədə xətt çəkmir', () => {
    expect(roadLayout({ count: 0, current: -1, width: 328 })).toEqual({ points: [], height: 0, all: '', passed: null })
    expect(roadLayout({ count: 2, current: 0, width: 40 }).all).toBe('')
  })

  it('tək düyündə yol nöqtədir', () => {
    const r = roadLayout({ count: 1, current: 0, width: 328 })
    expect(r.all).toBe(`M22 ${ROAD.row / 2}`)
    expect(r.passed).toBeNull()
  })
})

describe('beamPoints', () => {
  it('zirvə fənərdədir, oturacaq hədəfin ətrafındadır', () => {
    const pts = beamPoints(300, 0, 0, 0, 40, 10).split(' ').map((p) => p.split(',').map(Number))
    expect(pts[0]).toEqual([300, 0])
    expect(pts[1]).toEqual([-10, -40])
    expect(pts[2]).toEqual([-10, 40])
  })
  it('fənər hədəfin üstündədirsə boş sətir', () => {
    expect(beamPoints(5, 5, 5, 5)).toBe('')
  })
})
