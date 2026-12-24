/**
 * End-to-end: real GoTrue (telefon + e-poçt OTP), PostgREST/RLS, Edge Function `api`, LiveKit dev server.
 * İşə salma: tests/integration/run.sh
 */
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { signHS256 } from '../../supabase/functions/_shared/jwt.ts'
import { totp } from '../util/totp.mjs'

const URL_ = process.env.SUPABASE_URL!
const ANON = process.env.SUPABASE_ANON_KEY!
const DB = process.env.SUPABASE_DB_URL!
const MAILPIT = process.env.MAILPIT!
const LK = process.env.LIVEKIT_HTTP!
const run = Date.now().toString(36)

function sql(q: string): string {
  return execFileSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-At', '-c', q], { encoding: 'utf8' }).trim().split('\n')[0]!.trim()
}

async function http(path: string, init: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const r = await fetch(`${URL_}${path}`, {
    method: init.method ?? 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json', ...(init.token ? { authorization: `Bearer ${init.token}` } : {}), ...init.headers },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await r.text()
  return { status: r.status, json: text ? JSON.parse(text) : null }
}

const api = (token: string, route: string, body: unknown = {}) => http(`/functions/v1/api/${route}`, { token, body })

async function phoneLogin(phone: string, name: string) {
  const o = await http('/auth/v1/otp', { body: { phone, data: { display_name: name } } })
  expect(o.status).toBe(200)
  const v = await http('/auth/v1/verify', { body: { type: 'sms', phone, token: '123456' } })
  expect(v.status, JSON.stringify(v.json)).toBe(200)
  return { token: v.json.access_token as string, id: v.json.user.id as string }
}

async function emailLogin(email: string) {
  const o = await http('/auth/v1/otp', { body: { email, create_user: true } })
  expect(o.status, JSON.stringify(o.json)).toBe(200)
  let code = ''
  for (let i = 0; i < 40 && !code; i++) {
    const s = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json() as { messages: { ID: string }[] }
    if (s.messages?.length) {
      const m = await (await fetch(`${MAILPIT}/api/v1/message/${s.messages[0]!.ID}`)).json() as { Text: string }
      code = /\b(\d{6})\b/.exec(m.Text)?.[1] ?? ''
    }
    if (!code) await new Promise((r) => setTimeout(r, 250))
  }
  expect(code, 'Mailpit-də OTP kodu').toMatch(/^\d{6}$/)
  const v = await http('/auth/v1/verify', { body: { type: 'email', email, token: code } })
  expect(v.status, JSON.stringify(v.json)).toBe(200)
  return { token: v.json.access_token as string, id: v.json.user.id as string }
}

/** TOTP faktoru qoşur və təsdiqləyir (real GoTrue); aal2 tokeni qaytarır. Admin marşrutları bunu tələb edir. */
async function mfaUp(token: string): Promise<{ token: string; factor: string; secret: string }> {
  const f = await http('/auth/v1/factors', { token, body: { factor_type: 'totp', friendly_name: `itest-${randomUUID().slice(0, 8)}` } })
  expect(f.status, JSON.stringify(f.json)).toBe(200)
  const secret = f.json.totp.secret as string
  const c = await http(`/auth/v1/factors/${f.json.id}/challenge`, { token, body: {} })
  const v = await http(`/auth/v1/factors/${f.json.id}/verify`, { token, body: { challenge_id: c.json.id, code: totp(secret) } })
  expect(v.status, JSON.stringify(v.json)).toBe(200)
  return { token: v.json.access_token as string, factor: f.json.id as string, secret }
}

const DOCS = ['terms', 'privacy', 'age18']
const dev = () => `dev-${randomUUID().replace(/-/g, '')}`

/** API konfiqurasiyanı 1 saniyə keşləyir (lokalda APP_CONFIG_TTL_MS=1000): dəyişiklikdən sonra gözlə. */
const settle = () => new Promise((r) => setTimeout(r, 1300))
/** Pulsuz mərhələ və məcburi MFA bayraqları: testlər onları açıq şəkildə qoyur, defolta güvənmir. */
const setFlags = (f: { free?: boolean; staffMfa?: boolean }) => sql(`update public.app_config set
  free_access = ${f.free === undefined ? 'free_access' : f.free}, staff_mfa_required = ${f.staffMfa === undefined ? 'staff_mfa_required' : f.staffMfa}`)
let savedFlags = ''

beforeAll(async () => {
  // Baza vəziyyəti: kodla abunə və MFA-sız müəllim axınları yoxlanır, ona görə hər iki bayraq söndürülür.
  // Yeni defoltlar (pulsuz mərhələ açıq, MFA məcburi) aşağıda ayrıca testlərdə yoxlanır; sonda əvvəlki dəyərlər qaytarılır.
  savedFlags = sql(`select free_access::text || ',' || staff_mfa_required::text from public.app_config`)
  setFlags({ free: false, staffMfa: false })
  await settle()
  // İdempotentlik: əvvəlki işdən qalan test istifadəçiləri silinir (kaskad).
  sql(`delete from auth.users where phone like '9945000000%' or email like 'itest-%@karyeram.test'`)
  sql(`insert into public.subjects (id, name) values ('itest', 'İnformatika (test)') on conflict do nothing;
       insert into public.topics (id, subject_id, name, free) values
         ('aaaaaaaa-0000-4000-8000-000000000001', 'itest', 'Excel (pulsuz)', true),
         ('aaaaaaaa-0000-4000-8000-000000000002', 'itest', 'Şəbəkələr', false) on conflict do nothing;
       insert into public.questions (id, topic_id, stem, options, answer_index, option_explanations, explanation, status)
       select md5('itest' || i)::uuid,
              case when i <= 15 then 'aaaaaaaa-0000-4000-8000-000000000001'::uuid else 'aaaaaaaa-0000-4000-8000-000000000002'::uuid end,
              'İnteqrasiya sualı ' || i, '["A","B","C","D"]', i % 4, '["a","b","c","d"]', 'İzah ' || i, 'published'
       from generate_series(1, 30) i on conflict do nothing;`)
})

afterAll(() => {
  const [free, staffMfa] = savedFlags.split(',')
  if (free && staffMfa) sql(`update public.app_config set free_access = ${free}, staff_mfa_required = ${staffMfa}`)
})

describe('telefon OTP və qorunan test axını', () => {
  let t = ''
  const device = dev()
  it('telefonla qeydiyyat, profil avtomatik, razılıqsız test bloklanır', async () => {
    const u = await phoneLogin('+994500000001', 'Aysel Test')
    t = u.token
    expect(sql(`select display_name from public.profiles where id = '${u.id}'`)).toBe('Aysel Test')
    expect((await api(t, 'device/claim', { device })).status).toBe(200)
    const s = await api(t, 'session/start', { device, subject: 'itest', mode: 'topic', size: 10 })
    expect(s.status).toBe(403)
    expect(s.json.error).toBe('consent_required')
    const c = await api(t, 'account/consent', { docs: DOCS })
    expect(c.json.onboarded).toBe(true)
  })

  it('10 suallıq test: cavab açarı gəlmir, server yoxlayır, nəticə, icmal, gündəlik', async () => {
    const s = await api(t, 'session/start', { device, subject: 'itest', mode: 'topic', size: 10 })
    expect(s.status, JSON.stringify(s.json)).toBe(200)
    const session = s.json.session_id
    let correct = 0
    for (let i = 0; i < 10; i++) {
      const q = await api(t, 'question/next', { device, session })
      expect(q.status).toBe(200)
      expect(q.json).not.toHaveProperty('answer_index')
      expect(q.json).not.toHaveProperty('correct_display')
      expect(q.json.options).toHaveLength(4)
      const chosen = i % 3 === 0 ? null : i % 4
      const a = await api(t, 'answer', { device, session, question: q.json.question_id, chosen, ms: 9000, chars: 50 })
      expect(a.status, JSON.stringify(a.json)).toBe(200)
      expect(a.json.option_explanations).toHaveLength(4)
      if (a.json.correct) correct++
    }
    const f = await api(t, 'session/finish', { session })
    expect(f.json.total).toBe(10)
    expect(f.json.correct).toBe(correct)
    expect(f.json.blank).toBeGreaterThanOrEqual(4)
    const r = await api(t, 'session/review', { session })
    expect(r.json.items).toHaveLength(10)
    const diary = await http('/rest/v1/diary_entries?select=title,kind', { method: 'GET', token: t })
    expect(diary.json.length).toBeGreaterThanOrEqual(1)
  })

  it('RLS: sual cədvəli boşdur, RPC birbaşa çağırılmır, abunəsiz ödənişli mövzu yoxdur', async () => {
    const q = await http('/rest/v1/questions?select=id,answer_index', { method: 'GET', token: t })
    expect(q.json).toEqual([])
    const rpc = await http('/rest/v1/rpc/next_question', { token: t, body: { p_student: randomUUID(), p_device: device, p_session: randomUUID() } })
    expect([401, 403, 404]).toContain(rpc.status)
    const s = await api(t, 'session/start', { device, subject: 'itest', mode: 'topic', topicIds: ['aaaaaaaa-0000-4000-8000-000000000002'], size: 10 })
    expect(s.status).toBe(404)
  })

  it('pulsuz mərhələ (app_config.free_access): abunəsiz tələbə ödənişli mövzunu açır, söndürüləndə yenə bağlanır', async () => {
    const paid = { device, subject: 'itest', mode: 'topic', topicIds: ['aaaaaaaa-0000-4000-8000-000000000002'], size: 10 }
    try {
      setFlags({ free: true })
      const open = await api(t, 'session/start', paid)
      expect(open.status, JSON.stringify(open.json)).toBe(200)
      expect(open.json.total).toBe(10)
      const p = await api(t, 'progress')
      expect(p.status, JSON.stringify(p.json)).toBe(200)
      expect(p.json.topics.find((x: { topic_id: string }) => x.topic_id === 'aaaaaaaa-0000-4000-8000-000000000002')).toMatchObject({ open: true, total: 15 })
      // Yarımçıq test bağlanır ki, növbəti cəhd aktiv testə ilişməsin.
      expect((await api(t, 'session/finish', { session: open.json.session_id })).status).toBe(200)
    } finally {
      setFlags({ free: false })
    }
    const p = await api(t, 'progress')
    expect(p.json.topics.find((x: { topic_id: string }) => x.topic_id === 'aaaaaaaa-0000-4000-8000-000000000002')).toMatchObject({ open: false })
    expect((await api(t, 'session/start', paid)).status).toBe(404)
  })

  it('çoxfənli qarışıq test: subject göndərilmir, fənləri server tapır; bağlı və ya naməlum mövzu bütün sorğunu dayandırır', async () => {
    const [excel, net, other] = ['aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000003']
    sql(`insert into public.subjects (id, name) values ('itest2', 'Az dili (test)') on conflict do nothing;
         insert into public.topics (id, subject_id, name, free) values ('${other}', 'itest2', 'Fonetika (pulsuz)', true) on conflict do nothing;
         insert into public.questions (id, topic_id, stem, options, answer_index, option_explanations, explanation, status)
         select md5('itest2-' || i)::uuid, '${other}', 'İkinci fənn sualı ' || i, '["A","B","C","D"]', i % 4, '["a","b","c","d"]', 'İzah ' || i, 'published'
         from generate_series(1, 15) i on conflict do nothing;`)
    const start = (b: Record<string, unknown>) => api(t, 'session/start', { device, mode: 'mixed', size: 10, ...b })
    const s = await start({ topicIds: [excel, other] })
    expect(s.status, JSON.stringify(s.json)).toBe(200)
    expect(s.json.total).toBe(10)
    expect([...s.json.subjects].sort()).toEqual(['itest', 'itest2'])
    const row = await http(`/rest/v1/test_sessions?select=subject_id,subject_ids&id=eq.${s.json.session_id}`, { method: 'GET', token: t })
    expect(row.json[0]).toEqual({ subject_id: s.json.subjects[0], subject_ids: s.json.subjects })
    const f = await api(t, 'session/finish', { session: s.json.session_id })
    expect(f.status, JSON.stringify(f.json)).toBe(200)
    expect(f.json.by_topic[excel!].subject).toBe('itest')
    expect(f.json.by_topic[other!].subject).toBe('itest2')

    expect((await start({ topicIds: [excel, net] })).json.error).toBe('forbidden')
    expect((await start({ topicIds: [excel, randomUUID()] })).json.error).toBe('not_found')
    expect((await start({ topicIds: [excel], mode: 'topic' })).json.error).toBe('bad_request')
    expect((await start({ topicIds: [] })).json.error).toBe('bad_topicIds')
  })

  it('yanlış giriş və tokensiz sorğu', async () => {
    expect((await api(t, 'answer', { device, session: 'x' })).status).toBe(400)
    expect((await http('/functions/v1/api/device/claim', { body: { device } })).status).toBe(401)
  })
})

describe('e-poçt OTP, kodla abunə, canlı dərs, ixrac və silmə', () => {
  let student = { token: '', id: '' }
  let teacher = { token: '', id: '' }
  const email = `itest-${run}@karyeram.test`

  it('e-poçtla qeydiyyat (kod Mailpit-dən), müəllimin kodu ilə abunə', async () => {
    student = await emailLogin(email)
    await api(student.token, 'account/consent', { docs: DOCS, displayName: 'Elvin Test' })
    teacher = await phoneLogin('+994500000002', 'Müəllim Test')
    await api(teacher.token, 'account/consent', { docs: DOCS })
    sql(`update public.profiles set role = 'teacher' where id = '${teacher.id}'`)
    const code = sql(`select code from public.create_codes('${teacher.id}', 'itest', 1, 30)`)
    const r = await api(student.token, 'code/redeem', { code })
    expect(r.status, JSON.stringify(r.json)).toBe(200)
    expect(r.json.subject_id).toBe('itest')
    expect((await api(student.token, 'code/redeem', { code: 'ABCD-EFGH-JKLM' })).json.error).toBe('invalid_code')
  })

  it('canlı dərs: müəllim planlaşdırır, tələbə qoşulur, LiveKit tokeni real serverdə keçərlidir', async () => {
    const venue = sql(`insert into public.venues (kind, name, subject_id, owner_id, capacity) values ('classroom', 'Test sinfi', 'itest', '${teacher.id}', 30) returning id`)
    const start = new Date(Date.now() - 60_000).toISOString()
    const end = new Date(Date.now() + 3_600_000).toISOString()
    expect((await api(student.token, 'live/create', { venue, title: 'X', startsAt: start, endsAt: end, access: 'enrolled' })).json.error).toBe('forbidden')
    const c = await api(teacher.token, 'live/create', { venue, title: 'Excel canlı', startsAt: start, endsAt: end, access: 'enrolled' })
    expect(c.status, JSON.stringify(c.json)).toBe(200)
    const session = c.json.session_id
    const host = await api(teacher.token, 'live/join', { session })
    expect(host.json.role).toBe('host')
    const j = await api(student.token, 'live/join', { session })
    expect(j.status, JSON.stringify(j.json)).toBe(200)
    expect(j.json).toMatchObject({ role: 'audience', seat: 1, canPublish: false })
    const v = await fetch(`${LK}/rtc/validate?access_token=${encodeURIComponent(j.json.token)}`)
    expect(v.status, await v.clone().text()).toBe(200)
    const forged = await signHS256({ iss: 'devkey', sub: student.id, video: { room: 'x', roomJoin: true } }, 'yanlış-sirr')
    expect((await fetch(`${LK}/rtc/validate?access_token=${forged}`)).status).not.toBe(200)

    expect((await api(student.token, 'live/hand/raise', { session })).json.position).toBe(1)
    expect((await api(student.token, 'live/hands', { session })).status).toBe(403)
    expect((await api(teacher.token, 'live/hands', { session })).json.hands).toHaveLength(1)
    const g = await api(teacher.token, 'live/role', { session, target: student.id, role: 'speaker' })
    expect(g.status, JSON.stringify(g.json)).toBe(200)
    const st = await api(teacher.token, 'live/settings', { session, onlyHostAudio: true })
    expect(st.json.silenced).toBe(1)
    // Çat birinci versiyada serverdə bağlıdır (app_config.live_chat_enabled).
    expect((await api(student.token, 'live/chat', { session, body: 'Müəllim, sualım var' })).status).not.toBe(200)
    sql('update public.app_config set live_chat_enabled = true')
    expect((await api(student.token, 'live/chat', { session, body: 'Müəllim, sualım var' })).status).toBe(200)
    sql('update public.app_config set live_chat_enabled = false')
    const chat = await http(`/rest/v1/live_chat?session_id=eq.${session}&select=body`, { method: 'GET', token: student.token })
    expect(chat.json).toEqual([{ body: 'Müəllim, sualım var' }])
    expect((await api(teacher.token, 'live/state', { session, state: 'live' })).json.state).toBe('live')
    const ended = await api(teacher.token, 'live/state', { session, state: 'ended' })
    expect(ended.json.state, JSON.stringify(ended.json)).toBe('ended')
    expect((await api(student.token, 'live/join', { session })).json.error).toBe('session_closed')
  })

  it('LiveKit server API bizim admin tokenimizi qəbul edir', async () => {
    const now = Math.floor(Date.now() / 1000)
    const tok = await signHS256({ iss: 'devkey', nbf: now - 5, exp: now + 60, video: { roomList: true } }, 'secret')
    const r = await fetch(`${LK}/twirp/livekit.RoomService/ListRooms`, { method: 'POST', headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' }, body: '{}' })
    expect(r.status).toBe(200)
  })

  it('ixrac və hesab silmə: sonra token işləmir', async () => {
    const e = await api(student.token, 'account/export')
    expect(e.json.profile.display_name).toBe('Elvin Test')
    expect(JSON.stringify(e.json)).not.toContain('answer_index')
    expect((await api(student.token, 'account/delete', { confirm: 'sil' })).json.error).toBe('confirm_required')
    const d = await api(student.token, 'account/delete', { confirm: 'SİL' })
    expect(d.json.deleted).toBe(true)
    expect(sql(`select count(*) from public.profiles where id = '${student.id}'`)).toBe('0')
    expect((await api(student.token, 'device/claim', { device: dev() })).status).toBe(401)
  })
})

describe('admin: dayandırma real GoTrue qadağası ilə', () => {
  it('admin tələbəni tapır, dayandırır (API dərhal bağlanır, token yenilənmir), sonra bərpa edir', async () => {
    const admin0 = await emailLogin(`itest-admin-${run}@karyeram.test`)
    sql(`update public.profiles set role = 'admin' where id = '${admin0.id}'`)
    const admin = { ...admin0, token: (await mfaUp(admin0.token)).token }
    const o = await http('/auth/v1/otp', { body: { phone: '+994500000003', data: { display_name: 'Dayandırılan Test' } } })
    expect(o.status).toBe(200)
    const v = await http('/auth/v1/verify', { body: { type: 'sms', phone: '+994500000003', token: '123456' } })
    const student = { token: v.json.access_token as string, id: v.json.user.id as string, refresh: v.json.refresh_token as string }
    const no = sql(`select student_no from public.profiles where id = '${student.id}'`)

    // Tələbə: MFA qapısı (aal1) DB yoxlamasından əvvəl bloklayır; hər iki halda 403.
    expect((await api(student.token, 'admin/users/find', { query: no })).status).toBe(403)
    const f = await api(admin.token, 'admin/users/find', { query: no })
    expect(f.status, JSON.stringify(f.json)).toBe(200)
    expect(f.json.users.map((u: { id: string }) => u.id)).toContain(student.id)
    expect(JSON.stringify(f.json)).not.toContain('500000003')

    const s = await api(admin.token, 'admin/users/suspend', { user: student.id, hours: 2, reason: 'İnteqrasiya testi' })
    expect(s.json, JSON.stringify(s.json)).toMatchObject({ ok: true, authBan: true })
    expect(sql(`select banned_until > now() from auth.users where id = '${student.id}'`)).toBe('t')
    // GoTrue qadağan olunmuş istifadəçinin köhnə access tokenini də dərhal rədd edir: API bağlıdır (müddətin bitməsini gözləmir).
    expect((await api(student.token, 'device/claim', { device: dev() })).status).toBe(401)
    // Test nömrəsinin sabit kodu (auth.sms.test_otp); yeni OTP istəmirik, çünki 60 saniyəlik təkrar göndərmə limiti var.
    const signIn = await http('/auth/v1/verify', { body: { type: 'sms', phone: '+994500000003', token: '123456' } })
    expect(signIn.json.error_code, 'qadağan olunmuş hesab yenidən daxil ola bilmir').toBe('user_banned')
    const rf = await http('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: student.refresh } })
    expect(rf.status, 'qadağan olunmuş hesab tokeni yeniləyə bilmir').toBeGreaterThanOrEqual(400)

    const audit = await api(admin.token, 'admin/audit', { user: student.id })
    expect(audit.json.events[0]).toMatchObject({ kind: 'admin_suspended' })

    const u = await api(admin.token, 'admin/users/unsuspend', { user: student.id })
    expect(u.json).toMatchObject({ ok: true, authBan: true })
    expect(sql(`select coalesce(banned_until < now(), true) from auth.users where id = '${student.id}'`)).toBe('t')
    expect((await api(student.token, 'device/claim', { device: dev() })).status).toBe(200)
  })
})

describe('texniki iş rejimi və minimum versiya (server tərəfində)', () => {
  it('admin texniki işi açır → tələbə 503, admin və ixrac işləyir; minimum versiya → köhnə klient 426', async () => {
    const admin0 = await emailLogin(`itest-cfg-${run}@karyeram.test`)
    sql(`update public.profiles set role = 'admin' where id = '${admin0.id}'`)
    const admin = { ...admin0, token: (await mfaUp(admin0.token)).token }
    const student = await emailLogin(`itest-cfgs-${run}@karyeram.test`)
    const wait = () => new Promise((r) => setTimeout(r, 1300)) // APP_CONFIG_TTL_MS=1000 (lokal)
    try {
      expect((await api(student.token, 'admin/config', { maintenance: true })).status).toBe(403)
      const on = await api(admin.token, 'admin/config', { maintenance: true, message: 'Saat 03:00-a qədər' })
      expect(on.json, JSON.stringify(on.json)).toMatchObject({ maintenance: true })
      await wait()
      const blocked = await api(student.token, 'device/claim', { device: dev() })
      expect(blocked.status).toBe(503)
      expect(blocked.json).toMatchObject({ error: 'maintenance', message: 'Saat 03:00-a qədər' })
      expect((await api(student.token, 'account/export')).status).toBe(200)
      expect((await api(admin.token, 'admin/audit', { kind: 'admin_config' })).json.events.length).toBeGreaterThan(0)
      // Anon (girişdən əvvəl) da görür: klient "texniki iş" ekranını göstərir.
      const pub = await http('/rest/v1/app_config?select=maintenance', { method: 'GET' })
      expect(pub.json).toEqual([{ maintenance: true }])

      await api(admin.token, 'admin/config', { maintenance: false, minVersion: '9.0.0', message: '' })
      await wait()
      const old = await api(student.token, 'device/claim', { device: dev() })
      expect(old.status).toBe(426)
      expect(old.json.error).toBe('upgrade_required')
      const r = await fetch(`${URL_}/functions/v1/api/device/claim`, {
        method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json', authorization: `Bearer ${student.token}`, 'x-app-version': '9.0.0' },
        body: JSON.stringify({ device: dev() }),
      })
      expect(r.status).toBe(200)
    } finally {
      sql(`update public.app_config set maintenance = false, min_version = '0.0.0', message = null`)
      await wait()
    }
  })
})

describe('müəllim/admin iki mərhələli qoruma (real GoTrue TOTP)', () => {
  it('admin aal1 ilə bloklanır; TOTP-dan sonra aal2 işləyir; MFA qoşmuş müəllim sual bankını aal1 ilə görmür', async () => {
    const t0 = await emailLogin(`itest-mfa-${run}@karyeram.test`)
    sql(`update public.profiles set role = 'admin' where id = '${t0.id}'`)
    const consent = await api(t0.token, 'account/consent', { docs: DOCS, displayName: 'MFA Admin' })
    expect(consent.status, JSON.stringify(consent.json)).toBe(200)
    const denied = await api(t0.token, 'admin/audit', {})
    expect(denied.status).toBe(403)
    expect(denied.json.error).toBe('mfa_required')
    // Müəllim marşrutu: MFA qoşulmayıb və məcburi deyil → aal1 kifayətdir.
    expect((await api(t0.token, 'staff/codes/list', {})).status).toBe(200)
    const before = await http('/rest/v1/questions?select=id&limit=1', { method: 'GET', token: t0.token })
    expect(before.json.length).toBe(1)

    // Defolt (istehsal) vəziyyəti: MFA hamı üçün məcburidir → MFA qoşmamış işçi aal1 ilə nə marşruta, nə sual bankına çatır.
    try {
      setFlags({ staffMfa: true })
      await settle()
      const gated = await api(t0.token, 'staff/codes/list', {})
      expect(gated.status).toBe(403)
      expect(gated.json.error).toBe('mfa_required')
      expect((await api(t0.token, 'live/create', {})).json.error).toBe('mfa_required')
      const closed = await http('/rest/v1/questions?select=id&limit=1', { method: 'GET', token: t0.token })
      expect(closed.json).toEqual([])
      // Tələbə axınına toxunmur: adi marşrut aal1 ilə işləyir.
      expect((await api(t0.token, 'progress')).status).toBe(200)
    } finally {
      setFlags({ staffMfa: false })
      await settle()
    }

    const up = await mfaUp(t0.token)
    expect((await api(up.token, 'admin/audit', {})).status).toBe(200)
    // Köhnə aal1 token: MFA artıq qoşulub → müəllim marşrutları və sual bankı bağlı.
    expect((await api(t0.token, 'staff/codes/list', {})).json.error).toBe('mfa_required')
    const after = await http('/rest/v1/questions?select=id&limit=1', { method: 'GET', token: t0.token })
    expect(after.json).toEqual([])
    const withAal2 = await http('/rest/v1/questions?select=id&limit=1', { method: 'GET', token: up.token })
    expect(withAal2.json.length).toBe(1)
    // Məcburi rejimdə aal2 kifayətdir.
    try {
      setFlags({ staffMfa: true })
      await settle()
      expect((await api(up.token, 'staff/codes/list', {})).status).toBe(200)
    } finally {
      setFlags({ staffMfa: false })
      await settle()
    }
    // Yanlış kod qəbul olunmur.
    const c = await http(`/auth/v1/factors/${up.factor}/challenge`, { token: up.token, body: {} })
    const bad = await http(`/auth/v1/factors/${up.factor}/verify`, { token: up.token, body: { challenge_id: c.json.id, code: totp(up.secret) === '000000' ? '111111' : '000000' } })
    expect(bad.status).toBeGreaterThanOrEqual(400)
  })
})

describe('səsli dərs bileti: lesson/ticket → public/lesson/redeem', () => {
  // Saytın Worker-i kimi: anon açar, versiya, IP başlığı və cihaz yoxdur.
  const redeem = (ticket: unknown) => http('/functions/v1/api/public/lesson/redeem', { token: ANON, body: { ticket } })

  it('bilet bir dəfə işləyir; bazada yalnız heş var; siyahı RLS ilə oxunur', async () => {
    const s = await emailLogin(`itest-lesson-${run}@karyeram.test`)
    expect((await api(s.token, 'lesson/ticket', { lesson: 'hw' })).json.error).toBe('consent_required')
    await api(s.token, 'account/consent', { docs: DOCS, displayName: 'Səsli Dərs' })
    expect((await api(s.token, 'lesson/ticket', { lesson: 'yoxdur' })).json.error).toBe('lesson_not_found')
    const t = await api(s.token, 'lesson/ticket', { lesson: 'hw' })
    expect(t.status, JSON.stringify(t.json)).toBe(200)
    expect(t.json).toMatchObject({ lesson: 'hw', expires_in: 120 })
    expect(t.json.url.endsWith(`/app#t=${t.json.ticket}&l=hw`)).toBe(true)
    expect(sql(`select count(*) from public.lesson_tickets where hash = encode(extensions.digest('${t.json.ticket}', 'sha256'), 'hex')`)).toBe('1')

    const r = await redeem(t.json.ticket)
    expect(r.status, JSON.stringify(r.json)).toBe(200)
    expect(r.json).toEqual({ lesson: 'hw', student_no: Number(sql(`select student_no from public.profiles where id = '${s.id}'`)), name: 'Səsli Dərs' })
    const again = await redeem(t.json.ticket)
    expect([again.status, again.json.error]).toEqual([404, 'ticket_invalid'])

    const list = await http('/rest/v1/voiced_lessons?select=id', { method: 'GET', token: s.token })
    expect(list.json).toHaveLength(15)
    expect((await http('/rest/v1/lesson_tickets?select=hash', { method: 'GET', token: s.token })).status).toBe(403)
  })
})

describe('Dalğa 2: diaqnostika hovuzu, qonaq → qeydiyyat → sinxronizasiya, tur', () => {
  const q1 = sql(`select md5('itest1')::uuid`)
  const q16 = sql(`select md5('itest16')::uuid`)
  const q2 = sql(`select md5('itest2')::uuid`)
  // Lokal stekdə müştəri IP-si 172.x/127.x olur (qlobal deyil → 503 ip_unavailable). Funksiya defolt olaraq yalnız
  // cf-connecting-ip-yə güvənir (CLIENT_IP_HEADER və TRUSTED_PROXY_HOPS lokal .env.local-da yoxdur), ona görə test
  // həmin başlığı qlobal sənəd-xarici ünvanla göndərir. Hər işə salmada fərqli ünvan: köhnə sayğaclarla qarışmasın.
  const ip = `81.17.${Date.now() % 250}.${Math.floor(Date.now() / 256) % 250}`
  const pub = (route: string, body: unknown = {}, from = ip) => http(`/functions/v1/api/${route}`, { token: ANON, body, headers: { 'cf-connecting-ip': from } })
  let teacher = { token: '', id: '' }

  it('müəllim hovuzu marşrutla idarə edir; tələbə bacarmır', async () => {
    teacher = await emailLogin(`itest-diag-t-${run}@karyeram.test`)
    await api(teacher.token, 'account/consent', { docs: DOCS })
    const asStudent = await api(teacher.token, 'staff/question/diagnostic', { question: q1, on: true })
    expect(asStudent.json.error).toBe('forbidden')
    sql(`update public.profiles set role = 'teacher' where id = '${teacher.id}'`)
    for (const q of [q1, q16]) {
      const r = await api(teacher.token, 'staff/question/diagnostic', { question: q, on: true })
      expect(r.status, JSON.stringify(r.json)).toBe(200)
      expect(r.json.diagnostic).toBe(true)
    }
    expect(sql(`select count(*) from public.audit_events where student_id = '${teacher.id}' and kind = 'question_diagnostic'`)).not.toBe('0')
  })

  it('girişsiz: anon açarla sual və cavab; açar və izah yalnız cavabdan sonra', async () => {
    sql('delete from public.public_rate_hits')
    const r = await pub('public/diagnostic')
    expect(r.status, JSON.stringify(r.json)).toBe(200)
    const item = r.json.items.find((x: { subject: string }) => x.subject === 'itest')
    expect([q1, q16]).toContain(item.question)
    expect(item.subject_name).toBe('İnformatika (test)')
    expect(JSON.stringify(r.json)).not.toMatch(/answer|correct|İzah/)
    const a = await pub('public/diagnostic/answer', { question: q1, chosen: 1 })
    expect(a.json).toEqual({ correct: true, correct_index: 1, explanation: 'İzah 1' })
    const miss = await pub('public/diagnostic/answer', { question: q2, chosen: 0 })
    expect(miss.status).toBe(404)
    expect(miss.json.error).toBe('not_found')
    // Girişli marşrut anon açarla açılmır (anon JWT istifadəçi deyil).
    expect((await pub('progress')).status).toBe(401)
  })

  it('IP limiti: dəqiqədə 10-dan sonra 429; bazada yalnız heş', async () => {
    sql('delete from public.public_rate_hits')
    try {
      for (let i = 0; i < 10; i++) expect((await pub('public/diagnostic')).status).toBe(200)
      const r = await pub('public/diagnostic')
      expect(r.status).toBe(429)
      expect(r.json.error).toBe('rate_limited')
      // Başqa mənbə eyni anda keçir; zədəli və ya xüsusi ünvan IP sayılmır.
      expect((await pub('public/diagnostic', {}, '94.20.1.2')).status).toBe(200)
      expect((await pub('public/diagnostic', {}, '10.0.0.1')).json.error).toBe('ip_unavailable')
      expect(sql(`select count(*) from public.public_rate_hits where key !~ '^[0-9a-f]{64}$'`)).toBe('0')
    } finally {
      sql('delete from public.public_rate_hits')
    }
  })

  it('qeydiyyat → razılıq → onboarding/complete (idempotent) → tur', async () => {
    const s = await emailLogin(`itest-guest-${run}@karyeram.test`)
    const hooks = { goal: 'dq', dailyMinutes: 20, level: 'some' }
    const diagnostic = [{ question: q1, chosen: 1, ms: 3000 }]
    const early = await api(s.token, 'onboarding/complete', { hooks, diagnostic })
    expect(early.status).toBe(403)
    expect(early.json.error).toBe('consent_required')
    await api(s.token, 'account/consent', { docs: DOCS })
    const bad = await api(s.token, 'onboarding/complete', { hooks, diagnostic: [{ question: q2, chosen: 0, ms: 1 }] })
    expect(bad.status).toBe(400)
    expect(bad.json.error).toBe('bad_diagnostic')

    const ok = await api(s.token, 'onboarding/complete', { hooks, diagnostic })
    expect(ok.status, JSON.stringify(ok.json)).toBe(200)
    expect(ok.json.diagnostic).toEqual({ total: 1, correct: 1, bySubject: [{ subject: 'itest', correct: true }] })
    const again = await api(s.token, 'onboarding/complete', { hooks: null, diagnostic: null })
    expect(again.json).toEqual(ok.json)

    const p = await http(`/rest/v1/profiles?select=onboarding_done_at,study_prefs,diagnostic_result,tour_done_at&id=eq.${s.id}`, { method: 'GET', token: s.token })
    expect(p.json[0]).toMatchObject({ study_prefs: hooks, diagnostic_result: ok.json.diagnostic, tour_done_at: null })
    expect(p.json[0].onboarding_done_at).toBeTruthy()
    expect(sql(`select count(*) from public.test_sessions where student_id = '${s.id}'`)).toBe('0')
    expect(sql(`select count(*) from public.srs_cards where student_id = '${s.id}'`)).toBe('0')

    const done = await api(s.token, 'account/tour', { done: true })
    expect(done.json.tour_done_at).toBeTruthy()
    expect((await api(s.token, 'account/tour', { done: false })).json).toEqual({ tour_done_at: null })
  })
})

describe('Dalğa 3, S5: şikayət, moderasiya, hesab silmə (avatar faylı və sosial izlər)', () => {
  // Sintetik JPEG (packages/core/src/jpeg.test.ts ilə eyni struktur): 256×256, EXIF ilə; server EXIF-i atır.
  const seg = (m: number, body: number[]) => [0xff, m, ((body.length + 2) >> 8) & 255, (body.length + 2) & 255, ...body]
  const jpegB64 = () => Buffer.from([0xff, 0xd8, ...seg(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, 1, 2, 3]), ...seg(0xdb, [0, ...Array(64).fill(1)]),
    ...seg(0xc0, [8, 1, 0, 1, 0, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0]), ...seg(0xc4, [0, 1, ...Array(15).fill(0), 0]),
    ...seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]), 0x12, 0x34, 0xff, 0xd9]).toString('base64')

  it('iki dost → şərh → şikayət → admin gizlədir → silmə avatar faylını və sosial sətirləri təmizləyir', async () => {
    const a = await emailLogin(`itest-s5a-${run}@karyeram.test`)
    const b = await emailLogin(`itest-s5b-${run}@karyeram.test`)
    for (const u of [a, b]) expect((await api(u.token, 'account/consent', { docs: DOCS })).status).toBe(200)
    const noA = Number(sql(`select student_no from public.profiles where id = '${a.id}'`))
    const noB = Number(sql(`select student_no from public.profiles where id = '${b.id}'`))
    expect((await api(a.token, 'friend/request', { no: noB })).json.relation).toBe('outgoing')
    expect((await api(b.token, 'friend/respond', { no: noA, accept: true })).json.relation).toBe('friend')
    const ev = Number(sql(`insert into public.feed_events (user_id, kind, scope, level, payload) values ('${a.id}', 'solved', '', 50, '{"total":50}') returning id`))
    const cm = await api(b.token, 'feed/comment', { event: ev, body: '[DEMO] inteqrasiya şərhi', clientId: randomUUID() })
    expect(cm.status, JSON.stringify(cm.json)).toBe(200)
    expect((await api(a.token, 'feed/like', { event: ev, liked: true })).json.error).toBe('self_target')

    // Şikayət: cavab həmişə {ok}; özünə self_target; görünməyən not_found.
    expect((await api(a.token, 'report', { kind: 'comment', target: cm.json.id, reason: 'harassment', note: '[DEMO]' })).json).toEqual({ ok: true })
    expect((await api(a.token, 'report', { kind: 'profile', target: noA, reason: 'spam' })).json.error).toBe('self_target')
    expect((await api(a.token, 'report', { kind: 'comment', target: 999999999, reason: 'spam' })).status).toBe(404)
    const list = await api(a.token, 'feed/comments', { event: ev })
    expect(list.json.items.map((x: { id: number }) => x.id), 'şikayətçi şərhi görmür').not.toContain(cm.json.id)

    // Admin (aal2) siyahı və gizlətmə; aal1 və tələbə bağlıdır.
    const admin0 = await emailLogin(`itest-s5adm-${run}@karyeram.test`)
    sql(`update public.profiles set role = 'admin' where id = '${admin0.id}'`)
    expect((await api(admin0.token, 'admin/moderation/list', {})).json.error).toBe('mfa_required')
    expect((await api(b.token, 'admin/moderation/list', {})).status).toBe(403)
    const adm = (await mfaUp(admin0.token)).token
    const reps = await api(adm, 'admin/moderation/list', {})
    const rep = reps.json.reports.find((x: { comment_id: number }) => x.comment_id === cm.json.id)
    expect(rep, JSON.stringify(reps.json)).toMatchObject({ kind: 'comment', reason: 'harassment', status: 'open', reporter_no: noA })
    expect((await api(adm, 'admin/moderation/act', { report: rep.id, action: 'hide' })).json).toEqual({ resolved: 1 })
    expect(sql(`select hidden_at is not null from public.feed_comments where id = ${cm.json.id}`)).toBe('t')

    // A avatar yükləyir, sonra hesabını silir.
    const av = await api(a.token, 'settings/avatar', { image: jpegB64() })
    expect(av.status, JSON.stringify(av.json)).toBe(200)
    const path = sql(`select avatar_path from public.profiles where id = '${a.id}'`)
    expect(sql(`select count(*) from storage.objects where bucket_id = 'avatars' and name = '${path}'`)).toBe('1')
    await api(a.token, 'settings/profile', { username: `s5del${run}`.slice(0, 20) })
    const d = await api(a.token, 'account/delete', { confirm: 'SİL' })
    expect(d.json, JSON.stringify(d.json)).toEqual({ deleted: true })
    expect(sql(`select count(*) from storage.objects where bucket_id = 'avatars' and name = '${path}'`), 'avatar faylı Storage-dan silindi').toBe('0')
    expect((await fetch(av.json.avatar_url)).status, 'ictimai ünvan artıq açılmır').toBeGreaterThanOrEqual(400)
    for (const t of ['feed_events', 'feed_likes', 'feed_comments', 'user_stats']) {
      expect(sql(`select count(*) from public.${t} where user_id = '${a.id}'`), t).toBe('0')
    }
    expect(sql(`select count(*) from public.friendships where '${a.id}' in (user_a, user_b)`)).toBe('0')
    expect(sql(`select count(*) from public.notifications where '${a.id}' in (user_id, actor_id)`)).toBe('0')
    expect(sql(`select count(*) from public.content_reports where reporter_id is null and comment_id = ${cm.json.id}`), 'şikayət anonim qalır').toBe('1')
    const eb = await api(b.token, 'account/export')
    expect(JSON.stringify(eb.json)).not.toContain(a.id)
    expect((await api(b.token, 'profile/get', {})).json.friends_count).toBe(0)
    // Ad 30 gün başqasına verilmir; köhnə token işləmir.
    expect((await api(b.token, 'settings/profile', { username: `s5del${run}`.slice(0, 20) })).json.error).toBe('username_reserved')
    expect((await api(a.token, 'settings/get')).status).toBe(401)
  })
})
