import { describe, expect, it, vi } from 'vitest'
import { errors } from '../i18n/az'
import {
  BRIDGE_JS, LESSON_ORIGIN, LESSON_START, MAX_RENEWALS, STABLE_MS, audioCommand, backAction, canRetry, isLessonId, isLessonUrl, lessonReducer,
  messageEvent, openLessonTab, parseLessonMessage, type LessonEvent, type LessonState, type LessonTab,
} from './voicedLesson'

const URL1 = `${LESSON_ORIGIN}/app#t=${'a'.repeat(43)}&l=hw`
const play = (events: LessonEvent[], from: LessonState = LESSON_START) => events.reduce(lessonReducer, from)

describe('ünvan siyahısı (isLessonUrl)', () => {
  it('yalnız karyeram-ders ünvanı keçir', () => {
    for (const u of [URL1, LESSON_ORIGIN, `${LESSON_ORIGIN}/`, `${LESSON_ORIGIN}/app?x=1`, `${LESSON_ORIGIN}#x`]) expect(isLessonUrl(u), u).toBe(true)
  })
  it('oxşar host, istifadəçi hissəsi, port, başqa sxem və qeyri-sətir keçmir', () => {
    for (const u of [
      `${LESSON_ORIGIN}.evil.com/app`, `${LESSON_ORIGIN}@evil.com/`, `${LESSON_ORIGIN}\\@evil.com/`, `${LESSON_ORIGIN}:8443/app`,
      LESSON_ORIGIN.replace('https', 'http'), 'https://karyeram.workers.dev/', 'https://evil.com/?u=' + LESSON_ORIGIN, ' ' + URL1,
      'about:blank', 'javascript:alert(1)', 'file:///data/x', 'intent://x', 'data:text/html,x', '', null, undefined, 5, {},
    ]) expect(isLessonUrl(u), String(u)).toBe(false)
  })
  it('dərs ID-si: yalnız qısa latın hərfi və rəqəm', () => {
    for (const id of ['hw', 'w11', 'ac']) expect(isLessonId(id), id).toBe(true)
    for (const id of ['', '../x', 'a b', 'x'.repeat(17), undefined, ['hw']]) expect(isLessonId(id), String(id)).toBe(false)
  })
})

describe('səhifənin mesajı (parseLessonMessage)', () => {
  const msg = (o: unknown, url: unknown = `${LESSON_ORIGIN}/app`) => parseLessonMessage(typeof o === 'string' ? o : JSON.stringify(o), url)
  it('tanınan növlər', () => {
    expect(msg({ type: 'back' })).toEqual({ type: 'back' })
    expect(msg({ type: 'ready', extra: 1 })).toEqual({ type: 'ready' })
    expect(msg({ type: 'expired' })).toEqual({ type: 'expired' })
    expect(msg({ type: 'fullscreen', on: true })).toEqual({ type: 'fullscreen', on: true })
  })
  it('saytın xəta kodları (ticket, net, load, secure) tətbiqin koduna çevrilir, naməlum kod ekrana çıxmır', () => {
    const map = { ticket: 'ticket_invalid', net: 'network', load: 'lesson_load', secure: 'lesson_webview_old' }
    for (const [code, to] of Object.entries(map)) expect(msg({ type: 'error', code })).toEqual({ type: 'error', code: to })
    for (const code of ['<b>', 'constructor', '__proto__', 7, null, undefined]) expect(msg({ type: 'error', code })).toEqual({ type: 'error', code: 'lesson_load' })
  })
  it('zədəli, naməlum, uzun və ya yad səhifədən gələn mesaj atılır', () => {
    for (const s of ['', '{', 'null', '[]', '"back"', '5', { type: 'open', url: 'x' }, { type: ['back'] }, { type: 'fullscreen', on: 'yes' }, {}]) {
      expect(msg(s), JSON.stringify(s)).toBeNull()
    }
    expect(parseLessonMessage({ type: 'back' }, LESSON_ORIGIN)).toBeNull()
    expect(msg({ type: 'back', pad: 'x'.repeat(3000) })).toBeNull()
    expect(msg({ type: 'back' }, 'https://evil.com/')).toBeNull()
    expect(msg({ type: 'back' }, null)).toBeNull()
  })
})

