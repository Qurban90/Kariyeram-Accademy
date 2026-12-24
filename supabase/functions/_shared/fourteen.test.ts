/**
 * "14 açıq" yoxlaması (docs/SECURITY.md, "14 açıq"): Edge qatındakı hücum cəhdləri. Baza qatı: supabase/tests/50, 51.
 * Hər blok bir bəndin sübutudur; yeni marşrut əlavə olunanda siyahıdan keçən testlər onu da avtomatik əhatə edir.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ApiError } from './errors.ts'
import { answer, examSeconds, startSession, type Db } from './handlers.ts'
import { bodyLimitFor, MAX_BODY, MAX_BODY_WEBHOOK, readBody, requestId } from './http.ts'
import { mfaGate } from './mfa.ts'
import { isPublicRoute } from './public.ts'
import { dispatch, routes, type Ctx } from './router.ts'
import { plausibleUserJwt } from './supabase.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../../..')
const ME = '00000000-0000-4000-8000-0000000000aa'
/** Hücumçunun gövdəyə yazdığı "başqasının" ID-si. */
const EVIL = '99999999-9999-4999-8999-999999999999'
const T = '11111111-1111-4111-8111-111111111111'
/** Aktoru daşıyan RPC parametrləri: dəyəri YALNIZ tokendəki istifadəçi ola bilər. `p`: is_staff / is_admin. */
const ACTOR_KEYS = ['p_user', 'p_student', 'p_staff', 'p_admin', 'p_viewer', 'p_host', 'p']

function harness(result: (fn: string) => unknown = () => ({})) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const db: Db = { async rpc(fn, args) { calls.push({ fn, args }); return result(fn) as never } }
  const c: Ctx = {
    db, userId: ME,
    live: { cfg: { url: 'http://lk.test', apiKey: 'k', apiSecret: 's' }, rooms: null },
    admin: { deleteAuthUser: async () => {}, setBan: async () => {} },
    storage: {
      download: async () => new Uint8Array(), signUpload: async (path) => ({ path, token: 't' }), remove: async () => {},
      head: async () => null, referenced: async () => false,
    },
    avatars: { put: async () => {}, remove: async () => {}, publicUrl: (p) => `https://cdn.test/${p}` },
  }
  return { c, calls }
}

/** Hər marşrutun qəbul etdiyi gövdə + hücumçunun əlavə etdiyi kimlik sahələri. */
const BASE: Record<string, unknown> = {
  // Hücum: aktoru gövdədən vermək cəhdi (bütün adlarla).
  userId: EVIL, student: EVIL, studentId: EVIL, staff: EVIL, admin: EVIL, viewer: EVIL, host: EVIL, sub: EVIL, id: EVIL,
  p_user: EVIL, p_student: EVIL, p_staff: EVIL, p_admin: EVIL, p_viewer: EVIL, p_host: EVIL, p: EVIL, role: 'admin',
  // Qanuni sahələr.
  device: 'dev-12345678', session: T, question: T, item: T, venue: T, target: T, user: T, clientId: T, code: T,
  subject: 'az', mode: 'topic', topicIds: [T], size: 10, chosen: 0, ms: 1000, chars: 100,
  docs: ['terms'], doc: 'marketing', done: true, no: 5, q: '#5', accept: true, blocked: true, liked: true, event: 7, comment: 7,
  body: 'salam', lesson: 'hw', show: true, count: 1, days: 30, studentNo: 5, title: 'Başlıq', on: true, query: 'abc', hours: 1,
  report: 7, action: 'hide', startsAt: '2027-01-01T10:00:00Z', endsAt: '2027-01-01T11:00:00Z', access: 'public', state: 'live',
  free: true, displayName: 'Ad Soyad', confirm: 'SİL', reason: 'spam', status: 'open',
}
const OVERRIDE: Record<string, Record<string, unknown>> = {
  'code/redeem': { code: 'ABCD-EFGH-JKLM' },
  'friends/list': { kind: 'friends' },
  'report': { kind: 'comment', target: 7 },
  'client/event': { kind: 'screenshot' },
  'client/metrics': { platform: 'web', version: '0.1.0', items: [{ kind: 'screen', name: 'x', n: 1 }] },
  'staff/library/add': { kind: 'text' },
  'staff/diary': { kind: 'note' },
  'question/report': { reason: 'typo' },
  'admin/users/suspend': { reason: 'səbəb var' },
  'admin/users/role': { role: 'teacher' },
  'admin/audit': { kind: 'admin_role' },
  'staff/reports/resolve': { status: 'fixed' },
  'staff/question/status': { status: 'draft' },
  'live/role': { role: 'speaker' },
  'live/report': { reason: 'spam' },
}
/** Gövdə yoxlamasında dayanan (bazaya çatmayan) marşrutlar: burada səbəbi ilə. */
const NO_RPC: Record<string, string> = {
  'settings/avatar': 'şəkil base64 deyil → bad_image',
  'account/password-check': 'prefix-dən başqa hər sahə rədd olunur → bad_prefix (aktor: passwordCheck.test.ts)',
}

