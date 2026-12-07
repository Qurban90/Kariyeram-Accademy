import { describe, expect, it } from 'vitest'
import { buildLibrarySql, LIBRARY_LIMITS, parseLibraryManifest, uuidFromHex, type LibraryItemSql } from './importLibrary.ts'

const HEAD = 'Fənn;Mövzu;Başlıq;Növ;Pulsuz;Fayl'
const SUBJECTS = ['informatika', 'qanun']
// Saxta fayl sistemi: yol → ölçü (bayt) və ya mətn.
const FILES: Record<string, number | string> = {
  'a.pdf': 1000,
  'b.pdf': 2000,
  'boyuk.pdf': LIBRARY_LIMITS.pdfBytes + 1,
  'bos.pdf': 0,
  'qeyd.md': '[DEMO] Qısa mətn',
  'qeyd.txt': '[DEMO] Başqa mətn',
  'uzun.txt': 'x'.repeat(LIBRARY_LIMITS.bodyChars + 1),
  'bosluq.txt': '   ',
  'yanlis.docx': 10,
}
const opts = {
  subjects: SUBJECTS,
  fileExists: (p: string) => p in FILES,
  fileBytes: (p: string) => { const v = FILES[p]; return typeof v === 'number' ? v : (v ?? '').length },
  readText: (p: string) => String(FILES[p] ?? ''),
}
const parse = (lines: string[]) => parseLibraryManifest([HEAD, ...lines].join('\n'), opts)

describe('konspekt idxalı: manifest', () => {
  it('düzgün sətirlər LibraryRow olur (BOM, ; ayırıcı, defolt pulsuz, mətn = text)', () => {
    const r = parseLibraryManifest(`﻿${HEAD}\ninformatika;;[DEMO] 01. Əsaslar;pdf;;a.pdf\ninformatika;Say sistemləri;[DEMO] Qeyd;mətn;xeyr;qeyd.md\n`, opts)
    expect(r.errors).toEqual([])
    expect(r.rows).toEqual([
      { subject: 'informatika', topic: null, title: '[DEMO] 01. Əsaslar', kind: 'pdf', free: true, file: 'a.pdf' },
      { subject: 'informatika', topic: 'Say sistemləri', title: '[DEMO] Qeyd', kind: 'text', free: false, file: 'qeyd.md' },
    ])
  })

  it('vergül ayırıcı və dırnaqlı başlıq', () => {
    const r = parseLibraryManifest('Fənn,Mövzu,Başlıq,Növ,Pulsuz,Fayl\nqanun,,"[DEMO] Bir, iki",text,bəli,qeyd.txt', opts)
    expect(r.errors).toEqual([])
    expect(r.rows[0]).toMatchObject({ subject: 'qanun', title: '[DEMO] Bir, iki', kind: 'text', free: true })
  })

  it('məcburi sütun yoxdursa sətir 1-də xəta', () => {
    const r = parseLibraryManifest('Fənn;Başlıq;Fayl\ninformatika;[DEMO] X;a.pdf', opts)
    expect(r.rows).toEqual([])
    expect(r.errors).toEqual([{ line: 1, message: 'Sütun yoxdur: Növ' }])
  })

  it('boş fayl: xəta', () => {
    expect(parseLibraryManifest('', opts).errors[0]?.line).toBe(1)
    expect(parseLibraryManifest(HEAD, opts).errors[0]?.line).toBe(1)
  })

  it('hər səhv öz sətir nömrəsi ilə', () => {
    const r = parse([
      'Informatika;;[DEMO] A;pdf;;a.pdf',                  // 2: naməlum fənn kodu
      'informatika;;;pdf;;a.pdf',                          // 3: boş başlıq
      `informatika;;[DEMO] ${'u'.repeat(140)};pdf;;a.pdf`, // 4: başlıq 140-dan uzun
      'informatika;;[DEMO] B;video;;a.pdf',                // 5: növ səhvi
      'informatika;;[DEMO] C;pdf;;yoxdur.pdf',             // 6: fayl tapılmadı
      'informatika;;[DEMO] D;pdf;;qeyd.md',                // 7: pdf üçün .md
      'informatika;;[DEMO] E;text;;a.pdf',                 // 8: text üçün .pdf
      'informatika;;[DEMO] F;pdf;;boyuk.pdf',              // 9: 15 MB-dan böyük
      'informatika;;[DEMO] G;text;;uzun.txt',              // 10: 200 000 simvoldan uzun
      'informatika;;[DEMO] H;pdf;bəlkə;b.pdf',             // 11: pulsuz səhvi
      'informatika;;[DEMO] İ;pdf;;b.pdf',                  // 12: düzgün
      'informatika;;[demo] i;pdf;;b.pdf',                  // 13: təkrar (böyük-kiçik hərf fərqi)
      'qanun;;[DEMO] İ;pdf;;b.pdf',                        // 14: başqa fənn: təkrar deyil
      'informatika;;[DEMO] J;pdf;;bos.pdf',                // 15: boş PDF
      'informatika;;[DEMO] K;text;;bosluq.txt',            // 16: boş mətn
      'informatika;;[DEMO] L;text;;yanlis.docx',           // 17: uzantı
      'informatika;;[DEMO] M;pdf;;',                       // 18: fayl yazılmayıb
    ])
    const lines = [...new Set(r.errors.map((e) => e.line))]
    expect(lines).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 16, 17, 18])
    expect(r.rows.map((x) => `${x.subject}|${x.title}`)).toEqual(['informatika|[DEMO] İ', 'qanun|[DEMO] İ'])
    const msg = (line: number) => r.errors.filter((e) => e.line === line).map((e) => e.message).join(' / ')
    expect(msg(2)).toContain('naməlum fənn')
    expect(msg(3)).toContain('boşdur')
    expect(msg(4)).toContain('140')
    expect(msg(5)).toContain('Növ')
    expect(msg(6)).toContain('tapılmadı')
    expect(msg(7)).toContain('.pdf')
    expect(msg(8)).toContain('.txt')
    expect(msg(9)).toContain('15 MB')
    expect(msg(10)).toContain('200000')
    expect(msg(11)).toContain('Pulsuz')
    expect(msg(13)).toContain('sətir 12')
  })

  it('140 simvol başlıq (Azərbaycan hərfləri ilə) keçir', () => {
    const r = parse([`informatika;;${'ə'.repeat(140)};pdf;;a.pdf`])
    expect(r.errors).toEqual([])
  })
})

