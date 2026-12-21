/** Onluq kəsr Azərbaycan yazısı ilə: ayırıcı vergüldür (0.35 → "0,35"). Intl-siz, hər platformada eyni nəticə. */
export function fmtDec(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return '—'
  const s = n.toFixed(digits)
  // -0.001 → "-0.00": sıfırın qarşısında mənasız mənfi işarəsi qalmasın.
  const clean = Number(s) === 0 ? s.replace(/^-/, '') : s
  return clean.replace('.', ',')
}