describe('bənd 2 · linkdəki ID: aktor həmişə tokendəndir', () => {
  const names = Object.keys(routes)

  it('marşrut siyahısı boş deyil və girişsiz marşrut ora düşmür', () => {
    expect(names.length).toBeGreaterThanOrEqual(80)
    expect(names.filter(isPublicRoute)).toEqual([])
  })

  it.each(names)('%s: gövdədəki kimlik sahələri heç bir RPC-yə aktor kimi getmir', async (route) => {
    const { c, calls } = harness()
    await dispatch(route, c, { ...BASE, ...OVERRIDE[route] }).catch(() => {})
    if (NO_RPC[route]) {
      expect(calls, NO_RPC[route]).toEqual([])
      return
    }
    expect(calls.length, 'marşrut bazaya çatmalıdır (gövdə nümunəsi köhnəlib?)').toBeGreaterThan(0)
    for (const { fn, args } of calls) {
      for (const k of ACTOR_KEYS) if (k in args) expect(args[k], `${fn}.${k}`).toBe(ME)
      // Hər yazan/oxuyan RPC aktoru tanımalıdır; istisnalar aktorsuz köməkçilərdir.
      // `record_app_metrics`: qəsdən adsızdır (ADR 0020), istifadəçi ID-si bazaya ötürülmür.
      if (!['avatar_orphans', 'record_app_metrics'].includes(fn)) expect(ACTOR_KEYS.some((k) => args[k] === ME), `${fn}: aktor parametri yoxdur`).toBe(true)
      expect(JSON.stringify(args)).not.toContain(EVIL)
    }
  })

  it('hədəf ID-ləri yalnız öz adları ilə qəbul olunur (UUID formatı, tam ədəd)', async () => {
    const { c, calls } = harness()
    for (const [route, body] of [
      ['session/review', { session: "x' or 1=1 --" }], ['session/finish', { session: `${T}/../${EVIL}` }],
      ['library/open', { item: 'null' }], ['profile/get', { no: EVIL }], ['profile/get', { no: '5' }], ['profile/get', { no: 5.5 }],
      ['feed/comments', { event: '7 or 1=1' }], ['notifications/read', { upTo: -1 }], ['live/join', { session: ['a'] }],
      ['question/next', { device: 'dev-12345678', session: { $ne: null } }],
    ] as const) await expect(dispatch(route, c, body as Record<string, unknown>), route).rejects.toBeInstanceOf(ApiError)
    expect(calls).toEqual([])
  })

  it('naməlum və obyekt prototipindən gələn marşrut adları 404-dür', async () => {
    const { c, calls } = harness()
    for (const r of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'admin', 'admin/', 'ADMIN/users/find', 'staff/../admin/audit', ''])
      await expect(dispatch(r, c, {}), r).rejects.toMatchObject({ code: 'not_found', status: 404 })
    for (const b of [null, [], 'x', 5]) await expect(dispatch('progress', c, b)).rejects.toMatchObject({ code: 'bad_request' })
    expect(calls).toEqual([])
  })
})

