/** Bütün API marşrutları: giriş validasiyası + handler. index.ts yalnız HTTP, auth və log ilə məşğuldur. */
import * as account from './account.ts'
import * as adminOps from './admin.ts'
import type { AdminDeps } from './account.ts'
import { ApiError, unwrap } from './errors.ts'
import { answer, claimDevice, finish, nextQuestion, redeemCode, reviewSession, startSession, type Db } from './handlers.ts'
import * as live from './live.ts'
import { itemAnalysis } from './staff.ts'
import { board } from './board.ts'
import { parseDiagnostic, parseHooks } from './onboarding.ts'
import * as lessons from './lessons.ts'
import * as library from './library.ts'
import { recordMetrics } from './metrics.ts'
import * as settings from './settings.ts'
import * as social from './social.ts'
import type { AvatarStore, StorageDeps } from './supabase.ts'
import type { LiveDeps } from './live.ts'
import { bool, device, int, obj, oneOf, str, uuid, uuids } from './validate.ts'

export interface Ctx {
  db: Db
  userId: string
  live: LiveDeps
  admin: AdminDeps
  storage?: StorageDeps
  /** İctimai avatars bucket-i (Dalğa 3). */
  avatars?: AvatarStore
  /** LESSON_SITE_URL: səsli dərslər saytının ünvanı (boşdursa lessons.ts defoltu). */
  lessonSite?: string
  log?: (msg: string, data: Record<string, unknown>) => void
}

type Handler = (ctx: Ctx, body: Record<string, unknown>) => Promise<unknown>

const MODES = ['topic', 'mixed', 'mistakes', 'exam'] as const
const REPORT_REASONS = ['wrong_answer', 'typo', 'unclear', 'outdated', 'other'] as const
const FRIEND_KINDS = ['friends', 'incoming', 'outgoing'] as const
/** Başqa istifadəçi: yalnız tələbə nömrəsi (1..9 999 999 999), UUID qəbul olunmur. */
const no = (b: Record<string, unknown>) => int(b, 'no', 1, 9_999_999_999)!
/** Hadisə / şərh id-si: 1..Number.MAX_SAFE_INTEGER. */
const id = (b: Record<string, unknown>, k: string) => int(b, k, 1, Number.MAX_SAFE_INTEGER)!

