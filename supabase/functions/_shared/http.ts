/** HTTP köməkçiləri: CORS və gövdə oxuma (Deno-dan asılı deyil, vitest ilə test olunur). */

export const MAX_BODY = 64 * 1024
/** Mətn konspekti (200 000 simvola qədər) üçün istisna. */
export const MAX_BODY_LIBRARY = 900 * 1024
/** Avatar: 256 KB JPEG base64-də ≈ 350 KB + JSON; 400 KB (CONTRACTS-WAVE-3 5.1). Yalnız `settings/avatar`. */
export const MAX_BODY_AVATAR = 400 * 1024

/** Marşrut üzrə gövdə limiti: yalnız adı çəkilən iki marşrut böyükdür, qalan hamısı (naməlum marşrut da) 64 KB. */
export function bodyLimitFor(route: string): number {
  if (route === 'staff/library/add') return MAX_BODY_LIBRARY
  if (route === 'settings/avatar') return MAX_BODY_AVATAR
  return MAX_BODY
}

/**
 * Hər API cavabına qoyulan təhlükəsizlik başlıqları: brauzer cavabın növünü təxmin etmir (nosniff), cavab çərçivədə
 * (iframe) açılmır və keşlənmir (cavablar istifadəçiyə məxsusdur; bütün marşrutlar POST-dur, `public/*` də
 * IP limitli və gündəlik dəyişən cavab verir, ona görə keşlənən marşrut yoxdur).
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
})

/**
 * `api` funksiyasının bütün cavabları (uğur, xəta, OPTIONS, 413, çökmə) üçün başlıqlar. Təhlükəsizlik başlıqları
 * CORS-dan SONRA yazılır: heç bir CORS dəyəri onları əvəz edə bilməz.
 */
export function apiHeaders(origin: string, allowed: string[], rid: string): Record<string, string> {
  return { ...corsHeaders(origin, allowed), ...SECURITY_HEADERS, 'content-type': 'application/json', 'x-request-id': rid }
}

/** Fayl cavabı (su nişanlı PDF): eyni başlıqlar, yalnız növ və fayl adı dəyişir. */
export function fileHeaders(base: Record<string, string>, contentType: string, filename: string): Record<string, string> {
  return { ...base, 'content-type': contentType, 'content-disposition': `inline; filename="${filename.replace(/[^\w.-]/g, '_')}"`, ...SECURITY_HEADERS }
}

/**
 * CORS: APP_ORIGINS verilməyibsə ACAO başlığı ÜMUMİYYƏTLƏ göndərilmir (native tətbiqə CORS lazım deyil,
 * brauzer deploy-u siyahını açıq verir). Naməlum origin üçün də ACAO yoxdur — '*' və ya origins[0] əks olunmur.
 */
export function corsHeaders(origin: string, allowed: string[]): Record<string, string> {
  const base: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info, x-request-id, x-app-version',
    'Access-Control-Expose-Headers': 'x-request-id, content-disposition',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
  if (origin && allowed.includes(origin)) return { 'Access-Control-Allow-Origin': origin, ...base }
  return base
}

/**
 * Gövdəni limit daxilində oxuyur. Əvvəlcə content-length yoxlanılır (tam buferləmədən rədd),
 * sonra axın oxunarkən baytlar sayılır — başlıq yalan və ya yoxdursa da limit aşılmır.
 * Limit aşılırsa null qaytarır (413 too_large).
 */
export async function readBody(req: Request, limit: number): Promise<string | null> {
  const cl = req.headers.get('content-length')
  if (cl !== null && /^\d+$/.test(cl) && Number(cl) > limit) return null
  if (!req.body) return ''
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        total += value.byteLength
        if (total > limit) {
          await reader.cancel().catch(() => {})
          return null
        }
        chunks.push(value)
      }
    }
  } finally {
    reader.releaseLock()
  }
  const buf = new Uint8Array(total)
  let off = 0
  for (const c of chunks) { buf.set(c, off); off += c.byteLength }
  return new TextDecoder().decode(buf)
}
/** Webhook gövdəsi (LiveKit hadisəsi bir neçə KB-dır). İmza yoxlamasından ƏVVƏL oxunur, ona görə həddi olmalıdır. */
export const MAX_BODY_WEBHOOK = 64 * 1024

/**
 * Sorğu ID-si: klientin göndərdiyi `x-request-id` yalnız təhlükəsiz əlifbadadırsa (hərf, rəqəm, `-`, `_`, `.`; ≤ 64) qəbul
 * olunur, əks halda server özü yaradır. Dəyər cavab başlığına və jurnala yazılır: ixtiyari mətn (boşluq, dırnaq, idarəedici
 * simvol, başqa sorğunun ID-sinə oxşadılmış uzun sətir) ora düşməsin.
 */
export function requestId(given: string | null, make: () => string = () => crypto.randomUUID()): string {
  return given && /^[A-Za-z0-9._-]{1,64}$/.test(given) ? given : make()
}
