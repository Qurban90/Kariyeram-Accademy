import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  NET, NET_START, connectivity, createConnectivity, netAfter, nextProbeDelay, noteRead, onReconnect, probeFailure, readOutcome, replaces,
  wasAborted, type ProbeResult,
} from './online'

describe('bağlantı qaydası (saf, D-303)', () => {
  it('bir şəbəkə xətası yalnız şübhədir', () => {
    expect(netAfter(NET_START, 'fail', 1000)).toEqual({ state: 'suspect', suspectSince: 1000 })
  })
  it('eyni anda düşən paralel xətalar oflayn etmir; aralıqla gələn ikinci xəta edir', () => {
    const s = netAfter(NET_START, 'fail', 1000)
    expect(netAfter(s, 'fail', 1000 + NET.confirmGapMs - 1)).toBe(s)
    expect(netAfter(s, 'fail', 1000 + NET.confirmGapMs).state).toBe('offline')
  })
  it('istənilən HTTP cavabı dərhal onlayn edir', () => {
    expect(netAfter({ state: 'offline', suspectSince: null }, 'ok', 5)).toEqual(NET_START)
    expect(netAfter({ state: 'suspect', suspectSince: 1 }, 'ok', 5)).toEqual(NET_START)
    expect(netAfter(NET_START, 'ok', 5)).toBe(NET_START)
  })
  it('brauzerin offline hadisəsi dərhal oflayn edir', () => {
    expect(netAfter(NET_START, 'browser_offline', 0).state).toBe('offline')
  })
  it('yoxlama aralığı 10 → 20 → 30 → 30 s', () => {
    expect(nextProbeDelay(null)).toBe(10_000)
    expect(nextProbeDelay(10_000)).toBe(20_000)
    expect(nextProbeDelay(20_000)).toBe(30_000)
    expect(nextProbeDelay(30_000)).toBe(30_000)
  })
  it('birbaşa oxumanın nəticəsi: HTTP cavabı ok, şəbəkə fail, ləğv/naməlum heç nə', () => {
    expect(readOutcome(null, 200, false)).toBe('ok')
    expect(readOutcome({ message: 'permission denied' }, 403, false)).toBe('ok')
    expect(readOutcome({ message: 'TypeError: Network request failed' }, 0, true)).toBe('fail')
    expect(readOutcome({ message: 'AbortError: The user aborted a request.' }, 0, true)).toBeNull()
    expect(readOutcome({ message: 'weird' }, undefined, false)).toBeNull()
  })
})

/** Saxta saat və taymerlər: yoxlama planlayıcısını real vaxt olmadan sınamaq üçün. */
function harness(results: ProbeResult[] = []) {
  let now = 0
  let id = 0
  const timers = new Map<number, { at: number; f: () => void }>()
  const c = createConnectivity({
    now: () => now,
    setTimer: (f, ms) => { timers.set(++id, { at: now + ms, f }); return id },
    clearTimer: (h) => { timers.delete(h as number) },
  })
  const probe = vi.fn(async (): Promise<ProbeResult> => results.shift() ?? 'fail')
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve() }
  /** Saatı irəli çəkir və vaxtı çatan taymerləri işlədir. */
  const advance = async (ms: number) => {
    const end = now + ms
    for (;;) {
      const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
      if (!due) break
      now = due[1].at
      timers.delete(due[0])
      due[1].f()
      await flush()
    }
    now = end
  }
  return { c, probe, advance, flush, timers, setNow: (v: number) => { now = v } }
}

