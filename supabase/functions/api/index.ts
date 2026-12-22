// Supabase Edge Function (Deno). Bütün tələbə və müəllim əməliyyatları buradan keçir.
// POST /functions/v1/api/<route>  Authorization: Bearer <istifadəçi JWT>
// İstisna: public/* (girişsiz diaqnostika, ADR 0011) — Authorization-da anon açar gəlir (şlüz verify_jwt = true ilə JWT
// formasını yoxlayır), funksiya isə onu istifadəçi kimi YOXLAMIR; IP üzrə limit tətbiq olunur (public/lesson/redeem-ə yox:
// onu saytın Worker-i çağırır, bax _shared/lessons.ts).
import { ApiError } from '../_shared/errors.ts'
import { RoomService, type LiveKitConfig } from '../_shared/livekit.ts'
import { dispatch, type Ctx } from '../_shared/router.ts'
import { suspendedGate } from '../_shared/admin.ts'
import { cachedConfig, configGate } from '../_shared/config.ts'
import { mfaGate } from '../_shared/mfa.ts'
import { deleteAuthUser, getAppConfig, lookupUser, plausibleUserJwt, restAvatars, restDb, restStorage, setAuthBan } from '../_shared/supabase.ts'
import { apiHeaders, bodyLimitFor, fileHeaders, readBody, requestId } from '../_shared/http.ts'
import { describeError } from '../_shared/logsafe.ts'
import { handlePublic, isPublicRoute, MAX_BODY_PUBLIC } from '../_shared/public.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const supa = { url: env('SUPABASE_URL'), serviceKey: env('SUPABASE_SERVICE_ROLE_KEY') }
const db = restDb(supa)
const lk: LiveKitConfig | null = env('LIVEKIT_URL') && env('LIVEKIT_API_KEY') && env('LIVEKIT_API_SECRET')
  ? { url: env('LIVEKIT_URL'), apiKey: env('LIVEKIT_API_KEY'), apiSecret: env('LIVEKIT_API_SECRET'), publicUrl: env('LIVEKIT_PUBLIC_URL') || undefined }
  : null
const live = { cfg: lk, rooms: lk ? new RoomService(lk) : null }
const admin = { deleteAuthUser: (id: string) => deleteAuthUser(supa, id), setBan: (id: string, h: number | null) => setAuthBan(supa, id, h) }
const storage = restStorage(supa, 'library')
const avatars = restAvatars(supa)
const lessonSite = env('LESSON_SITE_URL') || undefined
// İstehsalda 30 s; lokal testlərdə qısa (APP_CONFIG_TTL_MS), ki dəyişiklik dərhal yoxlanılsın.
const appConfig = cachedConfig(() => getAppConfig(supa), Number(env('APP_CONFIG_TTL_MS')) || 30_000)

// Girişsiz marşrutların IP açarı üçün sirr. Məcburidir: yoxdursa public/* 503 verir (service_role açarı təkrar işlədilmir).
const rateSecret = env('RATE_LIMIT_SALT') || undefined
// İstehsalda müştəri IP-sinin gəldiyi başlıq yoxlanandan sonra təyin olunur (docs/DEPLOYMENT.md); boşdursa standart sıra.
const ipHeader = env('CLIENT_IP_HEADER') || undefined
// x-forwarded-for-un sağdan neçənci elementi müştəridir (0..5). Defolt 0: x-forwarded-for işlədilmir (DEPLOYMENT.md).
const trustedHops = Math.min(5, Math.max(0, Math.trunc(Number(env('TRUSTED_PROXY_HOPS')) || 0)))

const origins = env('APP_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean)

const log = (level: 'info' | 'warn' | 'error', msg: string, data: Record<string, unknown>) =>
  console.log(JSON.stringify({ level, msg, ...data, at: new Date().toISOString() }))

const routeOf = (req: Request) => new URL(req.url).pathname.split('/api/')[1] ?? ''
type Reply = (body: unknown, status?: number) => Response

Deno.serve(async (req) => {
  const rid = requestId(req.headers.get('x-request-id'))
  const headers = apiHeaders(req.headers.get('origin') ?? '', origins, rid)
  const reply: Reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers })
  try {
    return await handle(req, rid, headers, reply)
  } catch (e) {
    // try-dan kənarda qalan çökmə (məs. GoTrue sorğusunun vaxtı bitdi): Deno-nun başlıqsız 500-ü yox,
    // eyni təhlükəsizlik/CORS başlıqları, sorğu ID-si və təmizlənmiş jurnal sətri.
    log('error', 'api_crash', { rid, route: routeOf(req), ...describeError(e) })
    return reply({ error: 'internal', requestId: rid }, 500)
  }
})

