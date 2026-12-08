/// <reference types="node" />
// Yaradılan yükləmə skriptini saxta `npx` ilə işə salır (şəbəkə yoxdur). Saxta npx-in həqiqətən işlədiyi
// eyni bash prosesində yoxlanır; tapılmasa skript işə salınmır (çıxış 99).
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { buildUploadScript, relativeSource } from './importLibrary.ts'

const GIT_BASH = 'C:\\Program Files\\Git\\bin\\bash.exe'
const BASH = process.platform === 'win32' && existsSync(GIT_BASH) ? GIT_BASH : 'bash'
const fwd = (p: string) => p.replace(/\\/g, '/')

const tmp = mkdtempSync(join(tmpdir(), 'konspekt-upload-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))
const repo = join(tmp, 'repo dir'), pdf = join(tmp, 'pdf qovluğu'), out = join(tmp, 'out')
for (const d of [join(repo, 'fakebin'), pdf, out]) mkdirSync(d, { recursive: true })

// Saxta npx: `npx supabase storage cp <mənbə> <hədəf> ...` → $4 mənbədir.
writeFileSync(join(repo, 'fakebin', 'npx'), [
  '#!/usr/bin/env bash',
  'echo "FAKE-NPX cp $4"',
  'case "$4" in [A-Za-z]:*) echo \'{"error":{"code":"StorageUnsupportedOperationError","message":"Unsupported operation"}}\'; exit 1;; esac',
  '[ -f "$4" ] || { echo "fake: mənbə yoxdur: $4"; exit 1; }',
  'case "$4" in',
  '  *dup*) echo \'{"_tag":"Error","error":{"code":"StorageGatewayStatusError","message":"Error status 400: {\\"statusCode\\":\\"409\\",\\"error\\":\\"Duplicate\\",\\"message\\":\\"The resource already exists\\"}"}}\'; exit 1;;',
  '  *fail*) echo \'{"_tag":"Error","error":{"code":"StorageGatewayStatusError","message":"Error status 500: {\\"error\\":\\"internal\\"}"}}\'; exit 1;;',
  'esac',
  'echo \'{"uploaded":[{"from":"x","to":"y"}]}\'',
  '',
].join('\n'))
chmodSync(join(repo, 'fakebin', 'npx'), 0o755)

function run(files: string[]) {
  for (const f of files) writeFileSync(join(pdf, f), '%PDF-1.4 [DEMO]')
  const sh = buildUploadScript(files.map((f, i) => ({
    title: `[DEMO] ${f}`, path: `informatika/0a1b2c3d-0000-4000-8000-00000000000${i}.pdf`, src: relativeSource(repo, join(pdf, f)),
  })), 'fake-ref', fwd(repo))
  const script = join(out, 'k.upload.sh')
  writeFileSync(script, sh)
  // Başqa qovluqdan işə salınır: skript özü repo qovluğuna keçməlidir. PATH Git Bash formatında ($PWD).
  const r = spawnSync(BASH, ['-c', [
    'cd "$1" && export PATH="$PWD/fakebin:$PATH"',
    '[ "$(command -v npx)" = "$PWD/fakebin/npx" ] || { echo "SAXTA NPX TAPILMADI: $(command -v npx)"; exit 99; }',
    'cd "$2" && bash "$3"',
  ].join('\n'), '_', fwd(repo), fwd(out), fwd(script)], { encoding: 'utf8' })
  return { code: r.status, text: `${r.stdout}${r.stderr}` }
}

describe('konspekt idxalı: yükləmə skripti saxta npx ilə', () => {
  it('hamısı uğurlu → çıxış 0', () => {
    const r = run(['01 a ə.pdf', "O'Brien.pdf"])
    expect(r.text).toContain('FAKE-NPX cp ../pdf qovluğu/01 a ə.pdf')
    expect(r.text).not.toMatch(/FAKE-NPX cp [A-Za-z]:/)
    expect(r.code).toBe(0)
  })
  it('biri artıq var (400 Duplicate) → çıxış 0, "artıq var"', () => {
    const r = run(['ok.pdf', 'dup.pdf'])
    expect(r.text).toContain('artıq var')
    expect(r.code).toBe(0)
  })
  it('biri əsl xəta → çıxış 1, uğursuz fayl sadalanır', () => {
    const r = run(['ok2.pdf', 'fail.pdf', 'dup2.pdf'])
    expect(r.code).toBe(1)
    expect(r.text).toMatch(/Uğursuz[^\n]*\n[^\n]*fail\.pdf/)
    expect(r.text).toContain('artıq var')
  })
  it('mənbə fayl yoxdursa heç bir cp işləmir, aydın mesaj, çıxış 1', () => {
    const sh = buildUploadScript([{ title: 'x', path: 'informatika/x.pdf', src: '../yoxdur.pdf' }], 'fake-ref', fwd(repo))
    writeFileSync(join(out, 'm.sh'), sh)
    const r = spawnSync(BASH, ['-c', 'cd "$1" && export PATH="$PWD/fakebin:$PATH" && [ "$(command -v npx)" = "$PWD/fakebin/npx" ] || exit 99; bash "$2"', '_', fwd(repo), fwd(join(out, 'm.sh'))], { encoding: 'utf8' })
    expect(r.status).toBe(1)
    expect(r.stdout).toContain('tapılmadı')
    expect(r.stdout).not.toContain('FAKE-NPX')
  })
})