describe('dərs ekranının vəziyyəti (lessonReducer)', () => {
  const ready = play([{ type: 'start' }, { type: 'ticket', run: 1, url: URL1 }, { type: 'ready', run: 1, at: 1000 }])

  it('normal yol: bilet → səhifə → hazır', () => {
    const a = play([{ type: 'start' }])
    expect(a).toMatchObject({ phase: 'ticket', run: 1, url: null, error: null })
    const b = play([{ type: 'ticket', run: 1, url: URL1 }], a)
    expect(b).toMatchObject({ phase: 'page', run: 1, url: URL1 })
    expect(ready).toMatchObject({ phase: 'ready', run: 1, url: URL1 })
  })
  it('server yad ünvan qaytarsa səhifə açılmır', () => {
    expect(play([{ type: 'start' }, { type: 'ticket', run: 1, url: 'https://evil.com/app' }])).toMatchObject({ phase: 'failed', url: null, error: 'lesson_load' })
  })
  it('köhnə cəhdin hadisələri nəzərə alınmır', () => {
    const s = play([{ type: 'start' }, { type: 'stop' }, { type: 'start' }])
    expect(s.run).toBe(2)
    expect(lessonReducer(s, { type: 'ticket', run: 1, url: URL1 })).toBe(s)
    expect(lessonReducer(s, { type: 'fail', run: 1, code: 'network' })).toBe(s)
    expect(lessonReducer(s, { type: 'lost', run: 1, at: 0, code: 'ticket_invalid' })).toBe(s)
  })
  it('bilet itəndə (vaxtı keçib, WebView prosesi dayanıb) köhnə ünvan yenidən yüklənmir: yeni bilet alınır', () => {
    const s = lessonReducer(ready, { type: 'lost', run: 1, at: 2000, code: 'ticket_invalid' })
    expect(s).toMatchObject({ phase: 'ticket', run: 2, url: null })
  })
  it('özü yalnız bir dəfə yeni bilet alır, sonra xəta və düymə göstərilir', () => {
    expect(MAX_RENEWALS).toBe(1)
    const page = play([{ type: 'start' }, { type: 'ticket', run: 1, url: URL1 }])
    const again = play([{ type: 'lost', run: 1, at: 1, code: 'ticket_invalid' }, { type: 'ticket', run: 2, url: URL1 }], page)
    expect(again.phase).toBe('page')
    expect(lessonReducer(again, { type: 'lost', run: 2, at: 2, code: 'ticket_invalid' })).toMatchObject({ phase: 'failed', url: null, error: 'ticket_invalid' })
  })
  it('hazır → itdi → hazır → itdi döngüsü də dayanır', () => {
    const s = play([
      { type: 'lost', run: 1, at: 1100, code: 'ticket_invalid' }, { type: 'ticket', run: 2, url: URL1 }, { type: 'ready', run: 2, at: 1200 },
      { type: 'lost', run: 2, at: 1300, code: 'ticket_invalid' },
    ], ready)
    expect(s).toMatchObject({ phase: 'failed', error: 'ticket_invalid' })
  })
  it('dərs uzun müddət işləyibsə hədd sıfırlanır', () => {
    const worn: LessonState = { ...ready, renewals: MAX_RENEWALS }
    expect(lessonReducer(worn, { type: 'lost', run: 1, at: 1000 + STABLE_MS, code: 'ticket_invalid' })).toMatchObject({ phase: 'ticket', renewals: 1 })
  })
  it('xəta → təkrar cəhd yeni bilet alır', () => {
    const f = play([{ type: 'start' }, { type: 'ticket', run: 1, url: URL1 }, { type: 'fail', run: 1, code: 'lesson_timeout' }])
    expect(f).toMatchObject({ phase: 'failed', url: null, error: 'lesson_timeout' })
    expect(lessonReducer(f, { type: 'start' })).toMatchObject({ phase: 'ticket', run: 2, error: null, renewals: 0 })
  })
  it('ekrandan çıxanda ünvan silinir (WebView sökülür, səs dayanır); gec gələn hadisə onu diriltmir', () => {
    const s = lessonReducer(ready, { type: 'stop' })
    expect(s).toMatchObject({ phase: 'idle', url: null })
    expect(lessonReducer(s, { type: 'ready', run: 1, at: 5 })).toBe(s)
    expect(lessonReducer(s, { type: 'ticket', run: 1, url: URL1 })).toBe(s)
    expect(lessonReducer(s, { type: 'fail', run: 1, code: 'network' })).toBe(s)
  })
  it('işləyən dərsdə ikinci "start" onu yenidən başlatmır', () => {
    expect(lessonReducer(ready, { type: 'start' })).toBe(ready)
  })
})

