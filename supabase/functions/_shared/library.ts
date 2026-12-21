/**
 * Konspekt şkafı: icazə DB-də (library_open, audit ilə).
 * PDF: fayl heç vaxt birbaşa ünvanla verilmir; server onu oxuyur, hər səhifəyə tələbə nömrəsini vurur və baytları qaytarır (R-13).
 */
import { ApiError, unwrap } from './errors.ts'
import type { Db } from './handlers.ts'
import type { StorageDeps } from './supabase.ts'
import { describeError } from './logsafe.ts'

/** Su nişanı vurulan ən böyük fayl. Edge funksiyasının CPU/yaddaş limiti üçün (ölçmə: docs/PERFORMANCE.md). */
export const MAX_STAMP_BYTES = 15 * 1024 * 1024
export type Stamp = (src: Uint8Array, text: string) => Promise<Uint8Array>
export interface FileOut { __file: { bytes: Uint8Array; contentType: string; filename: string } }

function need(s: StorageDeps | undefined): StorageDeps {
  if (!s) throw new ApiError('storage_not_configured', 503)
  return s
}

export async function open(db: Db, storage: StorageDeps | undefined, user: string, item: string) {
  const r = unwrap(await db.rpc<Record<string, unknown>>('library_open', { p_user: user, p_item: item }))
  // PDF üçün yalnız metadata: faylın özü library/pdf marşrutundan su nişanı ilə gəlir.
  if (r.kind === 'pdf') return { kind: 'pdf', title: r.title, watermark: r.watermark }
  return { kind: 'text', title: r.title, watermark: r.watermark, body: r.body }
}

export async function pdf(db: Db, storage: StorageDeps | undefined, user: string, item: string, stamp: Stamp, textFor: (no: unknown) => string): Promise<FileOut> {
  const r = unwrap(await db.rpc<Record<string, unknown>>('library_open', { p_user: user, p_item: item }))
  if (r.kind !== 'pdf' || !r.storage_path) throw new ApiError('not_pdf')
  const raw = await need(storage).download(String(r.storage_path))
  if (raw.byteLength > MAX_STAMP_BYTES) throw new ApiError('too_large', 413)
  const bytes = await stamp(raw, textFor(r.watermark))
  return { __file: { bytes, contentType: 'application/pdf', filename: 'konspekt.pdf' } }
}

/**
 * Bucket-də konspekt faylının yeganə icazəli yolu: `<fənn slug>/<uuid>.pdf` (DB-dəki CHECK ilə eyni qayda, 20261104000011).
 * Slug yalnız kiçik latın hərfi, rəqəm və defis: nöqtə, əlavə `/`, `\`, `%` (kodlaşdırma) mümkün deyil, ona görə
 * `../` və ya başqa bucket-ə çıxış yoxdur. uploadUrl da, add də (service_role ilə oxuma/silmədən əvvəl) yalnız bunu işlədir.
 */
const SUBJECT_SLUG = /^[a-z0-9-]{1,40}$/
const LIBRARY_PATH = /^([a-z0-9-]{1,40})\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/
export function isLibraryPath(subject: string, path: string): boolean {
  return SUBJECT_SLUG.test(subject) && LIBRARY_PATH.exec(path)?.[1] === subject
}

export async function uploadUrl(db: Db, storage: StorageDeps | undefined, user: string, subject: string) {
  if (!(await db.rpc<boolean>('is_staff', { p: user }))) throw new ApiError('forbidden', 403)
  if (!SUBJECT_SLUG.test(subject)) throw new ApiError('bad_subject')
  const path = `${subject}/${crypto.randomUUID()}.pdf`
  if (!isLibraryPath(subject, path)) throw new ApiError('bad_subject')
  return need(storage).signUpload(path)
}

/** PDF başlığı (`%PDF-`) bu qədər baytın içində axtarılır (spesifikasiya başlıqdan əvvəl az miqdar zibilə dözür, pdf-lib də). */
export const PDF_SNIFF_BYTES = 1024
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] // %PDF-

const warn = (msg: string, data: Record<string, unknown>) => console.log(JSON.stringify({ level: 'warn', msg, ...data }))

export function hasPdfMagic(b: Uint8Array): boolean {
  outer: for (let i = 0; i + PDF_MAGIC.length <= b.byteLength; i++) {
    for (let j = 0; j < PDF_MAGIC.length; j++) if (b[i + j] !== PDF_MAGIC[j]) continue outer
    return true
  }
  return false
}

