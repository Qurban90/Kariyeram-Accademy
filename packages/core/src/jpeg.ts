/**
 * Avatar JPEG-inin serverdə yoxlanması və metadatadan təmizlənməsi (CONTRACTS-WAVE-3, 5.3 "Avatar emalı").
 * Saf funksiya: Deno (Edge), Node (vitest) və brauzerdə eyni işləyir; native kitabxana və ya şəkil kodeki yoxdur.
 *
 * Nə edir (seqment səviyyəsində "ağ siyahı"):
 * - Fayl `FF D8` (SOI) ilə başlamalı və `FF D9` (EOI) ilə bitməlidir; EOI-dan sonra bayt qəbul olunmur.
 * - Saxlanılan seqmentlər yalnız şəkli çəkmək üçün lazım olanlardır: DQT, DHT, DRI, SOF0 (baseline) və ya SOF2
 *   (progressive), SOS və onun entropiya məlumatı (RSTn daxil). Hamısı olduğu kimi köçürülür.
 * - Atılan seqmentlər: APP0–APP15 (JFIF/JFXX miniatürü, EXIF, GPS, XMP, ICC, Photoshop IPTC, Adobe və s.) və COM.
 *   Əvəzində standart, miniatürsüz JFIF APP0 başlığı yazılır (uyğunluq üçün; içində istifadəçi məlumatı yoxdur).
 * - Qalan hər marker (SOF1/3/5–15, arifmetik kodlaşdırma, DNL, DHP, EXP, JPGn, TEM, seqmentdən kənar RSTn) → rədd.
 * - SOF: 8 bit dəqiqlik, 1 və ya 3 komponent, ölçü 128..1024 piksel, tərəflərin nisbəti ≤ 1.1; tək SOF, DQT və DHT
 *   ilk SOS-dan əvvəl olmalıdır.
 *
 * Nəyə ZƏMANƏT VERİLMİR (şəkil deşifrə edilmir, yenidən kodlaşdırılmır):
 * - piksel məlumatının düzgünlüyü və şəklin həqiqətən açılması (zədəli entropiya axını keçə bilər; brauzer onu qismən
 *   çəkər və ya çəkməz);
 * - entropiya məlumatında və ya cədvəl baytlarında (DQT/DHT) gizlədilmiş məlumat (steqanoqrafiya) tapılmır;
 * - şəklin məzmunu (uyğunsuz şəkil): yalnız şikayət və admin silməsi (R-16 / kontrakt 13.2).
 * Zəmanət verilən: çıxışda APPn/COM seqmenti (EXIF, GPS koordinatı, kamera modeli, XMP, miniatür) və EOI-dan sonrakı
 * əlavə yoxdur; çıxış yalnız ağ siyahıdakı seqmentlərdən ibarətdir və ölçü həddi daxilindədir.
 */

export type JpegResult =
  | { ok: true; bytes: Uint8Array; width: number; height: number }
  | { ok: false; reason: string }

export const JPEG_MIN_SIDE = 128
export const JPEG_MAX_SIDE = 1024
export const JPEG_MAX_RATIO = 1.1
/** Seqment sayı həddi (iş həcmi məhdud olsun; adi JPEG-də 10–30 seqment olur). */
const MAX_SEGMENTS = 256

/** Miniatürsüz JFIF 1.01 APP0: sıxlıq 1:1, istifadəçi məlumatı yoxdur. */
const JFIF = Uint8Array.of(0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00)

const SOF0 = 0xc0
const SOF2 = 0xc2
const DHT = 0xc4
const DQT = 0xdb
const DRI = 0xdd
const SOS = 0xda
const EOI = 0xd9
const COM = 0xfe

const isApp = (m: number) => m >= 0xe0 && m <= 0xef
const isRst = (m: number) => m >= 0xd0 && m <= 0xd7

