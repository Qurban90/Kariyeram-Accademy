/**
 * Konspekt şkafının toplu idxalı (library_items + library_bodies). Saf funksiyalar: manifest validasiyası və SQL.
 * Fayl sistemi çağıran tərəfdən verilir (callback), ona görə burada node yoxdur. CLI: scripts/import-library.mts.
 *
 * Manifest sütunları (başlıq sırası vacib deyil, böyük-kiçik hərf və diakritik fərq etmir; ayırıcı ; və ya ,):
 *   Fənn; Mövzu (ixtiyari); Başlıq; Növ (pdf | text | mətn); Pulsuz (bəli/xeyr, defolt bəli); Fayl (manifestə nisbətən yol)
 * Sətir nömrəsi CSV sətridir (başlıq = 1; boş sətirlər sayılmır), sual idxalı ilə eyni.
 */
import { normHeader, parseCsv } from './importQuestions.ts'

export interface LibraryRow {
  /** Manifestin CSV sətri (başlıq = 1). */
  line: number
  subject: string; topic: string | null; title: string; kind: 'text' | 'pdf'; free: boolean; file: string
  /** Faylın ölçüsü (bayt); fileBytes verilməyibsə null. */
  bytes: number | null
}
export interface LibraryIssue { line: number; message: string }
export interface LibraryManifestOptions {
  subjects: string[]
  fileExists: (p: string) => boolean
  fileBytes?: (p: string) => number
  /** Mətn konspektinin gövdəsi (uzunluq yoxlaması üçün). Verilməsə yoxlanmır. */
  readText?: (p: string) => string
  /** Faylın ilk n baytı (latin1). PDF-in %PDF- ilə başladığını yoxlamaq üçün; verilməsə yoxlanmır. */
  fileHead?: (p: string, n: number) => string
}

/** Bazadakı real məhdudiyyətlər: 20261104000011_library.sql (title 1..140, body 1..200000), 20261104000014_pdf_stamp.sql (bucket 15 MB). */
export const LIBRARY_LIMITS = { titleChars: 140, bodyChars: 200_000, pdfBytes: 15 * 1024 * 1024 } as const

const chars = (s: string) => [...s].length

/**
 * Təkrar açarı: bazadakı `lower(title)` müqayisəsi ilə uyğun olmalıdır (o, "I"-ni "i" edir; az locale-in I→ı qaydası yoxdur).
 * "İ" JS-də "i̇" (i + nöqtə) olur, glibc lower() isə "i": nöqtə atılır. Açar bazadan bir az "kobud" ola bilər
 * (artıq xəta — zərərsiz), amma heç vaxt incə olmamalıdır (bazada səssiz atlanma).
 */
export const libraryTitleKey = (title: string) => title.toLowerCase().replace(/i̇/g, 'i')
const ext = (p: string) => (p.match(/\.[^./\\]+$/)?.[0] ?? '').toLowerCase()

function parseKind(v: string): 'text' | 'pdf' | null {
  const x = normHeader(v)
  if (x === 'pdf') return 'pdf'
  if (x === 'text' || x === 'metn') return 'text'
  return null
}
function parseFree(v: string): boolean | null {
  const x = normHeader(v)
  if (x === '' || x === 'beli' || x === 'he' || x === '1' || x === 'true') return true
  if (x === 'xeyr' || x === 'yox' || x === '0' || x === 'false') return false
  return null
}