/**
 * D-112: müəllim faylı imzalı ünvanla birbaşa bucket-ə yükləyir, server baytları ilk dəfə burada görür.
 * Fayla toxunmazdan əvvəl: yalnız müəllim və yalnız `isLibraryPath` formatında yol (RPC də yoxlayır).
 * Sonra yalnız ilk 1 KB oxunur (Range). Fayl YALNIZ müsbət sübutla silinir: oxuma 0-cı baytdan başlayıb, ən azı 5 bayt
 * və bütün yoxlama pəncərəsi (1 KB və ya faylın hamısı) oxunub, içində `%PDF-` yoxdur; və ya serverin dediyi ölçü
 * su nişanı həddindən böyükdür. Boş/qısa oxuma və gözlənilməz storage cavabı silmədən rədd olunur.
 * Silmədən əvvəl: bu yola istinad edən `library_items` sətri varsa (başqa müəllimin konspekti) və ya bu bilinmirsə silinmir.
 * Qaytarır: faylın serverdə ölçülmüş ölçüsü (bilinmirsə klientin dediyi).
 */
async function checkUploadedPdf(db: Db, st: StorageDeps, user: string, subject: string, path: string, claimed: number | undefined) {
  if (!(await db.rpc<boolean>('is_staff', { p: user }))) throw new ApiError('forbidden', 403)
  if (!SUBJECT_SLUG.test(subject)) throw new ApiError('bad_subject')
  if (!isLibraryPath(subject, path)) throw new ApiError('bad_path')
  let h: Awaited<ReturnType<StorageDeps['head']>>
  try {
    h = await st.head(path, PDF_SNIFF_BYTES)
  } catch (e) {
    warn('pdf_check_failed', { why: 'storage_head', ...describeError(e) })
    throw new ApiError('storage_unavailable', 503)
  }
  if (!h) throw new ApiError('bad_file') // fayl yüklənməyib
  const got = h.bytes.byteLength
  const window = got === PDF_SNIFF_BYTES || (h.size !== null && got === h.size)
  const tooBig = h.size !== null && h.size > MAX_STAMP_BYTES
  const isPdf = hasPdfMagic(h.bytes)
  const notPdf = !isPdf && got >= PDF_MAGIC.length && window
  if (!notPdf && !tooBig) {
    if (isPdf) return h.size ?? claimed
    // Boş və ya yarımçıq oxuma: fayl haqqında sübut yoxdur, silinmir.
    warn('pdf_check_inconclusive', { got, size: h.size })
    throw new ApiError('bad_file')
  }
  const bad = notPdf ? new ApiError('bad_file') : new ApiError('too_large', 413)
  let referenced: boolean
  try {
    referenced = await st.referenced(path)
  } catch (e) {
    warn('storage_remove_skipped', { why: 'reference_check_failed', ...describeError(e) })
    throw bad
  }
  if (referenced) {
    warn('storage_remove_skipped', { why: 'referenced' })
    throw bad
  }
  await st.remove(path).catch((e) => warn('storage_remove_failed', { why: 'bad_upload', ...describeError(e) }))
  throw bad
}

export interface AddBody { subject: string; topic?: string; title: string; kind: 'text' | 'pdf'; free: boolean; body?: string; path?: string; bytes?: number }
export async function add(db: Db, storage: StorageDeps | undefined, user: string, b: AddBody) {
  if (b.kind === 'pdf') b = { ...b, bytes: await checkUploadedPdf(db, need(storage), user, b.subject, b.path ?? '', b.bytes) }
  return unwrap(await db.rpc<Record<string, unknown>>('staff_library_add', {
    p_staff: user, p_subject: b.subject, p_topic: b.topic ?? null, p_title: b.title, p_kind: b.kind, p_free: b.free,
    p_body: b.body ?? null, p_storage_path: b.path ?? null, p_bytes: b.bytes ?? null,
  }))
}

export async function remove(db: Db, storage: StorageDeps | undefined, user: string, item: string) {
  const r = unwrap(await db.rpc<Record<string, unknown>>('staff_library_delete', { p_staff: user, p_item: item }))
  if (r.storage_path && storage) {
    // Metadata silinib: fayl silinməsi uğursuz olsa belə artıq heç kim imzalı URL ala bilmir.
    await storage.remove(String(r.storage_path)).catch((e) => console.log(JSON.stringify({ level: 'warn', msg: 'storage_remove_failed', ...describeError(e) })))
  }
  return { ok: true }
}
