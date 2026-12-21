import { describe, expect, it, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import * as library from './library.ts'
import { dispatch, type Ctx } from './router.ts'
import { stampPdf, stampText } from './stamp.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
const I1 = '22222222-2222-2222-2222-222222222222'

const storage = (file: Uint8Array = new Uint8Array([1, 2, 3]), exists = true) => ({
  download: vi.fn(async (_p: string) => file),
  signUpload: vi.fn(async (p: string) => ({ path: p, token: 'up' })),
  remove: vi.fn(async (_p: string) => {}),
  // Range oxumasının modeli: yalnız ilk n bayt, ölçü ayrıca.
  head: vi.fn(async (_p: string, n: number): Promise<{ bytes: Uint8Array; size: number | null } | null> => (exists ? { bytes: file.subarray(0, n), size: file.byteLength } : null)),
  // Defolt: heç bir library_items sətri bu yola istinad etmir.
  referenced: vi.fn(async (_p: string) => false),
})
const PDF_HEAD = new TextEncoder().encode('%PDF-1.4\n%âãÏÓ\n1 0 obj')
const PATH = 'informatika/3f2a9c1e-0b7d-4e5f-8a9b-0c1d2e3f4a5b.pdf'
/** is_staff → staffOk; staff_library_add → { id }; çağırışlar yazılır. */
const addDb = (staffOk = true) => {
  const calls: [string, Record<string, unknown>][] = []
  return { calls, db: { async rpc(fn: string, args: Record<string, unknown>) { calls.push([fn, args]); return (fn === 'is_staff' ? staffOk : { id: 'n1' }) as never } } }
}
const pdfBody = (over: Partial<library.AddBody> = {}): library.AddBody => ({ subject: 'informatika', title: 'K', kind: 'pdf', free: false, path: PATH, bytes: 999, ...over })

describe('konspekt şkafı', () => {
  it('open: PDF üçün yalnız metadata (fayl ünvanı yox); mətn: gövdə', async () => {
    const st = storage()
    const db = { async rpc() { return { kind: 'pdf', title: 'T', watermark: 17, storage_path: 'inf/a.pdf' } as never } }
    const r = await library.open(db, st, U1, I1)
    expect(r).toEqual({ kind: 'pdf', title: 'T', watermark: 17 })
    expect(JSON.stringify(r)).not.toContain('inf/a.pdf')
    const db2 = { async rpc() { return { kind: 'text', title: 'T', watermark: 17, body: 'mətn' } as never } }
    expect(await library.open(db2, st, U1, I1)).toMatchObject({ kind: 'text', body: 'mətn' })
  })
  it('pdf: icazədən sonra fayl serverdə oxunur və su nişanı ilə qaytarılır', async () => {
    const st = storage(new Uint8Array([9, 9]))
    const stamp = vi.fn(async (b: Uint8Array, t: string) => new Uint8Array([...b, t.length]))
    const db = { async rpc() { return { kind: 'pdf', title: 'T', watermark: 1152, storage_path: 'inf/a.pdf' } as never } }
    const out = await library.pdf(db, st, U1, I1, stamp, (no) => `No ${no}`)
    expect(st.download).toHaveBeenCalledWith('inf/a.pdf')
    expect(stamp).toHaveBeenCalledWith(new Uint8Array([9, 9]), 'No 1152')
    expect(out.__file.contentType).toBe('application/pdf')
  })
  it('pdf: icazə yoxdursa fayl oxunmur; böyük fayl rədd olunur; mətn konspekt PDF deyil', async () => {
    const st = storage()
    await expect(library.pdf({ async rpc() { return { error: 'forbidden' } as never } }, st, U1, I1, vi.fn(), String)).rejects.toMatchObject({ status: 403 })
    expect(st.download).not.toHaveBeenCalled()
    await expect(library.pdf({ async rpc() { return { kind: 'text', body: 'x' } as never } }, st, U1, I1, vi.fn(), String)).rejects.toMatchObject({ code: 'not_pdf' })
    const big = storage(new Uint8Array(library.MAX_STAMP_BYTES + 1))
    await expect(library.pdf({ async rpc() { return { kind: 'pdf', storage_path: 'a/b.pdf', watermark: 1 } as never } }, big, U1, I1, vi.fn(), String)).rejects.toMatchObject({ status: 413 })
  })
  it('stampPdf: real PDF-in hər səhifəsinə yazır, metadata-da da var; zibil fayl rədd', async () => {
    const src = await PDFDocument.create()
    src.addPage([595, 842]); src.addPage([842, 595])
    const raw = await src.save()
    const text = stampText(1152, new Date(Date.UTC(2026, 10, 4)))
    expect(text).toBe('Karyeram Accademy - Telebe No 1152 - 04.11.2026')
    const out = await stampPdf(raw, text)
    const doc = await PDFDocument.load(out)
    expect(doc.getPageCount()).toBe(2)
    expect(doc.getSubject()).toBe(text)
    expect(out.byteLength).toBeGreaterThan(raw.byteLength)
    await expect(stampPdf(new Uint8Array([1, 2, 3]), text)).rejects.toMatchObject({ code: 'pdf_unreadable', status: 422 })
    expect(stampText('12; DROP', new Date())).toContain('Telebe No 12 ')
  })
  it('yükləmə ünvanı yalnız müəllimə, yol serverdə yaradılır', async () => {
    const st = storage()
    await expect(library.uploadUrl({ async rpc() { return false as never } }, st, U1, 'inf')).rejects.toMatchObject({ status: 403 })
    const r = await library.uploadUrl({ async rpc() { return true as never } }, st, U1, 'inf')
    expect(r.path).toMatch(/^inf\/[0-9a-f-]{36}\.pdf$/)
    await expect(library.uploadUrl({ async rpc() { return true as never } }, st, U1, '../x')).rejects.toMatchObject({ code: 'bad_subject' })
    for (const s of ['..', 'a.b', 'inf/x', '..%2f', 'Inf', 'inf\\x', '', 'a'.repeat(41)]) {
      await expect(library.uploadUrl({ async rpc() { return true as never } }, st, U1, s)).rejects.toMatchObject({ code: 'bad_subject' })
    }
    expect(st.signUpload).toHaveBeenCalledTimes(1)
    expect(library.isLibraryPath('inf', r.path)).toBe(true)
  })
  it('silmə: metadata, sonra fayl; storage xətası nəticəni pozmur', async () => {
    const st = storage(); st.remove.mockRejectedValueOnce(new Error('down'))
    const db = { async rpc() { return { ok: true, storage_path: 'inf/a.pdf' } as never } }
    expect(await library.remove(db, st, U1, I1)).toEqual({ ok: true })
    expect(st.remove).toHaveBeenCalledWith('inf/a.pdf')
  })
  it('router: storage yoxdursa 503, mətn tipində path qəbul olunmur', async () => {
    const seen: [string, Record<string, unknown>][] = []
    const db = { async rpc(fn: string, args: Record<string, unknown>) { seen.push([fn, args]); return { kind: 'pdf', storage_path: 'x/y.pdf', id: 'n' } as never } }
    const ctx: Ctx = { db, userId: U1, live: { cfg: null, rooms: null }, admin: { deleteAuthUser: async () => {}, setBan: async () => {} } }
    await expect(dispatch('library/pdf', ctx, { item: I1 })).rejects.toMatchObject({ status: 503 })
    await dispatch('staff/library/add', ctx, { subject: 'inf', title: 'K', kind: 'text', free: true, body: 'b', path: 'evil/../x.pdf' })
    expect(seen.at(-1)![1]).toMatchObject({ p_staff: U1, p_kind: 'text', p_storage_path: null, p_body: 'b' })
  })

  describe('PDF yükləməsinin məzmun yoxlaması (D-112)', () => {
    it('əsl PDF: yalnız ilk 1 KB oxunur, ölçü serverdə ölçülür (klientin dediyi yox), qeyd yazılır', async () => {
      const file = new Uint8Array(50_000); file.set(PDF_HEAD)
      const st = storage(file); const { db, calls } = addDb()
      expect(await library.add(db, st, U1, pdfBody())).toEqual({ id: 'n1' })
      expect(st.head).toHaveBeenCalledWith(PATH, library.PDF_SNIFF_BYTES)
      expect(st.download).not.toHaveBeenCalled()
      expect(st.remove).not.toHaveBeenCalled()
      expect(calls.map((c) => c[0])).toEqual(['is_staff', 'staff_library_add'])
      expect(calls[1]![1]).toMatchObject({ p_kind: 'pdf', p_storage_path: PATH, p_bytes: 50_000 })
    })
    it('PDF olmayan fayl: bad_file, fayl bucket-dən silinir, qeyd yazılmır', async () => {
      const st = storage(new TextEncoder().encode('<html><script>alert(1)</script></html>')); const { db, calls } = addDb()
      await expect(library.add(db, st, U1, pdfBody())).rejects.toMatchObject({ code: 'bad_file', status: 400 })
      expect(st.remove).toHaveBeenCalledWith(PATH)
      expect(calls.map((c) => c[0])).toEqual(['is_staff'])
    })
    it('silmə xətası: yenə bad_file (silmə xətası nəticəni dəyişmir)', async () => {
      const st = storage(new TextEncoder().encode('MZ\x90\x00 not a pdf')); st.remove.mockRejectedValueOnce(new Error('down'))
      await expect(library.add(addDb().db, st, U1, pdfBody())).rejects.toMatchObject({ code: 'bad_file' })
      expect(st.referenced).toHaveBeenCalledWith(PATH)
      expect(st.remove).toHaveBeenCalledWith(PATH)
    })
    it('boş, qısa və ya yarımçıq oxuma: bad_file, amma fayl SİLİNMİR (sübut yoxdur)', async () => {
      const cases: { bytes: Uint8Array; size: number | null }[] = [
        { bytes: new Uint8Array(0), size: 0 }, // boş fayl (416)
        { bytes: new Uint8Array(0), size: null }, // boş gövdə, ölçü bilinmir
        { bytes: new Uint8Array([1, 2, 3, 4]), size: 4 }, // 5 baytdan az
        { bytes: new Uint8Array(100).fill(65), size: 50_000 }, // pəncərə (1 KB) tam oxunmayıb
        { bytes: new Uint8Array(100).fill(65), size: null }, // qısa oxuma, ölçü bilinmir
      ]
      for (const c of cases) {
        const st = storage(); st.head.mockResolvedValueOnce(c)
        const { db, calls } = addDb()
        await expect(library.add(db, st, U1, pdfBody())).rejects.toMatchObject({ code: 'bad_file' })
        expect(st.remove).not.toHaveBeenCalled()
        expect(calls.map((x) => x[0])).toEqual(['is_staff'])
      }
    })
    it('tam pəncərə oxunub və PDF deyil: silinir (kiçik fayl bütövlüklə oxunub, ölçü dəqiqdir)', async () => {
      const small = new Uint8Array(600).fill(65)
      const st = storage(small)
      await expect(library.add(addDb().db, st, U1, pdfBody())).rejects.toMatchObject({ code: 'bad_file' })
      expect(st.remove).toHaveBeenCalledWith(PATH)
    })
    it('storage cavabı gözlənilməzdir (head xəta atır): 503, fayl silinmir, qeyd yazılmır', async () => {
      const st = storage(); st.head.mockRejectedValueOnce(new Error('storage head: 204'))
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      const { db, calls } = addDb()
      await expect(library.add(db, st, U1, pdfBody())).rejects.toMatchObject({ code: 'storage_unavailable', status: 503 })
      expect(st.remove).not.toHaveBeenCalled()
      expect(calls.map((x) => x[0])).toEqual(['is_staff'])
      expect(log.mock.calls.map((c) => String(c[0])).join('\n')).toContain('pdf_check_failed')
      log.mockRestore()
    })
    it('mövcud konspektin istinad etdiyi fayl heç vaxt silinmir; istinad yoxlaması uğursuzdursa da silinmir', async () => {
      const html = new TextEncoder().encode('<html><body>not a pdf</body></html>')
      const st1 = storage(html); st1.referenced.mockResolvedValueOnce(true)
      await expect(library.add(addDb().db, st1, U1, pdfBody())).rejects.toMatchObject({ code: 'bad_file' })
      expect(st1.referenced).toHaveBeenCalledWith(PATH)
      expect(st1.remove).not.toHaveBeenCalled()
      const st2 = storage(html); st2.referenced.mockRejectedValueOnce(new Error('library_items lookup: 503'))
      await expect(library.add(addDb().db, st2, U1, pdfBody())).rejects.toMatchObject({ code: 'bad_file' })
      expect(st2.remove).not.toHaveBeenCalled()
      // Böyük, amma istinad olunan PDF (köhnə qeyd, 25 MB-a qədər icazə var idi): too_large, silinmir.
      const st3 = storage(PDF_HEAD); st3.head.mockResolvedValueOnce({ bytes: PDF_HEAD, size: library.MAX_STAMP_BYTES + 1 }); st3.referenced.mockResolvedValueOnce(true)
      await expect(library.add(addDb().db, st3, U1, pdfBody())).rejects.toMatchObject({ code: 'too_large', status: 413 })
      expect(st3.remove).not.toHaveBeenCalled()
    })
    it('əsl PDF üçün istinad yoxlaması da, silmə də çağırılmır', async () => {
      const file = new Uint8Array(2000); file.set(PDF_HEAD)
      const st = storage(file)
      await library.add(addDb().db, st, U1, pdfBody())
      expect(st.referenced).not.toHaveBeenCalled()
      expect(st.remove).not.toHaveBeenCalled()
    })
    it('su nişanı həddindən böyük fayl: too_large (413) və silinir', async () => {
      const st = storage(PDF_HEAD)
      st.head.mockResolvedValueOnce({ bytes: PDF_HEAD, size: library.MAX_STAMP_BYTES + 1 })
      await expect(library.add(addDb().db, st, U1, pdfBody())).rejects.toMatchObject({ code: 'too_large', status: 413 })
      expect(st.remove).toHaveBeenCalledWith(PATH)
    })
    it('başlıqdan əvvəl az zibil (≤ 1 KB) qəbul olunur; ölçü bilinmirsə klientin dediyi qalır', async () => {
      const file = new Uint8Array(600); file.set(PDF_HEAD, 500)
      const st = storage(file); st.head.mockResolvedValueOnce({ bytes: file, size: null })
      const { db, calls } = addDb()
      await library.add(db, st, U1, pdfBody({ bytes: 777 }))
      expect(calls[1]![1]).toMatchObject({ p_bytes: 777 })
      expect(library.hasPdfMagic(new TextEncoder().encode('%PDF'))).toBe(false)
    })
    it('fayl yüklənməyib: bad_file, silmə çağırılmır', async () => {
      const st = storage(PDF_HEAD, false)
      await expect(library.add(addDb().db, st, U1, pdfBody())).rejects.toMatchObject({ code: 'bad_file' })
      expect(st.remove).not.toHaveBeenCalled()
    })
    it('müəllim olmayan və ya yad yol: fayla heç toxunulmur (oxuma da, silmə də yox)', async () => {
      const st = storage(new Uint8Array([1]))
      await expect(library.add(addDb(false).db, st, U1, pdfBody())).rejects.toMatchObject({ status: 403 })
      for (const path of ['riyaziyyat/3f2a9c1e-0b7d-4e5f-8a9b-0c1d2e3f4a5b.pdf', 'informatika/../x.pdf', 'informatika/a.pdf', 'informatika/3f2a9c1e-0b7d-4e5f-8a9b-0c1d2e3f4a5b.pdf/x']) {
        await expect(library.add(addDb().db, st, U1, pdfBody({ path }))).rejects.toMatchObject({ code: 'bad_path' })
      }
      expect(st.head).not.toHaveBeenCalled()
      expect(st.remove).not.toHaveBeenCalled()
    })
    it('yol keçidi (traversal) və tək qaydadan kənar hər forma: service_role ilə nə oxuma, nə silmə', async () => {
      const U = '3f2a9c1e-0b7d-4e5f-8a9b-0c1d2e3f4a5b'
      const st = storage(new Uint8Array([1]))
      // Fənn slug-ı özü pisdirsə: bad_subject (yol nə olursa olsun).
      for (const [subject, path] of [['..', `../${U}.pdf`], ['../x', `../x/${U}.pdf`], ['a.b', `a.b/${U}.pdf`], ['Inf', `Inf/${U}.pdf`],
        ['inf/x', `inf/x/${U}.pdf`], ['..%2f', `..%2f/${U}.pdf`], ['inf\\..', `inf\\../${U}.pdf`], ['', `/${U}.pdf`], ['a'.repeat(41), `${'a'.repeat(41)}/${U}.pdf`]]) {
        await expect(library.add(addDb().db, st, U1, pdfBody({ subject, path }))).rejects.toMatchObject({ code: 'bad_subject' })
      }
      // Slug düzdür, yol qaydadan kənardır: bad_path.
      for (const path of [`informatika/../${U}.pdf`, `informatika/..%2f${U}.pdf`, `informatika/%2e%2e/${U}.pdf`, `informatika//${U}.pdf`,
        `/informatika/${U}.pdf`, `informatika\\${U}.pdf`, `informatika/${U.toUpperCase()}.pdf`, `informatika/${U}.PDF`, `informatika/${U}.pdf.exe`,
        `informatika/${U}.exe`, `informatika/${U}`, `informatika/x/${U}.pdf`, `informatika/${U}.pdf\n`, ` informatika/${U}.pdf`, `informatika/${U}%2epdf`]) {
        await expect(library.add(addDb().db, st, U1, pdfBody({ path }))).rejects.toMatchObject({ code: 'bad_path' })
      }
      expect(st.head).not.toHaveBeenCalled()
      expect(st.referenced).not.toHaveBeenCalled()
      expect(st.remove).not.toHaveBeenCalled()
      expect(library.isLibraryPath('az-dili', `az-dili/${U}.pdf`)).toBe(true)
      expect(library.isLibraryPath('az-dili', `az-dili/${U}.pdf/`)).toBe(false)
    })
    it('router: PDF qeydi storage-ı yoxlayır; storage yoxdursa 503; mətn konspekti storage-sız işləyir', async () => {
      const { db } = addDb()
      const base: Ctx = { db, userId: U1, live: { cfg: null, rooms: null }, admin: { deleteAuthUser: async () => {}, setBan: async () => {} } }
      const body = { subject: 'informatika', title: 'K', kind: 'pdf', free: true, path: PATH, bytes: 10 }
      await expect(dispatch('staff/library/add', base, body)).rejects.toMatchObject({ status: 503 })
      const exe = new Uint8Array(64); exe.set([0x4d, 0x5a]) // "MZ": exe faylının başlığı (bütövlüklə oxunur)
      const st = storage(exe)
      await expect(dispatch('staff/library/add', { ...base, storage: st }, body)).rejects.toMatchObject({ code: 'bad_file' })
      expect(st.remove).toHaveBeenCalledWith(PATH)
      expect(await dispatch('staff/library/add', base, { subject: 'informatika', title: 'K', kind: 'text', free: true, body: 'b' })).toEqual({ id: 'n1' })
    })
  })
})