export function parseLibraryManifest(csv: string, opts: LibraryManifestOptions): { rows: LibraryRow[]; errors: LibraryIssue[] } {
  const rows: LibraryRow[] = [], errors: LibraryIssue[] = []
  let table: string[][]
  try { table = parseCsv(csv) } catch (e) { return { rows, errors: [{ line: 1, message: (e as Error).message }] } }
  if (table.length < 2) return { rows, errors: [{ line: 1, message: 'Manifest boşdur və ya yalnız başlıq var' }] }
  const head = table[0]!.map(normHeader)
  const col = (name: string) => head.indexOf(name)
  for (const [key, label] of [['fenn', 'Fənn'], ['basliq', 'Başlıq'], ['nov', 'Növ'], ['fayl', 'Fayl']] as const) {
    if (col(key) < 0) errors.push({ line: 1, message: `Sütun yoxdur: ${label}` })
  }
  if (errors.length) return { rows, errors }

  const known = new Set(opts.subjects)
  const seen = new Map<string, number>()
  table.slice(1).forEach((r, i) => {
    const line = i + 2
    const get = (name: string) => { const k = col(name); return k < 0 ? '' : (r[k] ?? '').trim() }
    const errs: string[] = []
    const subject = get('fenn'), topic = get('movzu') || null, title = get('basliq'), file = get('fayl')
    if (!known.has(subject)) errs.push(`Fənn: naməlum fənn kodu "${subject}" (mümkün: ${opts.subjects.join(', ')})`)
    if (!title) errs.push('Başlıq: boşdur')
    else if (chars(title) > LIBRARY_LIMITS.titleChars) errs.push(`Başlıq: ${LIBRARY_LIMITS.titleChars} simvoldan uzundur (${chars(title)})`)
    const kind = parseKind(get('nov'))
    if (!kind) errs.push(`Növ: "${get('nov')}" olmaz (pdf və ya text/mətn)`)
    const free = parseFree(get('pulsuz'))
    if (free === null) errs.push(`Pulsuz: "${get('pulsuz')}" olmaz (bəli və ya xeyr)`)

    let bytes: number | null = null
    if (!file) errs.push('Fayl: yazılmayıb')
    else if (kind === 'pdf' && ext(file) !== '.pdf') errs.push('Fayl: pdf növü üçün uzantı .pdf olmalıdır')
    else if (kind === 'text' && !['.txt', '.md'].includes(ext(file))) errs.push('Fayl: text növü üçün uzantı .txt və ya .md olmalıdır')
    else if (kind && !opts.fileExists(file)) errs.push(`Fayl: tapılmadı (${file})`)
    else if (kind) {
      // Ölçü bir dəfə oxunur və sətirdə saxlanır (CLI yenidən stat etmir).
      bytes = opts.fileBytes ? opts.fileBytes(file) : null
      if (kind === 'pdf' && bytes !== null && bytes < 1) errs.push('Fayl: PDF boşdur')
      else if (kind === 'pdf' && bytes !== null && bytes > LIBRARY_LIMITS.pdfBytes) {
        errs.push(`Fayl: PDF 15 MB-dan böyükdür (${(bytes / 1048576).toFixed(1)} MB; bucket limiti)`)
      } else if (kind === 'pdf' && opts.fileHead && !opts.fileHead(file, 5).startsWith('%PDF-')) {
        // Yoxsa səhv yalnız açılışda (su nişanı vurulanda) üzə çıxardı.
        errs.push('Fayl: PDF deyil (başlanğıcı %PDF- deyil; adı dəyişdirilmiş fayl ola bilər)')
      } else if (kind === 'text' && opts.readText) {
        const body = opts.readText(file)
        if (!body.trim()) errs.push('Fayl: mətn boşdur')
        else if (chars(body) > LIBRARY_LIMITS.bodyChars) errs.push(`Fayl: mətn ${LIBRARY_LIMITS.bodyChars} simvoldan uzundur (${chars(body)})`)
      }
    }

    // Təkrar = eyni fənn və eyni başlıq (böyük-kiçik hərf fərq etmir). Bazada da eyni qayda ilə atlanır.
    const key = `${subject}|${libraryTitleKey(title)}`
    if (title && seen.has(key)) errs.push(`təkrar: eyni fənn və başlıq (sətir ${seen.get(key)})`)

    if (errs.length) { errs.forEach((message) => errors.push({ line, message })); return }
    seen.set(key, line)
    rows.push({ line, subject, topic, title, kind: kind!, free: free!, file, bytes })
  })
  return { rows, errors }
}

