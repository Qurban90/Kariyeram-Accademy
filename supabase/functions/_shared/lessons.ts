/**
 * Səsli dərslər (karyeram-ders saytı) tətbiqin içində: birdəfəlik bilet. Dərs faylları saytdadır, ortaq sirr yoxdur.
 *   1. Tətbiq `lesson/ticket` çağırır → bilet (256 bit) və saytın ünvanı. İcazə, limit, audit DB-də (lesson_ticket_create).
 *   2. Saytın Worker-i bileti `public/lesson/redeem`-ə göndərir → dərs, tələbə nömrəsi, ad (lesson_ticket_redeem, bir dəfə, 120 s).
 * Biletin özü nə bazaya, nə jurnala düşür: bazaya yalnız SHA-256 heşi gedir.
 */
import { ApiError, unwrap } from './errors.ts'
import type { Db } from './handlers.ts'

export const DEFAULT_SITE = 'https://karyeram-ders.karyeram.workers.dev'
/** 32 baytın base64url forması (doldurucusuz). */
export const TICKET = /^[A-Za-z0-9_-]{43}$/

export function newTicket(): string {
  const b = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** `site`: LESSON_SITE_URL (boşdursa defolt). Bilet ünvanın # hissəsindədir: brauzer onu serverə və Referer-ə yazmır. */
export async function ticket(db: Db, user: string, lesson: string, site?: string) {
  const t = newTicket()
  const r = unwrap(await db.rpc<Record<string, unknown>>('lesson_ticket_create', { p_user: user, p_lesson: lesson, p_hash: await sha256Hex(t) }))
  const base = (site || DEFAULT_SITE).replace(/\/+$/, '')
  return { ticket: t, lesson: r.lesson, url: `${base}/app#t=${t}&l=${encodeURIComponent(String(r.lesson))}`, expires_in: r.expires_in }
}

/** Bir izolyatda dəqiqədə ən çox bu qədər uğursuz cəhd bazaya gedir. */
export const MISS_LIMIT = 6000
export interface MissWindow { min: number; n: number }

/**
 * Bütün sorğular saytın Worker-indən (bir ünvandan) gəlir: IP limiti hamını birlikdə bloklayardı, ona görə yoxdur.
 * Bilet 256 bitdir, təxmin olunmur; hədd yalnız bazanı selə qarşı qoruyur, yalnız UĞURSUZ cəhdləri sayır və yaddaşdadır
 * (bazada sayğac bir axtarışdan baha olardı). Bütün rədlər eyni `ticket_invalid`-dir: səbəb (köhnə, işlənmiş, dayandırılmış
 * hesab) çağırana bildirilmir.
 */
export async function redeem(db: Db, body: Record<string, unknown>, o: { now: Date; misses: MissWindow; onFlood: () => void }) {
  const t = body.ticket
  // `$` JS-də sondakı "\n"-i buraxmır (m bayrağı yoxdur); boşluq kəsilmir: bilet dəqiq olmalıdır.
  if (typeof t !== 'string' || !TICKET.test(t)) throw new ApiError('ticket_invalid', 404)
  const min = Math.floor(o.now.getTime() / 60_000)
  if (o.misses.min !== min) Object.assign(o.misses, { min, n: 0 })
  if (o.misses.n >= MISS_LIMIT) {
    o.onFlood()
    throw new ApiError('rate_limited', 429)
  }
  const r = await db.rpc<Record<string, unknown>>('lesson_ticket_redeem', { p_hash: await sha256Hex(t) })
  if (r?.error) o.misses.n++
  const { lesson, student_no, name } = unwrap(r)
  return { lesson, student_no, name }
}