describe('bənd 1 · /admin: müəllim və admin marşrutları', () => {
  const names = Object.keys(routes)
  const admin = names.filter((r) => r.startsWith('admin/'))
  const staff = names.filter((r) => r.startsWith('staff/') || r === 'live/create')

  it('admin/* həmişə, staff/* və live/create defolt qaydada aal2 tələb edir (TOTP-siz sessiya 403)', () => {
    expect(admin.length).toBeGreaterThanOrEqual(8)
    expect(staff.length).toBeGreaterThanOrEqual(12)
    for (const r of admin) {
      for (const hasMfa of [true, false]) for (const req of [true, false])
        expect(mfaGate(r, { aal: 'aal1', hasMfa }, req), r).toMatchObject({ code: 'mfa_required', status: 403 })
      expect(mfaGate(r, { aal: 'aal2', hasMfa: true }), r).toBeNull()
    }
    for (const r of staff) {
      expect(mfaGate(r, { aal: 'aal1', hasMfa: false }, true), r).toMatchObject({ code: 'mfa_required' })
      expect(mfaGate(r, { aal: 'aal1', hasMfa: true }, false), r).toMatchObject({ code: 'mfa_required' })
      // Konfiqurasiya oxunmayıbsa (undefined) fail-closed.
      expect(mfaGate(r, { aal: 'aal1', hasMfa: false }), r).toMatchObject({ code: 'mfa_required' })
    }
  })

  it('hər admin/staff marşrutunun İLK baza çağırışı icazəni yoxlayan RPC-dir və aktor tokendəndir', async () => {
    for (const r of [...admin, ...staff]) {
      const { c, calls } = harness()
      await dispatch(r, c, { ...BASE, ...OVERRIDE[r] }).catch(() => {})
      const first = calls[0]!
      expect(first, r).toBeDefined()
      // DB testi 50: `staff_*` / `admin_*` RPC-lərinin hamısı kənar aktor üçün forbidden qaytarır.
      expect(first.fn, r).toMatch(/^(staff_|admin_|is_staff$|is_admin$|live_create_session$)/)
      expect(first.args.p_staff ?? first.args.p_admin ?? first.args.p_host ?? first.args.p, r).toBe(ME)
    }
  })

  it('baza forbidden qaytaranda cavab 403-dür və başqa heç nə çağırılmır', async () => {
    for (const r of [...admin, ...staff]) {
      const { c, calls } = harness((fn) => (fn === 'is_staff' || fn === 'is_admin' ? false : { error: 'forbidden' }))
      await expect(dispatch(r, c, { ...BASE, ...OVERRIDE[r] }), r).rejects.toMatchObject({ code: 'forbidden', status: 403 })
      expect(calls, r).toHaveLength(1)
    }
  })

  it('admin başqasını admin edə bilmir: rol siyahısında admin yoxdur', async () => {
    const { c, calls } = harness()
    await expect(dispatch('admin/users/role', c, { user: T, role: 'admin' })).rejects.toMatchObject({ code: 'bad_role' })
    expect(calls).toEqual([])
  })
})