describe('yoxlama planlayıcısı (D-303)', () => {
  it('qoşulmayıbsa heç bir yoxlama getmir (test, zolaq yoxdur)', async () => {
    const h = harness()
    h.c.report('fail')
    await h.advance(60_000)
    expect(h.probe).not.toHaveBeenCalled()
    expect(h.c.snapshot().state).toBe('suspect')
  })
  it('şübhə → 2 s sonra təsdiq yoxlaması; uğursuzsa oflayn, sonra 10/20/30 s aralıqla', async () => {
    const h = harness()
    h.c.attach({ probe: h.probe })
    h.c.report('fail')
    await h.advance(NET.confirmDelayMs)
    expect(h.probe).toHaveBeenCalledTimes(1)
    expect(h.c.snapshot().state).toBe('offline')
    await h.advance(9_999)
    expect(h.probe).toHaveBeenCalledTimes(1)
    await h.advance(1)
    expect(h.probe).toHaveBeenCalledTimes(2)
    await h.advance(20_000)
    expect(h.probe).toHaveBeenCalledTimes(3)
    await h.advance(30_000)
    expect(h.probe).toHaveBeenCalledTimes(4)
    await h.advance(30_000)
    expect(h.probe).toHaveBeenCalledTimes(5)
  })
  it('şübhədə təsdiq yoxlaması uğurludursa zolaq heç görünmür', async () => {
    const h = harness(['ok'])
    h.c.attach({ probe: h.probe })
    const states: string[] = []
    h.c.subscribe(() => states.push(h.c.snapshot().state))
    h.c.report('fail')
    await h.advance(NET.confirmDelayMs)
    expect(h.c.snapshot().state).toBe('online')
    expect(states).not.toContain('offline')
  })
  it('oflaynda ilk uğurlu yoxlama onlayn edir və yoxlamalar dayanır', async () => {
    const h = harness(['fail', 'ok'])
    h.c.attach({ probe: h.probe })
    h.c.browserOffline()
    await h.advance(10_000)
    expect(h.c.snapshot().state).toBe('offline')
    await h.advance(20_000)
    expect(h.c.snapshot().state).toBe('online')
    await h.advance(120_000)
    expect(h.probe).toHaveBeenCalledTimes(2)
  })
  it('istənilən sorğunun uğuru zolağı dərhal gizlədir', async () => {
    const h = harness()
    h.c.attach({ probe: h.probe })
    h.c.browserOffline()
    h.c.report('ok')
    expect(h.c.snapshot().state).toBe('online')
    expect(h.timers.size).toBe(0)
  })
  it('arxa planda yoxlama yoxdur və xətalar sayılmır; ön plana qayıdanda dərhal yoxlayır', async () => {
    const h = harness(['ok'])
    h.c.attach({ probe: h.probe })
    h.c.browserOffline()
    h.c.setForeground(false)
    await h.advance(120_000)
    expect(h.probe).not.toHaveBeenCalled()
    const h2 = harness()
    h2.c.attach({ probe: h2.probe })
    h2.c.setForeground(false)
    h2.c.report('fail')
    expect(h2.c.snapshot().state).toBe('online')
    h.c.setForeground(true)
    await h.advance(0)
    expect(h.probe).toHaveBeenCalledTimes(1)
    expect(h.c.snapshot().state).toBe('online')
  })
  it('vaxt aşımı (unknown) oflayn sübutu deyil: şübhə qalır, oflayn olmur', async () => {
    const h = harness(['unknown'])
    h.c.attach({ probe: h.probe })
    h.c.report('fail')
    await h.advance(60_000)
    expect(h.c.snapshot().state).toBe('suspect')
    expect(h.probe).toHaveBeenCalledTimes(1)
  })
  it('"Yenidən yoxla": dərhal yoxlayır, eyni anda ikinci yoxlama getmir, uğursuzsa aralıq 10 s-ə qayıdır', async () => {
    let resolve: (r: ProbeResult) => void = () => {}
    const h = harness()
    const probe = vi.fn(() => new Promise<ProbeResult>((r) => { resolve = r }))
    h.c.attach({ probe })
    h.c.browserOffline()
    const p1 = h.c.probeNow()
    const p2 = h.c.probeNow()
    expect(p1).toBe(p2)
    expect(h.c.snapshot().probing).toBe(true)
    resolve('fail')
    await p1
    expect(h.c.snapshot()).toEqual({ state: 'offline', probing: false })
    await h.advance(9_999)
    expect(probe).toHaveBeenCalledTimes(1)
    await h.advance(1)
    expect(probe).toHaveBeenCalledTimes(2)
  })
  it('oflayn → onlayn keçidində bir dəfə yeniləmə; şübhə → onlayn keçidində yox', () => {
    const h = harness()
    const f = vi.fn()
    onReconnect(h.c, f)
    h.c.report('fail')
    h.c.report('ok')
    expect(f).not.toHaveBeenCalled()
    h.c.browserOffline()
    h.c.report('ok')
    h.c.report('ok')
    expect(f).toHaveBeenCalledTimes(1)
  })
})

