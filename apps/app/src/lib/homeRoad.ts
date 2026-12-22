/**
 * Əsas ekrandakı mövzu yolunun həndəsəsi (saf): düyünlər növbə ilə solda və sağda durur, aralarında ilan kimi
 * dönən yol keçir. "Sən buradasan" düyünü həmişə soldadır: fənər sağdadır və işıq loqodakı kimi sola-aşağı düşür.
 */
export const ROAD = { row: 108, node: 44, turn: 20, width: 8 } as const

export interface RoadPoint { x: number; y: number; side: 'left' | 'right' }
export interface RoadLayout {
  points: RoadPoint[]
  height: number
  /** Bütün yolun SVG xətti. */
  all: string
  /** Keçilmiş hissə (başlanğıcdan "buradasan" düyününə qədər); keçilən yoxdursa `null`. */
  passed: string | null
}

const n1 = (v: number) => Math.round(v * 10) / 10

/**
 * `count` düyün, `current` "buradasan" düyününün sırası (yoxdursa -1: hamısı mənimsənib, bütün yol keçilib).
 * `before`/`after`: pəncərədən əvvəl və sonra da mövzu var, yol yuxarıdan gəlir və aşağı davam edir.
 */
export function roadLayout(o: { count: number; current: number; width: number; before?: boolean; after?: boolean }): RoadLayout {
  const { count, current, width } = o
  const half = ROAD.node / 2
  const height = count * ROAD.row
  if (count <= 0 || width < ROAD.node * 2) return { points: [], height: Math.max(0, height), all: '', passed: null }
  const anchor = current >= 0 ? current : 0
  const points: RoadPoint[] = []
  for (let k = 0; k < count; k++) {
    const left = (k - anchor) % 2 === 0
    points.push({ x: left ? half : width - half, y: k * ROAD.row + ROAD.row / 2, side: left ? 'left' : 'right' })
  }
  const draw = (to: number, tail: boolean): string => {
    const first = points[0]!
    let d = `M${n1(first.x)} ${o.before ? 0 : n1(first.y)}`
    if (o.before) d += `V${n1(first.y)}`
    for (let k = 0; k < to; k++) {
      const a = points[k]!, b = points[k + 1]!
      const yb = (k + 1) * ROAD.row
      const dir = b.x > a.x ? 1 : -1
      d += `V${yb - ROAD.turn}Q${n1(a.x)} ${yb} ${n1(a.x + dir * ROAD.turn)} ${yb}H${n1(b.x - dir * ROAD.turn)}Q${n1(b.x)} ${yb} ${n1(b.x)} ${yb + ROAD.turn}V${n1(b.y)}`
    }
    if (tail) d += `V${height}`
    return d
  }
  const all = draw(count - 1, !!o.after)
  const end = current >= 0 ? current : count - 1
  const passed = current < 0 ? draw(end, !!o.after) : end > 0 || o.before ? draw(end, false) : null
  return { points, height, all, passed }
}

/**
 * Fənər şüası: zirvəsi fənərdə (`ax`,`ay`), oturacağı hədəf düyünün ətrafında olan düz üçbucaq (loqodakı kimi).
 * `spread` oturacağın yarım eni, `reach` hədəfdən o tərəfə nə qədər uzanır. Nöqtələr SVG `points` sətridir.
 */
export function beamPoints(ax: number, ay: number, tx: number, ty: number, spread = 46, reach = 30): string {
  const dx = tx - ax, dy = ty - ay
  const len = Math.hypot(dx, dy)
  if (!(len > 0)) return ''
  const ux = dx / len, uy = dy / len
  const fx = tx + ux * reach, fy = ty + uy * reach
  return `${n1(ax)},${n1(ay)} ${n1(fx - uy * spread)},${n1(fy + ux * spread)} ${n1(fx + uy * spread)},${n1(fy - ux * spread)}`
}