describe('bənd 4–7 · qiymət, mənfi say, saxta ödəniş, təkrar', () => {
  const device = 'dev-12345678'
  const bad = async (route: string, body: Record<string, unknown>) => {
    const { c, calls } = harness()
    await expect(dispatch(route, c, body), `${route} ${JSON.stringify(body)}`).rejects.toBeInstanceOf(ApiError)
    expect(calls, `${route} ${JSON.stringify(body)}`).toEqual([])
  }

  it('session/start: mənfi, sıfır, kəsr, nəhəng və sətir ölçü; vaxt hədləri', async () => {
    for (const size of [-1, 0, 1.5, 7, 201, 1e9, Number.MAX_SAFE_INTEGER, '10', true, [10], Infinity])
      await bad('session/start', { device, subject: 'az', mode: 'topic', size })
    for (const timeLimitS of [-60, 0, 59, 14401, 1e12, '600']) await bad('session/start', { device, subject: 'az', mode: 'exam', timeLimitS })
    await bad('session/start', { device, subject: 'az', mode: 'premium' })
    await bad('session/start', { device, subject: 'az', mode: 'topic', topicIds: Array(51).fill(T) })
  })

  it('answer: variant, vaxt və uzunluq hədləri (klient bal və ya düzgünlük göndərə bilmir)', async () => {
    const ok = { device, session: T, question: T, chosen: 0, ms: 1000, chars: 10 }
    for (const patch of [{ chosen: -1 }, { chosen: 6 }, { chosen: 1.5 }, { chosen: '0' }, { ms: -1 }, { ms: 3_600_001 }, { ms: 1e15 }, { ms: null },
      { chars: -1 }, { chars: 20_001 }, { device: 'x' }, { device: `${device}';--` }]) await bad('answer', { ...ok, ...patch })
    // Klientin əlavə etdiyi nəticə sahələri bazaya getmir.
    const { c, calls } = harness((fn) => (fn === 'submit_answer' ? { accepted: true, done: false } : []))
    await dispatch('answer', c, { ...ok, correct: true, score: 100, percent: 100, server_ms: 1, position: 99 })
    expect(calls[0]!.args).toEqual({ p_student: ME, p_device: device, p_session: T, p_question: T, p_chosen: 0, p_ms: 1000 })
  })

  it('staff/codes: say 1..200, gün 1..730; siyahı parametrləri tam ədəd', async () => {
    for (const count of [-5, 0, 201, 1e9, 1.5, '5']) await bad('staff/codes', { subject: 'az', count, days: 30 })
    for (const days of [-1, 0, 731, 1e9, '30']) await bad('staff/codes', { subject: 'az', count: 1, days })
    for (const hours of [-1, 0, 87601]) await bad('admin/users/suspend', { user: T, hours, reason: 'səbəb' })
    for (const no of [0, -5, 1e10, 1.5]) await bad('friend/request', { no })
    for (const before of [0, -1, 1.5, 2 ** 60]) await bad('feed/list', { before })
    for (const reminderHour of [-1, 24, 0.5]) await bad('settings/notify', { reminderHour })
  })

  it('sınağın vaxtını klient uzada bilmir: hədd sual sayı × 72 s, böyük dəyər kəsilir (xəta yox)', async () => {
    expect(examSeconds(10)).toBe(720)
    expect(examSeconds(10, 14400)).toBe(720)
    expect(examSeconds(10, 720)).toBe(720)
    expect(examSeconds(10, 300)).toBe(300)
    expect(examSeconds(50, 14400)).toBe(3600)
    const pool = Array.from({ length: 10 }, (_, i) => ({ id: `q${i}`, topic_id: T, level: 2, trap: false, card: null, last_correct: null, last_seen: null }))
    for (const [asked, want] of [[14400, 720], [undefined, 720], [600, 600]] as const) {
      const calls: { fn: string; args: Record<string, unknown> }[] = []
      const db: Db = { async rpc(fn, args) { calls.push({ fn, args }); return (fn === 'create_session' ? { session_id: 's', total: 10 } : pool) as never } }
      await startSession(db, ME, { device, subject: 'az', mode: 'exam', size: 10, timeLimitS: asked }, new Date('2026-12-22T10:00:00Z'), 1)
      expect(calls.find((x) => x.fn === 'create_session')!.args.p_time_limit_s, String(asked)).toBe(want)
    }
    // Məşq rejimlərində vaxt həddi ümumiyyətlə yazılmır (klient göndərsə də).
    const calls: { fn: string; args: Record<string, unknown> }[] = []
    const db: Db = { async rpc(fn, args) { calls.push({ fn, args }); return (fn === 'create_session' ? { session_id: 's' } : pool) as never } }
    await startSession(db, ME, { device, subject: 'az', mode: 'topic', size: 10, timeLimitS: 14400 }, new Date(), 1)
    expect(calls.find((x) => x.fn === 'create_session')!.args.p_time_limit_s).toBeNull()
  })

  it('paket verən marşrut yoxdur: giriş yalnız kodla (code/redeem) və bazada verilir', () => {
    const grants = Object.keys(routes).filter((r) => /enroll|purchase|pay|order|checkout|coupon|subscription|premium|grant/i.test(r))
    expect(grants).toEqual([])
    expect(Object.keys(routes).filter((r) => r.includes('code'))).toEqual(['staff/codes', 'staff/codes/list', 'staff/codes/revoke', 'code/redeem'])
  })

  it('seriya qoruyucusu və bitirmə gövdədən say qəbul etmir', async () => {
    const { c, calls } = harness()
    await dispatch('streak/freeze', c, { count: 99, freeze_left: 2, days: 30 })
    await dispatch('session/finish', c, { session: T, correct: 50, total: 50, percent: 100 }).catch(() => {})
    await dispatch('stats/today', c, { subject: 'az', finishers: 9999 })
    expect(calls.map((x) => x.args)).toEqual([{ p_user: ME }, { p_student: ME, p_session: T }, { p_student: ME, p_subject: 'az' }])
  })
})

describe('B · answer: kart oxuması cavabla paralel gedir', () => {
  const b = { device: 'dev-12345678', session: T, question: T, chosen: 1, ms: 4000, chars: 120 }

  it('card_of submit_answer bitməmiş başlayır; sıra: (cavab ‖ kart) → srs_apply', async () => {
    const order: string[] = []
    let release!: () => void
    const cardStarted = new Promise<void>((res) => { release = res })
    const db: Db = {
      async rpc(fn) {
        order.push(fn)
        if (fn === 'submit_answer') {
          // Ardıcıl kodda bu söz heç vaxt yerinə yetməzdi (kart oxuması cavabdan SONRA başlayardı): test ilişərdi.
          await cardStarted
          return { accepted: true, done: false, correct: true } as never
        }
        if (fn === 'card_of') { release(); return [] as never }
        return true as never
      },
    }
    const r = await answer(db, ME, b, new Date('2026-12-22T10:00:00Z'))
    expect(r).toMatchObject({ accepted: true, correct: true })
    expect(order).toEqual(['submit_answer', 'card_of', 'srs_apply'])
  })

  it('cavab rədd olunanda (out_of_order: təkrar göndərilən cavab) kart yazılmır', async () => {
    const calls: string[] = []
    const db: Db = { async rpc(fn) { calls.push(fn); return (fn === 'submit_answer' ? { error: 'out_of_order' } : []) as never } }
    await expect(answer(db, ME, b)).rejects.toMatchObject({ code: 'out_of_order', status: 409 })
    expect(calls).not.toContain('srs_apply')
  })

  it('paralel kart oxuması uğursuz olsa cavab itmir: kart yenidən oxunur', async () => {
    const calls: string[] = []
    let reads = 0
    const db: Db = {
      async rpc(fn) {
        calls.push(fn)
        if (fn === 'submit_answer') return { accepted: true, done: false, correct: false } as never
        if (fn === 'card_of') { if (reads++ === 0) throw new TypeError('bağlantı qırıldı'); return [] as never }
        return true as never
      },
    }
    expect(await answer(db, ME, b)).toMatchObject({ accepted: true })
    expect(calls).toEqual(['submit_answer', 'card_of', 'card_of', 'srs_apply'])
  })

  it('imtahanda (correct yoxdur) kart yazılmır', async () => {
    const calls: string[] = []
    const db: Db = { async rpc(fn) { calls.push(fn); return (fn === 'submit_answer' ? { accepted: true, done: false } : []) as never } }
    await answer(db, ME, b)
    expect(calls).not.toContain('srs_apply')
  })
})