async function handle(req: Request, rid: string, headers: Record<string, string>, reply: Reply): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (req.method !== 'POST') return reply({ error: 'method' }, 405)

  const route = routeOf(req)
  // Texniki iş və minimum versiya: auth-dan əvvəl (ucuz, keşlənir), ki texniki işdə GoTrue-ya da yük getməsin.
  const cfg = await appConfig()
  const blocked = configGate(route, cfg, req.headers.get('x-app-version'))
  if (blocked) return reply({ error: blocked.code, message: cfg.message, minVersion: cfg.minVersion, requestId: rid }, blocked.status)

  // Xəta → cavab (girişli və girişsiz marşrutlar üçün eyni).
  const fail = (e: unknown, started: number) => {
    if (e instanceof ApiError) {
      log('warn', 'api_error', { rid, route, code: e.code, ms: Date.now() - started })
      return reply({ error: e.code, requestId: rid }, e.status)
    }
    if (e instanceof SyntaxError) return reply({ error: 'bad_json', requestId: rid }, 400)
    log('error', 'api_crash', { rid, route, ...describeError(e) })
    return reply({ error: 'internal', requestId: rid }, 500)
  }

  // Girişsiz marşrutlar: istifadəçi yoxlamasından ƏVVƏL; Authorization başlığına (anon JWT) baxılmır.
  // Texniki iş və minimum versiya yuxarıda onlara da tətbiq olunub; CORS eyni APP_ORIGINS siyahısıdır.
  if (isPublicRoute(route)) {
    const started = Date.now()
    try {
      const raw = await readBody(req, MAX_BODY_PUBLIC)
      if (raw === null) return reply({ error: 'too_large' }, 413)
      const body = raw ? JSON.parse(raw) : {}
      const out = await handlePublic(route, { headers: req.headers, body },
        { db, secret: rateSecret, ipHeader, hops: trustedHops, log: (msg, data) => log('error', msg, { rid, route, ...data }) })
      log('info', 'api', { rid, route, ms: Date.now() - started })
      return reply(out)
    } catch (e) {
      return fail(e, started)
    }
  }

  const jwt = req.headers.get('authorization')?.replace(/^Bearer /, '')
  // anon açarı, müddəti bitmiş və ya istifadəçisiz token: GoTrue-ya getmədən rədd (supabase.ts plausibleUserJwt).
  if (!jwt || !plausibleUserJwt(jwt)) return reply({ error: 'unauthorized' }, 401)
  const { user, gone } = await lookupUser(supa, jwt)
  // `reason: user_not_found`: imza düzgündür, istifadəçi yoxdur (hesab silinib). Klient yalnız hesab silmənin itən cavabını
  // təsdiqləmək üçün işlədir; kod (`unauthorized`) dəyişmir.
  if (!user) return reply(gone ? { error: 'unauthorized', reason: 'user_not_found' } : { error: 'unauthorized' }, 401)
  const userId = user.id
  // Admin tərəfindən dayandırılmış hesab: yalnız ixrac və silinmə (DB də öz yoxlamasını edir, bu birinci qatdır).
  if (suspendedGate(route, user.bannedUntil)) return reply({ error: 'suspended', requestId: rid }, 403)
  // Müəllim/admin iki mərhələli qoruma (R-11). Naməlum konfiqurasiyada fail-closed: məcburi sayılır.
  const mfa = mfaGate(route, user, cfg.staffMfaRequired !== false)
  if (mfa) return reply({ error: mfa.code, requestId: rid }, mfa.status)

  const started = Date.now()
  try {
    // Gövdə limiti tam buferləmədən ƏVVƏL yoxlanılır (content-length), sonra axında sayılır.
    // 64 KB; istisnalar yalnız staff/library/add (900 KB) və settings/avatar (400 KB): http.ts bodyLimitFor.
    const raw = await readBody(req, bodyLimitFor(route))
    if (raw === null) return reply({ error: 'too_large' }, 413)
    const body = raw ? JSON.parse(raw) : {}
    const ctx: Ctx = { db, userId, live, admin, storage, avatars, lessonSite, log: (msg, data) => log('error', msg, { rid, ...data }) }
    const out = await dispatch(route, ctx, body)
    log('info', 'api', { rid, route, ms: Date.now() - started })
    // Fayl cavabı (su nişanlı PDF): JSON deyil, baytlar; keşlənmir, çünki hər tələbənin nüsxəsi fərqlidir.
    if (out && typeof out === 'object' && '__file' in out) {
      const f = (out as { __file: { bytes: Uint8Array; contentType: string; filename: string } }).__file
      return new Response(new Uint8Array(f.bytes), { status: 200, headers: fileHeaders(headers, f.contentType, f.filename) })
    }
    return reply(out)
  } catch (e) {
    return fail(e, started)
  }
}
