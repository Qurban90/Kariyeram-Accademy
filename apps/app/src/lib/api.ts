/**
 * Edge API klienti. Bütün tələbə əməliyyatları buradan keçir: server JWT-ni yoxlayır və istifadəçini
 * tokendən götürür (gövdədəki ID-yə inanmır).
 */
import { record } from './metrics'
import { router } from 'expo-router'
import { config } from '../config'
import { errorText } from '../i18n/az'
import { setAppStatus } from './appStatus'
import { getDeviceId } from './device'
import { getNavSegment } from './nav'
import { noteNet, wasAborted } from './online'
import { attemptsFor, authGoneEvidence, deleteAccountStep, isRetriable } from './retry'
import type { TopicProgress } from './learning'
// Yalnız tip (iş vaxtı dövri asılılıq yoxdur): Dalğa 3 tipləri social.ts-dədir.
import type { Milestone, ModerationAction, ModerationReport } from './social'
import { isOfflineAuthError } from './sessionRestore'
import { supabase } from './supabase'

export class ApiFailure extends Error {
  /**
   * Yalnız 401 üçün (Gate 3): hesabın yox olduğuna sübut (`authGoneEvidence`: API `reason: user_not_found` + token
   * yenilənməsi GoTrue tərəfindən rədd). Hesab silmənin itən cavabını təsdiqləyir; digər çağıranlar üçün dəyişiklik yoxdur.
   */
  userGone?: boolean
  constructor(public code: string, public status: number, public requestId?: string) {
    super(errorText(code))
    this.name = 'ApiFailure'
  }
}

/** Etibarlı token: vaxtı bitməyə 30 saniyə qalıbsa əvvəlcədən yenilənir (fon vəziyyətindən qayıdışda köhnə token getmir). */
async function freshToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession()
  const s = data.session
  // Vaxtı keçmiş token internetsiz yenilənmədi: bu, "yenidən daxil ol" yox, şəbəkə xətasıdır.
  if (!s && isOfflineAuthError(error)) { noteNet('fail'); throw new ApiFailure('network', 0) }
  if (s?.expires_at && s.expires_at * 1000 - Date.now() < 30_000) {
    const r = await supabase.auth.refreshSession().catch(() => null)
    if (r?.data.session) return r.data.session.access_token
  }
  if (!s?.access_token) throw new ApiFailure('unauthorized', 401)
  return s.access_token
}

/**
 * Sorğu: auth başlıqları, vaxt limiti, xəta kodunun ApiFailure-a çevrilməsi. Uğurlu cavabı (Response) qaytarır.
 * `anon`: girişsiz marşrut (`public/*`). Sessiya oxunmur və yenilənmir; Authorization-da istifadəçi JWT-si yox,
 * anon açar gedir (Edge şlüzü `verify_jwt = true` ilə JWT formalı başlıq tələb edir). 401 alınsa çıxış edilmir.
 */
