/**
 * Yaddaşda işləyən saxta backend (mock E2E). Brauzerin Supabase-ə (Auth, REST, Realtime, Storage) və Edge API-yə
 * (`/functions/v1/api/*`) getdiyi BÜTÜN sorğular Playwright marşrutları ilə buraya yönəlir; real şəbəkə yoxdur.
 *
 * Vəziyyət saxlanır (istifadəçi, profil, razılıq, cihaz, test sessiyası, sual sırası, cavablar, nəticə, gündəlik), ona görə
 * tətbiq real serverdəki kimi davranır: cavab açarı klientə yalnız cavabdan sonra gedir, sınaqda isə heç getmir (ADR-0003).
 *
 * Kontrakt: klientin göndərdiyi hər şeyə qarşı ən azı real server qədər sərtdir (mənbə göstərilib):
 *  - Edge API: yalnız POST (api/index.ts → 405 `method`), JSON (`bad_json`), gövdə obyekt (`bad_request`), texniki iş və
 *    minimum versiya auth-dan əvvəl (config.ts `configGate`), marşrut validasiyası (router.ts + validate.ts kodları ilə),
 *    xəta statusu `errors.ts` `statusFor` ilə, cavab `{ error, requestId }`. Razılıq və cihaz yoxlaması real yerdədir:
 *    `_guard` (session/start, question/next, answer), `complete_onboarding`, `profile_view`; `progress`, `device/claim`
 *    razılıq yoxlamır (my_progress, claim_device SQL-də yoxdur).
 *  - PostgREST: `select` sütunları cədvəlin sxeminə qarşı yoxlanır və cavab yalnız seçilmiş sütunlarla qayıdır (42703),
 *    süzgəclər (eq/neq/gt/gte/lt/lte/in/is) tətbiq olunur, naməlum operator/sütun xətadır, `.single()` (vnd.pgrst.object)
 *    0 və ya >1 sətirdə real PostgREST kimi 406 PGRST116 verir. postgrest-js 2.x `maybeSingle()` GET-də bu başlığı
 *    göndərmir (massivi klientdə yoxlayır), ona görə `maybeSingle` üçün xüsusi hal yoxdur.
 *  - GoTrue: OTP (sms/email), parol (`PUT /user`: 10+ simvol, 72 bayt, hərf+rəqəm, `same_password`, 24 saatdan köhnə sessiyada
 *    `reauthentication_needed`; dəyişəndə digər sessiyalar bağlanır), refresh token rotasiyası, `logout` (scope: global/local/others) access VƏ refresh
 *    tokenlərini ləğv edir. REST JWT-ni real PostgREST kimi yalnız imza/müddətə görə qəbul edir (sessiyanı bilmir).
 *  - CORS: Edge API real `http.ts` kimi sabit başlıq siyahısı və yalnız icazəli origin (statik serverin ünvanı) üçün ACAO;
 *    REST/Auth Supabase şlüzünün (Kong `cors` plugin-i, `headers` verilmədikdə sorğu başlıqlarını əks etdirir) davranışı.
 *
 * Bu, real serveri, RLS-i, SQL funksiyalarını YOXLAMIR: yalnız klientin gözlədiyi cavab formalarını təqlid edir.
 * Formalar `apps/app/src/lib/api.ts`, `queries.ts`, `social.ts`, `settings.ts` tiplərindən götürülüb.
 */
import { createHash, randomUUID } from 'node:crypto'
import { DEMO_OLD_USER, DEMO_PASSWORDS, DEMO_PASSWORD_USER, QUESTIONS, SUBJECTS, TOPICS } from './demo-data.mjs'