describe('konspekt idxalı: SQL', () => {
  const items: LibraryItemSql[] = [
    { line: 2, subject: 'informatika', topic: null, title: `[DEMO] O'Brien "dırnaq" $$ $j$ \\ ;`, kind: 'pdf', free: true, path: 'informatika/0a1b2c3d-0000-4000-8000-000000000000.pdf', bytes: 1000, body: null },
    { line: 3, subject: 'informatika', topic: 'Mövzu', title: '[DEMO] Mətn', kind: 'text', free: true, path: null, bytes: null, body: "[DEMO] gövdə ' $$ end $$; drop table x; --" },
  ]
  const tags = ['$$', '$j$', '$a1$', '$b2$']
  const sql = buildLibrarySql(items, { staffNo: 1, tag: () => tags.shift()! })

  it('məzmun yalnız toqquşmayan dollar-teq içindədir (inyeksiya yoxdur)', () => {
    // $$ və $j$ məzmunda var: rədd olunur, növbəti teqlər seçilir.
    expect(sql).toContain('$a1$')
    expect(sql).toContain('$b2$')
    const json = sql.slice(sql.indexOf('$b2$') + 4, sql.lastIndexOf('$b2$'))
    const parsed = JSON.parse(json) as Array<Record<string, unknown>>
    expect(parsed.map((x) => x.title)).toEqual(items.map((x) => x.title))
    expect(parsed[1]!.body).toBe(items[1]!.body)
    // Məzmundan kənarda istifadəçi mətni yoxdur.
    const outside = sql.replace(json, '')
    expect(outside).not.toContain('Brien')
    expect(outside).not.toContain('drop table')
  })

  it('staff_library_add ilə yazır, təkrarı atlayır, PDF-in storage-də olduğunu yoxlayır', () => {
    expect(sql).toContain('public.staff_library_add(')
    expect(sql).toContain('student_no = 1')
    expect(sql).toMatch(/lower\(i\.title\) = lower\(r\.title\)/)
    expect(sql).toContain('storage.objects')
    expect(sql).not.toMatch(/\brollback\b/i)
  })

  it('sınaq rejimi (rollback): sonda istisna atır, heç nə qalmır', () => {
    const s = buildLibrarySql(items, { staffNo: 7, rollback: true, tag: (() => { let i = 0; return () => `$t${i++}$` })() })
    expect(s).toContain('student_no = 7')
    expect(s).toContain('SINAQ')
  })

  it('staffNo yalnız müsbət tam ədəd', () => {
    expect(() => buildLibrarySql(items, { staffNo: 0, tag: () => '$x$' })).toThrow()
    expect(() => buildLibrarySql(items, { staffNo: 1.5, tag: () => '$x$' })).toThrow()
  })

  it('uuidFromHex: storage yolunun formatı', () => {
    const u = uuidFromHex('0123456789abcdef0123456789abcdef0123456789abcdef')
    expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(`informatika/${u}.pdf`).toMatch(/^[a-z0-9-]{1,40}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/)
  })
})