export function sanitizeJpeg(src: Uint8Array): JpegResult {
  const n = src.length
  const fail = (reason: string): JpegResult => ({ ok: false, reason })
  if (n < 4 || src[0] !== 0xff || src[1] !== 0xd8 || src[2] !== 0xff) return fail('not_jpeg')
  if (src[n - 2] !== 0xff || src[n - 1] !== EOI) return fail('no_eoi')

  const out: Uint8Array[] = [Uint8Array.of(0xff, 0xd8), JFIF]
  let i = 2
  let segments = 0
  let width = 0
  let height = 0
  let sof = false
  let dqt = false
  let dht = false
  let scans = 0

  for (;;) {
    if (++segments > MAX_SEGMENTS) return fail('too_many_segments')
    // Marker: FF, istəyə bağlı əlavə FF (doldurma), sonra marker kodu.
    if (i >= n || src[i] !== 0xff) return fail('bad_marker')
    while (i < n && src[i] === 0xff) i++
    if (i >= n) return fail('truncated')
    const m = src[i]!
    i++

    if (m === EOI) {
      if (scans === 0) return fail('no_scan')
      if (i !== n) return fail('trailing_data')
      out.push(Uint8Array.of(0xff, EOI))
      break
    }
    if (m === 0x00 || isRst(m) || m === 0x01 || m === 0xd8) return fail('bad_marker')

    // Uzunluqlu seqment.
    if (i + 2 > n) return fail('truncated')
    const len = (src[i]! << 8) | src[i + 1]!
    if (len < 2 || i + len > n) return fail('bad_length')
    const start = i - 2
    const end = i + len

    if (isApp(m) || m === COM) {
      i = end // metadata atılır
      continue
    }

    if (m === SOF0 || m === SOF2) {
      if (sof) return fail('multiple_sof')
      if (len < 8) return fail('bad_sof')
      const precision = src[i + 2]!
      height = (src[i + 3]! << 8) | src[i + 4]!
      width = (src[i + 5]! << 8) | src[i + 6]!
      const comps = src[i + 7]!
      if (precision !== 8) return fail('bad_precision')
      if (comps !== 1 && comps !== 3) return fail('bad_components')
      if (len !== 8 + 3 * comps) return fail('bad_sof')
      if (width < JPEG_MIN_SIDE || height < JPEG_MIN_SIDE || width > JPEG_MAX_SIDE || height > JPEG_MAX_SIDE) return fail('bad_size')
      if (Math.max(width, height) > JPEG_MAX_RATIO * Math.min(width, height)) return fail('bad_ratio')
      sof = true
      out.push(src.subarray(start, end))
      i = end
      continue
    }
    if (m === DQT || m === DHT || m === DRI) {
      if (m === DQT) dqt = true
      if (m === DHT) dht = true
      out.push(src.subarray(start, end))
      i = end
      continue
    }
    if (m === SOS) {
      if (!sof || !dqt || !dht) return fail('scan_before_tables')
      const ns = len >= 3 ? src[i + 2]! : 0
      if (ns < 1 || ns > 4 || len !== 6 + 2 * ns) return fail('bad_sos')
      // Entropiya məlumatı: FF 00 (doldurma) və FF D0..D7 (RSTn) məlumatın hissəsidir; FF FF doldurma ola bilər.
      // Başqa FF xx növbəti markerdir: skan orada bitir.
      let j = end
      for (;;) {
        if (j >= n) return fail('truncated')
        if (src[j] !== 0xff) { j++; continue }
        let k = j + 1
        while (k < n && src[k] === 0xff) k++
        if (k >= n) return fail('truncated')
        const c = src[k]!
        if (c === 0x00 || isRst(c)) { j = k + 1; continue }
        break
      }
      out.push(src.subarray(start, j))
      scans++
      i = j
      continue
    }
    return fail('unsupported_marker')
  }

  let total = 0
  for (const p of out) total += p.length
  const bytes = new Uint8Array(total)
  let off = 0
  for (const p of out) { bytes.set(p, off); off += p.length }
  return { ok: true, bytes, width, height }
}