export const FAKE_SUPABASE_URL = 'https://demo-e2e.supabase.invalid'
/** Saxta anon açar (sir deyil; yalnız build zamanı EXPO_PUBLIC_SUPABASE_ANON_KEY kimi verilir). */
export const FAKE_ANON_KEY = 'demo-e2e-anon-key-not-a-secret'
/** Saxta OTP kodu (real SMS/e-poçt göndərilmir). */
export const FAKE_OTP = '123456'

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const nowS = () => Math.floor(Date.now() / 1000)
const iso = (ms = Date.now()) => new Date(ms).toISOString()
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fakeJwt(user, sid) {
  const iat = nowS()
  const payload = {
    aud: 'authenticated', exp: iat + 3600, iat, iss: `${FAKE_SUPABASE_URL}/auth/v1`, sub: user.id, phone: user.phone,
    email: user.email ?? '', role: 'authenticated', aal: 'aal1', amr: [{ method: 'otp', timestamp: iat }], session_id: sid,
    app_metadata: user.app_metadata, user_metadata: user.user_metadata, is_anonymous: false,
    // Eyni saniyədə iki token eyni olmasın (rotasiya yoxlamaları üçün).
    jti: randomUUID(),
  }
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.${Buffer.from('demo-signature').toString('base64url')}`
}

/** JWT-nin gövdəsi (imza yoxlanmır: saxta). Zədəli token: null. */
function jwtClaims(tok) {
  try {
    const p = JSON.parse(Buffer.from(tok.split('.')[1] ?? '', 'base64url').toString('utf8'))
    return p && typeof p === 'object' ? p : null
  } catch { return null }
}

// ---- Edge API xətaları və validasiya (supabase/functions/_shared/errors.ts, validate.ts ilə eyni) ----
class ApiErr extends Error {
  constructor(code, status = statusFor(code)) { super(code); this.code = code; this.status = status }
}
function statusFor(code) {
  if (['suspended', 'device_not_active', 'forbidden', 'banned', 'consent_required'].includes(code)) return 403
  if (['daily_limit', 'rate_limited', 'too_many_attempts', 'username_cooldown', 'pending_limit', 'request_cooldown'].includes(code)) return 429
  if (['not_found', 'no_profile', 'no_questions', 'no_mistakes', 'no_venue'].includes(code)) return 404
  if (['session_closed', 'out_of_order', 'full', 'too_early', 'code_used', 'bad_transition', 'time_up', 'diagnostic_pool_full', 'not_published',
    'username_taken', 'unblock_first', 'friend_limit', 'last_admin'].includes(code)) return 409
  return 400
}
const v = {
  obj(x) { if (!x || typeof x !== 'object' || Array.isArray(x)) throw new ApiErr('bad_request'); return x },
  uuid(b, k) { const x = b[k]; if (typeof x !== 'string' || !UUID_RE.test(x)) throw new ApiErr(`bad_${k}`); return x.toLowerCase() },
  str(b, k, min, max, opt = false) {
    const x = b[k]
    if (x === undefined || x === null) { if (opt) return undefined; throw new ApiErr(`bad_${k}`) }
    if (typeof x !== 'string') throw new ApiErr(`bad_${k}`)
    const t = x.trim()
    if (t.length < min || t.length > max) throw new ApiErr(`bad_${k}`)
    return t
  },
  oneOf(b, k, values, opt = false) {
    const x = b[k]
    if ((x === undefined || x === null) && opt) return undefined
    if (typeof x !== 'string' || !values.includes(x)) throw new ApiErr(`bad_${k}`)
    return x
  },
  int(b, k, min, max, opt = false) {
    const x = b[k]
    if ((x === undefined || x === null) && opt) return undefined
    if (typeof x !== 'number' || !Number.isInteger(x) || x < min || x > max) throw new ApiErr(`bad_${k}`)
    return x
  },
  bool(b, k, opt = false) {
    const x = b[k]
    if ((x === undefined || x === null) && opt) return undefined
    if (typeof x !== 'boolean') throw new ApiErr(`bad_${k}`)
    return x
  },
  uuids(b, k, max, opt = false) {
    const x = b[k]
    if ((x === undefined || x === null) && opt) return undefined
    if (!Array.isArray(x) || x.length > max || !x.every((y) => typeof y === 'string' && UUID_RE.test(y))) throw new ApiErr(`bad_${k}`)
    return x
  },
  device(b) { const x = b.device; if (typeof x !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(x)) throw new ApiErr('bad_device'); return x },
}

/** onboarding.ts `parseHooks` / `parseDiagnostic` ilə eyni qayda. */
function parseHooks(x) {
  if (x === null || x === undefined) return null
  const ok = x && typeof x === 'object' && !Array.isArray(x)
    && ['dq', 'magistr', 'both'].includes(x.goal) && [10, 20, 40].includes(x.dailyMinutes) && ['new', 'some', 'strong'].includes(x.level)
  if (!ok) throw new ApiErr('bad_hooks')
  return { goal: x.goal, dailyMinutes: x.dailyMinutes, level: x.level }
}
function parseDiagnostic(x) {
  if (x === null || x === undefined) return null
  if (!Array.isArray(x) || x.length > 10) throw new ApiErr('bad_diagnostic')
  const seen = new Set()
  return x.map((a) => {
    if (!a || typeof a !== 'object' || Array.isArray(a) || typeof a.question !== 'string' || !UUID_RE.test(a.question)) throw new ApiErr('bad_diagnostic')
    if (a.chosen !== null && !(Number.isInteger(a.chosen) && a.chosen >= 0 && a.chosen <= 5)) throw new ApiErr('bad_diagnostic')
    if (!Number.isInteger(a.ms) || a.ms < 0 || a.ms > 9_999_999) throw new ApiErr('bad_diagnostic')
    const q = a.question.toLowerCase()
    if (seen.has(q)) throw new ApiErr('bad_diagnostic')
    seen.add(q)
    return { question: q, chosen: a.chosen, ms: a.ms }
  })
}

/** "1.10.2" müqayisəsi (config.ts `compareVersions`). */
function cmpVer(a, b) {
  const p = (s) => (/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(s ?? '') ? s.split('.').map(Number) : [0, 0, 0])
  const x = p(a), y = p(b)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  return 0
}

const MODES = ['topic', 'mixed', 'mistakes', 'exam']
const REPORT_REASONS = ['wrong_answer', 'typo', 'unclear', 'outdated', 'other']
/** handlers.ts SIZES. */
const SIZES = new Set([10, 20, 30, 50, 100])
/** Hüquqi sənədlər (legal_documents): məcburi və könüllü. Versiya `fake.legalVersion` ilə dəyişir (yeni şərtlər). */
const REQUIRED_DOCS = ['terms', 'privacy', 'age18']
const KNOWN_DOCS = [...REQUIRED_DOCS, 'marketing', 'recording']
/** Diaqnostika hovuzu: hər fəndən ilk sual (`public/diagnostic`). */
const DIAG_POOL = SUBJECTS.map((s) => QUESTIONS.find((x) => x.subject_id === s.id))

/** Səsli dərslər (voiced_lessons): siyahı; dərsin özü saytdadır və burada açılmır. */
const VOICED = [{ id: 'hw', subject_id: 'informatika', title: '[DEMO] Səsli dərs', sub: '[DEMO] Qısa təsvir', mark: 'HW', color: '#2a4a86', sort: 1, free: true }]

// ---- PostgREST sxemi: klientin oxuduğu cədvəllərin sütunları (yalnız bunlar seçilə və süzülə bilər) ----
const SCHEMA = {
  subjects: ['id', 'name', 'sort'],
  topics: ['id', 'subject_id', 'name', 'sort', 'free'],
  enrollments: ['student_id', 'subject_id', 'access_until'],
  app_config: ['id', 'free_access', 'min_version', 'maintenance', 'message', 'support_email', 'staff_mfa_required', 'ads_enabled'],
  profiles: ['id', 'display_name', 'student_no', 'role', 'onboarded_at', 'suspended_until', 'show_on_board', 'onboarding_done_at', 'tour_done_at',
    'study_prefs', 'diagnostic_result', 'username', 'avatar_path', 'is_private', 'show_in_feed'],
  live_sessions: ['id', 'title', 'description', 'starts_at', 'ends_at', 'state', 'access', 'subject_id', 'host_id', 'venue_id'],
  venues: ['id', 'name', 'kind', 'subject_id', 'capacity', 'door_label', 'owner_id', 'sort'],
  library_items: ['id', 'subject_id', 'topic_id', 'title', 'kind', 'free', 'created_at'],
  diary_entries: ['id', 'student_id', 'kind', 'title', 'payload', 'created_at'],
  voiced_lessons: ['id', 'subject_id', 'title', 'sub', 'mark', 'color', 'sort', 'free'],
  test_sessions: ['id', 'student_id', 'subject_id', 'subject_ids', 'mode', 'cursor', 'total', 'started_at', 'time_limit_s', 'state'],
  consents: ['user_id', 'doc', 'version', 'accepted_at', 'revoked_at'],
}
/** Daxili resurslar (embed): cədvəl → icazəli əlaqələr. */
const EMBEDS = { live_sessions: { venues: SCHEMA.venues } }

/** `select` parametrini yuxarı səviyyədə vergüllə bölür (mötərizə daxili toxunulmur). */
function splitTop(s) {
  const out = []
  let depth = 0, cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** `select`-i yoxlayır; { fields: [{ key, col }], embeds: [...] } və ya xəta mətni. */
function parseSelect(table, sel) {
  const cols = SCHEMA[table]
  const out = { star: false, fields: [], embeds: [] }
  for (const raw of splitTop(sel || '*')) {
    const m = /^(?:([a-z_][a-z0-9_]*):)?([a-z_][a-z0-9_]*)(?:![a-z0-9_]+)?\((.*)\)$/i.exec(raw)
    if (m) {
      const rel = EMBEDS[table]?.[m[2]]
      if (!rel) return { error: `Could not find a relationship between '${table}' and '${m[2]}' in the schema cache` }
      for (const c of splitTop(m[3])) if (c !== '*' && !rel.includes(c.replace(/::.*$/, ''))) return { error: `column ${m[2]}.${c} does not exist` }
      out.embeds.push(m[1] ?? m[2])
      continue
    }
    if (raw === '*') { out.star = true; continue }
    const f = /^(?:([a-z_][a-z0-9_]*):)?([a-z_][a-z0-9_]*)(?:::[a-z0-9_]+)?$/i.exec(raw)
    if (!f) return { error: `failed to parse select parameter (${raw})` }
    if (!cols.includes(f[2])) return { error: `column ${table}.${f[2]} does not exist` }
    out.fields.push({ key: f[1] ?? f[2], col: f[2] })
  }
  return out
}

/** supabase/config.toml: auth.refresh_token_reuse_interval. */
const REFRESH_REUSE_MS = 10_000

export class FakeBackend {
  constructor() {
    this.users = new Map() // phone/email -> user (user.password: yalnız saxta parol hesabı)
    this.tokens = new Map() // access_token -> { userId, sid }
    this.refresh = new Map() // refresh_token -> { userId, sid } (yalnız aktiv tokenlər)
    /** Rotasiya ilə əvəz olunmuş tokenlər: köhnə token -> { userId, sid, next: yerinə verilən token, at }. */
    this.rotated = new Map()
    /** Silinmiş istifadəçilərin hələ vaxtı bitməmiş access tokenləri (GoTrue: imza düzgün, istifadəçi yoxdur). */
    this.goneTokens = new Map() // access_token -> userId
    this.profiles = new Map() // userId -> profile
    this.consents = [] // { user, doc, version, revoked_at }
    this.devices = new Map() // userId -> aktiv cihaz ID-si (claim_device)
    this.sessions = new Map() // sessionId -> test session
    this.diary = []
    this.reports = []
    this.contentReports = []
    /** `onboarding/complete`-ə gələn (validasiyadan keçmiş) gövdələr: { user, hooks, diagnostic }. */
    this.onboardingCalls = []
    /** `account/delete` uğurlu çağırışları: silinmiş istifadəçi ID-ləri. */
    this.deleted = []
    /** Uğurlu token yeniləmələri (grant_type=refresh_token). */
    this.refreshGrants = 0
    this.nextStudentNo = 1001
    /** Cari hüquqi versiya (artırılsa köhnə razılıq etibarsız olur, real `_consented` kimi). */
    this.legalVersion = '2026-12-25'
    /** app_config sətri (tək sətir). Testlər texniki iş və minimum versiyanı buradan dəyişir. */
    this.config = { id: 1, free_access: true, min_version: '0.0.0', maintenance: false, message: null, support_email: null, staff_mfa_required: true, ads_enabled: false }
    /** Mock-un tanımadığı sorğular (test sonda bunları xəta sayır: saxta backend tətbiqlə uyğunlaşdırılmalıdır). */
    this.unhandled = []
    /** Klientin kontraktı pozan sorğuları (validasiya xətası 4xx): test gözləmirsə xəta sayılır. */
    this.rejected = []
    /** Bilərəkdən sındırılmış marşrutlar: ad -> { status } və ya { abort: true }; `times`: yalnız ilk N sorğu. */
    this.broken = new Map()
    /** Edge API çağırışlarının jurnalı (ardıcıllıq yoxlamaları üçün). */
    this.calls = []
    /** 24 saatdan köhnə sayılan sessiyalar (sid) və təsdiq kodu göndərilmiş istifadəçilər (`GET /reauthenticate`). */
    this.staleSessions = new Set()
    this.reauthSent = new Set()
    /** `account/password-check`-ə gələn gövdələr OLDUĞU KİMİ (test: yalnız 5 hex simvol gedir). */
    this.passwordChecks = []
    /** `client/metrics` gövdələri (adsız sayğaclar) və `stats/motivation` cavabı; `delayMs`: zəif internet təqlidi. */
    this.metrics = []
    this.motivation = { solved: 0, name: null }
    this.delayMs = 0
    if (DEMO_PASSWORD_USER) this.seedPasswordUser(DEMO_PASSWORD_USER)
    this.seedPasswordUser(DEMO_OLD_USER)
  }

  // ---- Xəta yolu üçün idarə ----
  /** `name`: Edge marşrutu (`question/next`) və ya REST cədvəli (`rest:subjects`). `abort`: şəbəkə qırılması. */
  breakRoute(name, how = { status: 500 }) { this.broken.set(name, how) }
  heal(name) { this.broken.delete(name) }

  /** Server tərəfində access tokenləri etibarsız edir (refresh qalır): klient 401 → yeniləmə → təkrar etməlidir. */
  expireAccessTokens(userId) {
    for (const [tok, s] of this.tokens) if (s.userId === userId) this.tokens.delete(tok)
  }
  /** İstifadəçinin bütün sessiyaları 24 saatdan köhnə sayılır: parol üçün təsdiq kodu lazımdır. */
  ageSessions(userId) {
    for (const s of this.tokens.values()) if (s.userId === userId) this.staleSessions.add(s.sid)
  }
  /** Bütün sessiyalar ləğv (access + refresh): klient yeniləyə bilmir → çıxış. */
  revokeAllSessions(userId) {
    this.expireAccessTokens(userId)
    for (const [tok, s] of this.refresh) if (s.userId === userId) this.refresh.delete(tok)
  }

  // ---- Testin "gizli" sorğuları (yalnız Node tərəfində; brauzerə getmir) ----
  /** Aktiv sessiyanın indi göstərilən sualının düzgün variantının ekrandakı indeksi. */
  currentCorrectDisplay() {
    const s = [...this.sessions.values()].filter((x) => x.state === 'active').sort((a, b) => b.startedMs - a.startedMs)[0]
    if (!s || s.cursor >= s.items.length) throw new Error('fake: aktiv sual yoxdur')
    const it = s.items[s.cursor]
    return it.order.indexOf(it.q.answer)
  }
  sessionList() { return [...this.sessions.values()] }
  userByKey(key) { return this.users.get(key) ?? null }
  consented(userId) {
    return REQUIRED_DOCS.every((d) => this.consents.some((c) => c.user === userId && c.doc === d && c.version === this.legalVersion && !c.revoked_at))
  }

  // ---- Auth (GoTrue) ----
  /** Edge API (lookupUser → GoTrue /user): { user } | { gone: true } | null. */
  authUser(headers) {
    const h = headers.authorization ?? ''
    const tok = h.startsWith('Bearer ') ? h.slice(7) : ''
    if (this.goneTokens.has(tok)) return { gone: true }
    const s = this.tokens.get(tok)
    const user = s ? [...this.users.values()].find((u) => u.id === s.userId) ?? null : null
    return user ? { user, sid: s.sid, token: tok } : null
  }
  userFromAuth(headers) { return this.authUser(headers)?.user ?? null }

  issueSession(user, sid = randomUUID(), refresh = randomUUID()) {
    const access = fakeJwt(user, sid)
    this.tokens.set(access, { userId: user.id, sid })
    this.refresh.set(refresh, { userId: user.id, sid })
    const { password, ...pub } = user
    return { access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: nowS() + 3600, refresh_token: refresh, user: pub }
  }

  ensureUser(phone, email) {
    const key = phone ?? email
    let u = this.users.get(key)
    if (!u) {
      u = {
        id: randomUUID(), aud: 'authenticated', role: 'authenticated', phone: phone ?? '', email: email ?? '',
        phone_confirmed_at: phone ? iso() : undefined, email_confirmed_at: email ? iso() : undefined,
        app_metadata: { provider: phone ? 'phone' : 'email', providers: [phone ? 'phone' : 'email'] }, user_metadata: {},
        identities: [], factors: [], created_at: iso(), updated_at: iso(), is_anonymous: false,
      }
      this.users.set(key, u)
      // DB trigger-inin analoqu: yeni istifadəçiyə razılıqsız profil.
      this.profiles.set(u.id, {
        id: u.id, display_name: '', student_no: this.nextStudentNo++, role: 'student', onboarded_at: null, suspended_until: null,
        show_on_board: false, onboarding_done_at: null, tour_done_at: null, study_prefs: null, diagnostic_result: null,
        username: null, avatar_path: null, is_private: false, show_in_feed: true,
      })
    }
    return u
  }

  /** Demo hesab (e-poçt): razılıq verilib, tur bitib. `password: null` = parolsuz, `since` = hesabın açılma vaxtı. */
  seedPasswordUser({ email, password, name, since }) {
    const u = this.ensureUser(null, email)
    if (password) u.password = password
    if (since) u.created_at = since
    const p = this.profiles.get(u.id)
    p.display_name = name
    p.onboarded_at = iso(); p.onboarding_done_at = iso(); p.tour_done_at = iso()
    for (const d of REQUIRED_DOCS) this.consents.push({ user: u.id, doc: d, version: this.legalVersion, revoked_at: null })
  }

  auth(method, path, query, body, headers) {
    if (path === '/otp' && method === 'POST') {
      if (!body.phone && !body.email) return [422, { code: 422, error_code: 'validation_failed', msg: 'phone or email required' }]
      if (body.phone && !/^\+?994\d{9}$/.test(String(body.phone))) return [422, { code: 422, error_code: 'validation_failed', msg: 'Invalid phone number format (E.164 required)' }]
      return [200, {}]
    }
    if (path === '/verify' && method === 'POST') {
      // GoTrue: telefon üçün type=sms, e-poçt üçün type=email (başqası 400).
      const typeOk = body.phone ? body.type === 'sms' : body.email ? body.type === 'email' : false
      if (!typeOk) return [400, { code: 400, error_code: 'validation_failed', msg: 'Verify requires a verification type' }]
      if (body.token !== FAKE_OTP) return [403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }]
      const phone = body.phone ? String(body.phone).replace(/^\+/, '') : null
      const user = this.ensureUser(phone, body.email ? String(body.email).toLowerCase() : null)
      return [200, this.issueSession(user)]
    }
    if (path === '/token' && method === 'POST' && query.get('grant_type') === 'password') {
      const key = body.email ? String(body.email).toLowerCase() : body.phone ? String(body.phone).replace(/^\+/, '') : ''
      const u = this.users.get(key)
      if (!u || !u.password || u.password !== body.password) return [400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }]
      return [200, this.issueSession(u)]
    }
    if (path === '/token' && method === 'POST' && query.get('grant_type') === 'refresh_token') {
      const old = this.rotated.get(body.refresh_token)
      const s = this.refresh.get(body.refresh_token) ?? old
      const user = s ? [...this.users.values()].find((u) => u.id === s.userId) : null
      // Sessiyanın indi aktiv olan refresh tokeni (çıxış və ləğv onu silir: köhnə token də işləmir).
      const active = s ? [...this.refresh].find(([, x]) => x.sid === s.sid)?.[0] : null
      if (!s || !user || !active) return [400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }]
      if (old) {
        // GoTrue: klient cavabı saxlaya bilməyibsə (səhifə yeniləndi, şəbəkə qırıldı) köhnə token yenə keçir: aktiv tokenin
        // valideynidirsə və ya `refresh_token_reuse_interval` (supabase/config.toml, 10 s) bitməyibsə. Yeni refresh token
        // yaranmır, aktiv olan qaytarılır. Əks halda token oğurlanmış sayılır və sessiya ləğv olunur.
        if (old.next !== active && Date.now() - old.at > REFRESH_REUSE_MS) {
          for (const [tok, x] of this.refresh) if (x.sid === s.sid) this.refresh.delete(tok)
          return [400, { code: 400, error_code: 'refresh_token_already_used', msg: 'Invalid Refresh Token: Already Used' }]
        }
        this.refreshGrants++
        return [200, this.issueSession(user, s.sid, active)]
      }
      this.refresh.delete(body.refresh_token)
      this.refreshGrants++
      const issued = this.issueSession(user, s.sid)
      this.rotated.set(body.refresh_token, { userId: user.id, sid: s.sid, next: issued.refresh_token, at: Date.now() })
      return [200, issued]
    }
    if (path === '/user' && method === 'GET') {
      const u = this.userFromAuth(headers)
      if (!u) return [401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' }]
      const { password, ...pub } = u
      return [200, pub]
    }
    if (path === '/reauthenticate' && method === 'GET') {
      const u = this.userFromAuth(headers)
      if (!u) return [401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' }]
      this.reauthSent.add(u.id)
      return [200, {}]
    }
    if (path === '/user' && method === 'PUT') {
      const a = this.authUser(headers)
      if (!a || a.gone) return [401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' }]
      const { user: u, sid } = a
      // GoTrue `UserUpdate` sırası: güc → sessiyanın yaşı/kod → eyni parol → yazılma və digər sessiyaların bağlanması.
      const pw = body.password
      if (typeof pw !== 'string') { this.unhandled.push(`PUT /user: parolsuz gövdə (${Object.keys(body).join(',')})`); return [400, { code: 400, error_code: 'validation_failed', msg: 'demo' }] }
      if (Buffer.byteLength(pw) > 72) return [400, { code: 400, error_code: 'validation_failed', msg: 'Password cannot be longer than 72 characters' }]
      if ([...pw].length < 10 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return [422, { code: 422, error_code: 'weak_password', msg: 'Password is too weak', weak_password: { reasons: ['length'] } }]
      if (this.staleSessions.has(sid)) {
        if (!body.nonce) return [400, { code: 400, error_code: 'reauthentication_needed', msg: 'Password update requires reauthentication' }]
        if (!this.reauthSent.has(u.id) || body.nonce !== FAKE_OTP) return [422, { code: 422, error_code: 'reauthentication_not_valid', msg: 'Nonce has expired or is invalid' }]
      }
      if (u.password === pw) return [422, { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' }]
      u.password = pw
      u.updated_at = iso()
      this.reauthSent.delete(u.id)
      for (const [tok, s] of this.tokens) if (s.userId === u.id && s.sid !== sid) this.tokens.delete(tok)
      for (const [tok, s] of this.refresh) if (s.userId === u.id && s.sid !== sid) this.refresh.delete(tok)
      const { password, ...pub } = u
      return [200, pub]
    }
    if (path === '/logout' && method === 'POST') {
      const a = this.authUser(headers)
      // Silinmiş istifadəçinin sessiyası yoxdur: GoTrue 403 session_not_found (supabase-js bunu çıxış sayır).
      if (!a || a.gone) return [403, { code: 403, error_code: 'session_not_found', msg: 'Session from session_id claim in JWT does not exist' }]
      const scope = query.get('scope') ?? 'global'
      const hit = (s) => s.userId === a.user.id && (scope === 'global' || (scope === 'local' ? s.sid === a.sid : s.sid !== a.sid))
      for (const [tok, s] of this.tokens) if (hit(s)) this.tokens.delete(tok)
      for (const [tok, s] of this.refresh) if (hit(s)) this.refresh.delete(tok)
      return [204, null]
    }
    if (path === '/factors' && method === 'GET') return [200, []]
    return null
  }

  // ---- REST (PostgREST) ----
  table(name, uid) {
    switch (name) {
      case 'subjects': return SUBJECTS
      case 'topics': return TOPICS
      case 'enrollments': return []
      case 'app_config': return [this.config]
      case 'profiles': return [...this.profiles.values()]
      case 'live_sessions': return []
      case 'venues': return []
      case 'library_items': return []
      case 'voiced_lessons': return VOICED
      case 'consents': return uid ? this.consents.filter((c) => c.user === uid).map((c) => ({ user_id: c.user, doc: c.doc, version: c.version, accepted_at: iso(), revoked_at: c.revoked_at })) : []
      case 'diary_entries': return uid ? this.diary.filter((d) => d.student_id === uid) : []
      case 'test_sessions':
        return uid ? this.sessionList().filter((s) => s.userId === uid).map((s) => ({
          id: s.id, student_id: s.userId, subject_id: s.subject, subject_ids: s.subjects.length > 1 ? s.subjects : null, mode: s.mode, cursor: s.cursor, total: s.items.length,
          started_at: iso(s.startedMs), time_limit_s: s.limit, state: s.state,
        })) : []
      default: return null
    }
  }

  rest(method, name, query, headers) {
    if (name.startsWith('rpc/') || !SCHEMA[name]) return null
    if (method !== 'GET' && method !== 'HEAD') return null
    // PostgREST JWT-ni yalnız imza və müddətə görə yoxlayır (GoTrue sessiyasını bilmir): RLS `auth.uid()` = `sub`.
    const tok = (headers.authorization ?? '').replace(/^Bearer /, '')
    let uid = null
    if (tok && tok !== FAKE_ANON_KEY) {
      const c = jwtClaims(tok)
      if (!c || typeof c.exp !== 'number') return [401, { code: 'PGRST301', message: 'JWSError (CompactDecodeError Invalid number of parts)', details: null, hint: null }]
      if (c.exp < nowS()) return [401, { code: 'PGRST303', message: 'JWT expired', details: null, hint: null }]
      uid = c.sub
    }
    const cols = SCHEMA[name]
    const sel = parseSelect(name, query.get('select'))
    const bad = (message) => { this.unhandled.push(`REST ${name}: ${message}`); return [400, { code: '42703', message, details: null, hint: null }] }
    if (sel.error) return bad(sel.error)
    let rows = [...this.table(name, uid)]
    for (const [k, val] of query.entries()) {
      if (['select', 'order', 'limit', 'offset'].includes(k)) continue
      if (!cols.includes(k)) return bad(`column ${name}.${k} does not exist`)
      const m = /^(eq|neq|gte|lte|gt|lt|in|is)\.(.*)$/.exec(val)
      if (!m) { this.unhandled.push(`REST ${name}: naməlum süzgəc ${k}=${val}`); return [400, { code: 'PGRST100', message: `failed to parse filter (${val})`, details: null, hint: null }] }
      const [, op, raw] = m
      const s = (x) => String(x ?? '')
      // Rəqəm sütunu rəqəm kimi, qalanı (mətn, ISO vaxt) leksikoqrafik müqayisə olunur.
      const cmp = (x) => (typeof x === 'number' ? x - Number(raw) : s(x) < raw ? -1 : s(x) > raw ? 1 : 0)
      if (op === 'eq') rows = rows.filter((r) => s(r[k]) === raw)
      else if (op === 'neq') rows = rows.filter((r) => s(r[k]) !== raw)
      else if (op === 'in') { const set = new Set(raw.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, ''))); rows = rows.filter((r) => set.has(s(r[k]))) }
      else if (op === 'gt') rows = rows.filter((r) => r[k] != null && cmp(r[k]) > 0)
      else if (op === 'gte') rows = rows.filter((r) => r[k] != null && cmp(r[k]) >= 0)
      else if (op === 'lt') rows = rows.filter((r) => r[k] != null && cmp(r[k]) < 0)
      else if (op === 'lte') rows = rows.filter((r) => r[k] != null && cmp(r[k]) <= 0)
      else if (op === 'is') rows = rows.filter((r) => (raw === 'null' ? r[k] == null : String(r[k]) === raw))
    }
    const order = query.get('order')
    if (order) {
      const [col, dir] = order.split(',')[0].split('.')
      if (!cols.includes(col)) return bad(`column ${name}.${col} does not exist`)
      rows.sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === 'desc' ? -1 : 1))
    }
    const limit = query.get('limit')
    if (limit) rows = rows.slice(0, Number(limit))
    // Yalnız seçilmiş sütunlar qayıdır: klient seçmədiyi sahəyə arxalana bilməz.
    const project = (r) => {
      if (sel.star) return { ...r }
      const o = {}
      for (const f of sel.fields) o[f.key] = r[f.col] ?? null
      for (const e of sel.embeds) o[e] = null
      return o
    }
    rows = rows.map(project)
    if ((headers.accept ?? '').includes('vnd.pgrst.object')) {
      if (rows.length !== 1) return [406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows`, hint: null }]
      return [200, rows[0]]
    }
    return [200, rows]
  }

  // ---- Edge API ----
  progressFor(userId) {
    return TOPICS.map((tp) => {
      const qs = QUESTIONS.filter((q) => q.topic_id === tp.id)
      let seen = 0, correct = 0
      for (const q of qs) {
        const last = this.lastAnswer(userId, q.id)
        if (last) { seen++; if (last.correct) correct++ }
      }
      return { topic_id: tp.id, subject_id: tp.subject_id, open: true, total: qs.length, seen, correct, due: 0 }
    })
  }

  lastAnswer(userId, qid) {
    let last = null
    for (const s of this.sessions.values()) {
      if (s.userId !== userId) continue
      for (const it of s.items) if (it.q.id === qid && it.answered && (!last || it.at > last.at)) last = it
    }
    return last
  }

  stats(userId) {
    const mine = this.sessionList().filter((s) => s.userId === userId)
    const answered = mine.flatMap((s) => s.items.filter((i) => i.answered))
    const finished = mine.filter((s) => s.state === 'finished' && s.items.some((i) => i.answered && i.chosen !== null))
    const day = answered.length ? iso().slice(0, 10) : null
    return {
      answered_total: answered.length, correct_total: answered.filter((i) => i.correct).length, study_minutes: 0, konspekt_opened: 0,
      tests_finished: finished.length, active_days: day ? 1 : 0, streak_current: day ? 1 : 0, streak_longest: day ? 1 : 0,
      last_active_day: day, freeze_left: 0, freeze_today: false,
    }
  }

  card(user) {
    const p = this.profiles.get(user.id)
    return { no: p.student_no, name: p.display_name, username: p.username, avatar_url: null, premium: false, role: null, private: p.is_private }
  }

  settings(user) {
    const p = this.profiles.get(user.id)
    return {
      no: p.student_no, display_name: p.display_name, username: p.username, username_next_change_at: null, avatar_url: null,
      is_private: p.is_private, show_in_feed: p.show_in_feed, show_on_board: p.show_on_board,
      notify: { likes: true, comments: true, friend_requests: true, streak_reminder: false, reminder_hour: 20 }, premium: false, role: p.role,
    }
  }

  result(s) {
    const byTopic = {}
    let correct = 0, wrong = 0
    for (const it of s.items) {
      const tp = TOPICS.find((x) => x.id === it.q.topic_id)
      const b = (byTopic[tp.id] ??= { name: tp.name, subject: tp.subject_id, total: 0, correct: 0, wrong: 0, blank: 0 })
      b.total++
      if (it.answered && it.chosen !== null) { if (it.correct) { b.correct++; correct++ } else { b.wrong++; wrong++ } } else b.blank++
    }
    const total = s.items.length
    return { total, correct, wrong, blank: total - correct - wrong, percent: Math.round((1000 * correct) / total) / 10, by_topic: byTopic, mode: s.mode, milestones: [] }
  }

  /**
   * Edge API girişi (api/index.ts `handle` ardıcıllığı): metod → konfiqurasiya qapısı → girişsiz marşrut → auth → JSON →
   * marşrut. `rawBody`: sorğunun xam mətni (null: gövdə yoxdur). Cavab: [status, json].
   */
  api(route, method, rawBody, headers) {
    this.calls.push(route)
    const rid = 'demo-req'
    const fail = (e) => {
      if (e instanceof ApiErr) {
        // Validasiya xətası klientin kontrakt pozuntusudur: test bunu gözləmirsə (fake.rejected boş olmalıdır) düşür.
        if (e.status === 400) this.rejected.push(`${route}: ${e.code}`)
        return [e.status, { error: e.code, requestId: rid }]
      }
      throw e
    }
    if (method !== 'POST') return [405, { error: 'method' }]
    // Texniki iş və minimum versiya: auth-dan əvvəl (config.ts configGate). Məlumat hüquqları heç vaxt bloklanmır.
    if (!['account/export', 'account/delete'].includes(route)) {
      if (this.config.maintenance && !route.startsWith('admin/')) return [503, { error: 'maintenance', message: this.config.message, minVersion: this.config.min_version, requestId: rid }]
      if (cmpVer(headers['x-app-version'] ?? '0.0.0', this.config.min_version) < 0) return [426, { error: 'upgrade_required', message: this.config.message, minVersion: this.config.min_version, requestId: rid }]
    }
    let body
    try {
      body = rawBody ? JSON.parse(rawBody) : {}
    } catch { return [400, { error: 'bad_json', requestId: rid }] }
    try {
      if (route.startsWith('public/')) return this.publicRoute(route, v.obj(body))
      if (!headers.authorization?.startsWith('Bearer ')) return [401, { error: 'unauthorized' }]
      const a = this.authUser(headers)
      if (!a) return [401, { error: 'unauthorized' }]
      if (a.gone) return [401, { error: 'unauthorized', reason: 'user_not_found' }]
      const out = this.route(route, a.user, v.obj(body))
      return out === null ? null : [200, out]
    } catch (e) { return fail(e) }
  }

  publicRoute(route, b) {
    if (route === 'public/diagnostic') {
      return [200, { items: DIAG_POOL.map((q) => ({ question: q.id, subject: q.subject_id, subject_name: SUBJECTS.find((s) => s.id === q.subject_id).name, stem: q.stem, options: q.options })) }]
    }
    if (route === 'public/diagnostic/answer') {
      const question = v.uuid(b, 'question')
      const chosen = b.chosen === null ? null : v.int(b, 'chosen', 0, 5)
      const q = DIAG_POOL.find((x) => x.id === question)
      if (!q) throw new ApiErr('not_found')
      if (chosen !== null && chosen >= q.options.length) throw new ApiErr('bad_chosen')
      return [200, { correct: chosen === q.answer, correct_index: q.answer, explanation: q.explanation }]
    }
    return null
  }

  /** Real `_guard`: profil → dayandırılma → razılıq → aktiv cihaz. */
  guard(user, device) {
    const p = this.profiles.get(user.id)
    if (!p) throw new ApiErr('no_profile')
    if (!this.consented(user.id)) throw new ApiErr('consent_required')
    if (this.devices.get(user.id) !== device) throw new ApiErr('device_not_active')
  }
  needConsent(user) { if (!this.consented(user.id)) throw new ApiErr('consent_required') }

  /** Marşrut: router.ts-dəki validasiya + handler. Naməlum marşrut: null (testdə `unhandled`). */
  route(route, user, b) {
    const prof = this.profiles.get(user.id)
    switch (route) {
      case 'device/claim': {
        const device = v.device(b)
        const replaced = this.devices.has(user.id) && this.devices.get(user.id) !== device
        this.devices.set(user.id, device)
        return { replaced }
      }
      case 'account/consent': {
        const docs = b.docs
        if (!Array.isArray(docs) || docs.length === 0 || docs.length > 5 || !docs.every((d) => typeof d === 'string')) throw new ApiErr('bad_docs')
        const name = v.str(b, 'displayName', 2, 80, true)
        if (docs.some((d) => !KNOWN_DOCS.includes(d))) throw new ApiErr('unknown_doc')
        if (name) prof.display_name = name
        for (const d of docs) {
          const c = this.consents.find((x) => x.user === user.id && x.doc === d && x.version === this.legalVersion)
          if (c) c.revoked_at = null
          else this.consents.push({ user: user.id, doc: d, version: this.legalVersion, revoked_at: null })
        }
        if (this.consented(user.id)) prof.onboarded_at ??= iso()
        return { onboarded: this.consented(user.id) }
      }
      case 'onboarding/complete': {
        const hooks = parseHooks(b.hooks)
        const diagnostic = parseDiagnostic(b.diagnostic)
        this.needConsent(user)
        this.onboardingCalls.push({ user: user.id, hooks, diagnostic })
        if (prof.onboarding_done_at) return { onboarding_done_at: prof.onboarding_done_at, diagnostic: prof.diagnostic_result }
        let result = null
        if (diagnostic?.length) {
          const graded = diagnostic.map((a) => {
            const q = DIAG_POOL.find((x) => x.id === a.question)
            if (!q || (a.chosen !== null && a.chosen >= q.options.length)) throw new ApiErr('bad_diagnostic')
            return { subject: q.subject_id, correct: a.chosen === q.answer }
          })
          result = { total: graded.length, correct: graded.filter((g) => g.correct).length, bySubject: graded }
        }
        prof.onboarding_done_at = iso()
        prof.study_prefs = hooks
        prof.diagnostic_result = result
        return { onboarding_done_at: prof.onboarding_done_at, diagnostic: result }
      }
      case 'account/tour': prof.tour_done_at = v.bool(b, 'done') ? iso() : null; return { tour_done_at: prof.tour_done_at }
      case 'client/event': v.oneOf(b, 'kind', ['screenshot', 'screen_recording']); v.str(b, 'context', 0, 64, true); return { ok: true }
      case 'client/metrics': {
        v.oneOf(b, 'platform', ['web', 'android', 'ios']); v.str(b, 'version', 5, 11)
        if (!Array.isArray(b.items) || b.items.length === 0 || b.items.length > 60 || !b.items.every((i) => /^[A-Za-z0-9_()[\]/:.+-]{1,80}$/.test(i.name) && ['screen', 'start', 'api', 'error'].includes(i.kind) && Number.isInteger(i.n) && i.n > 0)) throw new ApiErr('bad_items')
        this.metrics.push(b)
        return { ok: true, recorded: b.items.length }
      }
      case 'stats/motivation': return this.motivation
      case 'progress': return { topics: this.progressFor(user.id) }
      case 'profile/get': {
        const no = v.int(b, 'no', 1, 9_999_999_999, true)
        this.needConsent(user)
        const other = no !== undefined && no !== prof.student_no ? [...this.profiles.values()].find((x) => x.student_no === no) : undefined
        if (no !== undefined && no !== prof.student_no && !other) throw new ApiErr('not_found')
        if (other) return { relation: 'none', card: this.card(other), full: true, stats: this.stats(other.id), milestones: [], friends_count: 0, friends_since: null }
        return { relation: 'self', card: this.card(user), full: true, stats: this.stats(user.id), milestones: [], friends_count: 0, friends_since: null }
      }
      // Profildən şikayət və moderasiya (content_report, admin_moderation_list/act: yalnız profil növü).
      case 'report': {
        this.needConsent(user)
        if (v.oneOf(b, 'kind', ['comment', 'event', 'profile']) !== 'profile') throw new ApiErr('not_found')
        const no = v.int(b, 'target', 1, 9_999_999_999)
        const reason = v.oneOf(b, 'reason', ['spam', 'harassment', 'hate', 'sexual', 'impersonation', 'other'])
        const target = [...this.profiles.values()].find((x) => x.student_no === no)
        if (!target) throw new ApiErr('not_found')
        if (target.id === user.id) throw new ApiErr('self_target')
        this.contentReports.push({ id: this.contentReports.length + 1, reporter: user.id, target: target.id, reason, note: v.str(b, 'note', 0, 300, true) || null, status: 'open', action: null, created_at: iso() })
        return { ok: true }
      }
      case 'admin/moderation/list': {
        if (prof.role !== 'admin') throw new ApiErr('forbidden')
        const closed = (v.oneOf(b, 'status', ['open', 'closed'], true) ?? 'open') === 'closed'
        return { reports: this.contentReports.filter((r) => (r.status !== 'open') === closed).reverse().map((r) => {
          const p = this.profiles.get(r.target)
          return {
            id: r.id, created_at: r.created_at, kind: 'profile', reason: r.reason, note: r.note, snapshot: p.display_name, status: r.status, action: r.action,
            target: { user_id: p.id, no: p.student_no, name: p.display_name, username: p.username, avatar_url: null }, comment_id: null, event_id: null,
            reporter_no: this.profiles.get(r.reporter)?.student_no ?? null, open_count: this.contentReports.filter((x) => x.target === r.target && x.status === 'open').length, hidden: null,
          }
        }) }
      }
      case 'admin/moderation/act': {
        if (prof.role !== 'admin') throw new ApiErr('forbidden')
        const action = v.oneOf(b, 'action', ['hide', 'unhide', 'dismiss', 'clear_avatar', 'reset_username', 'reset_name', 'handled'])
        const r = this.contentReports.find((x) => x.id === v.int(b, 'report', 1, Number.MAX_SAFE_INTEGER))
        if (!r) throw new ApiErr('not_found')
        if (action === 'hide' || action === 'unhide') throw new ApiErr('bad_action')
        const open = this.contentReports.filter((x) => x.target === r.target && x.status === 'open')
        for (const x of open) { x.status = action === 'dismiss' ? 'dismissed' : 'actioned'; x.action = action }
        return { resolved: open.length }
      }
      case 'social/summary': return { unread: 0, incoming: 0 }
      case 'settings/get': return this.settings(user)
      case 'account/security': return { has_password: !!user.password, email: user.email || null, phone: user.phone ? `+${user.phone}` : null }
      case 'account/password-check': {
        this.passwordChecks.push(b)
        if (Object.keys(b).length !== 1 || typeof b.prefix !== 'string' || !/^[0-9A-Fa-f]{5}$/.test(b.prefix)) throw new ApiErr('bad_prefix')
        const hash = createHash('sha1').update(DEMO_PASSWORDS.pwned).digest('hex').toUpperCase()
        const rows = [`${'0'.repeat(35)}:4`, `${'F'.repeat(35)}:0`]
        if (hash.startsWith(b.prefix.toUpperCase())) rows.push(`${hash.slice(5)}:12`)
        return { range: rows.join('\r\n') }
      }
      case 'stats/today': {
        const subject = v.str(b, 'subject', 1, 40)
        const today = iso().slice(0, 10)
        const n = this.sessionList().filter((s) => s.userId !== user.id && s.subject === subject && s.state === 'finished' && iso(s.finishedMs).slice(0, 10) === today).length
        return { finishers: n }
      }
      case 'question/report': {
        const question = v.uuid(b, 'question')
        const reason = v.oneOf(b, 'reason', REPORT_REASONS)
        const note = v.str(b, 'note', 0, 500, true) ?? null
        if (!QUESTIONS.some((q) => q.id === question)) throw new ApiErr('not_found')
        this.reports.push({ user: user.id, question, reason, note })
        return { ok: true }
      }
      case 'account/delete': {
        const confirm = v.str(b, 'confirm', 1, 10)
        if (confirm !== 'SİL') throw new ApiErr('confirm_required')
        this.deleteUser(user)
        return { deleted: true }
      }
      case 'session/start': return this.start(user, b)
      case 'question/next': return this.next(user, b)
      case 'answer': return this.answer(user, b)
      case 'session/finish': {
        const s = this.own(user, v.uuid(b, 'session'))
        if (!s) throw new ApiErr('not_found')
        if (s.state !== 'finished') {
          s.state = 'finished'; s.finishedMs = Date.now()
          s.res = this.result(s)
          const subj = SUBJECTS.find((x) => x.id === s.subject)
          const label = { exam: 'Sınaq', mistakes: 'Səhvlərim', mixed: 'Qarışıq test', topic: 'Mövzu testi' }[s.mode]
          this.diary.unshift({ id: randomUUID(), student_id: user.id, kind: 'test', title: s.subjects.length > 1 ? `Qarışıq test · ${s.subjects.map((x) => SUBJECTS.find((y) => y.id === x).name).join(', ')}` : `${subj.name} · ${label}`, payload: { ...s.res, session_id: s.id }, created_at: iso() })
        }
        return s.res
      }
      case 'session/review': {
        const s = this.own(user, v.uuid(b, 'session'))
        if (!s) throw new ApiErr('not_found')
        // Real session_review: bitməmiş sessiya → 'not_finished' (statusFor → 400).
        if (s.state !== 'finished') throw new ApiErr('not_finished')
        return {
          watermark: prof.student_no,
          items: s.items.map((it, i) => ({
            position: i + 1, question_id: it.q.id, topic: TOPICS.find((x) => x.id === it.q.topic_id).name, stem: it.q.stem,
            options: it.order.map((k) => it.q.options[k]), chosen_display: it.answered ? it.chosen : null,
            correct_display: it.order.indexOf(it.q.answer), correct: !!it.correct, explanation: it.q.explanation,
            option_explanations: it.order.map((k) => it.q.option_explanations[k]), trap: it.q.trap, law_ref: it.q.law_ref, others: null,
          })),
        }
      }
      default: return null
    }
  }

  /** Hesab silmə (account.ts deleteAccount → prepare_account_deletion → GoTrue admin delete): bütün sətirlər gedir. */
  deleteUser(user) {
    for (const [k, u] of this.users) if (u.id === user.id) this.users.delete(k)
    this.profiles.delete(user.id)
    this.devices.delete(user.id)
    this.consents = this.consents.filter((c) => c.user !== user.id)
    this.diary = this.diary.filter((d) => d.student_id !== user.id)
    for (const [id, s] of this.sessions) if (s.userId === user.id) this.sessions.delete(id)
    for (const [tok, s] of this.refresh) if (s.userId === user.id) this.refresh.delete(tok)
    // GoTrue sessiyaları silinir; JWT-nin imzası isə vaxtı bitənə qədər düzgündür (Edge: 401 user_not_found).
    for (const [tok, s] of this.tokens) if (s.userId === user.id) { this.tokens.delete(tok); this.goneTokens.set(tok, user.id) }
    this.deleted.push(user.id)
  }

  own(user, id) {
    const s = this.sessions.get(id)
    return s && s.userId === user.id ? s : null
  }

  start(user, b) {
    const device = v.device(b)
    const subject = v.str(b, 'subject', 1, 40, true)
    const mode = v.oneOf(b, 'mode', MODES)
    const topicIds = v.uuids(b, 'topicIds', 50, true)
    const size = v.int(b, 'size', 1, 200, true)
    const timeLimitS = v.int(b, 'timeLimitS', 60, 14400, true)
    if (size !== undefined && !SIZES.has(size)) throw new ApiErr('bad_size')
    // Real ardıcıllıq (handlers.ts startSession): namizədlər → yığım → boşdursa 404 → create_session (_guard).
    if (subject === undefined) {
      // Çoxfənli qarışıq test: yalnız `mixed`, mövzular məcburi və hamısı mövcud olmalıdır (mixed_candidates).
      if (mode !== 'mixed') throw new ApiErr('bad_request')
      if (!topicIds?.length) throw new ApiErr('bad_topicIds')
      if (topicIds.some((x) => !TOPICS.some((y) => y.id === x))) throw new ApiErr('not_found')
    }
    let pool = QUESTIONS.filter((q) => subject === undefined || q.subject_id === subject)
    if (topicIds?.length) pool = pool.filter((q) => topicIds.includes(q.topic_id))
    if (mode === 'mistakes') pool = pool.filter((q) => { const l = this.lastAnswer(user.id, q.id); return l && !l.correct })
    if (!pool.length) throw new ApiErr(mode === 'mistakes' ? 'no_mistakes' : 'no_questions')
    this.guard(user, device)
    // Server eyni anda bir aktiv sessiya saxlayır: köhnəsi bağlanır.
    for (const s of this.sessions.values()) if (s.userId === user.id && s.state === 'active') s.state = 'abandoned'
    const n = Math.min(pool.length, size ?? (mode === 'mixed' ? 20 : 50))
    // Real `interleave`: mövzular növbələşir (çoxfənlidə ilk suallar müxtəlif fənlərdəndir).
    if (subject === undefined) {
      const nth = (q) => pool.filter((x) => x.topic_id === q.topic_id).indexOf(q)
      pool = [...pool].sort((x, y) => nth(x) - nth(y))
    }
    const items = pool.slice(0, n).map((q, i) => {
      // Variantların sırası sual üzrə qarışdırılır (sadə fırlatma): düzgün cavab həmişə eyni yerdə olmur.
      const r = (i + q.answer + 1) % 4
      return { q, order: [0, 1, 2, 3].map((k) => (k + r) % 4), answered: false, chosen: null, correct: null, at: 0 }
    })
    const subjects = [...new Set(items.map((it) => it.q.subject_id))]
    const s = {
      id: randomUUID(), userId: user.id, subject: subject ?? subjects[0], subjects, mode, items, cursor: 0, state: 'active',
      // handlers.ts: sınaqda sual sayı × 72 s; klient yalnız qısalda bilər.
      startedMs: Date.now(), finishedMs: 0, limit: mode === 'exam' ? Math.min(timeLimitS ?? Infinity, items.length * 72) : null, res: null,
    }
    this.sessions.set(s.id, s)
    return { session_id: s.id, total: items.length, subjects }
  }

  next(user, b) {
    const device = v.device(b)
    const id = v.uuid(b, 'session')
    this.guard(user, device)
    const s = this.own(user, id)
    if (!s) throw new ApiErr('not_found')
    if (s.state !== 'active') throw new ApiErr('session_closed')
    if (s.cursor >= s.items.length) return { done: true }
    const it = s.items[s.cursor]
    const left = s.limit === null ? null : Math.max(0, s.limit - Math.floor((Date.now() - s.startedMs) / 1000))
    if (left === 0) return { done: true, time_up: true }
    return {
      done: false, position: s.cursor + 1, total: s.items.length, question_id: it.q.id, stem: it.q.stem,
      options: it.order.map((k) => it.q.options[k]), level: it.q.level, trap: it.q.trap, mode: s.mode,
      watermark: this.profiles.get(user.id).student_no, time_left_s: left,
    }
  }

  answer(user, b) {
    const device = v.device(b)
    const id = v.uuid(b, 'session')
    const question = v.uuid(b, 'question')
    // router.ts: `chosen: b.chosen === null ? null : int(0..5)` — çatışmayan (undefined) `chosen` bad_chosen-dir.
    const chosen = b.chosen === null ? null : v.int(b, 'chosen', 0, 5)
    v.int(b, 'ms', 0, 3_600_000)
    v.int(b, 'chars', 0, 20_000)
    this.guard(user, device)
    const s = this.own(user, id)
    if (!s) throw new ApiErr('not_found')
    if (s.state !== 'active') throw new ApiErr('session_closed')
    const it = s.items[s.cursor]
    if (!it || it.q.id !== question) throw new ApiErr('out_of_order')
    if (chosen !== null && chosen >= it.q.options.length) throw new ApiErr('bad_chosen')
    it.answered = true; it.chosen = chosen; it.at = Date.now()
    it.correct = chosen !== null && it.order[chosen] === it.q.answer
    s.cursor++
    const done = s.cursor >= s.items.length
    if (s.mode === 'exam') return { accepted: true, done }
    return {
      accepted: true, done, correct: it.correct, correct_display: it.order.indexOf(it.q.answer), explanation: it.q.explanation,
      option_explanations: it.order.map((k) => it.q.option_explanations[k]), law_ref: it.q.law_ref, trap: it.q.trap,
    }
  }
}

