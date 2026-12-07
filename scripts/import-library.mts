/**
 * Konspekt idxalı: manifest (CSV) → library_items (+ library_bodies). Müəllim otağı (TOTP) olmadan toplu yükləmə üçün.
 * Node 22.18+ (TypeScript birbaşa işləyir). Saf məntiq və testlər: packages/core/src/importLibrary.ts.
 *
 *   npm run import:library -- <manifest.csv> --dry-run
 *   npm run import:library -- <manifest.csv> --sql <çıxış.sql> --ref <project-ref> [--staff 1] [--subjects a,b]
 *
 * --sql üç fayl yazır (repodan KƏNARDA olmalıdır: mətn konspektinin gövdəsi SQL-in içindədir):
 *   <çıxış>.upload.sh  repo qovluğuna keçir və hər PDF üçün `supabase storage cp` (mənbə repo-ya nisbi, hədəf <fənn>/<uuid>.pdf,
 *                      uuid fənn + başlıqdan); "artıq var" xəta sayılmır, əsl xəta → çıxış 1. PDF repo ilə eyni diskdə olmalıdır.
 *   <çıxış>.sinaq.sql  əsl SQL ilə eyni, amma sonda "SINAQ" istisnası ilə geri qaytarılır (heç nə yazılmır).
 *   <çıxış>.sql        bir DO bloku: staff_library_add ilə yazır, eyni fənn + başlıq atlanır, PDF storage-də yoxdursa hamısı geri.
 * Sıra: upload.sh → sinaq.sql → .sql (sınaq PDF-lər storage-də olandan sonra mənalıdır).
 * Token, açar və ya parol lazım deyil və heç yerə yazılmır: Supabase CLI-nin öz girişi (supabase login) işlədilir.
 * Hər hansı xəta varsa heç bir fayl yazılmır (çıxış kodu 1).
 */
import { createHash, randomBytes } from 'node:crypto'
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import {
  buildLibrarySql, buildUploadScript, libraryNextSteps, libraryPdfPath, parseLibraryArgs, parseLibraryManifest, relativeSource,
  type LibraryItemSql,
} from '../packages/core/src/importLibrary.ts'

const ROOT = resolve(import.meta.dirname, '..')
const fwd = (p: string) => p.replace(/\\/g, '/')
const a =parseLibraryArgs(process.argv.slice(2))
if ('error' in a) { console.error(a.error); process.exit(a.code) }

// Fənn kodları: --subjects və ya istehsalın əsas məlumatı (supabase/prod/base.sql). SQL də bazada yenidən yoxlayır.
const subjects = a.subjects ?? [...readFileSync(resolve(ROOT, 'supabase/prod/base.sql'), 'utf8')
  .split('insert into public.venues')[0]!.matchAll(/\('([a-z0-9-]{1,40})',\s*'[^']*',\s*\d+\)/g)].map((m) => m[1]!)

const dir = dirname(resolve(a.manifest))
const abs = (p: string) => resolve(dir, p)
const isFile = (p: string) => existsSync(abs(p)) && statSync(abs(p)).isFile()
const readText = (p: string) => readFileSync(abs(p), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n')
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
const fileHead = (p: string, n: number) => {
  const fd = openSync(abs(p), 'r')
  try { const b = Buffer.alloc(n); return b.subarray(0, readSync(fd, b, 0, n, 0)).toString('latin1') } finally { closeSync(fd) }
}

// Ölçü (bytes) və sətir nömrəsi (line) manifest sətrindədir: fayl bir dəfə stat edilir.
const { rows, errors } = parseLibraryManifest(readFileSync(a.manifest, 'utf8'), {
  subjects, fileExists: isFile, fileBytes: (p) => statSync(abs(p)).size, readText, fileHead,
})
for (const e of errors) console.log(`XƏTA  sətir ${e.line}: ${e.message}`)
if (errors.length) {
  console.log(`\nXətalı sətir: ${new Set(errors.map((e) => e.line)).size}. Xətalar düzəldilməyincə heç nə yazılmır.`)
  process.exit(1)
}

// Fənn üzrə xülasə.
const sum = new Map<string, { pdf: number; text: number; free: number; bytes: number }>()
for (const r of rows) {
  const s = sum.get(r.subject) ?? { pdf: 0, text: 0, free: 0, bytes: 0 }
  s[r.kind]++
  if (r.free) s.free++
  s.bytes += r.bytes ?? 0
  sum.set(r.subject, s)
}
console.log(`Manifest: ${rows.length} konspekt`)
for (const [k, s] of sum) {
  console.log(`  ${k}: PDF ${s.pdf}, mətn ${s.text}, pulsuz ${s.free}/${s.pdf + s.text}, ${(s.bytes / 1048576).toFixed(1)} MB`)
}
if (rows.some((r) => r.kind === 'pdf' && !r.free)) {
  console.log('DİQQƏT: Pulsuz=xeyr olan PDF pulsuz mərhələdə də yalnız abunəçiyə açılır (server _library_access).')
}
if (a.dry) { console.log('--dry-run: heç nə yazılmadı.'); process.exit(0) }

const out = resolve(a.sqlOut!)
const rel = relative(ROOT, out)
if (!rel.startsWith('..') && !isAbsolute(rel)) {
  console.error(`--sql repodan kənarda olmalıdır (məzmun repoya yazılmır): ${out}`)
  process.exit(2)
}

// PDF mənbəyi repo qovluğuna nisbidir (Supabase CLI C:/... mənbəni qəbul etmir); fayl başqa diskdədirsə heç nə yazılmır.
let items: (LibraryItemSql & { src: string })[]
try {
  items = rows.map((r) => r.kind === 'text'
    ? { ...r, src: '', path: null, bytes: null, body: readText(r.file) }
    : { ...r, src: relativeSource(ROOT, abs(r.file)), path: libraryPdfPath(r.subject, r.title, sha256), body: null })
} catch (e) {
  console.error(`XƏTA: ${(e as Error).message}. Heç nə yazılmadı.`)
  process.exit(1)
}

const tag = () => `$k${randomBytes(6).toString('hex')}$`
const stem = out.replace(/\.sql$/i, '')
const files = { sql: `${stem}.sql`, rehearsal: `${stem}.sinaq.sql`, upload: `${stem}.upload.sh` }
const pdfs = items.filter((x): x is typeof x & { path: string } => x.kind === 'pdf')
writeFileSync(files.sql, buildLibrarySql(items, { staffNo: a.staffNo, tag }), 'utf8')
writeFileSync(files.rehearsal, buildLibrarySql(items, { staffNo: a.staffNo, rollback: true, tag }), 'utf8')
if (pdfs.length) writeFileSync(files.upload, buildUploadScript(pdfs, a.ref!, fwd(ROOT)), 'utf8')

console.log(`\nYazıldı: ${fwd(files.sql)}, ${fwd(files.rehearsal)}${pdfs.length ? `, ${fwd(files.upload)} (${pdfs.length} PDF)` : ''}`)
console.log('\nSıra (repo qovluğunda, Git Bash):')
for (const s of libraryNextSteps({ ref: a.ref!, sql: fwd(files.sql), rehearsal: fwd(files.rehearsal), upload: pdfs.length ? fwd(files.upload) : null })) console.log(s)