describe('əlavə · gövdə həddi, sorğu ID-si, istifadəçisiz token', () => {
  it('hər marşrut 64 KB-dır, yalnız iki adlı istisna böyükdür; webhook gövdəsi də hədlidir', async () => {
    const big = Object.keys(routes).filter((r) => bodyLimitFor(r) > MAX_BODY)
    expect(big.sort()).toEqual(['settings/avatar', 'staff/library/add'])
    expect(bodyLimitFor('admin/../staff/library/add')).toBe(MAX_BODY)
    expect(MAX_BODY_WEBHOOK).toBeLessThanOrEqual(64 * 1024)
    // content-length yalan desə də axında sayılır.
    const req = new Request('http://x', { method: 'POST', body: 'a'.repeat(MAX_BODY_WEBHOOK + 1), headers: { 'content-length': '10' } })
    expect(await readBody(req, MAX_BODY_WEBHOOK)).toBeNull()
  })

  it('x-request-id yalnız təhlükəsiz əlifbada qəbul olunur', () => {
    const make = () => 'server-id'
    expect(requestId('abc-123_DEF.9', make)).toBe('abc-123_DEF.9')
    for (const v of [null, '', 'a b', 'a"b', '<script>', 'a\tb', 'ə', 'x'.repeat(65), '{"level":"error"}', 'a,b', 'a;b=c'])
      expect(requestId(v, make), String(v)).toBe('server-id')
    expect(requestId(null)).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('anon açarı və istifadəçisiz token GoTrue-ya getmədən rədd olunur', () => {
    const tok = (p: Record<string, unknown>) => `${btoa('{"alg":"HS256"}')}.${btoa(JSON.stringify(p)).replace(/=+$/, '')}.sig`
    const now = 1_800_000_000
    expect(plausibleUserJwt(tok({ sub: ME, role: 'authenticated', exp: now + 3600 }), now)).toBe(true)
    // Saat fərqi: 60 saniyəyə qədər keçmiş müddət hələ GoTrue-ya buraxılır (qərarı o verir).
    expect(plausibleUserJwt(tok({ sub: ME, exp: now - 30 }), now)).toBe(true)
    expect(plausibleUserJwt(tok({ sub: ME, exp: now - 61 }), now)).toBe(false)
    expect(plausibleUserJwt(tok({ role: 'anon', iss: 'supabase', exp: now + 3600 }), now)).toBe(false)
    expect(plausibleUserJwt(tok({ role: 'service_role', exp: now + 3600 }), now)).toBe(false)
    for (const sub of ['', 'admin', 5, null, `${ME} `, { id: ME }]) expect(plausibleUserJwt(tok({ sub, exp: now + 10 }), now)).toBe(false)
    for (const raw of ['', 'abc', 'a.b', 'a.b.c.d', `x.${'y'.repeat(9000)}.z`, 'a.%%%.c']) expect(plausibleUserJwt(raw, now)).toBe(false)
  })
})

// ---- Statik yoxlamalar: repo faylları üzərində ----

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n === 'dist' || n.startsWith('.')) continue
    const p = join(dir, n)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}
const rel = (p: string) => p.slice(ROOT.length + 1).replace(/\\/g, '/')

