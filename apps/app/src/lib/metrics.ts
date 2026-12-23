/**
 * Adsız sayğaclar (ADR 0020): hansı ekran açılır, açılış və server cavabı nə qədər çəkir, hansı xəta baş verir.
 * Burada yalnız yaddaşdakı yığım var (saf, şəbəkəsiz); göndərmə `metricsSync.ts`-dədir.
 * Məxfilik: ad yalnız marşrut şablonudur (`test/[session]`), istifadəçi, cihaz və ünvan dəyərləri yazılmır; xəta mətnindən
 * e-poçt, uzun rəqəm və identifikatorlar silinir (server bir də maskalayır).
 */
export type MetricKind = 'screen' | 'start' | 'api' | 'error'
export interface MetricItem { kind: MetricKind; name: string; n: number; ms: number; max: number; detail?: string }

/** Tətbiqin yükləndiyi an: ilk məzmuna qədər vaxt buradan sayılır. */
const T0 = Date.now()
/** Yaddaşda saxlanan ən çox fərqli ad: şəbəkəsiz uzun işləmədə böyüməsin. */
export const METRICS_KEEP = 120
/** Serverin bir dəfəyə qəbul etdiyi element sayı (`metrics.ts`, `record_app_metrics`). */
export const METRICS_BATCH = 60

const buf = new Map<string, MetricItem>()
let started = false
let onError: (() => void) | null = null

const cleanName = (s: string) => s.replace(/[^A-Za-z0-9_()[\]/:.+-]/g, '_').slice(0, 80) || '_'

export function cleanDetail(s: string): string {
  return s.replace(/[\w.%+-]+@[\w.-]+/g, '<email>').replace(/\b[0-9a-f]{8}-[0-9a-f-]{8,}\b/gi, '<uuid>').replace(/eyJ[\w-]+(?:\.[\w-]*)*/g, '<jwt>')
    .replace(/([?&#][\w-]+=)[^\s&]+/g, '$1*').replace(/\d{6,}/g, '<num>').slice(0, 300)
}

export function record(kind: MetricKind, rawName: string, ms = 0, detail?: string): void {
  const name = cleanName(rawName)
  const key = `${kind}|${name}`
  const t = Math.min(600_000, Math.max(0, Math.round(ms) || 0))
  const cur = buf.get(key)
  if (cur) {
    if (cur.n >= 500) return
    cur.n += 1; cur.ms += t; cur.max = Math.max(cur.max, t)
    if (detail) cur.detail = cleanDetail(detail)
  } else {
    if (buf.size >= METRICS_KEEP) return
    buf.set(key, { kind, name, n: 1, ms: t, max: t, ...(detail ? { detail: cleanDetail(detail) } : {}) })
  }
  if (kind === 'error') onError?.()
}

/** Marşrut şablonu (`useSegments`): `[param]` olduğu kimi qalır, dəyər heç vaxt gəlmir. */
export const trackScreen = (segments: readonly string[]): void => { if (segments.length) record('screen', segments.join('/')) }
export const trackError = (name: string, message: unknown): void => record('error', name, 0, String(message ?? ''))

/** İlk məzmun görünəndə bir dəfə. Açıq qalmış (arxa planda yüklənən) açılış ölçüyə düşməsin deyə 2 dəqiqədən uzunu atılır. */
export function trackStart(now = Date.now()): void {
  if (started) return
  started = true
  if (now - T0 <= 120_000) record('start', 'home', now - T0)
}

/** Göndərmək üçün dəstə; yaddaşdan çıxarılır. Göndərilmədisə `putBack`. */
export function takeBatch(): MetricItem[] {
  const out = [...buf.values()].slice(0, METRICS_BATCH)
  for (const i of out) buf.delete(`${i.kind}|${i.name}`)
  return out
}
export function putBack(items: readonly MetricItem[]): void {
  for (const i of items) {
    const key = `${i.kind}|${i.name}`
    const cur = buf.get(key)
    if (!cur) { if (buf.size < METRICS_KEEP) buf.set(key, { ...i }); continue }
    cur.n = Math.min(500, cur.n + i.n); cur.ms += i.ms; cur.max = Math.max(cur.max, i.max)
    cur.detail ??= i.detail
  }
}
export const pendingMetrics = (): number => buf.size
/** Xəta yazılanda çağırılır (növbədən əvvəl göndərmək üçün). */
export function onMetricError(fn: (() => void) | null): void { onError = fn }
export function resetMetrics(): void { buf.clear(); started = false }