describe('mesajdan hadisə (messageEvent)', () => {
  it('expired və bilet xətası yeni bilet istəyir, qalan xəta ekranda göstərilir', () => {
    expect(messageEvent({ type: 'ready' }, 3, 9)).toEqual({ type: 'ready', run: 3, at: 9 })
    expect(messageEvent({ type: 'expired' }, 3, 9)).toEqual({ type: 'lost', run: 3, at: 9, code: 'ticket_invalid' })
    expect(messageEvent({ type: 'error', code: 'ticket_invalid' }, 3, 9)).toEqual({ type: 'lost', run: 3, at: 9, code: 'ticket_invalid' })
    for (const code of ['network', 'lesson_load', 'lesson_webview_old']) expect(messageEvent({ type: 'error', code }, 3, 9)).toEqual({ type: 'fail', run: 3, code })
    expect(messageEvent({ type: 'back' }, 3, 9)).toBeNull()
    expect(messageEvent({ type: 'fullscreen', on: true }, 3, 9)).toBeNull()
  })
})

describe('Android geri düyməsi (backAction)', () => {
  const s = { ready: true, fullscreen: false, canGoBack: false, dirtyHistory: false }
  it('tam ekran → tam ekrandan çıx; səhifə tarixçəsi (Ribbon oyunu) → bir addım geri; qalanda ekrandan çıx', () => {
    expect(backAction(s)).toBe('leave')
    expect(backAction({ ...s, fullscreen: true })).toBe('exitFullscreen')
    expect(backAction({ ...s, fullscreen: true, canGoBack: true })).toBe('exitFullscreen')
    expect(backAction({ ...s, canGoBack: true })).toBe('history')
  })
  it('dərs hazır deyilsə və ya dərsin altında başqa səhifə (boş, biletli ünvan) varsa geri getmir, ekrandan çıxır', () => {
    expect(backAction({ ...s, ready: false, canGoBack: true })).toBe('leave')
    expect(backAction({ ...s, ready: false, fullscreen: true })).toBe('leave')
    expect(backAction({ ...s, canGoBack: true, dirtyHistory: true })).toBe('leave')
  })
})

describe('xəta mətnləri', () => {
  it('işlənən hər kodun Azərbaycan dilində mətni var', () => {
    for (const c of ['lesson_not_found', 'ticket_invalid', 'lesson_load', 'lesson_timeout', 'lesson_popup', 'lesson_webview_old', 'network', 'unavailable', 'forbidden', 'rate_limited']) {
      expect(errors[c], c).toBeTruthy()
    }
  })
  it('təkrarı mənasız olan xətada "Yenidən cəhd et" göstərilmir', () => {
    for (const c of ['network', 'lesson_load', 'ticket_invalid', 'lesson_timeout']) expect(canRetry(c), c).toBe(true)
    for (const c of ['unavailable', 'lesson_webview_old', 'lesson_not_found', 'forbidden']) expect(canRetry(c), c).toBe(false)
  })
})

