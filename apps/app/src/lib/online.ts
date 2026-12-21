/**
 * Bağlantı vəziyyəti (D-303), yeni native paket olmadan (məhsul qaydası 11: NetInfo yoxdur).
 *
 * Telefonda vəziyyət sorğuların nəticəsindən çıxarılır: şəbəkə səviyyəsində xəta (`fetch` cavab almadan düşür, `network`
 * ApiFailure-ın eyni təsnifatı) "şübhə" yaradır, şübhədən ən azı `NET.confirmGapMs` sonra ikinci şəbəkə xətası "oflayn"
 * edir. İstənilən HTTP cavabı (4xx/5xx da: deməli internet var) dərhal "onlayn" edir. Vebdə brauzerin `offline` hadisəsi
 * də dərhal oflayn edir. Oflayndıqca və tətbiq ön plandadırsa eyni Supabase hostuna yüngül yoxlama sorğusu gedir
 * (10 s → 20 s → 30 s); arxa planda dayanır; ilk uğur onlayn edir.
 *
 * Qoruyucu prinsip: bu vəziyyət yalnız zolağı göstərir və internet qayıdanda sorğuları yeniləyir. react-query heç vaxt
 * "oflayn" sayılmır (`queryClient.ts`), yəni səhv "oflayn" təxmini heç bir sorğunu dayandırmır.
 *
 * Bu fayl saf qalır (react-native, expo, config idxal etmir): `api.ts`/`queries.ts` testləri onu node-da yükləyir.
 * Yoxlama sorğusu və AppState/brauzer hadisələri `OfflineBanner.tsx`-də `connectivity.attach` ilə qoşulur.
 */
import { useSyncExternalStore } from 'react'

export type NetState = 'online' | 'suspect' | 'offline'
/** Sorğunun nəticəsi: `ok` = HTTP cavabı gəldi, `fail` = şəbəkə səviyyəsində xəta. Ləğv və vaxt aşımı sayılmır. */
export type NetEvent = 'ok' | 'fail'
/** Yoxlama sorğusunun nəticəsi: `unknown` = vaxt aşımı (yavaş şəbəkə ola bilər, oflayn sübutu deyil). */
export type ProbeResult = NetEvent | 'unknown'

export const NET = {
  /** Şübhədən sonra ikinci xəta yalnız bu qədər sonra gələrsə oflayn sayılır (eyni anda düşən paralel sorğular bir sübutdur). */
  confirmGapMs: 1_500,
  /** Şübhə yarananda təsdiq yoxlaması bu qədər sonra gedir. */
  confirmDelayMs: 2_000,
  /** Oflaynda yoxlama aralığı: 10 s-dən başlayır, hər uğursuz yoxlamada +10 s, ən çox 30 s. */
  probeFirstMs: 10_000,
  probeStepMs: 10_000,
  probeMaxMs: 30_000,
  /** Bir yoxlama sorğusunun vaxt limiti (OfflineBanner işlədir). */
  probeTimeoutMs: 8_000,
  /**
   * Qoruyucu: platformanın yoxlaması `probeTimeoutMs + probeGraceMs` ərzində bitməsə (native `fetch` ləğvə cavab
   * vermədi) nəticə "naməlum" sayılır, yoxlama növbəsi ilişib qalmır.
   */
  probeGraceMs: 2_000,
  /** Şübhənin ömrü: bundan köhnə şübhədən sonra gələn xəta oflayn etmir, yeni şübhə başladır. */
  suspectTtlMs: 60_000,
} as const

export type NetModel = { state: NetState; suspectSince: number | null }
export const NET_START: NetModel = { state: 'online', suspectSince: null }

