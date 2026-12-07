/// <reference types="node" />
// supabase/tests/16_library_import.test.sql generatorun yazdığı SQL-i real sxemdə işə salır. O SQL bu fiksturdur;
// bu test generatorun çıxışı fiksturdan fərqlənən kimi düşür (SQL testi ilə generator ayrılmasın).
// Fiksturu yeniləmək (generator qəsdən dəyişəndə): UPDATE_LIBRARY_FIXTURE=1 npx vitest run importLibrary.fixture
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildLibrarySql, libraryPdfPath, parseLibraryManifest, type LibraryItemSql } from './importLibrary.ts'

const FIXTURE = resolve(import.meta.dirname, '../../../supabase/tests/fixtures/library_import.sql')
// SQL testi bu sabitlərə bağlıdır (16_library_import.test.sql).
const FIXTURE_STAFF_NO = 900016
const FIXTURE_PDF_PATH = 'lib16/9d9ffcd0-efd8-4641-b102-f4b74720a662.pdf'
const FIXTURE_PDF_BYTES = 1234

const MANIFEST = [
  'Fənn;Mövzu;Başlıq;Növ;Pulsuz;Fayl',
  'lib16;;[DEMO] Mətn konspekti;mətn;bəli;metn.md',
  'lib16;[DEMO] Mövzu;[DEMO] PDF konspekt;pdf;bəli;konspekt.pdf',
  'lib16b;;[DEMO] İkinci fənn;text;xeyr;ikinci.txt',
].join('\n')
const TEXT: Record<string, string> = {
  'metn.md': "[DEMO] gövdə 'dırnaq' $$ və ; drop table x; --",
  'ikinci.txt': '[DEMO] ikinci fənnin mətni',
}

function fixtureSql(): string {
  const { rows, errors } = parseLibraryManifest(MANIFEST, {
    subjects: ['lib16', 'lib16b'], fileExists: () => true,
    fileBytes: (p) => (p.endsWith('.pdf') ? FIXTURE_PDF_BYTES : TEXT[p]!.length),
    readText: (p) => TEXT[p]!, fileHead: () => '%PDF-',
  })
  if (errors.length) throw new Error(JSON.stringify(errors))
  const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
  const items: LibraryItemSql[] = rows.map((r) => r.kind === 'text'
    ? { ...r, path: null, bytes: null, body: TEXT[r.file]! }
    : { ...r, path: libraryPdfPath(r.subject, r.title, sha256), body: null })
  const tags = ['$fx_d$', '$fx_j$']
  return buildLibrarySql(items, { staffNo: FIXTURE_STAFF_NO, tag: () => tags.shift()! })
}

describe('konspekt idxalı: SQL fiksturu (DB testi ilə generator ayrılmır)', () => {
  it('generatorun çıxışı supabase/tests/fixtures/library_import.sql ilə eynidir', () => {
    const sql = fixtureSql()
    if (process.env.UPDATE_LIBRARY_FIXTURE === '1') writeFileSync(FIXTURE, sql, 'utf8')
    expect(existsSync(FIXTURE)).toBe(true)
    // Windows-da git CRLF ilə çıxara bilər.
    expect(readFileSync(FIXTURE, 'utf8').replace(/\r\n/g, '\n')).toBe(sql)
  })
  it('DB testinin istifadə etdiyi sabitlər fiksturdadır', () => {
    const sql = fixtureSql()
    expect(sql).toContain(`student_no = ${FIXTURE_STAFF_NO}`)
    expect(sql).toContain(`"path":"${FIXTURE_PDF_PATH}","bytes":${FIXTURE_PDF_BYTES}`)
    expect(sql).toContain('\n-- Yoxlama:')
  })
})
