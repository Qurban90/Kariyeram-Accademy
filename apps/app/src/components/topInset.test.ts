import { describe, expect, it } from 'vitest'
import { ALL_EDGES, NO_BOTTOM_EDGES, edgesBelowBanner } from './topInset'

describe('oflayn zolağının altındakı ekranın kənarları (D-303, F1)', () => {
  it('zolaq görünmürsə kənarlar dəyişmir (defolt: dörd kənar)', () => {
    expect(edgesBelowBanner(false)).toEqual(['top', 'left', 'right', 'bottom'])
    expect(edgesBelowBanner(false, NO_BOTTOM_EDGES)).toEqual(['top', 'left', 'right'])
  })
  it('zolaq görünürsə yalnız top atılır (yuxarı boşluğu zolaq tutub; ikiqat boşluq olmasın)', () => {
    expect(edgesBelowBanner(true)).toEqual(['left', 'right', 'bottom'])
    expect(edgesBelowBanner(true, NO_BOTTOM_EDGES)).toEqual(['left', 'right'])
    expect(edgesBelowBanner(true, ['top', 'bottom'])).toEqual(['bottom'])
  })
  it('kimlik sabitdir: hər render eyni massiv (SafeAreaView native setEdges hər dəfə çağırılmasın, təkrar rəy 8)', () => {
    for (const taken of [false, true]) {
      expect(edgesBelowBanner(taken)).toBe(edgesBelowBanner(taken))
      expect(edgesBelowBanner(taken, ALL_EDGES)).toBe(edgesBelowBanner(taken, ALL_EDGES))
      expect(edgesBelowBanner(taken, NO_BOTTOM_EDGES)).toBe(edgesBelowBanner(taken, NO_BOTTOM_EDGES))
    }
    expect(edgesBelowBanner(false)).toBe(ALL_EDGES)
    expect(Object.isFrozen(edgesBelowBanner(true))).toBe(true)
  })
})