/** Vəziyyət qaydası (saf). Dəyişiklik yoxdursa eyni obyekti qaytarır. */
export function netAfter(m: NetModel, ev: NetEvent | 'browser_offline', now: number): NetModel {
  if (ev === 'ok') return m.state === 'online' ? m : NET_START
  if (ev === 'browser_offline') return m.state === 'offline' ? m : { state: 'offline', suspectSince: null }
  if (m.state === 'online') return { state: 'suspect', suspectSince: now }
  if (m.state === 'suspect') {
    // Köhnə (və ya tarixsiz) şübhə sübut deyil: təsdiq yoxlaması naməlum qalıbsa, çox sonra gələn təsadüfi xəta
    // zolağı dərhal açmasın, yeni şübhə başlasın.
    if (m.suspectSince === null || now - m.suspectSince > NET.suspectTtlMs || now < m.suspectSince) return { state: 'suspect', suspectSince: now }
    if (now - m.suspectSince >= NET.confirmGapMs) return { state: 'offline', suspectSince: null }
  }
  return m
}

/** Növbəti yoxlama aralığı (saf): null → 10 s, sonra +10 s, ən çox 30 s. */
export function nextProbeDelay(prev: number | null): number {
  return prev === null ? NET.probeFirstMs : Math.min(prev + NET.probeStepMs, NET.probeMaxMs)
}

/**
 * Ləğv olunmuş sorğunun mətni. Brauzer: `AbortError: …`. Telefonda qlobal `fetch` `expo/fetch`-dir: ləğvdə adı
 * `Error` olan `FetchError` atır (postgrest-js: `Error: fetch failed: …`). Mətn iki cürdür: siqnal başlanğıcdan
 * əvvəl ləğv olunubsa `The operation was aborted.` (`fetch.ts`), sorğu gedərkən ləğv olunubsa native
 * `FetchRequestCanceledException`: `Fetch request has been canceled` (Android `FetchExceptions.kt`, iOS `FetchExceptions.swift`).
 */
const ABORT_TEXT_RE = /AbortError|operation was aborted|fetch request has been canceled/i

/**
 * Birbaşa (PostgREST) oxumanın nəticəsi (saf). HTTP cavabı gəlibsə (xəta olsa da) `ok`; şəbəkə xətası (`dbFailure` →
 * `network`) `fail`; ləğv olunmuş sorğu (status 0 ilə gəlir, ad telefonda `AbortError` deyil) heç nə sübut etmir: null.
 */
export function readOutcome(error: { message?: string } | null | undefined, status: number | undefined, network: boolean): NetEvent | null {
  if (!error || (typeof status === 'number' && status > 0)) return 'ok'
  if (ABORT_TEXT_RE.test(error.message ?? '')) return null
  return network ? 'fail' : null
}

/**
 * Sorğu ləğv olunubmu (vaxt aşımı və ya əl ilə). Əsas sübut öz siqnalımızdır: telefonda `expo/fetch` ləğvdə adı
 * `Error` olan xəta atır, ona görə yalnız `e.name === 'AbortError'`-ə baxmaq vaxt aşımını şəbəkə xətası sayırdı.
 */
export function wasAborted(e: unknown, signal?: { aborted?: boolean } | null): boolean {
  if (signal?.aborted === true) return true
  const err = e as { name?: unknown; message?: unknown } | null | undefined
  return err?.name === 'AbortError' || (typeof err?.message === 'string' && ABORT_TEXT_RE.test(err.message))
}

/** Yoxlama sorğusunun xətası (saf): ləğv/vaxt aşımı → `unknown` (yavaş şəbəkə ola bilər), qalanı → `fail`. */
export function probeFailure(e: unknown, signal?: { aborted?: boolean } | null): ProbeResult {
  return wasAborted(e, signal) ? 'unknown' : 'fail'
}

/** `dbFailure`-ın şəbəkə qaydası ilə eyni (status 0; statussuz və kodsuzsa mətndən). */
const NETWORK_TEXT_RE = /failed to fetch|network|load failed|fetch ?error|connection|offline|internet/i

/**
 * Supabase oxumasının nəticəsini bağlantı göstəricisinə bildirir (`rows()` ilə eyni qayda). `auth.tsx` profil oxuması
 * və `appStatus.ts` (açılışda) üçün: soyuq açılış oflayndırsa zolaq görünsün. Heç vaxt xəta atmır, davranışı dəyişmir.
 */
