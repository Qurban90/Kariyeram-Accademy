import { describe, it, expect } from 'vitest'
import {
  CARD_GAP,
  CARD_MAX,
  EDGE,
  HOLE_PAD,
  SAFE_GAP,
  cardLeft,
  cardTop,
  cardWidth,
  holeFor,
  holePath,
  keepMeasured,
  type Hole,
  type Insets,
  type Rect,
  type Size,
} from './layout'

const WIN_PHONE: Size = { width: 390, height: 844 }
const WIN_SMALL: Size = { width: 360, height: 640 }
const WIN_DESKTOP: Size = { width: 1280, height: 860 }

const INSETS_SMALL: Insets = { top: 24, bottom: 0 }
const INSETS_PHONE: Insets = { top: 47, bottom: 34 }

describe('holeFor', () => {
  it('hədəfi hər tərəfdən HOLE_PAD qədər böyüdür və düzbucaqlı radiusunu saxlayır', () => {
    const target: Rect = { x: 40, y: 120, width: 100, height: 48 }
    const hole = holeFor(target, 'rect', WIN_PHONE, 12)
    expect(hole).toEqual({
      x: 40 - HOLE_PAD,
      y: 120 - HOLE_PAD,
      width: 100 + 2 * HOLE_PAD,
      height: 48 + 2 * HOLE_PAD,
      radius: 12,
    })
  })

  it('pəncərənin yuxarı-sol və aşağı-sağ kənarlarında sıxılmanı düzgün hesablayır', () => {
    const topLeft: Rect = { x: 2, y: 0, width: 44, height: 44 }
    expect(holeFor(topLeft, 'rect', WIN_SMALL, 12)).toEqual({
      x: 0,
      y: 0,
      width: 52,
      height: 50,
      radius: 12,
    })

    const bottomRight: Rect = { x: 320, y: 600, width: 40, height: 40 }
    expect(holeFor(bottomRight, 'rect', WIN_SMALL, 12)).toEqual({
      x: 314,
      y: 594,
      width: 46,
      height: 46,
      radius: 12,
    })
  })

  it('dairə formasının radiusunu hesablayır və kənarda sıxılanda yarım-ölçü ilə məhdudlaşdırır', () => {
    // Mərkəzə yaxın 44×44 profil dairəsi: radius = 22 + 6 = 28.
    const avatar: Rect = { x: 16, y: 55, width: 44, height: 44 }
    expect(holeFor(avatar, 'circle', WIN_PHONE, 12)).toEqual({
      x: 10,
      y: 49,
      width: 56,
      height: 56,
      radius: 28,
    })

    // Yuxarı-sol küncə sıxılmış 44×44 dairə: pəncərədən kənara çıxan hissə kəsilir (50×50),
    // xam radius 28 olsa da Math.min(50, 50) / 2 = 25 ilə məhdudlaşır.
    const cornerAvatar: Rect = { x: 0, y: 0, width: 44, height: 44 }
    expect(holeFor(cornerAvatar, 'circle', WIN_PHONE, 12)).toEqual({
      x: 0,
      y: 0,
      width: 50,
      height: 50,
      radius: 25,
    })

    // Kiçik hədəfdə böyük rectRadius da dəliyin yarım-hündürlüyü ilə məhdudlaşır.
    const thin: Rect = { x: 20, y: 100, width: 80, height: 8 }
    expect(holeFor(thin, 'rect', WIN_PHONE, 30).radius).toBe(10)
  })
})

describe('cardWidth', () => {
  it('360 px enli pəncərədə kənar boşluqları çıxır', () => {
    expect(cardWidth(WIN_SMALL)).toBe(360 - 2 * EDGE)
  })

  it('1280 px enli pəncərədə CARD_MAX ilə məhdudlaşır', () => {
    expect(cardWidth(WIN_DESKTOP)).toBe(CARD_MAX)
  })
})