/**
 * Telefondakı `expo/fetch` ləğv xətaları (adı `Error`, `AbortError` deyil): başlanğıcdan əvvəl ləğv (`fetch.ts`) və
 * gedən sorğunun ləğvi (native `FetchRequestCanceledException`, Android və iOS eyni mətn).
 */
const expoAbortBeforeStart = () => new Error('fetch failed: The operation was aborted.')
const expoAbortInFlight = () => new Error('fetch failed: Fetch request has been canceled')

describe('ləğv/vaxt aşımının tanınması (F2: telefonda xətanın adı AbortError deyil)', () => {
  it('öz siqnalımız ləğv olunubsa xətanın adı və mətnindən asılı olmayaraq ləğv sayılır', () => {
    const ctrl = new AbortController()
    ctrl.abort()
    // Mətn heç bir ehtiyat qaydasına uyğun deyil: yalnız siqnal yolu `unknown` verə bilər.
    const plain = new Error('something')
    expect(wasAborted(plain)).toBe(false)
    expect(wasAborted(plain, ctrl.signal)).toBe(true)
    expect(probeFailure(plain, ctrl.signal)).toBe('unknown')
  })
  it('siqnal ləğv olunmayıbsa adi şəbəkə xətası fail-dir', () => {
    const ctrl = new AbortController()
    expect(wasAborted(new TypeError('Network request failed'), ctrl.signal)).toBe(false)
    expect(probeFailure(new TypeError('Network request failed'), ctrl.signal)).toBe('fail')
    expect(probeFailure(null, null)).toBe('fail')
  })
  it('ehtiyat (siqnalsız): brauzerin AbortError adı və expo-nun hər iki ləğv mətni tanınır', () => {
    expect(wasAborted(Object.assign(new Error('x'), { name: 'AbortError' }))).toBe(true)
    expect(wasAborted(expoAbortBeforeStart())).toBe(true)
    expect(wasAborted(expoAbortInFlight())).toBe(true)
    expect(wasAborted(new Error('fetch failed: Unable to resolve host "x.supabase.co"'))).toBe(false)
  })
  it('birbaşa oxuma: postgrest-in telefon ləğv mətnləri oflayn sübutu deyil, real qopma isə sübutdur', () => {
    expect(readOutcome({ message: 'Error: fetch failed: The operation was aborted.' }, 0, true)).toBeNull()
    expect(readOutcome({ message: 'Error: fetch failed: Fetch request has been canceled' }, 0, true)).toBeNull()
    // Android-in real qopma mətni ("connection abort") ləğv kimi atılmır.
    expect(readOutcome({ message: 'Error: fetch failed: Software caused connection abort' }, 0, true)).toBe('fail')
  })
})

describe('soyuq açılışın oxumaları da bildirilir (F9, noteRead)', () => {
  // Tək nüsxəli `connectivity` dəyişir: hər testdən sonra ilkin vəziyyətə qaytarılır.
  afterEach(() => { vi.restoreAllMocks(); connectivity.report('ok') })

  it('hər oxuma növü üçün dəqiq hadisə bildirilir', () => {
    const report = vi.spyOn(connectivity, 'report')
    noteRead({ message: 'Error: fetch failed: Fetch request has been canceled' }, 0)
    noteRead({ message: 'TypeError: Network request failed' }, 0)
    noteRead({ message: 'permission denied', code: '42501' }, 403)
    noteRead(null, 200)
    noteRead(undefined, undefined)
    noteRead({ message: 'TypeError: Failed to fetch' }, undefined)
    noteRead({} as { message?: string }, Number.NaN)
    expect(report.mock.calls.map((c) => c[0])).toEqual([null, 'fail', 'ok', 'ok', 'ok', 'fail', null])
  })
  it('vəziyyətə təsiri: şəbəkə xətası şübhə yaradır, HTTP cavabı onu dərhal götürür', () => {
    connectivity.report('ok')
    noteRead({ message: 'TypeError: Network request failed' }, 0)
    expect(connectivity.snapshot().state).toBe('suspect')
    noteRead({ message: 'permission denied', code: '42501' }, 403)
    expect(connectivity.snapshot().state).toBe('online')
  })
  it('göstərici xəta atsa da oxuma pozulmur', () => {
    vi.spyOn(connectivity, 'report').mockImplementation(() => { throw new Error('boom') })
    expect(() => noteRead({ message: 'TypeError: Network request failed' }, 0)).not.toThrow()
  })
})

