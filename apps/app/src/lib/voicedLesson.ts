/**
 * Səsli dərs ekranının saf məntiqi (React və native yoxdur): ünvan siyahısı, səhifədən gələn mesaj, vəziyyət, geri düyməsi.
 *
 * Dərs `karyeram-ders` saytındadır və birdəfəlik biletlə açılır: `lesson/ticket` → `.../app#t=<bilet>&l=<dərs>`. Bilet bir dəfə
 * işləyir, ona görə köhnə ünvan HEÇ VAXT yenidən yüklənmir: hər təkrar cəhd (`run`) yeni biletdir. Bilet və ünvan jurnala yazılmır.
 */

export const LESSON_ORIGIN = 'https://karyeram-ders.karyeram.workers.dev'

/** Yalnız dərs saytının ünvanı (dəqiq host; port, istifadəçi hissəsi və oxşar host keçmir). */
export function isLessonUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.startsWith(LESSON_ORIGIN)) return false
  const next = url.charAt(LESSON_ORIGIN.length)
  return next === '' || next === '/' || next === '?' || next === '#'
}

export function isLessonId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-z0-9]{1,16}$/i.test(id)
}

/* ───────────── Səhifədən gələn mesajlar ───────────── */

export type LessonMessage =
  | { type: 'back' } | { type: 'ready' } | { type: 'expired' }
  | { type: 'error'; code: string }
  | { type: 'fullscreen'; on: boolean }

/** Saytın xəta kodu → tətbiqin xəta kodu (`az.ts` `errors`). Siyahıda olmayan kod: `lesson_load`. */
const PAGE_ERRORS = new Map([
  ['ticket', 'ticket_invalid'], ['net', 'network'], ['load', 'lesson_load'], ['secure', 'lesson_webview_old'],
])
const MAX_MESSAGE = 2000

/** `onMessage` məlumatı (etibarsız giriş): yalnız dərs saytından gələn, tanınan formalı mesaj; qalanı `null`. */
export function parseLessonMessage(data: unknown, from: unknown): LessonMessage | null {
  if (typeof data !== 'string' || data.length > MAX_MESSAGE || !isLessonUrl(from)) return null
  let m: unknown
  try { m = JSON.parse(data) } catch { return null }
  if (typeof m !== 'object' || m === null) return null
  const { type, code, on } = m as { type?: unknown; code?: unknown; on?: unknown }
  if (type === 'back' || type === 'ready' || type === 'expired') return { type }
  if (type === 'error') return { type, code: (typeof code === 'string' && PAGE_ERRORS.get(code)) || 'lesson_load' }
  if (type === 'fullscreen' && typeof on === 'boolean') return { type, on }
  return null
}

/* ───────────── Vəziyyət ───────────── */

/** `idle`: ekran fokusda deyil. `ticket`: bilet alınır. `page`: WebView açılır. `ready`: dərs görünür. */
export type LessonPhase = 'idle' | 'ticket' | 'page' | 'ready' | 'failed'
export interface LessonState {
  phase: LessonPhase
  /** Cəhdin nömrəsi: hər biletdə artır, köhnə cəhdin gec gələn hadisəsi atılır. */
  run: number
  url: string | null
  error: string | null
  /** İstifadəçisiz alınan yeni biletlərin sayı (dövrə düşməsin). */
  renewals: number
  readyAt: number
}
export const LESSON_START: LessonState = { phase: 'idle', run: 0, url: null, error: null, renewals: 0, readyAt: 0 }

/** Bilet itəndə tətbiq özü yalnız bir dəfə yenisini alır, sonra "Yenidən cəhd et" göstərilir. */
export const MAX_RENEWALS = 1
/** Dərs bu qədər işləyibsə, növbəti itki yeni hadisə sayılır (hədd sıfırlanır). */
export const STABLE_MS = 60_000
/** Səhifə bu müddətdə `ready` göndərməsə xəta göstərilir. */
export const READY_TIMEOUT_MS = 30_000

export type LessonEvent =
  /** Ekrana gəlmək və ya "Yenidən cəhd et". */
  | { type: 'start' }
  /** Ekrandan çıxmaq: WebView sökülür, səs dayanır. */
  | { type: 'stop' }
  | { type: 'ticket'; run: number; url: string }
  | { type: 'ready'; run: number; at: number }
  /** Dərsin girişi itdi (vaxtı keçib, bilet qəbul olunmayıb, WebView prosesi dayanıb): yeni bilet lazımdır. */
  | { type: 'lost'; run: number; at: number; code: string }
  | { type: 'fail'; run: number; code: string }

const failed = (s: LessonState, code: string): LessonState => ({ ...s, phase: 'failed', url: null, error: code })
const nextTicket = (s: LessonState, renewals: number): LessonState => ({ phase: 'ticket', run: s.run + 1, url: null, error: null, renewals, readyAt: 0 })