/** `entry`-dən STATİK importlarla çatılan fayllar (dinamik `import()` daxil deyil: o, yalnız çağırılanda yüklənir). */
function staticGraph(entry: string, importMap: Record<string, string>): Set<string> {
  const seen = new Set<string>()
  const todo = [entry]
  while (todo.length) {
    const f = todo.pop()!
    if (seen.has(f)) continue
    seen.add(f)
    if (!/\.(ts|mts)$/.test(f)) continue
    const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const m of src.matchAll(/^\s*(?:import|export)\s+(?!type\s)[^'"()]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm)) {
      const spec = (m[1] ?? m[2])!
      todo.push(spec.startsWith('.') ? resolve(dirname(f), spec) : resolve(dirname(entry), importMap[spec] ?? spec))
    }
  }
  return seen
}

describe('B · soyuq start: ağır modullar yalnız öz marşrutunda', () => {
  const entry = join(ROOT, 'supabase/functions/api/index.ts')
  const map = (JSON.parse(readFileSync(join(ROOT, 'supabase/functions/api/deno.json'), 'utf8')) as { imports: Record<string, string> }).imports
  const graph = [...staticGraph(entry, map)].map(rel)

  it('pdf-lib (≈ 520 KB) və stamp.ts api funksiyasının statik import qrafında yoxdur', () => {
    expect(graph).toContain('supabase/functions/_shared/router.ts')
    expect(graph).toContain('supabase/functions/_vendor/ts-fsrs/index.mjs')
    expect(graph.filter((f) => /pdf-lib|stamp\.ts$/.test(f))).toEqual([])
    expect(readFileSync(join(HERE, 'router.ts'), 'utf8')).toMatch(/await import\('\.\/stamp\.ts'\)/)
  })

  it('packages/core-dan yalnız lazım olan modullar yüklənir (CSV idxalı və s. yox)', () => {
    const core = graph.filter((f) => f.startsWith('packages/core/src/')).map((f) => f.slice('packages/core/src/'.length)).sort()
    expect(core).toEqual(['assemble.ts', 'itemAnalysis.ts', 'jpeg.ts', 'leaderboard.ts', 'srs.ts', 'types.ts'])
  })

  it('statik qrafın mənbə ölçüsü hədd daxilindədir (pdf-lib-siz)', () => {
    const bytes = [...staticGraph(entry, map)].reduce((n, f) => n + statSync(f).size, 0)
    expect(bytes).toBeLessThan(330_000)
  })
})

describe('bənd 3, 13 · açarlar: klient paketində və repoda sirr yoxdur', () => {
  const app = walk(join(ROOT, 'apps/app')).filter((f) => /\.(ts|tsx|js|json|mjs|cjs)$/.test(f) && !/\.test\./.test(f) && !/package-lock\.json$/.test(f))

  it('klient yalnız EXPO_PUBLIC_* dəyişənlərini paketə yazır', () => {
    const src = app.filter((f) => /apps[\\/]app[\\/](src|app)[\\/]/.test(f))
    expect(src.length).toBeGreaterThan(50)
    const names = new Set<string>()
    for (const f of src) for (const m of readFileSync(f, 'utf8').matchAll(/process\.env\.([A-Z0-9_]+)/g)) names.add(m[1]!)
    expect([...names].filter((n) => !n.startsWith('EXPO_PUBLIC_') && n !== 'NODE_ENV' && n !== 'EXPO_OS')).toEqual([])
    expect([...names].filter((n) => /SECRET|SERVICE|PRIVATE|PASSWORD|SALT|TOKEN/.test(n))).toEqual([])
  })

  it('klient kodunda server sirlərinin adı və forması yoxdur', () => {
    // `service_role` sözü config.ts-in şərhində keçir (qayda kimi); burada açarın DƏYİŞƏN adı və forması axtarılır.
    const bad = /SERVICE_ROLE|serviceKey|LIVEKIT_API_SECRET|RATE_LIMIT_SALT|SMTP_PASS|ELEVENLABS|sbp_[A-Za-z0-9]{20,}|sb_secret_|-----BEGIN [A-Z ]*PRIVATE KEY/
    expect(app.filter((f) => bad.test(readFileSync(f, 'utf8'))).map(rel)).toEqual([])
  })

  it('repoda izlənən fayllarda uzun JWT, Supabase idarəetmə tokeni və şəxsi açar yoxdur', () => {
    const files = walk(ROOT).filter((f) => /\.(ts|tsx|js|mjs|mts|json|yml|yaml|toml|sql|md|sh|html|env|example)$/.test(f) && statSync(f).size < 2_000_000)
    const secret = /eyJhbGciOi[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{80,}\.[A-Za-z0-9_-]{20,}|sbp_[a-f0-9]{40}|sb_secret_[A-Za-z0-9_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/
    expect(files.filter((f) => secret.test(readFileSync(f, 'utf8'))).map(rel)).toEqual([])
  })

  it('.env faylları git-ə düşmür və veb çıxışına köçürülmür', () => {
    const ignore = readFileSync(join(ROOT, '.gitignore'), 'utf8')
    expect(ignore).toMatch(/^\.env$/m)
    expect(ignore).toMatch(/^\.env\.\*$/m)
    const deploy = readFileSync(join(ROOT, '.github/workflows/deploy-web.yml'), 'utf8')
    expect(deploy).not.toMatch(/source-?maps?/i)
    expect(deploy).not.toMatch(/cp\s+[^\n]*\.env/)
    // SUPABASE_ACCESS_TOKEN yığım işində var (anon açarı və ünvanı oxumaq üçün), amma EXPO_PUBLIC_ deyil: paketə yazılmır.
    expect(deploy).not.toMatch(/SERVICE_ROLE|LIVEKIT_API_SECRET|SMTP_PASS|RATE_LIMIT_SALT|SUPABASE_DB_PASSWORD/)
    expect(deploy).not.toMatch(/EXPO_PUBLIC_[A-Z_]*(TOKEN|SECRET|SERVICE|PASSWORD)/)
  })

  it('Edge sirləri yalnız Deno.env-dən oxunur və cavaba/jurnala yazılmır', () => {
    const idx = readFileSync(join(ROOT, 'supabase/functions/api/index.ts'), 'utf8')
    expect(idx).toMatch(/serviceKey: env\('SUPABASE_SERVICE_ROLE_KEY'\)/)
    // Cavab gövdəsi yalnız kod və sorğu ID-sidir; xəta mətni klientə getmir.
    expect(idx).not.toMatch(/reply\([^)]*(e\.message|String\(e\)|err:)/)
    const shared = readdirSync(HERE).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    for (const f of shared) expect(readFileSync(join(HERE, f), 'utf8'), f).not.toMatch(/console\.log\([^)]*(serviceKey|apiSecret|secret\b)/)
  })
})

describe('bənd 10, 11, 14 · süni intellekt, XSS, SQL yeridilməsi', () => {
  const fnSrc = walk(join(ROOT, 'supabase/functions')).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !/_vendor/.test(f))
  const appSrc = walk(join(ROOT, 'apps/app')).filter((f) => /apps[\\/]app[\\/](src|app)[\\/].*\.(ts|tsx)$/.test(f) && !/\.test\./.test(f))
  const sql = readdirSync(join(ROOT, 'supabase/migrations')).map((f) => [f, readFileSync(join(ROOT, 'supabase/migrations', f), 'utf8')] as const)

  it('bənd 10: server və klient heç bir süni intellekt xidmətinə istifadəçi mətni göndərmir', () => {
    const ai = /anthropic|openai|api\.x\.ai|generativelanguage|gemini|mistral|cohere|elevenlabs|huggingface|chat\/completions|\/v1\/messages/i
    expect([...fnSrc, ...appSrc].filter((f) => ai.test(readFileSync(f, 'utf8'))).map(rel)).toEqual([])
  })

  it('bənd 11: klientdə HTML kimi render və kod icrası yoxdur; WebView yalnız səsli dərsdədir', () => {
    const html = /dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write|\beval\(|new Function\(/
    expect(appSrc.filter((f) => html.test(readFileSync(f, 'utf8'))).map(rel)).toEqual([])
    const web = appSrc.filter((f) => /from 'react-native-webview'/.test(readFileSync(f, 'utf8'))).map(rel)
    expect(web).toEqual(['apps/app/src/components/LessonView.native.tsx'])
    // İstifadəçi mətnindən keçid açılmır: Linking yalnız sabit telefon nömrəsini və iki sabit rəsmi ünvanı açır.
    const links = appSrc.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/Linking\.openURL\(([^)]*)\)/g)].map((m) => m[1]!))
    // OFFICIAL_LINKS kodda yazılmış iki sabit https ünvanıdır: dəyərləri də burada bərkidilir.
    const az = readFileSync(join(ROOT, 'apps/app/src/i18n/az.ts'), 'utf8')
    expect(az).toContain("export const OFFICIAL_LINKS = { law: 'https://e-qanun.az', exam: 'https://www.dim.gov.az' }")
    const allowed = ['OFFICIAL_LINKS.law', 'OFFICIAL_LINKS.exam', '`tel:${config.contactPhone}`']
    expect(links.filter((l) => !allowed.includes(l))).toEqual([])
    // Vebdə yeni vərəq: boş vərəq (dərs) və PDF-in öz ünvanı. Yenisi əlavə olunanda buraya səbəbi ilə yazılmalıdır.
    const opens = appSrc.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/window\.open\(([^,)]*)/g)].map((m) => `${rel(f)}: ${m[1]}`))
    expect(opens.sort()).toEqual(['apps/app/src/components/PdfView.tsx: url', "apps/app/src/lib/lessonTab.ts: ''"])
  })

  it('bənd 11: e-poçt şablonlarında yalnız kod dəyişəni var (istifadəçi mətni yoxdur)', () => {
    const dir = join(ROOT, 'supabase/templates')
    for (const f of readdirSync(dir)) {
      const vars = [...readFileSync(join(dir, f), 'utf8').matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1])
      expect(vars.filter((v) => v !== '.Token'), f).toEqual([])
    }
  })

  it('bənd 11: fayl adı və xəta cavabı istifadəçi mətnini əks etdirmir', async () => {
    const { fileHeaders, SECURITY_HEADERS } = await import('./http.ts')
    const h = fileHeaders({}, 'application/pdf', 'a"; filename="x.html\r\nSet-Cookie: a=b')
    expect(h['content-disposition']).toBe('inline; filename="a___filename__x.html__Set-Cookie__a_b"')
    expect(SECURITY_HEADERS['x-content-type-options']).toBe('nosniff')
    const { c } = harness()
    const e = await dispatch('profile/search', c, { q: 5 }).catch((x: unknown) => x)
    expect(e).toMatchObject({ code: 'bad_q' })
    const long = await dispatch('<img src=x onerror=alert(1)>', c, {}).catch((x: unknown) => x)
    expect((long as ApiError).code).toBe('not_found')
  })

  it('bənd 14: dinamik SQL yalnız sabit mətndir (istifadəçi dəyəri `using` ilə)', () => {
    const dyn: string[] = []
    for (const [f, text] of sql) {
      const body = text.replace(/--.*$/gm, '')
      for (const m of body.matchAll(/\bexecute\s+(?!on\b|function\b|procedure\b)([^;]{0,200})/gi)) dyn.push(`${f}: ${m[1]!.replace(/\s+/g, ' ').slice(0, 90)}`)
    }
    // `format('… %s', f)`: f migrasiyanın içindəki sabit funksiya siyahısıdır (20261104000012).
    // Sabit sətirlər: auth.mfa_factors oxuması (parametr `using` ilə), PG17 MAINTAIN icazəsi, köməkçilərin sxem köçürməsi
    // (adlar migrasiyanın içindəki sabit siyahıdandır).
    expect(dyn.every((d) => /'select exists \(select 1 from auth\.mfa_factors where user_id = \$1|'revoke maintain|'alter default privileges|format\('(revoke|grant) execute on function %s (from public, anon, authenticated|to service_role)', f\)|'alter function public\.' \|\| f|'(revoke|grant) execute on function private\.' \|\| f/.test(d)), dyn.join('\n')).toBe(true)
  })

  it('bənd 14: klient və server PostgREST süzgəcini sətir birləşdirməsi ilə qurmur', () => {
    const risky = /\.or\(|\.filter\(\s*`|\.textSearch\(|\.rpc\(/
    const hits = appSrc.filter((f) => /supabase/.test(readFileSync(f, 'utf8')) && risky.test(readFileSync(f, 'utf8').replace(/\.filter\(\s*\(/g, '')))
    expect(hits.map(rel)).toEqual([])
    // Server: dəyişənli REST yolu yalnız iki yerdədir (RPC adı, konspekt yolu); dəyərlər encodeURIComponent ilə.
    const rest = fnSrc.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/`\/rest\/v1\/[^`]*`/g)].map((m) => m[0]))
    expect(rest).toHaveLength(2)
    for (const r of rest) for (const m of r.matchAll(/\$\{([^}]+)\}/g)) expect(m[1], r).toMatch(/^encodeURIComponent\(/)
  })

  it('bənd 14: axtarış sorğusu yalnız dəqiq formatdadır (joker simvol bazaya getmir)', async () => {
    const { c, calls } = harness()
    for (const q of ['', ' ', 'a'.repeat(33)]) await expect(dispatch('profile/search', c, { q })).rejects.toMatchObject({ code: 'bad_q' })
    for (const query of ['', 'x'.repeat(121)]) await expect(dispatch('admin/users/find', c, { query })).rejects.toMatchObject({ code: 'bad_query' })
    expect(calls).toEqual([])
    // Format və joker simvolların qaçırılması bazadadır: profile_search (yalnız #nömrə / @ad), admin_find_users (\, %, _).
    const find = sql.map(([, t]) => t).join('\n')
    expect(find).toMatch(/replace\(replace\(replace\(q, '\\', '\\\\'\), '%', '\\%'\), '_', '\\_'\)/)
  })
})