describe('şübhənin ömrü (F5)', () => {
  it('köhnə şübhədən sonra gələn xəta oflayn etmir, yeni şübhə başladır', () => {
    const s = netAfter(NET_START, 'fail', 1000)
    const later = netAfter(s, 'fail', 1000 + NET.suspectTtlMs + 1)
    expect(later).toEqual({ state: 'suspect', suspectSince: 1000 + NET.suspectTtlMs + 1 })
    // Ömür daxilində aralıqla gələn ikinci xəta yenə oflayn edir.
    expect(netAfter(s, 'fail', 1000 + NET.suspectTtlMs).state).toBe('offline')
  })
  it('tarixsiz şübhə ilişib qalmır', () => {
    expect(netAfter({ state: 'suspect', suspectSince: null }, 'fail', 5)).toEqual({ state: 'suspect', suspectSince: 5 })
  })
  it('planlayıcı: təsdiq yoxlaması naməlum qaldı, 2 dəqiqə sonra təsadüfi xəta zolağı açmır, yeni təsdiq yoxlaması gedir', async () => {
    const h = harness(['unknown', 'ok'])
    h.c.attach({ probe: h.probe })
    h.c.report('fail')
    await h.advance(NET.confirmDelayMs)
    expect(h.c.snapshot().state).toBe('suspect')
    await h.advance(120_000)
    h.c.report('fail')
    expect(h.c.snapshot().state).toBe('suspect')
    await h.advance(NET.confirmDelayMs)
    expect(h.probe).toHaveBeenCalledTimes(2)
    expect(h.c.snapshot().state).toBe('online')
  })
})

/** Əl ilə idarə olunan yoxlama: hər çağırış öz sözünü və siqnalını saxlayır. */
function manualProbe() {
  const calls: { resolve: (r: ProbeResult) => void; signal: AbortSignal | undefined }[] = []
  const probe = vi.fn((signal?: AbortSignal) => new Promise<ProbeResult>((resolve) => { calls.push({ resolve, signal }) }))
  return { probe, calls }
}

