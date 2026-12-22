/**
 * Sızmış parol yoxlaması (ADR 0018; Have I Been Pwned "range", k-anonimlik). Parolun SHA-1 heşi CİHAZDA hesablanır, serverə
 * yalnız ilk 5 hex simvolu gedir (`account/password-check`), server həmin başlıqla başlayan bütün heşlərin quyruqlarını qaytarır,
 * müqayisə burada olur. Parol və tam heş cihazdan çıxmır, heç yerə yazılmır.
 *
 * Fail-open: modul yoxdursa, şəbəkə, limit və ya xidmət xətasında, 5 saniyədən gec cavabda parol keçir (lokal qaydalar qalır).
 */

type CryptoLib = { digestStringAsync(algorithm: string, data: string): Promise<string> }
let cryptoLoader: () => unknown = () => { try { return require('expo-crypto') } catch { return null } }
/** Yalnız testlər üçün. */
export function setCryptoLoader(fn: () => unknown): void { cryptoLoader = fn }

const WAIT_MS = 5_000

/** SHA-1, böyük hərfli hex (40 simvol). Modul yoxdursa və ya xəta atsa null (vebdə yalnız HTTPS və localhost-da var). */
export async function sha1Hex(text: string): Promise<string | null> {
  try {
    const lib = cryptoLoader() as CryptoLib | null
    const hex = await lib?.digestStringAsync('SHA-1', text)
    return typeof hex === 'string' && /^[0-9a-f]{40}$/i.test(hex) ? hex.toUpperCase() : null
  } catch { return null }
}

/** HIBP cavabında (`QUYRUQ:SAY` sətirləri) quyruq varmı. Sayı 0 olan sətir doldurmadır (`Add-Padding`), sayılmır. */
export function rangeHas(range: string, suffix: string): boolean {
  const want = suffix.toUpperCase()
  return range.split(/\r?\n/).some((line) => {
    const [s, n] = line.trim().split(':')
    return s?.toUpperCase() === want && Number(n) > 0
  })
}

/** `fetchRange`: yalnız 5 simvolluq başlığı alır. Yoxlamaq olmadısa `false` (parol keçir). */
export async function isBreached(password: string, fetchRange: (prefix: string) => Promise<{ range: string | null }>, waitMs = WAIT_MS): Promise<boolean> {
  const hash = await sha1Hex(password)
  if (!hash) return false
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitMs) })
    const r = await Promise.race([fetchRange(hash.slice(0, 5)), late])
    return typeof r?.range === 'string' && rangeHas(r.range, hash.slice(5))
  } catch { return false } finally { clearTimeout(timer) }
}
