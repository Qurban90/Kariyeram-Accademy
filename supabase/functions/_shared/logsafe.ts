/**
 * Jurnal üçün təhlükəsiz xəta təsviri (D-1002). Baza xətasının mətni dəyərin özünü daşıya bilər
 * (məs. təkrarlanan açar: `Key (email)=(a@b.az) already exists`). Jurnala yalnız xəta adı, kodu
 * və şəxsi dəyərləri maskalanmış qısa mətn yazılır; sütun adı, funksiya adı və HTTP statusu qalır ki, xəta tapılsın.
 */

const MAX_LEN = 300
/** Maskalamadan əvvəl giriş bu uzunluğa kəsilir: nəhəng xəta mətni regex-lərdə çox vaxt aparmasın. */
const MAX_INPUT = 4000

/**
 * Mətndə e-poçt, telefon/kart/uzun rəqəm, UUID, JWT, `Key (...)=(...)` və `Failing row contains (...)` dəyərlərini maskalayır.
 * Mətn yuxarıda artıq kəsilmiş ola bilər (məs. restDb 200 simvol): sonda yarımçıq qalan forma da maskalanır.
 */
export function maskSecrets(s: string): string {
  return s
    // Postgres təfərrüatı: sütun adları qalır, dəyər gizlənir (bir qat iç mötərizə də tutulur).
    .replace(/(Key \([^)]*\)=)\((?:[^()]|\([^()]*\))*\)/g, '$1(***)')
    .replace(/(Failing row contains )\((?:[^()]|\([^()]*\))*\)/g, '$1(***)')
    // Bağlanmayan dəyər (kəsilmiş mətn və ya balanssız mötərizə): sona qədər gizlənir.
    .replace(/(Key \([^)]*\)=|Failing row contains )\((?!\*\*\*\))[\s\S]*$/, '$1(***')
    // JWT: tam (üç hissə) və ya ikinci nöqtədən əvvəl kəsilmiş.
    .replace(/eyJ[\w-]{4,}(?:\.[\w-]*){0,2}/g, '<jwt>')
    .replace(/[\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi, '<email>')
    .replace(/[\w.%+-]+@[\w.-]*$/, '<email>') // sonda kəsilmiş e-poçt
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{0,27}$/i, '<uuid>') // sonda kəsilmiş UUID
    // Beynəlxalq telefon (+994 50 123 45 67), yerli format (050 123 45 67, (050) 123-45-67, 994 50 123 45 67),
    // boşluqlu/defisli 16 rəqəmli kart və 7+ rəqəmli ardıcıllıq (nömrə, kart, telefon boşluqsuz).
    // HTTP statusu (500), SQLSTATE (23505), il (2026), tarix (2026-12-20) qısadır və ya bu formada deyil: qalır.
    .replace(/\+\d[\d\s().-]{6,}\d/g, '<num>')
    .replace(/(?<![\w+])\d{4}(?:[ -]\d{4}){3}(?!\d)/g, '<num>')
    .replace(/(?<![\w+])(?:\((?:994[ .-]?|0)?\d{2}\)|(?:994[ .-]?|0)?\d{2})[ .-]?\d{3}[ .-]?\d{2}[ .-]?\d{2}(?!\d)/g, '<num>')
    .replace(/\d{7,}/g, '<num>')
}

/** Xətanın kodu: obyektin öz `code`-u (Deno/DOM xətaları) və ya PostgREST cavabındakı `"code":"23505"`. */
function errorCode(e: unknown, text: string): string | undefined {
  const own = e && typeof e === 'object' && 'code' in e ? (e as { code: unknown }).code : undefined
  if (typeof own === 'string' && /^[\w-]{1,40}$/.test(own)) return own
  if (typeof own === 'number' && Number.isFinite(own)) return String(own)
  return text.match(/"code"\s*:\s*"([\w-]{1,40})"/)?.[1]
}

/** `log('error', 'api_crash', { rid, route, ...describeError(e) })` üçün: { errName, errCode?, err }. */
export function describeError(e: unknown): { errName: string; errCode?: string; err: string } {
  const errName = e instanceof Error ? e.name : typeof e
  const text = (e instanceof Error ? e.message : String(e)).slice(0, MAX_INPUT)
  const errCode = errorCode(e, text)
  const out: { errName: string; errCode?: string; err: string } = { errName, err: maskSecrets(text).slice(0, MAX_LEN) }
  if (errCode) out.errCode = errCode
  return out
}
