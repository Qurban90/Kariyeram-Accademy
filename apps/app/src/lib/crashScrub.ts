/**
 * Çökmə hesabatından şəxsi məlumatı çıxarır (ADR 0021). Saf funksiyadır: Sentry-yə yalnız bunun qaytardığı gedir.
 * İcazə siyahısı üsulu: yeni SDK sahəsi özü-özünə göndərilmir, burada adı yazılmayan hər şey atılır.
 */
import { cleanDetail } from './metrics'

interface Frame { [k: string]: unknown }
interface ExceptionValue { type?: string; value?: string; mechanism?: unknown; stacktrace?: { frames?: Frame[] } }
export interface CrashEvent {
  exception?: { values?: ExceptionValue[] }
  contexts?: Record<string, Record<string, unknown> | undefined>
  tags?: Record<string, unknown>
  message?: unknown
  [k: string]: unknown
}

/** Hadisədə olduğu kimi qalan sahələr: nə vaxt, hansı yığım, hansı platforma. */
const KEEP = ['event_id', 'timestamp', 'level', 'platform', 'release', 'dist', 'environment', 'sdk', 'type', 'debug_meta', 'fingerprint'] as const
/** Cihaz haqqında yalnız xətanı təkrarlamaq üçün lazım olanlar (cihazın adı və identifikatoru yox). */
const CONTEXT_KEEP: Record<string, readonly string[]> = {
  device: ['model', 'manufacturer', 'brand', 'arch', 'archs', 'memory_size', 'free_memory', 'low_memory', 'simulator'],
  os: ['name', 'version', 'build'],
  app: ['app_version', 'app_build', 'in_foreground'],
  react_native_context: ['js_engine', 'turbo_module', 'fabric', 'expo', 'hermes_version', 'react_native_version'],
}
const FRAME_KEEP = ['filename', 'function', 'module', 'lineno', 'colno', 'in_app', 'platform', 'instruction_addr', 'addr_mode', 'debug_id'] as const

const pick = (o: Record<string, unknown>, keys: readonly string[]) =>
  Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]))

export function scrubCrash<E extends CrashEvent>(event: E): E {
  const out: CrashEvent = pick(event, KEEP)
  if (typeof event.message === 'string') out.message = cleanDetail(event.message)
  if (event.exception?.values) {
    out.exception = {
      values: event.exception.values.map((v) => ({
        type: v.type,
        value: cleanDetail(String(v.value ?? '')),
        mechanism: v.mechanism && typeof v.mechanism === 'object' ? pick(v.mechanism as Record<string, unknown>, ['type', 'handled']) : undefined,
        stacktrace: v.stacktrace?.frames ? { frames: v.stacktrace.frames.map((f) => pick(f, FRAME_KEEP)) } : undefined,
      })),
    }
  }
  const contexts: NonNullable<CrashEvent['contexts']> = {}
  for (const [name, keys] of Object.entries(CONTEXT_KEEP)) {
    const c = event.contexts?.[name]
    if (c) contexts[name] = pick(c, keys)
  }
  out.contexts = contexts
  return out as E
}
