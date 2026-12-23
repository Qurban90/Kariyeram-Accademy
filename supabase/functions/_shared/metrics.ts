/**
 * Tətbiqin adsız sayğacları (ADR 0020). Klient saylarını yığıb dəstə ilə göndərir; bazaya istifadəçi ID-si, IP və cihaz ötürülmür.
 * Ad yalnız marşrut şablonu və ya xəta növüdür; xəta mətni burada bir də maskalanır (`logsafe.ts`).
 */
import { ApiError, unwrap } from './errors.ts'
import type { Db } from './handlers.ts'
import { maskSecrets } from './logsafe.ts'
import { int, obj, oneOf, str } from './validate.ts'

const KINDS = ['screen', 'start', 'api', 'error'] as const
const NAME = /^[A-Za-z0-9_()[\]/:.+-]{1,80}$/
export const METRICS_MAX_ITEMS = 60

export function recordMetrics(db: Db, b: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!Array.isArray(b.items) || b.items.length === 0 || b.items.length > METRICS_MAX_ITEMS) throw new ApiError('bad_items')
  const items = b.items.map((x) => {
    const i = obj(x)
    const name = str(i, 'name', 1, 80)!
    if (!NAME.test(name)) throw new ApiError('bad_name')
    const kind = oneOf(i, 'kind', KINDS)!
    const detail = kind === 'error' ? str(i, 'detail', 0, 400, true) : undefined
    return {
      kind, name, n: int(i, 'n', 1, 500)!, ms: int(i, 'ms', 0, 600_000_000, true) ?? 0, max: int(i, 'max', 0, 9_999_999, true) ?? 0,
      ...(detail ? { detail: maskSecrets(detail).slice(0, 300) } : {}),
    }
  })
  return db.rpc<Record<string, unknown>>('record_app_metrics', {
    p_platform: oneOf(b, 'platform', ['web', 'android', 'ios'])!, p_version: str(b, 'version', 5, 11)!, p_items: items,
  }).then(unwrap)
}