/** 48 hex simvoldan (məs. sha256) UUID formatlı ad: storage yolu <fənn>/<uuid>.pdf üçün (staff marşrutunun formatı). */
export function uuidFromHex(hex: string): string {
  if (!/^[0-9a-f]{32,}$/.test(hex)) throw new Error('uuidFromHex: ən azı 32 kiçik hex simvol lazımdır')
  const h = hex.slice(0, 32).split('')
  h[12] = '4'
  h[16] = '89ab'[parseInt(h[16]!, 16) & 3]!
  const s = h.join('')
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`
}

/**
 * PDF-in storage yolu: <fənn>/<uuid>.pdf, uuid yalnız fənn + başlıq açarından (bazadakı təkrar qaydası ilə eyni).
 * Faylın məzmunu daxil deyil: məzmun dəyişsə də yol dəyişmir, ona görə bazada atlanan sətir üçün yetim fayl yaranmır.
 * `hash` — sha256 hex (çağıran tərəf verir; core saf qalır).
 */
export function libraryPdfPath(subject: string, title: string, hash: (s: string) => string): string {
  return `${subject}/${uuidFromHex(hash(`${subject}\n${libraryTitleKey(title)}`))}.pdf`
}

export interface LibraryItemSql {
  line: number; subject: string; topic: string | null; title: string; kind: 'text' | 'pdf'; free: boolean
  path: string | null; bytes: number | null; body: string | null
}
export interface LibrarySqlOptions {
  /** Yazını "yaradan" müəllim/admin (profiles.student_no). staff_library_add onun rolunu yoxlayır. */
  staffNo: number
  /** true: hər şey yoxlanır, sonda istisna atılır və heç nə qalmır (istehsalda sınaq). */
  rollback?: boolean
  /** Təsadüfi dollar-teq yaradan (məs. () => `$j${randomBytes(6).toString('hex')}$`). */
  tag: () => string
}

/**
 * Bir DO blokunda (bir əmr = bir tranzaksiya, hamısı və ya heç biri) staff_library_add çağırır: sətirlər
 * müəllim otağının yaratdığı sətirlərdən fərqlənmir (trim, created_by, audit_events 'library_add').
 * Bütün istifadəçi məzmunu yalnız bir JSON literalındadır; teq məzmunla toqquşmayana qədər yenidən seçilir.
 * Təkrar (eyni fənn + başlıq, böyük-kiçik hərf fərqsiz) atlanır: yenidən işə salmaq təhlükəsizdir.
 * PDF sətri yalnız fayl artıq storage-dədirsə (library/<yol>) yazılır, yoxsa hamısı geri qaytarılır.
 * Siyahı created_at desc sıralanır: manifestin birinci sətri yuxarıda olsun deyə created_at = now() - sətir saniyə.
 */
export function buildLibrarySql(items: LibraryItemSql[], o: LibrarySqlOptions): string {
  if (!Number.isInteger(o.staffNo) || o.staffNo < 1) throw new Error('staffNo müsbət tam ədəd olmalıdır')
  const json = JSON.stringify(items.map((x) => ({
    n: x.line, subject: x.subject, topic: x.topic, title: x.title, kind: x.kind, free: x.free, path: x.path, bytes: x.bytes, body: x.body,
  })))
  const used: string[] = []
  const pick = () => {
    for (let i = 0; i < 100; i++) {
      const t = o.tag()
      if (!/^\$([A-Za-z_][A-Za-z0-9_]*)?\$$/.test(t)) throw new Error(`yanlış dollar-teq: ${t}`)
      if (!json.includes(t) && !used.some((u) => u.includes(t) || t.includes(u))) { used.push(t); return t }
    }
    throw new Error('dollar-teq tapılmadı')
  }
  const d = pick(), j = pick()
  const tail = o.rollback
    ? `  raise exception 'SINAQ (heç nə yazılmadı): yazılacaq=%, atlanacaq (artıq var)=%', v_added, v_skipped;`
    : `  raise notice 'yazıldı=%, atlandı (artıq var)=%', v_added, v_skipped;`
  return `-- Konspekt idxalı (scripts/import-library.mts). Bir DO bloku: xəta olsa heç nə yazılmır.
do ${d}
declare
  v_staff uuid; v_topic uuid; v_res jsonb; v_now timestamptz := now(); v_size text;
  v_added int := 0; v_skipped int := 0; r record;
begin
  select id into v_staff from public.profiles where student_no = ${o.staffNo};
  if v_staff is null or not public.is_staff(v_staff) then
    raise exception 'Tələbə № ${o.staffNo} yoxdur və ya müəllim/admin deyil';
  end if;
  for r in select * from jsonb_to_recordset(${j}${json}${j}::jsonb) as x(
      n int, subject text, topic text, title text, kind text, free boolean, path text, bytes int, body text) order by n loop
    if not exists (select 1 from public.subjects s where s.id = r.subject) then
      raise exception 'sətir %: naməlum fənn: %', r.n, r.subject;
    end if;
    v_topic := null;
    if r.topic is not null then
      select t.id into v_topic from public.topics t where t.subject_id = r.subject and t.name = r.topic;
      if v_topic is null then raise exception 'sətir %: mövzu tapılmadı: %', r.n, r.topic; end if;
    end if;
    if exists (select 1 from public.library_items i where i.subject_id = r.subject and lower(i.title) = lower(r.title)) then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if r.kind = 'pdf' then
      v_size := null;
      select so.metadata ->> 'size' into v_size from storage.objects so where so.bucket_id = 'library' and so.name = r.path;
      if not found then raise exception 'sətir %: PDF storage-də yoxdur: library/%', r.n, r.path; end if;
      if v_size is null then raise exception 'sətir %: PDF-in ölçüsü məlum deyil (storage metadata-da size yoxdur): library/%', r.n, r.path; end if;
      if v_size <> r.bytes::text then
        raise exception 'sətir %: PDF-in ölçüsü fərqlidir: library/% (storage %, fayl % bayt)', r.n, r.path, v_size, r.bytes;
      end if;
    end if;
    v_res := public.staff_library_add(v_staff, r.subject, v_topic, r.title, r.kind, r.free, r.body, r.path, r.bytes);
    if v_res ? 'error' then raise exception 'sətir %: staff_library_add: %', r.n, v_res ->> 'error'; end if;
    update public.library_items set created_at = v_now - make_interval(secs => r.n) where id = (v_res ->> 'id')::uuid;
    v_added := v_added + 1;
  end loop;
${tail}
end ${d};
-- Yoxlama: fənn üzrə şkafdakı sətirlər.
select subject_id, kind, count(*) as say from public.library_items group by 1, 2 order by 1, 2;
`
}

// ---------- CLI köməkçiləri (scripts/import-library.mts) ----------

export interface LibraryArgs { manifest: string; dry: boolean; sqlOut?: string; ref?: string; staffNo: number; subjects?: string[] }
export const LIBRARY_USAGE = 'İstifadə: npm run import:library -- <manifest.csv> --dry-run\n' +
  '          npm run import:library -- <manifest.csv> --sql <çıxış.sql> --ref <project-ref> [--staff 1] [--subjects a,b]'

/** Arqumentlər. Xəta: { error, code } (2 = istifadə səhvi, 1 = --sql üçün --ref yoxdur və ya yanlışdır). */
export function parseLibraryArgs(argv: string[]): LibraryArgs | { error: string; code: number } {
  const valued = ['--sql', '--ref', '--staff', '--subjects']
  const flag = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined }
  const manifest = argv.find((a, i) => !a.startsWith('--') && !valued.includes(argv[i - 1] ?? ''))
  const dry = argv.includes('--dry-run'), sqlOut = flag('--sql'), ref = flag('--ref')
  const staffNo = Number(flag('--staff') ?? '1')
  if (!manifest || (!dry && !sqlOut)) return { error: LIBRARY_USAGE, code: 2 }
  if (!Number.isInteger(staffNo) || staffNo < 1) return { error: '--staff: müsbət tam ədəd (profiles.student_no)', code: 2 }
  if (sqlOut && !ref) return { error: '--sql üçün --ref <project-ref> məcburidir (yükləmə əmrləri və SQL əmri ona yazılır)', code: 1 }
  if (ref !== undefined && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(ref)) return { error: `--ref: yanlış layihə kodu "${ref}"`, code: 1 }
  const subjects = flag('--subjects')?.split(',').map((s) => s.trim()).filter(Boolean)
  return { manifest, dry, staffNo, ...(sqlOut ? { sqlOut } : {}), ...(ref ? { ref } : {}), ...(subjects ? { subjects } : {}) }
}

/** Bash üçün tək dırnaq. */
const shq = (s: string) => `'${s.replace(/'/g, String.raw`'\''`)}'`

