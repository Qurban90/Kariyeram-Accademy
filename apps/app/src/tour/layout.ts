/**
 * Bələdçi turu (coach-mark) üçün saf həndəsi hesablamalar.
 * React və React Native-dən asılı deyil: təmiz funksiya kimi sınaqdan keçirilir.
 */

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Size {
  width: number
  height: number
}

export interface Insets {
  top: number
  bottom: number
}

export type Shape = 'rect' | 'circle'

export type Hole = Rect & { radius: number }

/** Hədəf ətrafındakı işıq pəncərəsinin əlavə boşluğu (px). */
export const HOLE_PAD = 6

/** İşıq pəncərəsi ilə izah kartı arasındakı məsafə (px). */
export const CARD_GAP = 12

/** Kartın ekranın sol və sağ kənarlarından minimum məsafəsi (px). */
export const EDGE = 16

/** Kartın yuxarı və aşağı təhlükəsiz sahədən minimum məsafəsi (px). */
export const SAFE_GAP = 8

/** Geniş ekranlarda izah kartının maksimum eni (px). */
export const CARD_MAX = 360

/** Rəqəmi ən çox iki onluq mərtəbəyə yuvarlaqlaşdırır (`-0` halını `0` edir). */
function fmt(v: number): string {
  const rounded = Math.round(v * 100) / 100
  return rounded === 0 ? '0' : String(rounded)
}

/**
 * Hədəf düzbucaqlısını hər tərəfdən `HOLE_PAD` qədər böyüdür, pəncərə sərhədlərinə sıxır
 * və formaya uyğun künc radiusunu hesablayır.
 */
export function holeFor(target: Rect, shape: Shape, win: Size, rectRadius: number): Hole {
  const winW = Math.max(0, win.width)
  const winH = Math.max(0, win.height)

  const left = Math.max(0, Math.min(winW, target.x - HOLE_PAD))
  const top = Math.max(0, Math.min(winH, target.y - HOLE_PAD))
  const right = Math.max(left, Math.min(winW, target.x + target.width + HOLE_PAD))
  const bottom = Math.max(top, Math.min(winH, target.y + target.height + HOLE_PAD))

  const width = right - left
  const height = bottom - top

  const baseRadius = shape === 'circle'
    ? Math.min(target.width, target.height) / 2 + HOLE_PAD
    : rectRadius
  const radius = Math.max(0, Math.min(baseRadius, Math.min(width, height) / 2))

  return { x: left, y: top, width, height, radius }
}

/** Pəncərə eninə görə izah kartının enini hesablayır. */
export function cardWidth(win: Size): number {
  return Math.max(0, Math.min(win.width - 2 * EDGE, CARD_MAX))
}

/**
 * İzah kartını işıq pəncərəsinin üfüqi mərkəzinə hizalayır və `[EDGE, win.width - EDGE - width]`
 * aralığında saxlayır; aralıq boşdursa `EDGE` qaytarır.
 */
export function cardLeft(hole: Hole, width: number, win: Size): number {
  const maxLeft = win.width - EDGE - width
  if (maxLeft < EDGE) return EDGE
  const centered = hole.x + hole.width / 2 - width / 2
  return Math.max(EDGE, Math.min(maxLeft, centered))
}

/**
 * İzah kartının şaquli yerini seçir: əvvəl hədəfin altında, yerləşməsə üstündə,
 * heç biri sığmasa aşağı təhlükəsiz sahəyə söykənmiş vəziyyətdə (`pinned`).
 */
export function cardTop(
  hole: Hole,
  cardHeight: number,
  win: Size,
  insets: Insets,
): { top: number; where: 'below' | 'above' | 'pinned' } {
  const maxBottom = win.height - insets.bottom - SAFE_GAP
  const below = hole.y + hole.height + CARD_GAP
  if (below + cardHeight <= maxBottom) {
    return { top: below, where: 'below' }
  }

  const above = hole.y - CARD_GAP - cardHeight
  if (above >= insets.top + SAFE_GAP) {
    return { top: above, where: 'above' }
  }

  return { top: maxBottom - cardHeight, where: 'pinned' }
}

/**
 * `fillRule="evenodd"` üçün SVG yolu: tam pəncərə düzbucaqlısı və içində kəsilmiş yuvarlaq pəncərə.
 * Radius 0 olduqda qövs (`A`) əvəzinə sadə düz xətlər qurulur.
 */
export function holePath(win: Size, hole: Hole): string {
  const w = Math.max(0, win.width)
  const h = Math.max(0, win.height)
  const outer = `M0 0H${fmt(w)}V${fmt(h)}H0Z`

  const x1 = hole.x
  const y1 = hole.y
  const x2 = hole.x + hole.width
  const y2 = hole.y + hole.height

  const maxHalf = Math.max(0, Math.min(hole.width, hole.height) / 2)
  const clampedR = Math.max(0, Math.min(hole.radius, maxHalf))
  const maxSafeR = Math.floor(maxHalf * 100) / 100
  const rNum = Math.min(Math.round(clampedR * 100) / 100, maxSafeR)

  if (rNum <= 0) {
    return `${outer} M${fmt(x1)} ${fmt(y1)}H${fmt(x2)}V${fmt(y2)}H${fmt(x1)}Z`
  }

  const r = fmt(rNum)
  const inner =
    `M${fmt(x1 + rNum)} ${fmt(y1)}`
    + `H${fmt(x2 - rNum)}`
    + `A ${r} ${r} 0 0 1 ${fmt(x2)} ${fmt(y1 + rNum)}`
    + `V${fmt(y2 - rNum)}`
    + `A ${r} ${r} 0 0 1 ${fmt(x2 - rNum)} ${fmt(y2)}`
    + `H${fmt(x1 + rNum)}`
    + `A ${r} ${r} 0 0 1 ${fmt(x1)} ${fmt(y2 - rNum)}`
    + `V${fmt(y1 + rNum)}`
    + `A ${r} ${r} 0 0 1 ${fmt(x1 + rNum)} ${fmt(y1)}Z`

  return `${outer} ${inner}`
}

/** Yalnız müsbət ölçülü (`width > 0` və `height > 0`) ölçülən addımları sırasını qoruyaraq saxlayır. */
export function keepMeasured<T>(
  steps: readonly T[],
  rects: readonly (Rect | null)[],
): { step: T; rect: Rect }[] {
  const out: { step: T; rect: Rect }[] = []
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]
    const rect = rects[i]
    if (step !== undefined && rect != null && rect.width > 0 && rect.height > 0) {
      out.push({ step, rect })
    }
  }
  return out
}
