/**
 * Azərbaycan dilində tarix, nisbi vaxt və say formatı. Intl-ə etibar etmirik: Chromium-un və bəzi Android ICU
 * versiyalarının az-AZ məlumatı natamamdır ("2026 M11 5" kimi çıxır). Vaxt cihazın yerli vaxtıdır.
 */
import { t } from '../i18n/az'

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'] as const
const WEEKDAYS = ['bazar', 'bazar ertəsi', 'çərşənbə axşamı', 'çərşənbə', 'cümə axşamı', 'cümə', 'şənbə'] as const
const MIN_MS = 60_000
const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000

const toDate = (d: Date | string | number) => (d instanceof Date ? d : new Date(d))
const pad = (n: number) => String(n).padStart(2, '0')

/** "5 noyabr 2026" */
export function fmtDate(d: Date | string | number): string {
  const x = toDate(d)
  if (Number.isNaN(x.getTime())) return '—'
  return `${x.getDate()} ${MONTHS[x.getMonth()]} ${x.getFullYear()}`
}

/** "5 noyabr 2026, 17:09" */
export function fmtDateTime(d: Date | string | number): string {
  const x = toDate(d)
  if (Number.isNaN(x.getTime())) return '—'
  return `${fmtDate(x)}, ${pad(x.getHours())}:${pad(x.getMinutes())}`
}

/** "cümə axşamı, 5 noyabr, 17:09" (canlı dərs cədvəli üçün; il göstərilmir) */
export function fmtWhen(d: Date | string | number): string {
  const x = toDate(d)
  if (Number.isNaN(x.getTime())) return '—'
  return `${WEEKDAYS[x.getDay()]}, ${x.getDate()} ${MONTHS[x.getMonth()]}, ${pad(x.getHours())}:${pad(x.getMinutes())}`
}

/** Nisbi vaxt: "indicə", "12 dəq əvvəl", "3 saat əvvəl", "dünən", "4 gün əvvəl", sonra "5 noyabr 2026". */
export function relTime(iso: string, now: number = Date.now()): string {
  const ts = Date.parse(iso)
  if (Number.isNaN(ts) || Number.isNaN(now)) return '—'
  const diff = now - ts
  if (diff < MIN_MS) return t.time.now
  if (diff < HOUR_MS) return t.time.min(Math.floor(diff / MIN_MS))
  if (diff < DAY_MS) return t.time.hour(Math.floor(diff / HOUR_MS))
  const d = new Date(ts)
  const n = new Date(now)
  const y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1, 12)
  if (d.getFullYear() === y.getFullYear() && d.getMonth() === y.getMonth() && d.getDate() === y.getDate()) {
    return t.time.yesterday
  }
  if (diff < 7 * DAY_MS) return t.time.days(Math.floor(diff / DAY_MS))
  return fmtDate(d)
}

/** Tam ədədi minliklərə adi boşluqla bölür (Intl-siz): 1250 → "1 250", -1250 → "-1 250". */
export function fmtInt(n: number): string {
  const r = Math.round(n)
  if (!Number.isFinite(r)) return '—'
  const grouped = String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return r < 0 ? `-${grouped}` : grouped
}

/** Oxuma müddəti (dəqiqə): "45 dəq", "2 saat", "2 saat 15 dəq". */
export function fmtStudy(min: number): string {
  const total = Math.max(0, Math.round(Number.isFinite(min) ? min : 0))
  if (total < 60) return t.fmt.min(total)
  const h = Math.floor(total / 60)
  const m = total % 60
  return m === 0 ? t.fmt.hours(h) : t.fmt.hoursMin(h, m)
}