/**
 * Mütləq fayl yolunu repo qovluğuna nisbi POSIX yola çevirir ("./..." və ya "../..."). Hər iki yol ya Windows
 * (C:\... və ya C:/..., böyük-kiçik hərf fərqsiz), ya POSIX (/...) olmalıdır. Supabase CLI `storage cp`
 * C:/... mənbəni qəbul etmir (C: sxem kimi oxunur, istehsalda yoxlanıb), ona görə nəticədə sürücü hərfi olmur;
 * fayl başqa diskdədirsə xəta.
 */
export function relativeSource(root: string, file: string): string {
  const parse = (p: string) => {
    const win = /^[A-Za-z]:[\\/]/.test(p)
    if (!win && !p.startsWith('/')) throw new Error(`mütləq yol deyil: ${p}`)
    const s = p.replace(/\\/g, '/')
    const segs: string[] = []
    for (const x of (win ? s.slice(2) : s).split('/')) {
      if (!x || x === '.') continue
      if (x === '..') segs.pop()
      else segs.push(x)
    }
    return { win, drive: win ? s[0]!.toUpperCase() : '', segs }
  }
  const r = parse(root), f = parse(file)
  if (r.win !== f.win) throw new Error(`yol növləri fərqlidir: ${root} / ${file}`)
  if (r.drive !== f.drive) throw new Error(`fayl repo ilə eyni diskdə olmalıdır (${f.drive}: ≠ ${r.drive}:): ${file}`)
  const eq = (a: string, b: string) => (r.win ? a.toLowerCase() === b.toLowerCase() : a === b)
  let i = 0
  while (i < r.segs.length && i < f.segs.length && eq(r.segs[i]!, f.segs[i]!)) i++
  const rest = f.segs.slice(i)
  if (!rest.length) throw new Error(`fayl yolu qovluqdur: ${file}`)
  const up = r.segs.length - i
  return (up ? '../'.repeat(up) : './') + rest.join('/')
}