export function noteRead(error: { message?: string; code?: string } | null | undefined, status: number | undefined): void {
  try {
    const network = !!error && (status === 0 || (!status && !error.code && NETWORK_TEXT_RE.test(error.message ?? '')))
    noteNet(readOutcome(error, status, network))
  } catch { /* göstərici sorğunu pozmamalıdır */ }
}

/** `probing`: istifadəçinin özü başlatdığı ("Yenidən yoxla") yoxlama gedir; avtomatik yoxlamalar zolaqda görünmür. */
export type NetSnapshot = { state: NetState; probing: boolean }

export interface Timers {
  now: () => number
  setTimer: (f: () => void, ms: number) => unknown
  clearTimer: (h: unknown) => void
}

/** Platformanın verdiyi hissə: yoxlama sorğusu. `signal` ləğv olunsa (yoxlama köhnəlib) sorğu dayandırılmalıdır. */
export interface NetRuntime { probe: (signal?: AbortSignal) => Promise<ProbeResult> }

/**
 * Yoxlamanın növü. `auto`: planlayıcının taymeri; `forced`: vəziyyət dəyişə bilər (brauzerin `online` hadisəsi, ön
 * plana qayıdış), köhnə avtomatik yoxlamanı əvəz edir; `manual`: "Yenidən yoxla" (həm əvəz edir, həm zolaqda görünür).
 */
export type ProbeKind = 'auto' | 'forced' | 'manual'

/**
 * Yeni yoxlama gedən yoxlamanı əvəz edirmi (saf). `manual` (istifadəçi basıb) gedən `auto`/`forced`-i, `forced`
 * (vəziyyət dəyişə bilər) gedən `auto`-nu əvəz edir. `auto` heç nəyi əvəz etmir; eyni növ təkrarlanmır.
 */
export function replaces(next: ProbeKind, running: ProbeKind): boolean {
  if (next === 'manual') return running !== 'manual'
  if (next === 'forced') return running === 'auto'
  return false
}

/** `cancel`: sorğunu ləğv edir, qoruyucu taymeri təmizləyir və nəticəni dərhal "naməlum" edir (`done` gecikmir). */
type Flight = { kind: ProbeKind; cancel: () => void; done: Promise<void> }

/**
 * Vəziyyət + yoxlama planlayıcısı. Saat və taymer kənardan verilir (testdə saxta). `attach` olunmayıbsa (test, zolaq
 * qoşulmayıb) heç bir yoxlama getmir, yalnız vəziyyət hesablanır.
 *
 * Eyni anda ən çox bir yoxlama gedir. Gedən yoxlama köhnəlir (nəticəsi atılır, sorğusu ləğv olunur): real sorğu
 * onlayn sübut edəndə, tətbiq arxa plana keçəndə, platforma ayrılanda, `forced`/`manual` yoxlama onu əvəz edəndə.
 */
