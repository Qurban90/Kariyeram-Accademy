/**
 * Bələdçi turu (coach-mark) üçün hədəf qeydiyyatı.
 * Komponentlər öz görünüş istinadlarını `useTourTarget` ilə qeydiyyata salır,
 * tur isə ekranda görünən hədəfin koordinatlarını `measureTarget` ilə ölçür.
 */
import { useCallback, type ComponentRef } from 'react'
import type { View } from 'react-native'

export type TourTarget = 'subjects' | 'feed' | 'avatar'
export interface TourRect { x: number; y: number; width: number; height: number }

/** Ölçülə bilən görünüş instansiyası (RN 0.88-də `View` funksional komponentdir). */
type Measurable = Pick<ComponentRef<typeof View>, 'measureInWindow'>

/** Hər hədəf adı üçün hazırda qoşulu olan görünüşlərin siyahısı (gizli tablar da burada ola bilər). */
const registry = new Map<TourTarget, Set<Measurable>>()

function intersectsWindow(
  x: number,
  y: number,
  width: number,
  height: number,
  win: { width: number; height: number },
): boolean {
  return (
    win.width > 0
    && win.height > 0
    && Number.isFinite(x)
    && Number.isFinite(y)
    && Number.isFinite(width)
    && Number.isFinite(height)
    && width > 0
    && height > 0
    && x < win.width
    && y < win.height
    && x + width > 0
    && y + height > 0
  )
}

/**
 * Görünüşü bələdçi turu hədəfi kimi qeydiyyata alan sabit `ref` geri çağırışı qaytarır.
 * React 19 təmizləmə funksiyası ilə komponent ayrıldıqda hədəf siyahıdan çıxarılır.
 */
export function useTourTarget(id: TourTarget | null): (node: Measurable | null) => void | (() => void) {
  return useCallback((node: Measurable | null) => {
    if (id === null || !node) return
    let set = registry.get(id)
    if (!set) {
      set = new Set()
      registry.set(id, set)
    }
    set.add(node)
    return () => {
      const current = registry.get(id)
      if (!current) return
      current.delete(node)
      if (current.size === 0) registry.delete(id)
    }
  }, [id])
}

/**
 * Verilmiş hədəf üçün qeydiyyatda olan bütün görünüşləri ölçür və pəncərə ilə kəsişən,
 * ölçüsü sıfırdan böyük olan ilk görünüşün (Set sırası ilə) düzbucaqlısını qaytarır.
 * Gizli tab ekranları 0×0 verdiyi üçün atlanır; uyğun görünüş yoxdursa və ya vaxt bitərsə `null` qaytarır.
 */
export function measureTarget(
  id: TourTarget,
  win: { width: number; height: number },
  timeoutMs = 300,
): Promise<TourRect | null> {
  const set = registry.get(id)
  if (!set || set.size === 0) return Promise.resolve(null)

  interface Entry {
    node: Measurable
    settled: boolean
    rect: TourRect | null
  }
  const entries = Array.from(set, (node): Entry => ({ node, settled: false, rect: null }))

  return new Promise<TourRect | null>((resolve) => {
    let finished = false
    let dispatched = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const finish = (rect: TourRect | null) => {
      if (finished) return
      finished = true
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      resolve(rect)
    }

    // Set sırası ilə yoxlayırıq: öndəki hələ cavab verməyibsə gözləyirik, əks halda ilk uyğun olanı qaytarırıq.
    const check = () => {
      if (finished || !dispatched) return
      for (const entry of entries) {
        if (!entry.settled) return
        if (entry.rect) {
          finish(entry.rect)
          return
        }
      }
      finish(null)
    }

    for (const entry of entries) {
      try {
        entry.node.measureInWindow((x, y, width, height) => {
          if (entry.settled) return
          entry.settled = true
          if (intersectsWindow(x, y, width, height, win)) {
            entry.rect = { x, y, width, height }
          }
          check()
        })
      } catch {
        if (!entry.settled) {
          entry.settled = true
        }
      }
    }

    dispatched = true
    check()

    if (!finished) {
      timer = setTimeout(() => {
        const first = entries.find((e) => e.rect !== null)?.rect ?? null
        finish(first)
      }, timeoutMs)
    }
  })
}

let replayRequested = false
/** Profildəki "Tətbiq təlimatını təkrar izlə": Əsas ekran növbəti fokusda turu bir dəfə, statusdan asılı olmadan açır. */
export function requestTourReplay(): void { replayRequested = true }
/** Bayrağı oxuyur və sıfırlayır (bir dəfəlik). */
export function takeTourReplay(): boolean { const r = replayRequested; replayRequested = false; return r }