/**
 * PDF yükləmə skripti. Əvvəl repo qovluğuna keçir (`cd`, harada işə salınmasından asılı olmayaraq): `npx supabase`
 * repo-nun CLI-ni tapır, mənbələr ona nisbidir (`relativeSource`). Hamısının mövcudluğu əvvəlcədən yoxlanır.
 * Hər fayl üçün `supabase storage cp` (üzərinə yazmır). "Error status 400" + "Duplicate/already exists" = "artıq var"
 * (çıxış kodunu dəyişmir); qalan hər xəta uğursuzdur: siyahı sona qədər gedir, uğursuzlar sadalanır, çıxış 1.
 */
export function buildUploadScript(pdfs: { title: string; path: string; src: string }[], ref: string, root: string): string {
  for (const x of pdfs) {
    if (!/^\.\.?\//.test(x.src)) throw new Error(`mənbə repo qovluğuna nisbi olmalıdır (./ və ya ../): ${x.src}`)
  }
  return ['#!/usr/bin/env bash',
    '# PDF-ləri şəxsi "library" bucket-inə yükləyir (scripts/import-library.mts yaradıb). SQL-dən ƏVVƏL işə sal.',
    '# Supabase CLI C:/... mənbəni qəbul etmir: skript repo qovluğuna keçir, mənbələr ona nisbidir, npx repo-nun CLI-ni tapır.',
    'set -uo pipefail',
    `cd ${shq(root)} || { echo ${shq(`Repo qovluğu tapılmadı: ${root}`)}; exit 1; }`,
    'missing=0',
    `for f in ${pdfs.map((x) => shq(x.src)).join(' ')}; do`,
    '  [ -f "$f" ] || { echo "Fayl tapılmadı (repo qovluğuna nisbətən): $f"; missing=1; }',
    'done',
    '[ "$missing" -eq 0 ] || { echo "Heç nə yüklənmədi."; exit 1; }',
    'failed=(); existed=(); ok=0',
    'up() {',
    '  echo "$1"',
    '  local out rc',
    `  out=$(npx supabase storage cp "$2" "$3" --remote=${shq(ref)} --content-type application/pdf --experimental --yes 2>&1); rc=$?`,
    String.raw`  printf '%s\n' "$out"`,
    '  if [ "$rc" -eq 0 ]; then ok=$((ok+1)); return; fi',
    '  # Yalnız "400 + Duplicate/already exists" "artıq var" sayılır; tanınmayan hər xəta uğursuzdur.',
    `  if printf '%s' "$out" | grep -q 'Error status 400' && printf '%s' "$out" | grep -qiE 'duplicate|already exists'; then`,
    '    existed+=("$3"); echo "  artıq var: $3"',
    '  else',
    '    failed+=("$3  $2")',
    '  fi',
    '}',
    ...pdfs.map((x, k) => `up ${shq(`[${k + 1}/${pdfs.length}] ${x.title}`)} ${shq(x.src)} ${shq(`ss:///library/${x.path}`)}`),
    `echo "Yükləndi: $ok, artıq var: \${#existed[@]}, uğursuz: \${#failed[@]} (cəmi ${pdfs.length})"`,
    'if [ ${#failed[@]} -gt 0 ]; then',
    '  echo "Uğursuz cp (əsl xəta):"',
    '  printf \'  %s\\n\' "${failed[@]}"',
    '  exit 1',
    'fi', ''].join('\n')
}

/** Çap olunan sıra: yükləmə → sınaq (geri qaytarılır) → əsl işə salma. Sınaq PDF-lər storage-də olandan sonra mənalıdır. */
export function libraryNextSteps(o: { ref: string; sql: string; rehearsal: string; upload: string | null }): string[] {
  const s: string[] = []
  if (o.upload) s.push(`bash ${shq(o.upload)}    # PDF-lər storage-ə (əvvəlcə bu)`)
  s.push(`npx supabase db query --remote=${o.ref} --yes -f ${shq(o.rehearsal)}    # SINAQ: hər şeyi yoxlayır, "SINAQ ..." xətası ilə geri qaytarır`)
  s.push(`npx supabase db query --remote=${o.ref} --yes -f ${shq(o.sql)}    # əsl yazı`)
  return s.map((x, i) => `  ${i + 1}. ${x}`)
}
