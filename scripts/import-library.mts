/**
 * Konspekt idxalı: manifest (CSV) → library_items (+ library_bodies). Müəllim otağı (TOTP) olmadan toplu yükləmə üçün.
 * Node 22.18+ (TypeScript birbaşa işləyir). Validasiya: packages/core/src/importLibrary.ts.
 *
 *   npm run import:library -- <manifest.csv> --dry-run
 *   npm run import:library -- <manifest.csv> --sql <çıxış.sql> --ref <project-ref> [--staff 1] [--rollback] [--subjects a,b]
 *
 * --sql iki fayl yazır (repodan KƏNARDA olmalıdır: mətn konspektinin gövdəsi SQL-in içindədir):
 *   <çıxış>.sql        bir DO bloku: staff_library_add ilə yazır, eyni fənn + başlıq atlanır, PDF storage-də yoxdursa hamısı geri.
 *   <çıxış>.upload.sh  hər PDF üçün `supabase storage cp` (yol <fənn>/<uuid>.pdf; uuid fənn + başlıq + faylın sha256-sından).
 * Sıra: əvvəl upload.sh (PDF-lər), sonra `npx supabase db query --remote=<ref> --yes -f <çıxış>.sql`.
 * Token, açar və ya parol lazım deyil və heç yerə yazılmır: CLI-nin öz girişi (supabase login) işlədilir.
 * --staff: "yaradan" kimi yazılan müəllim/admin (profiles.student_no, defolt 1 = sahib).
 * --rollback: SQL hər şeyi yoxlayır və sonda istisna ilə geri qaytarır (istehsalda sınaq).
 * Hər hansı xəta varsa heç bir fayl yazılmır (çıxış kodu 1).
 */
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, isAbsolute } from 'node:path'
import { buildLibrarySql, parseLibraryManifest, uuidFromHex, type LibraryItemSql } from '../packages/core/src/importLibrary.ts'

const ROOT = resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const VALUED = ['--sql', '--ref', '--staff', '--subjects']
const flag = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined }
const manifest = args.find((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1] ?? ''))
const dry = args.includes('--dry-run')
const sqlOut = flag('--sql')
const ref = flag('--ref') ?? '<project-ref>'
const staffNo = Number(flag('--staff') ?? '1')
const USAGE = 'İstifadə: npm run import:library -- <manifest.csv> --dry-run\n' +
  '          npm run import:library -- <manifest.csv> --sql <çıxış.sql> --ref <project-ref> [--staff 1] [--rollback] [--subjects a,b]'
if (!manifest || (!dry && !sqlOut)) { console.error(USAGE); process.exit(2) }
if (!Number.isInteger(staffNo) || staffNo < 1) { console.error('--staff: müsbət tam ədəd (profiles.student_no)'); process.exit(2) }