describe('gedən yoxlamanın yarışları (F3)', () => {
  it('(a) oflaynda başlayan yoxlama real sorğu onlayn etdikdən sonra uğursuz bitsə vəziyyət onlayn qalır', async () => {
    const h = harness()
    const m = manualProbe()
    h.c.attach({ probe: m.probe })
    h.c.browserOffline()
    await h.advance(NET.probeFirstMs)
    expect(m.calls).toHaveLength(1)
    h.c.report('ok')
    expect(h.c.snapshot().state).toBe('online')
    expect(m.calls[0]!.signal?.aborted).toBe(true)
    m.calls[0]!.resolve('fail')
    await h.flush()
    expect(h.c.snapshot().state).toBe('online')
    await h.advance(120_000)
    expect(m.calls).toHaveLength(1)
  })
  it('(b) arxa plana keçdikdən sonra uğursuz bitən yoxlama oflayn etmir', async () => {
    const h = harness()
    const m = manualProbe()
    h.c.attach({ probe: m.probe })
    h.c.report('fail')
    await h.advance(NET.confirmDelayMs)
    expect(m.calls).toHaveLength(1)
    h.c.setForeground(false)
    m.calls[0]!.resolve('fail')
    await h.flush()
    expect(h.c.snapshot().state).toBe('suspect')
    expect(h.timers.size).toBe(0)
  })
  it('(c) ilişmiş avtomatik yoxlama "Yenidən yoxla"nı udmur: köhnəsi ləğv olunur, yenisi dərhal gedir', async () => {
    const h = harness()
    const m = manualProbe()
    h.c.attach({ probe: m.probe })
    h.c.browserOffline()
    await h.advance(NET.probeFirstMs)
    expect(m.calls).toHaveLength(1)
    expect(h.c.snapshot().probing).toBe(false)
    const p = h.c.probeNow()
    expect(m.calls).toHaveLength(2)
    expect(m.calls[0]!.signal?.aborted).toBe(true)
    expect(h.c.snapshot().probing).toBe(true)
    m.calls[1]!.resolve('ok')
    await p
    expect(h.c.snapshot()).toEqual({ state: 'online', probing: false })
    // Köhnə yoxlamanın gec gələn nəticəsi heç nəyi dəyişmir.
    m.calls[0]!.resolve('fail')
    await h.flush()
    expect(h.c.snapshot().state).toBe('online')
  })
  it('(c) brauzerin online hadisəsi / ön plana qayıdış (forced) da köhnə avtomatik yoxlamanı əvəz edir, düymə "Yoxlanılır" olmur', async () => {
    const h = harness()
    const m = manualProbe()
    h.c.attach({ probe: m.probe })
    h.c.browserOffline()
    await h.advance(NET.probeFirstMs)
    void h.c.probeNow('forced')
    expect(m.calls).toHaveLength(2)
    expect(m.calls[0]!.signal?.aborted).toBe(true)
    expect(h.c.snapshot().probing).toBe(false)
    m.calls[1]!.resolve('ok')
    await h.flush()
    expect(h.c.snapshot().state).toBe('online')
  })
  it('ön plana qayıdış: arxa planda ilişmiş yoxlama yeni yoxlamanı gecikdirmir', async () => {
    const h = harness()
    const m = manualProbe()
    h.c.attach({ probe: m.probe })
    h.c.browserOffline()
    await h.advance(NET.probeFirstMs)
    h.c.setForeground(false)
    h.c.setForeground(true)
    await h.advance(0)
    expect(m.calls).toHaveLength(2)
    m.calls[1]!.resolve('ok')
    await h.flush()
    expect(h.c.snapshot().state).toBe('online')
  })
  it('heç vaxt bitməyən yoxlama qoruyucu taymerlə "naməlum" sayılır və növbə davam edir', async () => {
    const h = harness()
    const m = manualProbe()
    h.c.attach({ probe: m.probe })
    h.c.browserOffline()
    await h.advance(NET.probeFirstMs)
    expect(m.calls).toHaveLength(1)
    await h.advance(NET.probeTimeoutMs + NET.probeGraceMs)
    // Naməlum nəticə: oflayn qalır, aralıq 20 s-ə böyüyür, yeni yoxlama gedir.
    expect(h.c.snapshot().state).toBe('offline')
    await h.advance(20_000)
    expect(m.calls).toHaveLength(2)
  })
  it('platformanın yoxlaması xəta atsa da (sinxron) planlayıcı dayanmır', async () => {
    const h = harness()
    const probe = vi.fn((): Promise<ProbeResult> => { throw new Error('boom') })
    h.c.attach({ probe })
    h.c.browserOffline()
    await h.advance(NET.probeFirstMs)
    expect(h.c.snapshot()).toEqual({ state: 'offline', probing: false })
    await h.advance(20_000)
    expect(probe).toHaveBeenCalledTimes(2)
  })
})

describe('yoxlamaların bir-birini əvəz etməsi (təkrar rəy 3)', () => {
  it('qayda cədvəli: manual auto/forced-i, forced auto-nu əvəz edir; qalanı gözləyir', () => {
    expect(replaces('manual', 'auto')).toBe(true)
    expect(replaces('manual', 'forced')).toBe(true)
    expect(replaces('manual', 'manual')).toBe(false)
    expect(replaces('forced', 'auto')).toBe(true)
    expect(replaces('forced', 'forced')).toBe(false)
    expect(replaces('forced', 'manual')).toBe(false)
    expect(replaces('auto', 'auto')).toBe(false)
    expect(replaces('auto', 'forced')).toBe(false)
    expect(replaces('auto', 'manual')).toBe(false)
  })
  it('ilişmiş forced yoxlama (ön plana qayıdış) zamanı "Yenidən yoxla" ölü deyil: dərhal yeni yoxlama, düymə "Yoxlanılır"', async () => {
    const h = harness()
    const m = manualProbe()
    h.c.attach({ probe: m.probe })
    h.c.browserOffline()
    void h.c.probeNow('forced')
    expect(m.calls).toHaveLength(1)
    expect(h.c.snapshot().probing).toBe(false)
    const p = h.c.probeNow('manual')
    expect(m.calls).toHaveLength(2)
    expect(m.calls[0]!.signal?.aborted).toBe(true)
    expect(h.c.snapshot().probing).toBe(true)
    m.calls[1]!.resolve('ok')
    await p
    expect(h.c.snapshot()).toEqual({ state: 'online', probing: false })
  })
  it('gedən manual yoxlama zamanı forced (brauzerin online hadisəsi) onu kəsmir', async () => {
    const h = harness()
    const m = manualProbe()
    h.c.attach({ probe: m.probe })
    h.c.browserOffline()
    const p1 = h.c.probeNow('manual')
    const p2 = h.c.probeNow('forced')
    expect(p2).toBe(p1)
    expect(m.calls).toHaveLength(1)
    expect(m.calls[0]!.signal?.aborted).toBe(false)
  })
})

