import { describe, expect, it } from 'vitest'
import { sanitizeJpeg } from './jpeg.ts'

// Sintetik JPEG: struktur (marker və uzunluqlar) real fayldakı kimidir, piksel məlumatı deşifrə olunmur.
const seg = (marker: number, body: number[]) => [0xff, marker, ((body.length + 2) >> 8) & 255, (body.length + 2) & 255, ...body]
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const SOI = [0xff, 0xd8]
const EOI = [0xff, 0xd9]
const dqt = seg(0xdb, [0x00, ...Array(64).fill(1)])
const dht = seg(0xc4, [0x00, 1, ...Array(15).fill(0), 0x00])
const sof = (w: number, h: number, comps = 3, marker = 0xc0, precision = 8) =>
  seg(marker, [precision, h >> 8, h & 255, w >> 8, w & 255, comps, ...Array.from({ length: comps }, (_, i) => [i + 1, 0x11, 0]).flat()])
const sos = seg(0xda, [3, 1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0])
// Entropiya məlumatı: FF 00 (doldurma) və FF D0 (RST0) məlumatın hissəsidir.
const scan = [0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78, 0x9a]
const exif = seg(0xe1, [...ascii('Exif'), 0, 0, ...ascii('GPS 40.4093N 49.8671E Canon EOS')])
const xmp = seg(0xe1, [...ascii('http://ns.adobe.com/xap/1.0/'), 0, ...ascii('<x:xmpmeta>secret</x:xmpmeta>')])
const jfifThumb = seg(0xe0, [...ascii('JFXX'), 0, 0x10, ...Array(40).fill(7)])
const com = seg(0xfe, ascii('Telefon: +994501234567'))
const icc = seg(0xe2, [...ascii('ICC_PROFILE'), 0, 1, 1, 9, 9, 9])

const jpeg = (...parts: number[][]) => Uint8Array.from(parts.flat())
const text = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join('')
const why = (b: Uint8Array) => { const r = sanitizeJpeg(b); return r.ok ? 'ok' : r.reason }
const good = (w = 512, h = 512, extra: number[][] = []) => jpeg(SOI, ...extra, dqt, sof(w, h), dht, sos, scan, EOI)

describe('sanitizeJpeg: metadata atılır', () => {
  it('EXIF/GPS, XMP, JFXX miniatürü, ICC və COM atılır; təmiz JFIF APP0 yazılır', () => {
    const r = sanitizeJpeg(good(512, 512, [jfifThumb, exif, xmp, icc, com]))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const t = text(r.bytes)
    for (const s of ['Exif', 'GPS', 'Canon', 'xmpmeta', 'secret', 'JFXX', 'ICC_PROFILE', '+994']) expect(t.includes(s), s).toBe(false)
    expect(t.slice(6, 10)).toBe('JFIF')
    expect([r.width, r.height]).toEqual([512, 512])
    // Ağ siyahıdakı seqmentlər və skan olduğu kimi qalır.
    expect(r.bytes).toEqual(jpeg(SOI, [0xff, 0xe0, 0x00, 0x10, ...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0], dqt, sof(512, 512), dht, sos, scan, EOI))
  })
  it('metadata seqmentləri SOF/DHT arasında və skanlar arasında da (progressive) atılır', () => {
    const r = sanitizeJpeg(jpeg(SOI, dqt, exif, sof(300, 300, 3, 0xc2), com, dht, sos, scan, dht, xmp, sos, scan, EOI))
    expect(r.ok).toBe(true)
    if (r.ok) expect(text(r.bytes).includes('Exif') || text(r.bytes).includes('xmpmeta')).toBe(false)
  })
  it('markerlər arası FF doldurma baytları qəbul olunur', () => {
    const r = sanitizeJpeg(jpeg(SOI, [0xff], dqt, sof(256, 256), dht, sos, scan, [0xff], EOI))
    expect(r.ok).toBe(true)
  })
  it('boz (1 komponent) şəkil', () => {
    expect(sanitizeJpeg(jpeg(SOI, dqt, sof(200, 200, 1), dht, seg(0xda, [1, 1, 0x00, 0, 63, 0]), scan, EOI)).ok).toBe(true)
  })
})

