/**
 * Toxunuş titrəməsi (yalnız telefonda). Modul çağırış anında və qorunaraq yüklənir: cihazda native hissə
 * yoxdursa və ya titrəmə söndürülübsə tətbiq dayanmır, sadəcə titrəmə olmur.
 */
import { Platform } from 'react-native'

type Lib = typeof import('expo-haptics')
let lib: Lib | null | undefined

function load(): Lib | null {
  if (Platform.OS === 'web') return null
  if (lib === undefined) {
    try { lib = require('expo-haptics') as Lib } catch { lib = null }
  }
  return lib
}

/** Variant seçiləndə yüngül toxunuş. */
export function tapSelect(): void {
  try { void load()?.selectionAsync().catch(() => {}) } catch { /* titrəmə mütləq deyil */ }
}

/** Cavabın nəticəsi: düz və səhv üçün fərqli titrəmə (rəngdən və səsdən asılı olmayan üçüncü siqnal). */
export function tapResult(correct: boolean): void {
  try {
    const h = load()
    void h?.notificationAsync(correct ? h.NotificationFeedbackType.Success : h.NotificationFeedbackType.Error).catch(() => {})
  } catch { /* titrəmə mütləq deyil */ }
}

/** Uzun basma ilə menyu açılanda orta güclü toxunuş. */
export function tapLong(): void {
  try {
    const h = load()
    void h?.impactAsync(h.ImpactFeedbackStyle.Medium).catch(() => {})
  } catch { /* titrəmə mütləq deyil */ }
}