describe('köhnəlmiş yoxlamanın qoruyucu taymeri (təkrar rəy 6)', () => {
  it('köhnələn yoxlama (ayrılma, arxa plan, onlayn sübut) taymer saxlamır və sözü dərhal bitir', async () => {
    for (const drop of ['detach', 'background', 'ok'] as const) {
      const h = harness()
      const m = manualProbe()
      const detach = h.c.attach({ probe: m.probe })
      h.c.browserOffline()
      const p = h.c.probeNow('manual')
      expect(m.calls).toHaveLength(1)
      if (drop === 'detach') detach()
      else if (drop === 'background') h.c.setForeground(false)
      else h.c.report('ok')
      // Yoxlama heç vaxt cavab vermir: yenə də söz gözlətmir, heç bir taymer qalmır.
      let settled = false
      void p.then(() => { settled = true })
      await h.flush()
      expect(settled, drop).toBe(true)
      expect(m.calls[0]!.signal?.aborted, drop).toBe(true)
      expect(h.timers.size, drop).toBe(0)
    }
  })
  it('qoruyucu vaxt dolanda sorğu da ləğv olunur', async () => {
    const h = harness()
    const m = manualProbe()
    h.c.attach({ probe: m.probe })
    h.c.browserOffline()
    await h.advance(NET.probeFirstMs)
    expect(m.calls[0]!.signal?.aborted).toBe(false)
    await h.advance(NET.probeTimeoutMs + NET.probeGraceMs)
    expect(m.calls[0]!.signal?.aborted).toBe(true)
  })
})

describe('onReconnect: təkrar giriş (təkrar rəy 11)', () => {
  it('çağırış içində yenidən oflayn olsa növbəti bərpa itmir (köhnə sıra "last"-ı onlayn yazıb onu udurdu)', () => {
    const h = harness()
    let first = true
    const f = vi.fn(() => {
      // Yeniləmə zamanı brauzer yenə oflayn deyir (sinxron, təkrar giriş).
      if (first) { first = false; h.c.browserOffline() }
    })
    onReconnect(h.c, f)
    h.c.browserOffline()
    h.c.report('ok')
    expect(f).toHaveBeenCalledTimes(1)
    expect(h.c.snapshot().state).toBe('offline')
    h.c.report('ok')
    expect(f).toHaveBeenCalledTimes(2)
  })
})

describe('sərtləşdirmə (F11)', () => {
  it('xəta atan abunəçi digərlərini və planlayıcını dayandırmır', async () => {
    const h = harness()
    h.c.attach({ probe: h.probe })
    const seen: string[] = []
    h.c.subscribe(() => { throw new Error('pis abunəçi') })
    h.c.subscribe(() => seen.push(h.c.snapshot().state))
    expect(() => h.c.browserOffline()).not.toThrow()
    expect(seen).toEqual(['offline'])
    // apply() taymeri yenə qurub: 10 s sonra yoxlama gedir.
    await h.advance(NET.probeFirstMs)
    expect(h.probe).toHaveBeenCalledTimes(1)
  })
  it('köhnə qoşulmanın ayrılması yeni qoşulmanın taymerinə toxunmur', async () => {
    const h = harness()
    const old = vi.fn(async (): Promise<ProbeResult> => 'fail')
    const detachOld = h.c.attach({ probe: old })
    h.c.attach({ probe: h.probe })
    h.c.browserOffline()
    detachOld()
    await h.advance(NET.probeFirstMs)
    expect(old).not.toHaveBeenCalled()
    expect(h.probe).toHaveBeenCalledTimes(1)
  })
})