/** Edge API CORS (supabase/functions/_shared/http.ts `corsHeaders`): sabit siyahı, ACAO yalnız icazəli origin üçün. */
const EDGE_ALLOW_HEADERS = 'authorization, content-type, apikey, x-client-info, x-request-id, x-app-version'
function edgeCors(origin, allowed) {
  const base = {
    'access-control-allow-headers': EDGE_ALLOW_HEADERS, 'access-control-expose-headers': 'x-request-id, content-disposition',
    'access-control-allow-methods': 'POST, OPTIONS', vary: 'Origin',
  }
  return origin && origin === allowed ? { 'access-control-allow-origin': origin, ...base } : base
}
/**
 * Playwright-in `route.fulfill` cavablarına brauzer CORS yoxlaması TƏTBİQ ETMİR (yoxlanıb: ACAO-suz və ya siyahıda olmayan
 * başlıqla cavab da qəbul olunur). Ona görə real brauzerin bloklayacağı Edge sorğusunu saxta backend özü tutur: origin
 * APP_ORIGINS-də olmalı, brauzerin özünün qoymadığı hər başlıq `http.ts` siyahısında olmalıdır. Pozuntu `unhandled`-ə düşür.
 */
const BROWSER_HEADERS = new Set(['accept', 'accept-language', 'accept-encoding', 'content-language', 'content-length', 'origin', 'referer', 'user-agent', 'host', 'connection', 'priority'])
function edgeCorsViolation(headers, allowed) {
  if (headers.origin !== allowed) return `origin "${headers.origin ?? ''}" icazəli deyil (APP_ORIGINS)`
  const list = EDGE_ALLOW_HEADERS.split(', ')
  const bad = Object.keys(headers).filter((h) => !BROWSER_HEADERS.has(h) && !h.startsWith('sec-') && !list.includes(h))
  return bad.length ? `başlıq(lar) CORS siyahısında yoxdur: ${bad.join(', ')}` : null
}
/** Supabase şlüzü (Kong `cors` plugin-i): REST/Auth üçün origin və sorğu başlıqları əks olunur. */
function gatewayCors(headers) {
  return {
    'access-control-allow-origin': headers.origin ?? '*',
    'access-control-allow-methods': 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    'access-control-allow-credentials': 'true',
    'access-control-max-age': '3600',
    'access-control-expose-headers': 'content-range, x-supabase-api-version',
    ...(headers['access-control-request-headers'] ? { 'access-control-allow-headers': headers['access-control-request-headers'] } : {}),
  }
}

