// Gündəlik xəta yoxlaması (ADR 0020): dünənki adsız sayğaclardan xəta sayı oxunur. Həddi keçəndə axın qırmızı olur və GitHub
// sahibə e-poçt göndərir. Jurnal açıqdır: yalnız saylar və xəta növünün adı yazılır, mətn yazılmır.
// Mühit: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF; MAX_ERRORS (20), DAYS_AGO (1).
import { pathToFileURL } from 'node:url'

export const SQL = (ago) => `select kind, name, sum(n)::int as n, (sum(ms_total) / greatest(sum(n), 1))::int as avg
  from public.app_metrics where day = (now() at time zone 'Asia/Baku')::date - ${Number(ago) | 0} and kind in ('error', 'start') group by kind, name order by 3 desc`

/** @param {{kind: string, name: string, n: number, avg: number}[]} rows */
export function verdict(rows, max) {
  const errors = rows.filter((r) => r.kind === 'error')
  const total = errors.reduce((a, r) => a + r.n, 0)
  const start = rows.find((r) => r.kind === 'start')
  return {
    ok: total <= max,
    lines: [
      `Xəta: ${total} (hədd ${max})`,
      ...errors.slice(0, 5).map((r) => `  ${String(r.name).replace(/[^A-Za-z0-9_()[\]/:.+-]/g, '_')}: ${r.n}`),
      start ? `Açılış: orta ${(start.avg / 1000).toFixed(1)} san, ${start.n} dəfə` : 'Açılış: qeyd yoxdur',
    ],
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { SUPABASE_ACCESS_TOKEN: token, SUPABASE_PROJECT_REF: ref } = process.env
  if (!token || !ref) { console.log('::warning::Supabase sirləri yoxdur: yoxlama keçildi.'); process.exit(0) }
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query: SQL(process.env.DAYS_AGO ?? 1) }), signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) {
    const missing = (await res.text()).includes('42P01')
    console.log(missing ? '::warning::app_metrics hələ yoxdur (migrasiya tətbiq olunmayıb).' : `::error::Sorğu alınmadı: kod ${res.status}`)
    process.exit(missing ? 0 : 1)
  }
  const v = verdict(await res.json(), Number(process.env.MAX_ERRORS ?? 20))
  console.log(v.lines.join('\n'))
  if (!v.ok) { console.log(`::error::Dünən tətbiqdə çox xəta olub. ${v.lines[0]}. Təfərrüat: Admin otağı → Statistika.`); process.exit(1) }
}