export const routes: Record<string, Handler> = {
  // Hesab
  'account/consent': (c, b) => {
    const docs = b.docs
    if (!Array.isArray(docs) || docs.length === 0 || docs.length > 5 || !docs.every((d) => typeof d === 'string')) throw new ApiError('bad_docs')
    return account.consent(c.db, c.userId, docs as string[], str(b, 'displayName', 2, 80, true))
  },
  'account/revoke': (c, b) => account.revoke(c.db, c.userId, oneOf(b, 'doc', ['marketing', 'recording'])!),
  'account/export': (c) => account.exportData(c.db, c.userId, c.avatars),
  // Silmə (9.3): DB hazırlığı → avatar faylı → LiveKit → GoTrue → yetim süpürgə (account.ts deleteAccount).
  'account/delete': (c, b) => account.deleteAccount(c.db, c.admin, c.userId, str(b, 'confirm', 1, 10)!, { avatars: c.avatars, live: c.live, log: c.log }),
  // Dalğa 2: qonaq məlumatının hesaba yazılması (razılıqdan sonra; idempotent, server cavabları özü yoxlayır) və tur statusu
  'onboarding/complete': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('complete_onboarding', {
    p_user: c.userId, p_hooks: parseHooks(b.hooks), p_diagnostic: parseDiagnostic(b.diagnostic),
  })),
  'account/tour': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('set_tour_done', { p_user: c.userId, p_done: bool(b, 'done')! })),
  // Dalğa 3 · ayarlar (T9). Qaydalar DB-də (settings_* RPC-ləri); avatar_path cavabda avatar_url-a çevrilir.
  'account/security': (c) => settings.security(c.db, c.userId),
  // Sızmış parol (ADR 0018): gövdədə yalnız SHA-1-in ilk 5 hex simvolu; parol və tam heş qəbul olunmur.
  'account/password-check': (c, b) => account.passwordRange(c.db, c.userId, b, c.log),
  'settings/get': (c) => settings.get(c.db, c.avatars, c.userId),
  // Dalğa 3 · profil (T8). S2: yalnız özü; `no` = student_no (UUID qəbul olunmur və qaytarılmır).
  'profile/get': (c, b) => social.profile(c.db, c.avatars, c.userId, int(b, 'no', 1, 9_999_999_999, true)),
  // Dalğa 3 · dostluq, axtarış, blok, bildiriş (T8, S3). Hədəf yalnız `no` (student_no); aktor tokendən.
  'profile/search': (c, b) => social.search(c.db, c.avatars, c.userId, str(b, 'q', 1, 32)!),
  'friend/request': (c, b) => social.friend(c.db, c.userId, 'request', no(b)),
  'friend/cancel': (c, b) => social.friend(c.db, c.userId, 'cancel', no(b)),
  'friend/remove': (c, b) => social.friend(c.db, c.userId, 'remove', no(b)),
  'friend/respond': (c, b) => social.respond(c.db, c.userId, no(b), bool(b, 'accept')!),
  'friends/list': (c, b) => social.friends(c.db, c.avatars, c.userId, oneOf(b, 'kind', FRIEND_KINDS)!, str(b, 'cursor', 1, 40, true)),
  'block': (c, b) => social.block(c.db, c.userId, no(b), bool(b, 'blocked')!),
  'blocks/list': (c) => social.blocks(c.db, c.avatars, c.userId),
  'notifications/list': (c, b) => social.notifications(c.db, c.avatars, c.userId, int(b, 'before', 1, Number.MAX_SAFE_INTEGER, true)),
  'notifications/read': (c, b) => social.readNotifications(c.db, c.userId, int(b, 'upTo', 1, Number.MAX_SAFE_INTEGER, true)),
  'social/summary': (c) => social.summary(c.db, c.userId),
  // Dalğa 3 · bülleten (T7, S4). Görünmə, limit, süzgəc DB-də; hadisə və şərh id-si tam ədəd.
  'feed/list': (c, b) => social.feed(c.db, c.avatars, c.userId, int(b, 'before', 1, Number.MAX_SAFE_INTEGER, true)),
  'feed/like': (c, b) => social.like(c.db, c.userId, id(b, 'event'), bool(b, 'liked')!),
  'feed/comments': (c, b) => social.comments(c.db, c.avatars, c.userId, id(b, 'event'), int(b, 'before', 1, Number.MAX_SAFE_INTEGER, true)),
  'feed/comment': (c, b) => social.comment(c.db, c.avatars, c.userId, id(b, 'event'), social.commentBody(b.body), uuid(b, 'clientId')),
  'feed/comment/delete': (c, b) => social.deleteComment(c.db, c.userId, id(b, 'comment')),
  // Dalğa 3 · şikayət (T7, S5). Hədəf: şərh/hadisə id-si və ya profil `no`-su; cavab həmişə {ok: true}.
  'report': (c, b) => {
    const kind = oneOf(b, 'kind', social.REPORT_KINDS)!
    const target = int(b, 'target', 1, kind === 'profile' ? 9_999_999_999 : Number.MAX_SAFE_INTEGER)!
    return social.report(c.db, c.userId, kind, target, oneOf(b, 'reason', social.REPORT_REASONS)!, social.reportNote(b.note))
  },
  'settings/profile': (c, b) => settings.profile(c.db, c.avatars, c.userId, {
    displayName: str(b, 'displayName', 2, 80, true),
    // Açar yoxdursa toxunulmur; null = sil; sətir 3..20 (format serverdə: bad_username / username_reserved).
    username: !('username' in b) || b.username === undefined ? undefined : b.username === null ? null : str(b, 'username', 3, 20)!,
  }),
  'settings/privacy': (c, b) => settings.privacy(c.db, c.avatars, c.userId, { isPrivate: bool(b, 'isPrivate', true), showInFeed: bool(b, 'showInFeed', true) }),
  'settings/notify': (c, b) => settings.notify(c.db, c.avatars, c.userId, {
    likes: bool(b, 'likes', true), comments: bool(b, 'comments', true), friendRequests: bool(b, 'friendRequests', true),
    streakReminder: bool(b, 'streakReminder', true), reminderHour: int(b, 'reminderHour', 0, 23, true),
  }),
  'settings/avatar': (c, b) => {
    // Sətir deyil, boşdur və ya 256 KB-ın base64-ündən xeyli uzundur: bad_image (ölçü həddi settings.avatar-da: too_large).
    if (typeof b.image !== 'string' || b.image.length === 0 || b.image.length > 400_000) throw new ApiError('bad_image')
    return settings.avatar(c.db, c.avatars, c.userId, b.image, c.log)
  },
  'settings/avatar/remove': (c) => settings.removeAvatar(c.db, c.avatars, c.userId, c.log),

  // Klient təhlükəsizlik siqnalı (iOS ekran şəkli və s.) — yalnız audit, sübut deyil
  'client/event': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('report_client_event', {
    p_user: c.userId, p_kind: oneOf(b, 'kind', ['screenshot', 'screen_recording'])!, p_context: str(b, 'context', 0, 64, true) ?? null,
  })),

  // Adsız yekun saylar (ekran, vaxt, xəta; ADR 0020). İstifadəçi ID-si bazaya ötürülmür.
  'client/metrics': (c, b) => recordMetrics(c.db, b),

  // Konspekt şkafı
  'library/open': (c, b) => library.open(c.db, c.storage, c.userId, uuid(b, 'item')),
  // pdf-lib (≈ 520 KB) yalnız bu marşrutda yüklənir: hər soyuq startda oxunmasın (modul bir dəfə yüklənib keşlənir).
  'library/pdf': async (c, b) => {
    const item = uuid(b, 'item')
    const { stampPdf, stampText } = await import('./stamp.ts')
    return library.pdf(c.db, c.storage, c.userId, item, stampPdf, (no) => stampText(String(no), new Date()))
  },
  'staff/library/upload-url': (c, b) => library.uploadUrl(c.db, c.storage, c.userId, str(b, 'subject', 1, 40)!),
  'staff/library/add': (c, b) => {
    const kind = oneOf(b, 'kind', ['text', 'pdf'])!
    return library.add(c.db, c.storage, c.userId, {
      subject: str(b, 'subject', 1, 40)!, topic: b.topic ? uuid(b, 'topic') : undefined, title: str(b, 'title', 1, 140)!, kind,
      free: bool(b, 'free')!, body: kind === 'text' ? str(b, 'body', 1, 200_000)! : undefined,
      path: kind === 'pdf' ? str(b, 'path', 5, 200)! : undefined, bytes: int(b, 'bytes', 1, 15 * 1024 * 1024, true),
    })
  },
  'staff/library/delete': (c, b) => library.remove(c.db, c.storage, c.userId, uuid(b, 'item')),

  // Səsli dərs üçün birdəfəlik bilet (cihaz tələb etmir); onu sayt `public/lesson/redeem` ilə işlədir (public.ts)
  'lesson/ticket': (c, b) => lessons.ticket(c.db, c.userId, str(b, 'lesson', 1, 16)!, c.lessonSite),

  // Şərəf lövhəsi (məxfilik: yalnız razılıq verənlər görünür)
  'board': (c, b) => board(c.db, c.userId, str(b, 'subject', 1, 40, true) ?? null),
  'account/board': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('set_board_visibility', { p_user: c.userId, p_show: bool(b, 'show')! })),

  // Müəllim paneli (icazə DB-də yoxlanır: is_staff)
  'staff/codes': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('staff_create_codes', {
    p_staff: c.userId, p_subject: str(b, 'subject', 1, 40)!, p_count: int(b, 'count', 1, 200)!, p_days: int(b, 'days', 1, 730)!,
  })),
  'staff/codes/list': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('staff_list_codes', { p_staff: c.userId, p_subject: str(b, 'subject', 1, 40, true) ?? null })),
  'staff/codes/revoke': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('staff_revoke_code', { p_staff: c.userId, p_code: uuid(b, 'code') })),
  'staff/diary': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('staff_diary_add', {
    p_staff: c.userId, p_student_no: int(b, 'studentNo', 1, 9_999_999_999)!, p_kind: oneOf(b, 'kind', ['grade', 'note'])!,
    p_title: str(b, 'title', 1, 140)!, p_grade: str(b, 'grade', 1, 10, true) ?? null, p_text: str(b, 'text', 0, 2000, true) ?? null,
  })),
  'staff/analysis': (c, b) => itemAnalysis(c.db, c.userId, str(b, 'subject', 1, 40)!),
  'staff/reports': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('staff_question_reports', {
    p_staff: c.userId, p_subject: str(b, 'subject', 1, 40, true) ?? null,
  })),
  'staff/reports/resolve': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('staff_resolve_reports', {
    p_staff: c.userId, p_question: uuid(b, 'question'), p_status: oneOf(b, 'status', ['fixed', 'rejected'])!,
  })),
  // Diaqnostika hovuzu (girişsiz səviyyə testi): yalnız dərc olunmuş sual, fənn başına ən çox 20
  'staff/question/diagnostic': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('staff_set_question_diagnostic', {
    p_staff: c.userId, p_question: uuid(b, 'question'), p_on: bool(b, 'on')!,
  })),
  'staff/question/status': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('staff_set_question_status', {
    p_staff: c.userId, p_question: uuid(b, 'question'), p_status: oneOf(b, 'status', ['draft', 'review', 'published', 'retired'])!,
  })),

  // Admin (icazə DB-də: is_admin; admin başqa adminə toxuna bilməz)
  'admin/users/find': (c, b) => adminOps.find(c.db, c.userId, str(b, 'query', 1, 120)!),
  'admin/users/suspend': (c, b) => adminOps.suspend(c.db, c.admin, c.userId, uuid(b, 'user'), int(b, 'hours', 1, 87600)!, str(b, 'reason', 3, 300)!, c.log, c.live),
  'admin/users/unsuspend': (c, b) => adminOps.unsuspend(c.db, c.admin, c.userId, uuid(b, 'user'), c.log),
  'admin/users/role': (c, b) => adminOps.setRole(c.db, c.userId, uuid(b, 'user'), oneOf(b, 'role', ['student', 'teacher'])!),
  'admin/config': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('admin_set_config', {
    p_admin: c.userId, p_min_version: str(b, 'minVersion', 5, 11, true) ?? null,
    p_maintenance: bool(b, 'maintenance', true) ?? null, p_message: typeof b.message === 'string' ? str(b, 'message', 0, 500)! : null,
    p_staff_mfa: bool(b, 'staffMfaRequired', true) ?? null,
  })),
  // Dalğa 3 · moderasiya (S5): admin + aal2 (mfaGate); ekran: Admin otağı → Şikayətlər.
  'admin/moderation/list': (c, b) => adminOps.moderationList(c.db, c.avatars, c.userId, oneOf(b, 'status', ['open', 'closed'], true),
    int(b, 'before', 1, Number.MAX_SAFE_INTEGER, true)),
  'admin/moderation/act': (c, b) => adminOps.moderationAct(c.db, c.avatars, c.userId, id(b, 'report'), oneOf(b, 'action', adminOps.MODERATION_ACTIONS)!, c.log),
  // Kontraktdan əlavə: yetim avatar fayllarının əl ilə süpürülməsi (account/delete sonunda da avtomatik, ən çox 10).
  'admin/maintenance/avatars': (c) => adminOps.sweepAvatars(c.db, c.avatars, c.userId, c.log),
  'admin/metrics': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('admin_app_metrics', { p_admin: c.userId, p_days: int(b, 'days', 1, 90, true) ?? 7 })),
  'admin/audit': (c, b) => adminOps.audit(c.db, c.userId, {
    kind: str(b, 'kind', 1, 40, true), target: b.user ? uuid(b, 'user') : undefined, before: int(b, 'before', 1, Number.MAX_SAFE_INTEGER, true),
  }),

  // Cihaz və abunə
  'device/claim': (c, b) => claimDevice(c.db, c.userId, { device: device(b) }),
  'code/redeem': (c, b) => redeemCode(c.db, c.userId, { code: str(b, 'code', 12, 20)! }),

  // Test
  'session/start': (c, b) => startSession(c.db, c.userId, {
    device: device(b),
    // Subject yoxdursa yalnız `mixed` (çoxfənli qarışıq test); qaydanı startSession yoxlayır.
    subject: str(b, 'subject', 1, 40, true),
    mode: oneOf(b, 'mode', MODES)!,
    topicIds: uuids(b, 'topicIds', 50, true),
    size: int(b, 'size', 1, 200, true),
    timeLimitS: int(b, 'timeLimitS', 60, 14400, true),
  }),
  'question/next': (c, b) => nextQuestion(c.db, c.userId, { device: device(b), session: uuid(b, 'session') }),
  'answer': (c, b) => answer(c.db, c.userId, {
    device: device(b),
    session: uuid(b, 'session'),
    question: uuid(b, 'question'),
    chosen: b.chosen === null ? null : int(b, 'chosen', 0, 5)!,
    ms: int(b, 'ms', 0, 3_600_000)!,
    chars: int(b, 'chars', 0, 20_000)!,
  }),
  'session/finish': (c, b) => finish(c.db, c.userId, { session: uuid(b, 'session') }),
  'session/review': (c, b) => reviewSession(c.db, c.userId, { session: uuid(b, 'session') }),
  // Yarıda çıxma pəncərəsi: bu gün bu fəndən test bitirən digər tələbələrin sayı (3-dən azdırsa 0).
  'stats/today': async (c, b) => ({ finishers: await c.db.rpc<number>('finished_today', { p_student: c.userId, p_subject: str(b, 'subject', 1, 40)! }) }),
  // Gündəlik motivasiya pəncərəsi: bu gün ən çox sual işləyən başqa tələbənin real sayı; ad yalnız lövhəyə razılıq verəndə.
  'stats/motivation': (c) => c.db.rpc<Record<string, unknown>>('motivation_today', { p_student: c.userId }),
  // Seriya qoruyucusu: mükafatlı video bitəndə (gündə 1, əldə ən çox 2; ADR 0015).
  'streak/freeze': async (c) => unwrap(await c.db.rpc<Record<string, unknown>>('streak_freeze_earn', { p_user: c.userId })),

  // İrəliləyiş xülasəsi (mövzu üzrə saylar: sual mətni və cavab yoxdur) və sual xətası bildirişi
  'progress': async (c) => ({ topics: await c.db.rpc<unknown[]>('my_progress', { p_student: c.userId }) }),
  'question/report': async (c, b) => unwrap(await c.db.rpc<Record<string, unknown>>('report_question', {
    p_student: c.userId, p_question: uuid(b, 'question'), p_reason: oneOf(b, 'reason', REPORT_REASONS)!, p_note: str(b, 'note', 0, 500, true) ?? null,
  })),

  // Canlı oxu zalı
  'live/create': (c, b) => live.create(c.db, c.userId, {
    venue: uuid(b, 'venue'),
    title: str(b, 'title', 1, 140)!,
    startsAt: str(b, 'startsAt', 10, 40)!,
    endsAt: str(b, 'endsAt', 10, 40)!,
    access: oneOf(b, 'access', ['enrolled', 'invite', 'public'])!,
    subject: str(b, 'subject', 1, 40, true),
    description: str(b, 'description', 0, 2000, true),
  }),
  'live/join': (c, b) => live.join(c.db, c.live, c.userId, uuid(b, 'session')),
  'live/leave': (c, b) => live.leave(c.db, c.userId, uuid(b, 'session')),
  'live/hand/raise': (c, b) => live.raiseHand(c.db, c.userId, uuid(b, 'session')),
  'live/hand/lower': (c, b) => live.lowerHand(c.db, c.userId, uuid(b, 'session')),
  'live/hands': (c, b) => live.hands(c.db, c.userId, uuid(b, 'session')),
  'live/role': (c, b) => live.setRole(c.db, c.live, c.userId, uuid(b, 'session'), uuid(b, 'target'), oneOf(b, 'role', ['speaker', 'audience', 'cohost'])!),
  'live/settings': (c, b) => live.settings(c.db, c.live, c.userId, uuid(b, 'session'), bool(b, 'onlyHostAudio', true), bool(b, 'chatEnabled', true)),
  'live/ban': (c, b) => live.ban(c.db, c.live, c.userId, uuid(b, 'session'), uuid(b, 'target')),
  'live/state': (c, b) => live.setState(c.db, c.live, c.userId, uuid(b, 'session'), oneOf(b, 'state', ['live', 'ended', 'cancelled'])!),
  'live/chat': (c, b) => live.chat(c.db, c.userId, uuid(b, 'session'), str(b, 'body', 1, 500)!),
  'live/report': (c, b) => live.report(c.db, c.userId, uuid(b, 'session'), uuid(b, 'target'), oneOf(b, 'reason', social.REPORT_REASONS)!, social.reportNote(b.note)),
  'live/attendance': (c, b) => live.attendance(c.db, c.userId, uuid(b, 'session')),
}

export async function dispatch(route: string, ctx: Ctx, rawBody: unknown) {
  const h = Object.prototype.hasOwnProperty.call(routes, route) ? routes[route] : undefined
  if (!h) throw new ApiError('not_found', 404)
  return h(ctx, obj(rawBody))
}