async function request(route: string, body: Record<string, unknown>, anon = false): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const token = anon ? config.supabaseAnonKey : await freshToken()
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), config.requestTimeoutMs)
    const sentAt = Date.now()
    let res: Response
    try {
      res = await fetch(`${config.apiBase}/${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, apikey: config.supabaseAnonKey, 'x-app-version': config.appVersion },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      })
    } catch (e) {
      // Telefonda `expo/fetch` ləğvdə adı `Error` olan xəta atır: vaxt aşımını öz siqnalımızdan tanıyırıq.
      const aborted = wasAborted(e, ctrl.signal)
      // Bağlantı göstəricisi (D-303): yalnız şəbəkə xətası sübutdur; vaxt aşımı yavaş şəbəkə də ola bilər.
      if (!aborted) noteNet('fail')
      throw new ApiFailure(aborted ? 'timeout' : 'network', 0)
    } finally {
      clearTimeout(timer)
    }
    // İstənilən HTTP cavabı (xəta kodu olsa da) internetin olduğunu göstərir.
    noteNet('ok')
    if (route !== 'client/metrics') {
      record('api', route, Date.now() - sentAt)
      if (res.status >= 500 && res.status !== 503) record('error', `api:${route}`, 0, `HTTP ${res.status}`)
    }
    // 401: token serverdə etibarsızdır — bir dəfə yenilə və təkrarla; alınmırsa çıxış (Gate girişə aparır).
    if (res.status === 401 && attempt === 0 && !anon) {
      // Gate 3: API-nin səbəbi (`user_not_found` = hesab silinib) yenilənmədən əvvəl oxunur; gövdə zədəlidirsə səbəb yoxdur.
      let reason: unknown
      try { reason = ((await res.clone().json()) as { reason?: unknown }).reason } catch { /* boş gövdə */ }
      const r = await supabase.auth.refreshSession().catch(() => null)
      if (r?.data.session) continue
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
      const f = new ApiFailure('unauthorized', 401)
      f.userGone = authGoneEvidence(reason, r?.error ?? null)
      throw f
    }
    if (!res.ok) {
      let json: Record<string, unknown> = {}
      try { json = (await res.json()) as Record<string, unknown> } catch { /* boş cavab */ }
      const code = typeof json.error === 'string' ? json.error : res.status === 401 ? 'unauthorized' : 'internal'
      // Yeni şərt versiyası: razılıq səhifəsinə yönləndir — amma testin ortasında yox (test bitəndə server yenə bildirir).
      if (code === 'consent_required' && getNavSegment() !== 'test') setTimeout(() => router.replace('/onboarding'), 0)
      // Texniki iş və ya köhnə versiya: bütün tətbiq üçün ümumi ekran (Gate göstərir).
      if (code === 'maintenance' || code === 'upgrade_required') setAppStatus({ kind: code, message: typeof json.message === 'string' ? json.message : null })
      throw new ApiFailure(code, res.status, typeof json.requestId === 'string' ? json.requestId : undefined)
    }
    return res
  }
}

async function once<T>(route: string, body: Record<string, unknown>, anon = false): Promise<T> {
  const res = await request(route, body, anon)
  // Zədəli JSON "uğurlu boş cavab" kimi qəbul edilmir: xəta atılır ki, təkrar/yoxlama işə düşsün.
  try { return (await res.json()) as T } catch { throw new ApiFailure('internal', 500) }
}

/** Fayl cavabı (su nişanlı PDF). Təkrar cəhd yoxdur: hər çağırış audit-ə yazılır. */
export async function callFile(route: string, body: Record<string, unknown>): Promise<ArrayBuffer> {
  const res = await request(route, body)
  try { return await res.arrayBuffer() } catch { throw new ApiFailure('network', 0) }
}

/** `opts.anon`: girişsiz çağırış (bax `request`). Defolt davranış dəyişmir. */
export async function call<T = Record<string, unknown>>(route: string, body: Record<string, unknown> = {}, opts: { device?: boolean; anon?: boolean } = {}): Promise<T> {
  const payload = opts.device ? { ...body, device: await getDeviceId() } : body
  const attempts = attemptsFor(route)
  let last: unknown
  for (let i = 0; i < attempts; i++) {
    try {
      return await once<T>(route, payload, opts.anon === true)
    } catch (e) {
      last = e
      // Qayda retry.ts-dədir: şəbəkə/vaxt aşımı/5xx təkrar olunur; 429, texniki iş və girişsiz konfiqurasiya xətaları yox.
      const retriable = e instanceof ApiFailure && isRetriable(e.code, e.status)
      if (!retriable || i === attempts - 1) break
      await new Promise((r) => setTimeout(r, 400 * 2 ** i))
    }
  }
  throw last
}

// ---- Tiplər (server cavabları) ----
export type Mode = 'topic' | 'mixed' | 'mistakes' | 'exam'

export interface Question {
  done: false
  position: number
  total: number
  question_id: string
  stem: string
  options: string[]
  level: 1 | 2 | 3
  trap: boolean
  mode: Mode
  watermark: number | string
  time_left_s: number | null
}
export type NextResult = Question | { done: true; time_up?: boolean }

export interface AnswerResult {
  accepted: true
  done: boolean
  correct?: boolean
  correct_display?: number
  explanation?: string
  option_explanations?: string[]
  law_ref?: string | null
  trap?: boolean
}

/** `subject`: mövzunun fənni (köhnə server göndərmir). */
export interface TopicTally { subject?: string; name: string; total: number; correct: number; wrong: number; blank: number }
export interface SessionResult {
  total: number; correct: number; wrong: number; blank: number; percent: number
  by_topic: Record<string, TopicTally>; mode: Mode
  /** Dalğa 3: bu sessiyada qazanılan nailiyyətlər (köhnə server göndərmir). Uğurdan sonra `['profile', 'me']` köhnəlir. */
  milestones?: Milestone[]
}
export interface ReviewItem {
  position: number; question_id: string; topic: string; stem: string; options: string[]
  chosen_display: number | null; correct_display: number; correct: boolean
  explanation: string; option_explanations: string[]; trap: boolean; law_ref: string | null
  /** Digər tələbələrin bu suala cavabları (20-dən azdırsa və ya köhnə serverdə yoxdur/null). */
  others?: { n: number; pct: number } | null
}

export interface LiveJoin {
  url: string; token: string; role: 'host' | 'cohost' | 'speaker' | 'audience'; seat: number | null
  title: string; state: string; canPublish: boolean; canPublishScreen: boolean; chatEnabled: boolean; onlyHostAudio: boolean
}
export interface Hand { user_id: string; name: string; seat: number | null; raised_at: string }

export interface ItemStat {
  questionId: string; stem: string; topic: string; trapMarked: boolean; answerIndex: number
  n: number; p: number; discrimination: number; pointBiserial: number
  distractors: { index: number; share: number; upperShare: number }[]; flags: string[]
}

export type ReportReason = 'wrong_answer' | 'typo' | 'unclear' | 'outdated' | 'other'
export interface QuestionReportRow {
  question_id: string; subject_id: string; topic: string; stem: string; count: number; last_at: string
  reasons: ReportReason[]; notes: string[]
}

export interface BoardRow { rank: number | null; name: string; score: number | null; total: number; me: boolean }
export interface BoardResult { since: string; minTotal: number; top: BoardRow[]; me: BoardRow | null }

export interface StaffCode { id: string; subject_id: string; days: number; created_at: string; state: 'unused' | 'redeemed' | 'revoked' | 'expired'; redeemed_at: string | null }
export interface AttendanceRow { user_id: string; name: string; student_no: number; role: string; minutes: number; banned: boolean }

export interface AdminUser {
  id: string; student_no: number; display_name: string; role: 'student' | 'teacher' | 'admin'
  suspended_until: string | null; suspension_reason: string | null; created_at: string; email: string | null; phone: string | null
}
export interface AdminMetrics {
  days: { day: string; students: number; finished: number; errors: number }[]
  screens: { name: string; n: number }[]
  errors: { name: string; n: number; detail: string | null; last: string }[]
  starts: { platform: string; n: number; avg: number; max: number }[]
  slow: { name: string; n: number; avg: number; max: number }[]
}
export interface AuditEvent { id: number; at: string; kind: string; detail: Record<string, unknown>; student_no: number | null; display_name: string | null }

// ---- Dalğa 2: qonaq axını, onboarding, tur (docs/vault/CONTRACTS.md, "Dalğa 2 frozen") ----
// Hook dəyərləri. Eyni siyahı: guest.ts (GOALS, MINUTES, LEVELS), Edge `supabase/functions/_shared/onboarding.ts`,
// DB `complete_onboarding` (migrasiya 20261208000001). Dəyişəndə üçünü də dəyiş.
export type Goal = 'dq' | 'magistr' | 'both'
export type DailyMinutes = 10 | 20 | 40
export type StudyLevel = 'new' | 'some' | 'strong'
/** Hook sualları (motivasiya): `onboarding/complete` gövdəsindəki forma; profildə `study_prefs` kimi saxlanır. */
export interface GuestHooks { goal: Goal; dailyMinutes: DailyMinutes; level: StudyLevel }
/** Girişsiz səviyyə testinin bir cavabı. `chosen`: göstərilən variantın indeksi (0..5) və ya boş. */
export interface GuestAnswer { question: string; chosen: number | null; ms: number }
/** Səviyyə testinin bir sualı. Düzgün cavab və izah YOXDUR (yalnız cavabdan sonra gəlir). */
export interface DiagnosticItem { question: string; subject: string; subject_name: string; stem: string; options: string[] }
export interface DiagnosticAnswer { correct: boolean; correct_index: number; explanation: string | null }
/** Serverin yenidən yoxladığı test nəticəsi; profildə `diagnostic_result` kimi saxlanır. */
export interface DiagnosticSummary { total: number; correct: number; bySubject: { subject: string; correct: boolean }[] }
export interface OnboardingResult { onboarding_done_at: string; diagnostic: DiagnosticSummary | null }

/** Girişsiz: hər fəndən 1 diaqnostika sualı (IP üzrə limit: dəqiqədə 10, gündə 100). */
export async function publicDiagnostic(): Promise<DiagnosticItem[]> {
  return (await call<{ items: DiagnosticItem[] }>('public/diagnostic', {}, { anon: true })).items
}
/** Girişsiz: bir diaqnostika cavabını yoxlayır. Diaqnostika sualı deyilsə `404 not_found`. Heç nə yazılmır. */
export function publicDiagnosticAnswer(question: string, chosen: number | null): Promise<DiagnosticAnswer> {
  return call<DiagnosticAnswer>('public/diagnostic/answer', { question, chosen }, { anon: true })
}
/** Razılıqdan sonra: hook cavabları və test cavabları bir çağırışla hesaba yazılır (idempotent). Birbaşa yox, `guest.ts` → `syncGuest` ilə çağır. */
export function completeOnboarding(input: { hooks: GuestHooks | null; diagnostic: GuestAnswer[] | null }): Promise<OnboardingResult> {
  return call<OnboardingResult>('onboarding/complete', { hooks: input.hooks, diagnostic: input.diagnostic })
}
/** Tur statusu: `true` bitdi, `false` "Təkrar izlə" (sıfırla). Birbaşa yox, `tourState.ts` ilə çağır. */
export function setTourDone(done: boolean): Promise<{ tour_done_at: string | null }> {
  return call<{ tour_done_at: string | null }>('account/tour', { done })
}

/**
 * Əvvəlki silmə cəhdi serverə çatmış ola bilərmi (cavab itib: şəbəkə, vaxt aşımı, 5xx). Modul səviyyəsindədir ki,
 * UI-nın əl ilə təkrarı da nəzərə alınsın.
 */
let deleteMaybeDone = false

/**
 * Hesabı silmək (`account/delete`). Şəbəkə/vaxt aşımı/5xx-də özü təkrar edir (server hazırlığı idempotentdir).
 * 401 yalnız hesabın yoxluğuna sübut olanda uğur sayılır (`{ deleted: true }`; API `reason: user_not_found` + token
 * yenilənməsi GoTrue-da rədd, `ApiFailure.userGone`). Sübut yoxdursa: əvvəlki cəhd serverə çatmış ola bilərdisə
 * `ApiFailure('delete_unconfirmed', 401)` (nəticə bilinmir), əks halda `unauthorized` xətası. `mfa_required` (403, TOTP qoşulmuş hesab aal2
 * tələb edir), `last_admin` və digər kodlar dəyişmədən `ApiFailure` kimi atılır. Qayda: `retry.ts` → `deleteAccountStep`.
 */
async function deleteAccount(confirm: string): Promise<Record<string, unknown>> {
  for (let attempt = 0; ; attempt++) {
    let failure: ApiFailure | null = null
    let res: Record<string, unknown> | null = null
    try {
      res = await once<Record<string, unknown>>('account/delete', { confirm })
    } catch (e) {
      if (!(e instanceof ApiFailure)) throw e
      failure = e
    }
    const step = deleteAccountStep(failure ? { code: failure.code, status: failure.status, userGone: failure.userGone } : null, deleteMaybeDone, attempt)
    deleteMaybeDone = step.maybeDeleted
    if (step.outcome === 'done') return res ?? { deleted: true }
    if (step.outcome === 'fail') throw failure
    // Gate 3: əvvəlki cəhd serverə çatmış ola bilər, indiki 401 isə hesabın yoxluğunu sübut etmir (yenilənmə şəbəkədən
    // düşə bilər). Uğur demirik: `delete_unconfirmed` (UI: "nəticə təsdiqlənmədi, yenidən daxil olub yoxla").
    if (step.outcome === 'unknown') throw new ApiFailure('delete_unconfirmed', 401)
    await new Promise((r) => setTimeout(r, 400 * 2 ** attempt))
  }
}

export const api = {
  publicDiagnostic,
  publicDiagnosticAnswer,
  completeOnboarding,
  setTourDone,
  claimDevice: () => call<{ replaced: boolean }>('device/claim', {}, { device: true }),
  redeem: (code: string) => call<{ subject_id: string; access_until?: string; already?: boolean }>('code/redeem', { code }),
  consent: (docs: string[], displayName?: string) => call('account/consent', displayName ? { docs, displayName } : { docs }),
  revoke: (doc: 'marketing' | 'recording') => call('account/revoke', { doc }),
  exportData: () => call<Record<string, unknown>>('account/export'),
  deleteAccount: (confirm: string) => deleteAccount(confirm),
  /** Səsli dərs üçün birdəfəlik bilet (120 s). `url` biletlidir: jurnala yazma, bir dəfədən çox yükləmə (`voicedLesson.ts`). */
  lessonTicket: (lesson: string) => call<{ url: string; expires_in: number }>('lesson/ticket', { lesson }),
  staffCodes: (subject: string, count: number, days: number) => call<{ codes: string[]; subject: string; days: number }>('staff/codes', { subject, count, days }),
  setQuestionStatus: (question: string, status: 'draft' | 'review' | 'published' | 'retired') => call<{ status: string; changed: boolean }>('staff/question/status', { question, status }),
  analysis: (subject: string) => call<{ items: ItemStat[] }>('staff/analysis', { subject }),
  board: (subject?: string) => call<BoardResult>('board', subject ? { subject } : {}),
  setBoardVisibility: (show: boolean) => call<{ show: boolean }>('account/board', { show }),
  listCodes: (subject?: string) => call<{ codes: StaffCode[] }>('staff/codes/list', subject ? { subject } : {}),
  revokeCode: (code: string) => call<{ ok: boolean }>('staff/codes/revoke', { code }),
  diaryAdd: (b: { studentNo: number; kind: 'grade' | 'note'; title: string; grade?: string; text?: string }) => call<{ id: string; student_name: string }>('staff/diary', b),
  attendance: (session: string) => call<{ rows: AttendanceRow[] }>('live/attendance', { session }),
  libraryOpen: (item: string) => call<{ kind: 'text' | 'pdf'; title: string; watermark: number; body?: string }>('library/open', { item }),
  libraryPdf: (item: string) => callFile('library/pdf', { item }),
  libraryUploadUrl: (subject: string) => call<{ path: string; token: string }>('staff/library/upload-url', { subject }),
  libraryAdd: (b: { subject: string; title: string; kind: 'text' | 'pdf'; free: boolean; body?: string; path?: string; bytes?: number }) => call<{ id: string }>('staff/library/add', b),
  libraryDelete: (item: string) => call<{ ok: boolean }>('staff/library/delete', { item }),
  adminFind: (query: string) => call<{ users: AdminUser[] }>('admin/users/find', { query }),
  adminSuspend: (user: string, hours: number, reason: string) => call<{ ok: boolean; until: string; authBan: boolean }>('admin/users/suspend', { user, hours, reason }),
  adminUnsuspend: (user: string) => call<{ ok: boolean; authBan: boolean }>('admin/users/unsuspend', { user }),
  adminSetRole: (user: string, role: 'student' | 'teacher') => call<{ ok: boolean }>('admin/users/role', { user, role }),
  adminConfig: (b: { minVersion?: string; maintenance?: boolean; message?: string; staffMfaRequired?: boolean }) =>
    call<{ min_version: string; maintenance: boolean; message: string | null; staff_mfa_required: boolean }>('admin/config', b),
  adminMetrics: (days: number) => call<AdminMetrics>('admin/metrics', { days }),
  adminAudit: (f: { kind?: string; user?: string; before?: number }) => call<{ events: AuditEvent[] }>('admin/audit', f),
  /** Dalğa 3 moderasiya (yalnız admin, həmişə aal2). 50-lik səhifə; `before` = son şikayətin `id`-si. */
  adminReports: (f: { status?: 'open' | 'closed'; before?: number }) => call<{ reports: ModerationReport[] }>('admin/moderation/list', f),
  /** Eyni hədəfin bütün açıq şikayətlərini bağlayır; `resolved` = bağlanan say. Dayandırma ayrıca: `adminSuspend`. */
  adminModerate: (report: number, action: ModerationAction) => call<{ resolved: number }>('admin/moderation/act', { report, action }),
  clientEvent: (kind: 'screenshot' | 'screen_recording', context?: string) => call('client/event', context ? { kind, context } : { kind }),

  /** `subject` yalnız çoxfənli qarışıq testdə buraxılır (`mode: 'mixed'`, `topicIds` məcburi); `subjects` köhnə serverdə yoxdur. */
  start: (b: { subject?: string; mode: Mode; topicIds?: string[]; size?: number }) =>
    call<{ session_id: string; total: number; subjects?: string[] }>('session/start', b, { device: true }),
  next: (session: string) => call<NextResult>('question/next', { session }, { device: true }),
  answer: (b: { session: string; question: string; chosen: number | null; ms: number; chars: number }) =>
    call<AnswerResult>('answer', b, { device: true }),
  finish: (session: string) => call<SessionResult>('session/finish', { session }),
  review: (session: string) => call<{ watermark: number | string; items: ReviewItem[] }>('session/review', { session }),
  /** Mövzu üzrə saylar (dərc olunmuş, görülmüş, düz, təkrar vaxtı çatmış). Sual mətni yoxdur. */
  progress: () => call<{ topics: TopicProgress[] }>('progress'),
  todayFinishers: (subject: string) => call<{ finishers: number }>('stats/today', { subject }),
  /** Bu gün ən çox sual işləyən başqa tələbə (10-dan azdırsa 0); `name` yalnız razılıq verəndə. */
  motivation: () => call<{ solved: number; name: string | null }>('stats/motivation'),
  /** Mükafatlı video bitəndən sonra seriya qoruyucusu (gündə 1, əldə ən çox 2). */
  streakFreeze: () => call<{ freeze_left: number }>('streak/freeze', {}),
  reportQuestion: (question: string, reason: ReportReason, note?: string) =>
    call<{ ok: boolean }>('question/report', note ? { question, reason, note } : { question, reason }),
  staffReports: (subject?: string) => call<{ reports: QuestionReportRow[] }>('staff/reports', subject ? { subject } : {}),
  resolveReports: (question: string, status: 'fixed' | 'rejected') => call<{ resolved: number }>('staff/reports/resolve', { question, status }),

  liveJoin: (session: string) => call<LiveJoin>('live/join', { session }),
  liveLeave: (session: string) => call('live/leave', { session }),
  raiseHand: (session: string) => call<{ position: number }>('live/hand/raise', { session }),
  lowerHand: (session: string) => call('live/hand/lower', { session }),
  hands: (session: string) => call<{ hands: Hand[] }>('live/hands', { session }),
  setRole: (session: string, target: string, role: 'speaker' | 'audience' | 'cohost') => call('live/role', { session, target, role }),
  settings: (session: string, s: { onlyHostAudio?: boolean; chatEnabled?: boolean }) =>
    call<{ onlyHostAudio: boolean; chatEnabled: boolean; silenced: number }>('live/settings', { session, ...s }),
  liveReport: (session: string, target: string, reason: string, note?: string) => call<{ ok: true; no: number; name: string }>('live/report', { session, target, reason, ...(note ? { note } : {}) }),
  ban: (session: string, target: string) => call('live/ban', { session, target }),
  setState: (session: string, state: 'live' | 'ended' | 'cancelled') => call<{ state: string }>('live/state', { session, state }),
  chat: (session: string, body: string) => call<{ id: number }>('live/chat', { session, body }),
  create: (b: { venue: string; title: string; startsAt: string; endsAt: string; access: 'enrolled' | 'invite' | 'public'; subject?: string; description?: string }) =>
    call<{ session_id: string }>('live/create', b),
}
