/**
 * Fənn otağının vəziyyət qərarları: UI-dan ayrılmış saf funksiyalar.
 * "Özünü yoxla" bölməsinin vəziyyəti və "Öyrən" bölməsində dərs olmadıqda göstəriləcək boş hal burada müəyyən edilir.
 */

export type CheckState = 'ready' | 'empty' | 'failed'

/**
 * "Özünü yoxla" bölməsinin vəziyyəti:
 * - mövzu varsa (arxa plan yenilənməsi xəta versə belə) — 'ready';
 * - mövzu yoxdursa və yükləmə xəta veribsə — 'failed';
 * - mövzu yoxdursa və xəta yoxdursa — 'empty'.
 */
export function checkState(topicCount: number, hasError: boolean): CheckState {
  if (topicCount > 0) return 'ready'
  return hasError ? 'failed' : 'empty'
}

export type LearnEmpty = 'toCheck' | 'toSubjects' | 'none'

/**
 * "Öyrən" bölməsində material olmadıqda göstəriləcək boş vəziyyət:
 * - mövzu varsa — 'toCheck' (testə yönləndir);
 * - mövzu yoxdursa və mövzu sorğusu xəta veribsə — 'none' (test olub-olmadığı bilinmir, izah və əməl verilmir);
 * - mövzu yoxdursa və xəta yoxdursa — 'toSubjects' (digər fənlərə yönləndir).
 */
export function learnEmpty(topicCount: number, topicsFailed: boolean): LearnEmpty {
  if (topicCount > 0) return 'toCheck'
  return topicsFailed ? 'none' : 'toSubjects'
}

/** Otaq açılanda göstərilən bölmə: konspekt və ya səsli dərs varsa "Öyrən", yoxdursa "Özünü yoxla". */
export function defaultTab(konspekts: number, voiced: number): 'learn' | 'check' {
  return konspekts + voiced > 0 ? 'learn' : 'check'
}

export type LearnState = 'ready' | 'loading' | 'failed' | 'empty'

/** "Öyrən" bölməsi: `count` = konspekt + səsli dərs. "Tezliklə əlavə olunacaq" yalnız ikisi də boş və xətasız olanda yazılır. */
export function learnState(count: number, loading: boolean, hasError: boolean): LearnState {
  if (count > 0) return 'ready'
  return loading ? 'loading' : hasError ? 'failed' : 'empty'
}