describe('sanitizeJpeg: ölçü', () => {
  it('128..1024 və nisbət ≤ 1.1', () => {
    expect(sanitizeJpeg(good(128, 128)).ok).toBe(true)
    expect(sanitizeJpeg(good(1024, 1024)).ok).toBe(true)
    expect(sanitizeJpeg(good(512, 560)).ok).toBe(true)
    expect(sanitizeJpeg(good(127, 127))).toEqual({ ok: false, reason: 'bad_size' })
    expect(sanitizeJpeg(good(1025, 1025))).toEqual({ ok: false, reason: 'bad_size' })
    expect(sanitizeJpeg(good(512, 600))).toEqual({ ok: false, reason: 'bad_ratio' })
    expect(sanitizeJpeg(good(1024, 128))).toEqual({ ok: false, reason: 'bad_ratio' })
    expect(sanitizeJpeg(good(512, 0)).ok).toBe(false)
  })
})

describe('sanitizeJpeg: pozuq və ya başqa format', () => {
  it('PNG, GIF, boş, qısa', () => {
    expect(sanitizeJpeg(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toEqual({ ok: false, reason: 'not_jpeg' })
    expect(sanitizeJpeg(Uint8Array.from(ascii('GIF89a......')))).toEqual({ ok: false, reason: 'not_jpeg' })
    expect(sanitizeJpeg(new Uint8Array(0)).ok).toBe(false)
    expect(sanitizeJpeg(Uint8Array.from([0xff, 0xd8, 0xff])).ok).toBe(false)
  })
  it('EOI yoxdur və ya EOI-dan sonra əlavə bayt var', () => {
    const g = good()
    expect(sanitizeJpeg(g.subarray(0, g.length - 2)).ok).toBe(false)
    expect(sanitizeJpeg(jpeg([...g], ascii('PK\x03\x04gizli-zip'), EOI)).ok).toBe(false)
    expect(sanitizeJpeg(jpeg([...g], [0, 0])).ok).toBe(false)
  })
  it('uzunluq fayldan kənara çıxır, kəsilmiş skan', () => {
    expect(why(jpeg(SOI, [0xff, 0xdb, 0x40, 0x00, 1, 2, 3], EOI))).toBe('bad_length')
    // SOS başlığının uzunluğu faylın sonundan kənara çıxır (sonda FF D9 olsa da).
    expect(why(jpeg(SOI, dqt, sof(256, 256), dht, [0xff, 0xda, 0x00, 0x40, 3, 1], EOI))).toBe('bad_length')
  })
  it('dəstəklənməyən SOF (extended, lossless, arifmetik), 12 bit, CMYK', () => {
    for (const m of [0xc1, 0xc3, 0xc9, 0xca]) {
      expect(sanitizeJpeg(jpeg(SOI, dqt, sof(256, 256, 3, m), dht, sos, scan, EOI)).ok, m.toString(16)).toBe(false)
    }
    expect(why(jpeg(SOI, dqt, sof(256, 256, 3, 0xc0, 12), dht, sos, scan, EOI))).toBe('bad_precision')
    expect(why(jpeg(SOI, dqt, sof(256, 256, 4), dht, sos, scan, EOI))).toBe('bad_components')
  })
  it('cədvəlsiz və ya SOF-suz skan, iki SOF, skansız fayl', () => {
    expect(why(jpeg(SOI, sof(256, 256), sos, scan, EOI))).toBe('scan_before_tables')
    expect(why(jpeg(SOI, dqt, dht, sos, scan, EOI))).toBe('scan_before_tables')
    expect(why(jpeg(SOI, dqt, sof(256, 256), sof(256, 256), dht, sos, scan, EOI))).toBe('multiple_sof')
    expect(why(jpeg(SOI, dqt, sof(256, 256), dht, EOI))).toBe('no_scan')
  })
  it('naməlum marker, skandan kənar RST, ikinci SOI', () => {
    expect(why(jpeg(SOI, seg(0xf0, [1, 2]), dqt, sof(256, 256), dht, sos, scan, EOI))).toBe('unsupported_marker')
    expect(why(jpeg(SOI, [0xff, 0xd0], dqt, sof(256, 256), dht, sos, scan, EOI))).toBe('bad_marker')
    expect(why(jpeg(SOI, SOI, dqt, sof(256, 256), dht, sos, scan, EOI))).toBe('bad_marker')
  })
  it('çox sayda seqment (iş həcmi məhduddur)', () => {
    const many = Array.from({ length: 300 }, () => com)
    expect(why(jpeg(SOI, ...many, dqt, sof(256, 256), dht, sos, scan, EOI))).toBe('too_many_segments')
  })
  it('təmizlənmiş çıxış yenidən təmizlənəndə dəyişmir (idempotent)', () => {
    const r1 = sanitizeJpeg(good(400, 400, [exif]))
    expect(r1.ok).toBe(true)
    if (!r1.ok) return
    const r2 = sanitizeJpeg(r1.bytes)
    expect(r2.ok && r2.bytes).toEqual(r1.bytes)
  })
})
