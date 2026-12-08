/**
 * İstifadəçi adı, ad və axtarış sorğusunun klientdə ilkin yoxlanması (CONTRACTS-WAVE-3, 1.1, 2.2, 5.3). Saf funksiyalar.
 * Məqsəd yalnız istifadəçiyə dərhal xəta göstərmək və boş sorğu göndərməməkdir: **son söz serverindir**
 * (`_username_check`: həm də `moderation_terms`, 30 günlük `username_holds`, unikallıq, 14 günlük limit; bunları klient bilmir).
 * Qaydalar SQL `check`-i ilə eynidir; dəyişsə hər iki yeri dəyiş.
 */

/** `^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$` + ən azı bir hərf + ardıcıl iki nöqtə/alt xətt yoxdur. */
const USERNAME_RE = /^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$/
const HAS_LETTER = /[a-z]/
const DOUBLE_SEP = /[._]{2}/
const NO_RE = /^[1-9][0-9]{0,9}$/

/** Serverin qadağan siyahısı (`_username_check`). */
export const RESERVED_USERNAMES: readonly string[] = [
  'admin', 'administrator', 'karyeram', 'accademy', 'academy', 'support', 'destek', 'moderator', 'staff', 'muellim',
  'teacher', 'official', 'resmi', 'help', 'system', 'root', 'api', 'www', 'info', 'me', 'settings', 'profile', 'feed',
  'null', 'undefined',
]
/** Bu alt sətirlərdən birini ehtiva edən ad da tutula bilməz (təqlidə qarşı). */
export const RESERVED_SUBSTRINGS: readonly string[] = ['karyeram', 'admin', 'moderator', 'support']

export type UsernameCheck = { ok: true; username: string } | { ok: false; code: 'bad_username' | 'username_reserved' }
export type DisplayNameCheck = { ok: true; name: string } | { ok: false; code: 'bad_displayName' }
/** `no`: dəqiq tələbə nömrəsi; `username`: dəqiq istifadəçi adı; `bad`: server `400 bad_q` qaytarardı. */
export type SearchQuery = { kind: 'no'; no: number } | { kind: 'username'; username: string } | { kind: 'bad' }

/** Kənar boşluqlar və öndəki bir `@` atılır, kiçik hərfə çevrilir. */
export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@/, '').toLowerCase()
}

const formatOk = (u: string) => USERNAME_RE.test(u) && HAS_LETTER.test(u) && !DOUBLE_SEP.test(u)

/** Ayarlarda yazılan istifadəçi adı. Uğurda serverə göndəriləcək (normallaşdırılmış) dəyər qaytarılır. */
export function checkUsername(raw: string): UsernameCheck {
  const u = normalizeUsername(raw)
  if (!formatOk(u)) return { ok: false, code: 'bad_username' }
  if (RESERVED_USERNAMES.includes(u) || RESERVED_SUBSTRINGS.some((s) => u.includes(s))) return { ok: false, code: 'username_reserved' }
  return { ok: true, username: u }
}

/**
 * Ad və soyad (`display_name`): kənar boşluqlar atılır, 2..80 simvol (Postgres `length` kimi, kod nöqtəsi ilə).
 * `name_reserved` (tələbə adında "karyeram/admin/moderator") və `content_blocked` yalnız serverdə yoxlanır.
 */
export function checkDisplayName(raw: string): DisplayNameCheck {
  const name = raw.trim()
  const n = [...name].length
  return n >= 2 && n <= 80 ? { ok: true, name } : { ok: false, code: 'bad_displayName' }
}

/**
 * Axtarış (anti-enumerasiya): trim, öndəki `#` və ya `@` atılır, kiçik hərf. Rəqəm → nömrə, istifadəçi adı formatı →
 * ad, qalan → `bad`. Prefiks və ad parçası ilə axtarış yoxdur. Qadağan ad formatca keçir: server sadəcə `null` qaytarır.
 */
export function classifySearch(q: string): SearchQuery {
  if (q.length < 1 || q.length > 32) return { kind: 'bad' }
  const s = q.trim().replace(/^[#@]/, '').toLowerCase()
  if (NO_RE.test(s)) return { kind: 'no', no: Number(s) }
  if (formatOk(s)) return { kind: 'username', username: s }
  return { kind: 'bad' }
}