describe('səhifəyə qoşulan körpü (BRIDGE_JS)', () => {
  /** Saxta səhifə: brauzer obyektləri parametr kimi verilir. */
  function page() {
    class Media {
      paused = true
      ended = false
      play() { this.paused = false; return Promise.resolve() }
      pause() { this.paused = true }
    }
    const sent: string[] = []
    const on: Record<string, () => void> = {}
    const doc = { fullscreenElement: null as unknown, addEventListener: (k: string, f: () => void) => { on[k] = f } }
    const win: Record<string, unknown> = { ReactNativeWebView: { postMessage: (s: string) => sent.push(s) }, HTMLMediaElement: Media }
    const run = (js: string) => { new Function('window', 'document', js)(win, doc) }
    run(BRIDGE_JS)
    return { Media, sent, on, doc, run }
  }
  it('tətbiq arxa plana keçəndə çalan səs dayanır, qayıdanda yalnız o davam edir', async () => {
    const p = page()
    const a = new p.Media(), b = new p.Media()
    await a.play(); await b.play(); b.pause()
    p.run(audioCommand(false))
    expect([a.paused, b.paused]).toEqual([true, true])
    p.run(audioCommand(true))
    expect([a.paused, b.paused]).toEqual([false, true])
  })
  it('iki dəfə qoşulsa da işləyir; körpü yoxdursa əmr xəta atmır', async () => {
    const p = page()
    p.run(BRIDGE_JS)
    const a = new p.Media()
    await a.play()
    p.run(audioCommand(false))
    expect(a.paused).toBe(true)
    expect(() => new Function('window', 'document', audioCommand(false))({}, {})).not.toThrow()
  })
  it('tam ekran dəyişəndə tətbiqə xəbər verir', () => {
    const p = page()
    p.doc.fullscreenElement = {}
    p.on.fullscreenchange!()
    p.doc.fullscreenElement = null
    p.on.fullscreenchange!()
    expect(p.sent.map((s) => parseLessonMessage(s, LESSON_ORIGIN))).toEqual([{ type: 'fullscreen', on: true }, { type: 'fullscreen', on: false }])
  })
})

describe('vebdə yeni vərəq (openLessonTab)', () => {
  const tab = () => ({ opener: {} as unknown, closed: false, close: vi.fn(), location: { replace: vi.fn() } })
  it('vərəq biletdən əvvəl, kliklə eyni anda açılır (brauzer bloklamasın)', async () => {
    const order: string[] = []
    const w = tab()
    const p = openLessonTab(() => { order.push('tab'); return w }, async () => { order.push('ticket'); return URL1 })
    expect(order[0]).toBe('tab')
    await expect(p).resolves.toBeNull()
    expect(w.location.replace).toHaveBeenCalledWith(URL1)
    expect(w.opener).toBeNull()
  })
  it('brauzer vərəqi blokladısa bilet xərclənmir', async () => {
    const ticket = vi.fn(async () => URL1)
    await expect(openLessonTab(() => null, ticket)).resolves.toBe('lesson_popup')
    expect(ticket).not.toHaveBeenCalled()
  })
  it('bilet alınmadısa və ya ünvan yaddırsa boş vərəq bağlanır', async () => {
    const a = tab()
    await expect(openLessonTab(() => a, async () => { throw Object.assign(new Error('x'), { code: 'forbidden' }) })).resolves.toBe('forbidden')
    expect(a.close).toHaveBeenCalled()
    const b = tab()
    await expect(openLessonTab(() => b, async () => 'https://evil.com/')).resolves.toBe('lesson_load')
    expect(b.close).toHaveBeenCalled()
    expect(b.location.replace).not.toHaveBeenCalled()
  })
  it('istifadəçi vərəqi özü bağlayıbsa heç nə olmur', async () => {
    const w: LessonTab & { closed: boolean } = tab()
    await expect(openLessonTab(() => w, async () => { w.closed = true; return URL1 })).resolves.toBeNull()
    expect(w.location.replace).not.toHaveBeenCalled()
  })
})