/**
 * Brauzer kontekstinə marşrutları qoşur. Saxta Supabase ünvanına gedən hər sorğu `fake`-ə, lokal statik server sorğuları
 * öz yerinə; qalan hər kənar sorğu bloklanır və `fake.unhandled`-ə yazılır (test sonda xəta sayır).
 * `localOrigin`: statik serverin ünvanı (http://127.0.0.1:PORT) — həm də Edge API-nin icazəli origin-i (APP_ORIGINS).
 */
export async function installRoutes(context, fake, localOrigin) {
  await context.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === localOrigin || url.protocol === 'data:' || url.protocol === 'blob:') return route.continue()
    if (url.origin !== FAKE_SUPABASE_URL) {
      fake.unhandled.push(`external ${req.method()} ${url.origin}${url.pathname}`)
      return route.abort('blockedbyclient')
    }
    const headers = await req.allHeaders()
    const path = url.pathname
    const edge = path.startsWith('/functions/v1/api/')
    const cors = edge ? edgeCors(headers.origin, localOrigin) : gatewayCors(headers)
    if (req.method() === 'OPTIONS') return route.fulfill({ status: edge ? 200 : 204, headers: cors })
    const violation = edge ? edgeCorsViolation(headers, localOrigin) : null
    if (violation) {
      fake.unhandled.push(`CORS ${req.method()} ${path}: ${violation}`)
      return route.abort('failed')
    }

    const raw = req.postData()
    let body = {}
    try { body = raw ? JSON.parse(raw) : {} } catch { body = {} }

    let key = null, out = null
    if (edge) {
      key = path.slice('/functions/v1/api/'.length)
    } else if (path.startsWith('/rest/v1/')) {
      key = `rest:${path.slice('/rest/v1/'.length)}`
    } else if (path.startsWith('/auth/v1/')) {
      key = `auth:${path.slice('/auth/v1'.length)}`
    } else key = `other:${path}`

    // Zəif internet: cavab gec gəlir.
    if (fake.delayMs) await new Promise((r) => setTimeout(r, fake.delayMs))
    const broken = fake.broken.get(key)
    if (broken?.times !== undefined && --broken.times <= 0) fake.broken.delete(key)
    if (broken?.abort) return route.abort('internetdisconnected')
    if (broken) out = [broken.status, key.startsWith('rest:') ? { code: 'XX000', message: 'demo failure', details: null, hint: null } : { error: 'internal', requestId: 'demo-req' }]
    else if (key.startsWith('rest:')) out = fake.rest(req.method(), key.slice(5), url.searchParams, headers)
    else if (key.startsWith('auth:')) out = fake.auth(req.method(), key.slice(5), url.searchParams, body, headers)
    else if (edge) out = fake.api(key, req.method(), raw, headers)

    if (!out) {
      fake.unhandled.push(`${req.method()} ${path}${url.search}`)
      out = key.startsWith('rest:') ? [404, { code: 'PGRST205', message: 'demo: table not mocked', details: null, hint: null }] : [404, { error: 'not_found' }]
    }
    const [status, json] = out
    return route.fulfill({
      status,
      headers: { ...cors, ...(json === null ? {} : { 'content-type': 'application/json; charset=utf-8' }) },
      body: json === null ? '' : JSON.stringify(json),
    })
  })

  // Realtime: tətbiq kanala abunə olsa (canlı dərs), qoşulma təsdiqlənir; heç bir hadisə göndərilmir.
  await context.routeWebSocket(/\/realtime\/v1\//, (ws) => {
    ws.onMessage((raw) => {
      let m
      try { m = JSON.parse(String(raw)) } catch { return }
      const ref = m.ref ?? null
      if (m.event === 'phx_join' || m.event === 'heartbeat' || m.event === 'access_token' || m.event === 'phx_leave') {
        ws.send(JSON.stringify({ topic: m.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref, join_ref: m.join_ref ?? null }))
      }
    })
  })
}
