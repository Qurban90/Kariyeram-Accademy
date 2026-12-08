import { describe, expect, it } from 'vitest'
import {
  buildLibrarySql, buildUploadScript, LIBRARY_LIMITS, libraryNextSteps, libraryPdfPath, libraryTitleKey, parseLibraryArgs, parseLibraryManifest,
  relativeSource, uuidFromHex, type LibraryItemSql,
} from './importLibrary.ts'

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
  'sahte.pdf': '[DEMO] .pdf adlandırılmış mətn faylı',
}
const opts = {
  subjects: SUBJECTS,
  fileExists: (p: string) => p in FILES,
  fileBytes: (p: string) => { const v = FILES[p]; return typeof v === 'number' ? v : (v ?? '').length },
  readText: (p: string) => String(FILES[p] ?? ''),
  // Rəqəmli girişlər əsl PDF sayılır (başlanğıcı %PDF-), mətnlilər öz məzmunu ilə başlayır.
  fileHead: (p: string, n: number) => { const v = FILES[p]; return (typeof v === 'number' ? '%PDF-1.7\n' : String(v ?? '')).slice(0, n) },
}
const parse = (lines: string[]) => parseLibraryManifest([HEAD, ...lines].join('\n'), opts)

describe('konspekt idxalı: manifest', () => {
  it('düzgün sətirlər LibraryRow olur (BOM, ; ayırıcı, defolt pulsuz, mətn = text)', () => {
    const r = parseLibraryManifest(`﻿${HEAD}\ninformatika;;[DEMO] 01. Əsaslar;pdf;;a.pdf\ninformatika;Say sistemləri;[DEMO] Qeyd;mətn;xeyr;qeyd.md\n`, opts)
    expect(r.errors).toEqual([])
    expect(r.rows).toEqual([
      { line: 2, subject: 'informatika', topic: null, title: '[DEMO] 01. Əsaslar', kind: 'pdf', free: true, file: 'a.pdf', bytes: 1000 },
      { line: 3, subject: 'informatika', topic: 'Say sistemləri', title: '[DEMO] Qeyd', kind: 'text', free: false, file: 'qeyd.md', bytes: 16 },
    ])
  })

  it('fileBytes verilməyibsə bytes null; sətir nömrəsi xətalı sətirlər atlansa da düzgündür', () => {
    const r = parseLibraryManifest(`${HEAD}\nfizika;;[DEMO] X;pdf;;a.pdf\ninformatika;;[DEMO] Y;pdf;;a.pdf`, { subjects: SUBJECTS, fileExists: () => true })
    expect(r.rows).toEqual([{ line: 3, subject: 'informatika', topic: null, title: '[DEMO] Y', kind: 'pdf', free: true, file: 'a.pdf', bytes: null }])
  })

  it('.pdf adlı, amma %PDF- ilə başlamayan fayl rədd olunur (sətir nömrəsi ilə)', () => {
    const r = parse(['informatika;;[DEMO] A;pdf;;a.pdf', 'informatika;;[DEMO] Saxta;pdf;;sahte.pdf'])
    expect(r.errors).toEqual([{ line: 3, message: 'Fayl: PDF deyil (başlanğıcı %PDF- deyil; adı dəyişdirilmiş fayl ola bilər)' }])
    expect(r.rows.map((x) => x.title)).toEqual(['[DEMO] A'])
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

  it('təkrar yoxlaması bazanın lower() qaydası ilə eynidir: "I" və "i" təkrardır', () => {
    const r = parse(['informatika;;[DEMO] I;pdf;;a.pdf', 'informatika;;[DEMO] i;pdf;;b.pdf'])
    expect(r.errors).toEqual([{ line: 3, message: 'təkrar: eyni fənn və başlıq (sətir 2)' }])
    expect(libraryTitleKey('[DEMO] I')).toBe(libraryTitleKey('[DEMO] i'))
    expect(libraryTitleKey('[DEMO] İ')).toBe(libraryTitleKey('[DEMO] i'))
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

  it('PDF qapısı: metadata-da ölçü yoxdursa keçmir (coalesce yoxdur), aydın mesaj', () => {
    expect(sql).not.toMatch(/coalesce/i)
    expect(sql).toContain('PDF storage-də yoxdur')
    expect(sql).toContain('ölçüsü məlum deyil')
    expect(sql).toContain('ölçüsü fərqlidir')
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

  it('PDF yolu yalnız fənn + başlıqdan (fayl məzmunundan yox): məzmun dəyişsə də eyni yol', () => {
    const seen: string[] = []
    const hash = (s: string) => { seen.push(s); return '0123456789abcdef'.repeat(4) }
    const a = libraryPdfPath('informatika', '[DEMO] Hardware', hash)
    const b = libraryPdfPath('informatika', '[DEMO] HARDWARE', hash)
    expect(a).toBe(b)
    expect(a).toMatch(/^informatika\/[0-9a-f-]{36}\.pdf$/)
    expect(seen).toEqual(['informatika\n[demo] hardware', 'informatika\n[demo] hardware'])
  })

  it('uuidFromHex: storage yolunun formatı', () => {
    const u = uuidFromHex('0123456789abcdef0123456789abcdef0123456789abcdef')
    expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(`informatika/${u}.pdf`).toMatch(/^[a-z0-9-]{1,40}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/)
  })
})

describe('konspekt idxalı: CLI köməkçiləri', () => {
  it('arqumentlər: --dry-run; --sql üçün --ref məcburidir (çıxış 1)', () => {
    expect(parseLibraryArgs(['m.csv', '--dry-run'])).toMatchObject({ manifest: 'm.csv', dry: true, staffNo: 1 })
    expect(parseLibraryArgs(['m.csv', '--sql', 'o.sql'])).toMatchObject({ code: 1 })
    expect((parseLibraryArgs(['m.csv', '--sql', 'o.sql']) as { error: string }).error).toContain('--ref')
    expect(parseLibraryArgs(['m.csv', '--sql', 'o.sql', '--ref', '<project-ref>'])).toMatchObject({ code: 1 })
    expect(parseLibraryArgs(['m.csv', '--sql', 'o.sql', '--ref', 'abcdefghijklmnopqrst', '--staff', '3', '--subjects', 'a, b']))
      .toMatchObject({ manifest: 'm.csv', dry: false, sqlOut: 'o.sql', ref: 'abcdefghijklmnopqrst', staffNo: 3, subjects: ['a', 'b'] })
    expect(parseLibraryArgs(['m.csv'])).toMatchObject({ code: 2 })
    expect(parseLibraryArgs(['m.csv', '--dry-run', '--staff', '0'])).toMatchObject({ code: 2 })
  })

  it('relativeSource: Windows və POSIX yolu, boşluq, Azərbaycan hərfi, dırnaq; sürücü hərfi heç vaxt çıxmır', () => {
    const repoW = 'C:\\Users\\Q\\Desktop\\KARYERAM ACC\\kariyeram-wt\\backend'
    expect(relativeSource(repoW, "C:\\Users\\Q\\Desktop\\KARYERAM ACC\\Informatika_Movzu_PDFleri\\01.İnformatikanın əsasları.pdf"))
      .toBe('../../Informatika_Movzu_PDFleri/01.İnformatikanın əsasları.pdf')
    // Sürücü hərfi və qovluq adlarında böyük-kiçik hərf fərqi Windows-da eyni yoldur; / və \ qarışıq ola bilər.
    expect(relativeSource('c:/users/q/repo', "C:\\Users\\Q\\repo\\..\\pdf\\O'Brien \"x\".pdf")).toBe(`../pdf/O'Brien "x".pdf`)
    expect(relativeSource(repoW, `${repoW}\\docs\\a b.pdf`)).toBe('./docs/a b.pdf')
    expect(relativeSource('/home/q/repo', '/home/q/content/Əlavə-A.EHM tarixi.pdf')).toBe('../content/Əlavə-A.EHM tarixi.pdf')
    expect(relativeSource('/home/q/repo', '/home/q/repo/./x/../-a.pdf')).toBe('./-a.pdf')
    // POSIX-da böyük-kiçik hərf fərqlidir.
    expect(relativeSource('/home/q/Repo', '/home/q/repo/a.pdf')).toBe('../repo/a.pdf')
    expect(() => relativeSource('C:/repo', 'D:/pdf/a.pdf')).toThrow(/eyni disk/)
    expect(() => relativeSource('C:/repo', '/home/a.pdf')).toThrow()
    expect(() => relativeSource('/repo', 'a.pdf')).toThrow()
    expect(() => relativeSource('/repo', '/repo')).toThrow()
  })

  it('yükləmə skripti: repo qovluğuna keçir, mənbələr nisbi, təkrar ("artıq var") xəta sayılmır', () => {
    const sh = buildUploadScript([
      { title: "[DEMO] O'Brien", path: 'informatika/0a1b2c3d-0000-4000-8000-000000000000.pdf', src: '../pdf/a b.pdf' },
      { title: '[DEMO] B', path: 'informatika/0a1b2c3d-0000-4000-8000-000000000001.pdf', src: './b.pdf' },
    ], 'abcdefghijklmnopqrst', 'C:/Users/Q/KARYERAM ACC/repo')
    expect(sh).not.toMatch(/set -e/)
    expect(sh).toContain("cd 'C:/Users/Q/KARYERAM ACC/repo'")
    expect(sh).toContain(String.raw`'[1/2] [DEMO] O'\''Brien'`)
    expect(sh).toContain("'../pdf/a b.pdf'")
    expect(sh).toContain("--remote='abcdefghijklmnopqrst'")
    // Mənbə arqumenti heç vaxt sürücü hərfi ilə başlamır.
    expect(sh).not.toMatch(/up '[^']*' '[A-Za-z]:/)
    expect(sh).toMatch(/exit 1/)
    expect(() => buildUploadScript([{ title: 'x', path: 'p', src: 'C:/x.pdf' }], 'r', '/repo')).toThrow()
  })

  it('növbəti addımlar: yükləmə → sınaq → əsl işə salma', () => {
    const steps = libraryNextSteps({ ref: 'abcdefghijklmnopqrst', sql: 'C:/o/k.sql', rehearsal: 'C:/o/k.sinaq.sql', upload: 'C:/o/k.upload.sh' }).join('\n')
    const a = steps.indexOf('k.upload.sh'), b = steps.indexOf('k.sinaq.sql'), c = steps.indexOf("'C:/o/k.sql'")
    expect(a).toBeGreaterThan(-1)
    expect(b).toBeGreaterThan(a)
    expect(c).toBeGreaterThan(b)
    expect(libraryNextSteps({ ref: 'r', sql: 'k.sql', rehearsal: 'k.sinaq.sql', upload: null }).join('\n')).not.toContain('upload')
  })
})