// Fənn kodları: --subjects və ya istehsalın əsas məlumatı (supabase/prod/base.sql). SQL də bazada yenidən yoxlayır.
const subjects = flag('--subjects')?.split(',').map((s) => s.trim()).filter(Boolean)
  ?? [...readFileSync(resolve(ROOT, 'supabase/prod/base.sql'), 'utf8')
    .split('insert into public.venues')[0]!.matchAll(/\('([a-z0-9-]{1,40})',\s*'[^']*',\s*\d+\)/g)].map((m) => m[1]!)

const dir = dirname(resolve(manifest))
const abs = (p: string) => resolve(dir, p)
const isFile = (p: string) => existsSync(abs(p)) && statSync(abs(p)).isFile()
const readText = (p: string) => readFileSync(abs(p), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n')

const { rows, errors } = parseLibraryManifest(readFileSync(manifest, 'utf8'), {
  subjects, fileExists: isFile, fileBytes: (p) => statSync(abs(p)).size, readText,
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
  s.bytes += statSync(abs(r.file)).size
  sum.set(r.subject, s)
}
console.log(`Manifest: ${rows.length} konspekt`)
for (const [k, s] of sum) {
  console.log(`  ${k}: PDF ${s.pdf}, mətn ${s.text}, pulsuz ${s.free}/${s.pdf + s.text}, ${(s.bytes / 1048576).toFixed(1)} MB`)
}
if (rows.some((r) => r.kind === 'pdf' && !r.free)) {
  console.log('DİQQƏT: Pulsuz=xeyr olan PDF pulsuz mərhələdə də yalnız abunəçiyə açılır (server _library_access).')
}
if (dry) { console.log('--dry-run: heç nə yazılmadı.'); process.exit(0) }

const out = resolve(sqlOut!)
const rel = relative(ROOT, out)
if (!rel.startsWith('..') && !isAbsolute(rel)) {
  console.error(`--sql repodan kənarda olmalıdır (məzmun repoya yazılmır): ${out}`)
  process.exit(2)
}

// Xəta yoxdursa hər data sətri bir LibraryRow-dur: manifest sətri = indeks + 2 (SQL xəta mesajı və siyahı sırası üçün).
const items: (LibraryItemSql & { abs: string })[] = rows.map((r, i) => {
  const base = { ...r, line: i + 2, abs: abs(r.file).replace(/\\/g, '/') }
  if (r.kind === 'text') return { ...base, path: null, bytes: null, body: readText(r.file) }
  const buf = readFileSync(abs(r.file))
  // Deterministik yol: eyni fənn + başlıq + eyni fayl → eyni yol (təkrar işə salma yeni yetim fayl yaratmır).
  const fileHash = createHash('sha256').update(buf).digest('hex')
  const id = uuidFromHex(createHash('sha256').update(`${r.subject}\n${r.title}\n${fileHash}`).digest('hex'))
  return { ...base, path: `${r.subject}/${id}.pdf`, bytes: buf.byteLength, body: null }
})

const sql = buildLibrarySql(items, { staffNo, rollback: args.includes('--rollback'), tag: () => `$k${randomBytes(6).toString('hex')}$` })
const sh = out.replace(/\.sql$/i, '') + '.upload.sh'
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`
const pdfs = items.filter((x) => x.kind === 'pdf')
// Yükləmə "ən yaxşı cəhd"dir: fayl artıq varsa (təkrar işə salma) cp xəta verə bilər. Həlledici yoxlama SQL-dədir:
// PDF storage-də yoxdursa və ya ölçüsü fərqlidirsə SQL heç nə yazmır.
const upload = ['#!/usr/bin/env bash',
  '# PDF-ləri şəxsi "library" bucket-inə yükləyir (scripts/import-library.mts yaradıb). Repo qovluğunda, SQL-dən ƏVVƏL işə sal.',
  'set -uo pipefail', 'fail=0',
  ...pdfs.map((x, k) => `echo ${q(`[${k + 1}/${pdfs.length}] ${x.title}`)}\n` +
    `npx supabase storage cp ${q(x.abs)} ${q(`ss:///library/${x.path}`)} --remote=${q(ref)} --content-type application/pdf --experimental --yes` +
    ` || { echo ${q(`  yüklənmədi (artıq var ola bilər): ${x.path}`)}; fail=$((fail+1)); }`),
  'echo "Bitdi. Uğursuz cp: $fail (SQL hər faylın storage-də olduğunu özü yoxlayır)."', ''].join('\n')

writeFileSync(out, sql, 'utf8')
if (pdfs.length) writeFileSync(sh, upload, 'utf8')
console.log(`\nSQL yazıldı: ${out}${args.includes('--rollback') ? ' (SINAQ: sonda geri qaytarılır)' : ''}`)
if (pdfs.length) console.log(`PDF yükləmə əmrləri (${pdfs.length}): ${sh}`)
console.log('\nSıra:')
if (pdfs.length) console.log(`  1. bash ${q(sh.replace(/\\/g, '/'))}`)
console.log(`  ${pdfs.length ? 2 : 1}. npx supabase db query --remote=${ref} --yes -f ${q(out.replace(/\\/g, '/'))}`)