describe('cardLeft', () => {
  it('geniş ekranda dəliyin üfüqi mərkəzinə hizalayır', () => {
    const hole: Hole = { x: 590, y: 200, width: 100, height: 48, radius: 12 }
    const width = cardWidth(WIN_DESKTOP)
    // Dəliyin mərkəzi 640 → sol kənar 640 - 180 = 460.
    expect(cardLeft(hole, width, WIN_DESKTOP)).toBe(460)
  })

  it('sol və sağ kənarlarda EDGE məsafəsinə sıxır', () => {
    const width = cardWidth(WIN_DESKTOP)

    const leftHole: Hole = { x: 10, y: 50, width: 56, height: 56, radius: 28 }
    expect(cardLeft(leftHole, width, WIN_DESKTOP)).toBe(EDGE)

    const rightHole: Hole = { x: 1210, y: 50, width: 60, height: 56, radius: 12 }
    expect(cardLeft(rightHole, width, WIN_DESKTOP)).toBe(WIN_DESKTOP.width - EDGE - width)
  })

  it('aralıq boş olduqda EDGE qaytarır', () => {
    const hole: Hole = { x: 100, y: 100, width: 40, height: 40, radius: 8 }
    expect(cardLeft(hole, 400, WIN_SMALL)).toBe(EDGE)
  })
})

describe('cardTop', () => {
  it('360×640 pəncərədə alt tab hədəfi üçün kartı üstə yerləşdirir (above)', () => {
    const tabHole = holeFor({ x: 90, y: 574, width: 90, height: 66 }, 'rect', WIN_SMALL, 12)
    const cardHeight = 180
    const res = cardTop(tabHole, cardHeight, WIN_SMALL, INSETS_SMALL)
    expect(res).toEqual({
      top: tabHole.y - CARD_GAP - cardHeight,
      where: 'above',
    })
  })

  it('yuxarı-sol profil dairəsi üçün kartı alta yerləşdirir (below)', () => {
    const avatarHole = holeFor({ x: 16, y: 55, width: 44, height: 44 }, 'circle', WIN_PHONE, 12)
    const cardHeight = 180
    const res = cardTop(avatarHole, cardHeight, WIN_PHONE, INSETS_PHONE)
    expect(res).toEqual({
      top: avatarHole.y + avatarHole.height + CARD_GAP,
      where: 'below',
    })
  })

  it('nə alta, nə üstə sığmayan böyük hədəf üçün kartı aşağıya bərkidir (pinned)', () => {
    const hugeHole: Hole = { x: 0, y: 100, width: 360, height: 480, radius: 12 }
    const cardHeight = 180
    const res = cardTop(hugeHole, cardHeight, WIN_SMALL, INSETS_SMALL)
    expect(res).toEqual({
      top: WIN_SMALL.height - INSETS_SMALL.bottom - SAFE_GAP - cardHeight,
      where: 'pinned',
    })
  })
})

describe('holePath', () => {
  it('tam pəncərə düzbucaqlısı ilə başlayır və radius > 0 olduqda qövs (A) ehtiva edir', () => {
    const hole: Hole = { x: 10.333, y: 49.666, width: 56, height: 56, radius: 28 }
    const d = holePath(WIN_PHONE, hole)
    expect(d.startsWith('M0 0H390V844H0Z')).toBe(true)
    expect(d).toContain('A 28 28 0 0 1')
    // Rəqəmlər ən çox iki onluq mərtəbəyə yuvarlaqlaşdırılır.
    expect(d).not.toMatch(/\.\d{3,}/)
  })

  it('radius = 0 olduqda qövs olmadan düz xətlər qaytarır', () => {
    const hole: Hole = { x: 20, y: 40, width: 120, height: 60, radius: 0 }
    const d = holePath(WIN_SMALL, hole)
    expect(d.startsWith('M0 0H360V640H0Z')).toBe(true)
    expect(d).not.toContain('A')
    expect(d).toBe('M0 0H360V640H0Z M20 40H140V100H20Z')
  })
})

describe('keepMeasured', () => {
  it('null və sıfır ölçülü elementləri atır, qalanların sırasını qoruyur', () => {
    const steps = ['subjects', 'next', 'avatar', 'extra', 'last'] as const
    const rects: (Rect | null)[] = [
      { x: 90, y: 778, width: 90, height: 66 },
      null,
      { x: 16, y: 55, width: 0, height: 44 },
      { x: 16, y: 55, width: 44, height: 0 },
      { x: 16, y: 55, width: 44, height: 44 },
    ]
    const kept = keepMeasured(steps, rects)
    expect(kept).toEqual([
      { step: 'subjects', rect: { x: 90, y: 778, width: 90, height: 66 } },
      { step: 'last', rect: { x: 16, y: 55, width: 44, height: 44 } },
    ])
  })
})