export function createConnectivity(timers: Timers) {
  let model: NetModel = NET_START
  let snap: NetSnapshot = { state: 'online', probing: false }
  let foreground = true
  let runtime: NetRuntime | null = null
  let timer: unknown = null
  let backoff: number | null = null
  let flight: Flight | null = null
  const subs = new Set<() => void>()
  const fgSubs = new Set<() => void>()

  /** Abunəçilərdən biri xəta atsa da qalanları və planlayıcı işləməyə davam edir. */
  const notify = (set: Set<() => void>) => {
    for (const f of [...set]) {
      try { f() } catch { /* bir abunəçinin xətası digərlərini dayandırmır */ }
    }
  }

  const emit = () => {
    const next = { state: model.state, probing: flight !== null && flight.kind === 'manual' }
    if (next.state === snap.state && next.probing === snap.probing) return
    snap = next
    notify(subs)
  }

  const clear = () => {
    if (timer !== null) timers.clearTimer(timer)
    timer = null
  }

  /** Gedən yoxlamanı köhnəlmiş sayır: nəticəsi atılır, sorğusu ləğv olunur, qoruyucu taymeri dərhal təmizlənir. */
  const dropFlight = () => {
    const f = flight
    if (!f) return
    flight = null
    try { f.cancel() } catch { /* ləğv alınmasa da nəticə atılır */ }
  }

  /** Vəziyyətə görə növbəti yoxlamanı planlaşdırır. `immediate`: dərhal və köhnə avtomatik yoxlamanı əvəz edərək. */
  const reschedule = (immediate = false) => {
    clear()
    if (!runtime || !foreground || model.state === 'online') return
    if (flight && !immediate) return
    const ms = immediate ? 0 : model.state === 'suspect' ? NET.confirmDelayMs : (backoff ?? NET.probeFirstMs)
    timer = timers.setTimer(() => { timer = null; void probeNow(immediate ? 'forced' : 'auto') }, ms)
  }

  /** Vəziyyəti yeniləyir. Qaytarır: vəziyyət (`state`) dəyişdimi. */
  const apply = (ev: NetEvent | 'browser_offline') => {
    const prev = model
    model = netAfter(model, ev, timers.now())
    if (model === prev) return false
    const changed = model.state !== prev.state
    if (model.state === 'online') { backoff = null; dropFlight() }
    if (changed && model.state === 'offline') backoff = NET.probeFirstMs
    emit()
    // Yeni şübhə (köhnəsi vaxtı keçib) də təsdiq yoxlaması alır.
    reschedule()
    return changed
  }

  /**
   * Platformanın yoxlaması + qoruyucu taymer: heç vaxt xəta atmır və mütləq bitir. Qoruyucu vaxt dolanda sorğu da
   * ləğv olunur. `cancel` (yoxlama köhnələndə) eyni işi dərhal görür: taymer qalmır, `result` gözlətmir.
   */
  const runProbe = (rt: NetRuntime): { result: Promise<ProbeResult>; cancel: () => void } => {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null
    const abort = () => { try { ctrl?.abort() } catch { /* köhnə mühit */ } }
    let finished = false
    let guard: unknown = null
    let settle: (r: ProbeResult) => void = () => {}
    const result = new Promise<ProbeResult>((resolve) => { settle = resolve })
    const finish = (r: ProbeResult) => {
      if (finished) return
      finished = true
      if (guard !== null) { timers.clearTimer(guard); guard = null }
      settle(r)
    }
    guard = timers.setTimer(() => { guard = null; abort(); finish('unknown') }, NET.probeTimeoutMs + NET.probeGraceMs)
    try {
      Promise.resolve(rt.probe(ctrl?.signal)).then((r) => finish(r === 'ok' || r === 'fail' ? r : 'unknown'), () => finish('unknown'))
    } catch {
      finish('unknown')
    }
    return { result, cancel: () => { abort(); finish('unknown') } }
  }

  /**
   * Yoxlama. Default `manual` ("Yenidən yoxla"): uğursuz olsa növbəti avtomatik yoxlama yenə 10 s-dən başlayır.
   * Əvəzetmə qaydası (`replaces`): `manual` gedən `auto`/`forced` yoxlamanı, `forced` gedən `auto` yoxlamanı ləğv
   * edib yenisini başladır (ilişmiş yoxlama zolağı saxlamasın, düymə "ölü" görünməsin). Qalan hallarda gedən
   * yoxlamanın sözü gözlənilir (iki dəfə basmaq iki sorğu göndərmir).
   */
  function probeNow(kind: ProbeKind = 'manual'): Promise<void> {
    const rt = runtime
    if (!rt || model.state === 'online') return Promise.resolve()
    if (kind !== 'manual' && !foreground) return Promise.resolve()
    if (flight) {
      if (!replaces(kind, flight.kind)) return flight.done
      dropFlight()
    }
    clear()
    const run = runProbe(rt)
    const me: Flight = { kind, cancel: run.cancel, done: Promise.resolve() }
    flight = me
    me.done = (async () => {
      const r = await run.result
      // Köhnəlmiş yoxlama (onlayn sübut gəlib, arxa plan, ayrılma, əvəzlənmə): nəticə heç nəyi dəyişmir.
      if (flight !== me) return
      flight = null
      if (r === 'ok') { apply('ok'); emit(); return }
      // Arxa planda və ya artıq onlayn ikən gələn xəta sübut deyil (report() ilə eyni qayda).
      const counts = r === 'fail' && foreground && model.state !== 'online'
      // Oflayna indicə keçibsə aralıq 10 s-dən başlayır (apply qoyub); artıq oflayn idisə aralıq böyüyür.
      const entered = counts && apply('fail') && model.state === 'offline'
      if (model.state === 'offline' && !entered) backoff = kind === 'auto' ? nextProbeDelay(backoff) : NET.probeFirstMs
      emit()
      // Şübhədə naməlum nəticədən sonra təkrar yoxlama yoxdur: növbəti real sorğu qərar verir (zolaq səbəbsiz çıxmasın).
      if (model.state === 'offline' || (model.state === 'suspect' && counts)) reschedule()
    })()
    emit()
    return me.done
  }

  return {
    snapshot: (): NetSnapshot => snap,
    subscribe(f: () => void): () => void {
      subs.add(f)
      return () => { subs.delete(f) }
    },
    /** Sorğunun nəticəsi. Arxa planda gələn xəta sayılmır (Android arxa planda şəbəkəni kəsə bilər); uğur həmişə sayılır. */
    report(ev: NetEvent | null): void {
      if (ev === null) return
      if (ev === 'fail' && !foreground) return
      apply(ev)
    },
    /** Vebdə brauzerin `offline` hadisəsi və ya açılışda `navigator.onLine === false`. */
    browserOffline(): void { apply('browser_offline') },
    probeNow,
    isForeground: () => foreground,
    subscribeForeground(f: () => void): () => void {
      fgSubs.add(f)
      return () => { fgSubs.delete(f) }
    },
    setForeground(v: boolean): void {
      if (v === foreground) return
      foreground = v
      if (!v) {
        // Arxa plan: yoxlama dayanır, gedən yoxlamanın nəticəsi (Android şəbəkəni kəsə bilər) sayılmır.
        clear()
        dropFlight()
        emit()
      } else {
        // Ön plana qayıdış: oflayn/şübhədəsə dərhal yoxla.
        reschedule(true)
      }
      notify(fgSubs)
    },
    /** Platformanı qoşur; qaytarılan funksiya ayırır (taymer dayanır). Köhnə qoşulmanın ayrılması yenisinə toxunmur. */
    attach(rt: NetRuntime): () => void {
      if (runtime !== rt) dropFlight()
      runtime = rt
      reschedule()
      return () => {
        if (runtime !== rt) return
        runtime = null
        clear()
        dropFlight()
        emit()
      }
    },
  }
}