export function lessonReducer(s: LessonState, e: LessonEvent): LessonState {
  if (e.type === 'start') return s.phase === 'idle' || s.phase === 'failed' ? nextTicket(s, 0) : s
  if (e.type === 'stop') return s.phase === 'idle' ? s : { ...LESSON_START, run: s.run }
  if (e.run !== s.run || s.phase === 'idle' || s.phase === 'failed') return s
  switch (e.type) {
    case 'ticket':
      if (s.phase !== 'ticket') return s
      return isLessonUrl(e.url) ? { ...s, phase: 'page', url: e.url } : failed(s, 'lesson_load')
    case 'ready':
      return s.phase === 'page' ? { ...s, phase: 'ready', readyAt: e.at } : s
    case 'lost': {
      if (s.phase === 'ticket') return s
      const used = s.phase === 'ready' && e.at - s.readyAt >= STABLE_MS ? 0 : s.renewals
      return used >= MAX_RENEWALS ? failed(s, e.code) : nextTicket(s, used + 1)
    }
    case 'fail':
      return failed(s, e.code)
  }
}

/** Mesajın vəziyyətə təsiri; `back` və `fullscreen` vəziyyəti dəyişmir (ekran özü işləyir). */
export function messageEvent(m: LessonMessage, run: number, at: number): LessonEvent | null {
  if (m.type === 'ready') return { type: 'ready', run, at }
  if (m.type === 'expired' || (m.type === 'error' && m.code === 'ticket_invalid')) return { type: 'lost', run, at, code: 'ticket_invalid' }
  if (m.type === 'error') return { type: 'fail', run, code: m.code }
  return null
}

const NO_RETRY = new Set(['unavailable', 'lesson_webview_old', 'lesson_not_found', 'forbidden', 'upgrade_required'])
export const canRetry = (code: string): boolean => !NO_RETRY.has(code)

/**
 * Android geri düyməsi. Bəzi dərslər (Word-dəki "Ribbon oyunu") brauzer tarixçəsinə addım yazır: geri əvvəlcə oyunu bağlayır.
 * `dirtyHistory`: dərs hazır olanda WebView-da artıq geri addım var idi, yəni altda boş və ya biletli ünvan qalıb: tarixçəyə
 * toxunulmur, ekrandan çıxılır.
 */
export function backAction(s: { ready: boolean; fullscreen: boolean; canGoBack: boolean; dirtyHistory: boolean }): 'exitFullscreen' | 'history' | 'leave' {
  if (!s.ready) return 'leave'
  if (s.fullscreen) return 'exitFullscreen'
  return s.canGoBack && !s.dirtyHistory ? 'history' : 'leave'
}

/* ───────────── Səhifəyə qoşulan skript ───────────── */

/**
 * 1) Tam ekranı xəbər verir (geri düyməsi əvvəlcə ondan çıxsın). 2) Tətbiq arxa plana keçəndə çalan səsi dayandırır, qayıdanda
 * həmin səsi davam etdirir: Android-də WebView bunu özü etmir, dərsin səs obyekti isə DOM-da deyil, ona görə `play` izlənir.
 */
export const BRIDGE_JS = `(function(){
if(window.__krAudio)return;
var list=[],held=[],M=window.HTMLMediaElement;
if(M){var play=M.prototype.play;M.prototype.play=function(){if(list.indexOf(this)<0)list.push(this);return play.apply(this,arguments)}}
window.__krAudio=function(on){
if(on){held.splice(0).forEach(function(a){try{var p=a.play();if(p&&p.catch)p.catch(function(){})}catch(e){}})}
else list.forEach(function(a){if(!a.paused&&!a.ended){a.pause();if(held.indexOf(a)<0)held.push(a)}})};
document.addEventListener('fullscreenchange',function(){try{window.ReactNativeWebView.postMessage(JSON.stringify({type:'fullscreen',on:!!document.fullscreenElement}))}catch(e){}});
})();true;`

export const audioCommand = (on: boolean): string => `window.__krAudio&&window.__krAudio(${on});true;`
export const EXIT_FULLSCREEN_JS = 'document.exitFullscreen&&document.exitFullscreen().catch(function(){});true;'

/* ───────────── Veb: yeni vərəq ───────────── */

export interface LessonTab { opener: unknown; closed: boolean; close: () => void; location: { replace: (url: string) => void } }

/** Xətanın kodu (`ApiFailure.code`); kodsuz xəta `internal`. */
export function failureCode(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code
  return typeof code === 'string' && code ? code : 'internal'
}

/**
 * Vebdə dərs yeni vərəqdə açılır (saytda çərçivə qadağandır). `open` ilk `await`-dən əvvəl, kliklə eyni anda çağırılır: bilet
 * gözlənilsə brauzer vərəqi bloklayardı. Uğurda `null`, əks halda xəta kodu.
 */
export async function openLessonTab(open: () => LessonTab | null, ticketUrl: () => Promise<string>): Promise<string | null> {
  const tab = open()
  if (!tab) return 'lesson_popup'
  try {
    const url = await ticketUrl()
    if (tab.closed) return null
    if (!isLessonUrl(url)) { tab.close(); return 'lesson_load' }
    tab.opener = null
    tab.location.replace(url)
    return null
  } catch (e) {
    tab.close()
    return failureCode(e)
  }
}
