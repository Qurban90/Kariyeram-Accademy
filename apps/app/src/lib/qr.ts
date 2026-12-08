/**
 * Profil QR kodu (CONTRACTS-WAVE-3, bölmə 8). Saf funksiyalar: native modul yoxdur, heç biri atmır.
 * Məzmun: `karyeram://u/<student_no>` (`app.json` `scheme: "karyeram"`). QR şəklinin çəkilməsi və kamera UI-dadır.
 *
 * Qayda: böyük hərf, boşluq, sorğu sətri, `#`, əlavə yol qəbul edilmir; uyğun gəlməyən QR heç bir ünvan açmır.
 * Eyni regex deep link ekranında (`app/u/[no].tsx`) da işlədilir: `parseProfileNoParam`.
 */

const PREFIX = 'karyeram://u/'
const QR_RE = /^karyeram:\/\/u\/([1-9][0-9]{0,9})$/
const NO_RE = /^[1-9][0-9]{0,9}$/
/** Tələbə nömrəsinin yuxarı həddi (`no`: `int 1..9_999_999_999`, bölmə 5.1). */
const MAX_NO = 9_999_999_999

/** Ən uzun düzgün məzmun: `karyeram://u/` (13) + 10 rəqəm. */
export const QR_MAX_LENGTH = 23
/** Skaner bundan uzun mətni yoxlamadan atır. */
export const QR_SCAN_MAX_INPUT = 64
/** Eyni kodun təkrar emal olunmadığı pəncərə. */
export const QR_SAME_CODE_WINDOW_MS = 2000

/** `empty`: mətn yoxdur; `too_long`: 64-dən uzun (yoxlanmır); `bad_qr`: QR-dır, amma profil kodu deyil. */
export type QrFailure = 'empty' | 'too_long' | 'bad_qr'
export type QrParse = { ok: true; no: number } | { ok: false; reason: QrFailure }

const validNo = (no: number) => Number.isSafeInteger(no) && no >= 1 && no <= MAX_NO

/** Öz profil QR-ının mətni. Yanlış nömrədə null. */
export function buildProfileQr(no: number): string | null {
  return validNo(no) ? `${PREFIX}${no}` : null
}

/** Skan edilmiş mətni yoxlayır. Heç vaxt atmır. */
export function parseProfileQr(text: unknown): QrParse {
  if (typeof text !== 'string' || text.length === 0) return { ok: false, reason: 'empty' }
  if (text.length > QR_SCAN_MAX_INPUT) return { ok: false, reason: 'too_long' }
  const m = QR_RE.exec(text)
  if (!m) return { ok: false, reason: 'bad_qr' }
  return { ok: true, no: Number(m[1]) }
}

/**
 * Skanerin nə edəcəyi: `ignore` → səssiz, skan davam edir; `bad_qr` → `bad_qr` mətni, 2 s sonra davam;
 * `self` → öz profili; `profile` → `/profile/[no]` (orada `profile/get`; 404 → "Profil tapılmadı").
 */
export type QrScanTarget = { kind: 'ignore' } | { kind: 'bad_qr' } | { kind: 'self'; no: number } | { kind: 'profile'; no: number }

export function qrScanTarget(text: unknown, myNo: number | null | undefined): QrScanTarget {
  const r = parseProfileQr(text)
  if (!r.ok) return r.reason === 'bad_qr' ? { kind: 'bad_qr' } : { kind: 'ignore' }
  return r.no === myNo ? { kind: 'self', no: r.no } : { kind: 'profile', no: r.no }
}

/**
 * Təkrar emal qapısı: eyni mətn `windowMs` ərzində ikinci dəfə `false` qaytarır. Kamera eyni kodu saniyədə
 * dəfələrlə oxuyur; qapı bir skan = bir əməl edir. `now` testdə verilir.
 */
export function createScanGate(windowMs: number = QR_SAME_CODE_WINDOW_MS): (text: string, now?: number) => boolean {
  let last: string | null = null
  let at = -Infinity
  return (text, now = Date.now()) => {
    if (text === last && now - at < windowMs) return false
    last = text
    at = now
    return true
  }
}

/** Deep link parametri (`/u/104829`): eyni qayda. Uyğun deyilsə null (ekran heç bir sorğu göndərmir). */
export function parseProfileNoParam(param: string | string[] | undefined): number | null {
  const v = Array.isArray(param) ? (param.length === 1 ? param[0] : undefined) : param
  if (typeof v !== 'string' || !NO_RE.test(v)) return null
  return Number(v)
}