export type Connectivity = ReturnType<typeof createConnectivity>

/** Tətbiq boyu bir nüsxə. */
export const connectivity: Connectivity = createConnectivity({
  now: () => Date.now(),
  setTimer: (f, ms) => setTimeout(f, ms),
  clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
})

/** Sorğu nəticəsini bildirmək üçün qısa yol (`api.ts`, `queries.ts`). Heç vaxt xəta atmır. */
export function noteNet(ev: NetEvent | null): void {
  try { connectivity.report(ev) } catch { /* göstərici sorğunu pozmamalıdır */ }
}

/** Oflayn → onlayn keçidində bir dəfə çağırılır (şübhə → onlayn keçidində yox). */
export function onReconnect(c: Connectivity, f: () => void): () => void {
  let last = c.snapshot().state
  return c.subscribe(() => {
    const s = c.snapshot().state
    // `last` çağırışdan ƏVVƏL yenilənir: `f()` içində vəziyyət yenə dəyişsə (təkrar giriş) köhnə dəyər görünməsin.
    const prev = last
    last = s
    if (prev === 'offline' && s === 'online') f()
  })
}

export function useNet(): NetSnapshot {
  return useSyncExternalStore(connectivity.subscribe, connectivity.snapshot, connectivity.snapshot)
}

/** Tətbiq ön plandadırmı (zolaq AppState-i qoşmayıbsa həmişə true: köhnə davranış). */
export function useForeground(): boolean {
  return useSyncExternalStore(connectivity.subscribeForeground, connectivity.isForeground, connectivity.isForeground)
}
