// Veb tətbiqin Content-Security-Policy (CSP) siyasətini qurur. Saf funksiyalardır (fayla toxunmur), vahid test:
// tests/util/web-csp.test.mjs. İşlədən: scripts/web/finalize.mjs (yığımdan sonra index.html-ə <meta> kimi yazır).
//
// Niyə yığımdan sonra: Supabase ünvanı mühitə görə dəyişir (istehsal https://<ref>.supabase.co, lokal test
// http://127.0.0.1:54321), ona görə siyasət eyni EXPO_PUBLIC_SUPABASE_URL dəyişənindən qurulur.
//
// <meta> ilə verilən CSP-nin həddi: frame-ancestors, report-uri və sandbox meta-da işləmir (brauzer onları atır),
// X-Frame-Options, X-Content-Type-Options, Permissions-Policy isə yalnız HTTP başlığı ilə verilir. GitHub Pages
// başlıq qoymağa imkan vermir: bunlar üçün hostinq dəyişməlidir (docs/SECURITY.md R-12, D-101 A yolu).
import { createHash } from 'node:crypto'

/** LiveKit Cloud layihəsinin ünvanı `wss://<layihə>.livekit.cloud`-dur; bölgə ünvanları da `*.livekit.cloud` altındadır. */
export const DEFAULT_LIVEKIT_HOST = '*.livekit.cloud'

/** `https://x.supabase.co/` → `https://x.supabase.co` və uyğun WebSocket mənbəyi (`wss:` / lokal `ws:`). */
export function originPair(url) {
  const u = new URL(url)
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`Supabase ünvanı http(s) olmalıdır: ${url}`)
  const ws = u.protocol === 'https:' ? 'wss:' : 'ws:'
  return [u.origin, `${ws}//${u.host}`]
}

/**
 * LiveKit hostu (sxemsiz, məs. `*.livekit.cloud` və ya `lk.example.az`). Boş dəyərdə standart hosta qayıdır.
 * Tam ünvan da qəbul olunur (`wss://lk.example.az`): yalnız host götürülür. Yazılmış, amma səhv dəyər XƏTAdır:
 * səssizcə standarta qayıtsaq, öz LiveKit serveri olan yığımda canlı dərs CSP-yə görə xəbərsiz bağlanardı.
 */
export function livekitSources(host) {
  let h = (host ?? '').trim()
  if (!h) return [`wss://${DEFAULT_LIVEKIT_HOST}`, `https://${DEFAULT_LIVEKIT_HOST}`]
  if (h.includes('://')) h = h.split('://')[1]
  h = h.replace(/\/.*$/, '')
  if (!/^(\*\.)?[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(:\d+)?$/.test(h)) throw new Error('CSP_LIVEKIT_HOST səhvdir (gözlənilən: lk.example.az və ya *.livekit.cloud)')
  return [`wss://${h}`, `https://${h}`]
}

/** `'sha256-…'` mənbəyi (inline <script> üçün). */
export function sha256Source(text) {
  return `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`
}

/** HTML-dəki src-siz <script> bloklarının mətni (CSP hash üçün). */
export function inlineScripts(html) {
  const out = []
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/.test(m[1])) continue
    if (/\btype\s*=\s*["']?application\/(ld\+)?json/i.test(m[1])) continue // məlumat bloku, icra olunmur
    out.push(m[2])
  }
  return out
}

/**
 * Yığılmış JS-də QR oxuyucunun WebAssembly faylının CDN ünvanı (expo-camera → barcode-detector → zxing-wasm).
 * Brauzerdə yerli BarcodeDetector yoxdursa (iPhone Safari, Windows/Linux Chrome, Firefox) wasm oradan yüklənir.
 * Qaytarır: `https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.8/` və ya null.
 */
export function findZxingCdn(jsText) {
  const m = jsText.match(/https:\/\/fastly\.jsdelivr\.net\/npm\/zxing-wasm@(\d+\.\d+\.\d+)\//)
  return m ? `https://fastly.jsdelivr.net/npm/zxing-wasm@${m[1]}/` : null
}

/**
 * Siyasəti qurur.
 * @param {{ supabaseUrl: string, livekitHost?: string, zxingCdn?: string | null, scriptHashes?: string[] }} o
 * @returns {string} bir sətirlik CSP (`; ` ilə ayrılmış direktivlər)
 */
export function buildCsp({ supabaseUrl, livekitHost, zxingCdn = null, scriptHashes = [] }) {
  const [sb, sbWs] = originPair(supabaseUrl)
  const lk = livekitSources(livekitHost)
  const d = [
    ['default-src', ["'self'"]],
    // Skript yalnız öz saytımızdan. 'wasm-unsafe-eval' yalnız WebAssembly-ni (QR oxuyucu) icazə verir, JS eval-ı yox.
    ['script-src', ["'self'", ...scriptHashes, ...(zxingCdn ? ["'wasm-unsafe-eval'"] : [])]],
    // react-native-web, Reanimated və expo-font stilləri işləmə vaxtı <style> ilə yazır: 'unsafe-inline' lazımdır.
    ['style-src', ["'self'", "'unsafe-inline'"]],
    // Profil şəkilləri Supabase Storage-dan; data:/blob: seçilmiş şəklin önizləməsi və MFA QR kodu üçün.
    ['img-src', ["'self'", 'data:', 'blob:', sb]],
    ['font-src', ["'self'"]],
    // API, Auth, Storage (https) və Realtime söhbət (wss); LiveKit canlı dərs (wss + https); QR wasm faylı.
    // blob:/data: yalnız səhifənin öz yaddaşındakı məlumatdır (seçilmiş şəklin oxunması): kənara sorğu deyil.
    ['connect-src', ["'self'", 'blob:', 'data:', sb, sbWs, ...lk, ...(zxingCdn ? [zxingCdn] : [])]],
    ['media-src', ["'self'", 'blob:']],
    // Konspekt PDF-i blob: ünvanı ilə iframe-də açılır (src/components/PdfView.tsx).
    ['frame-src', ["'self'", 'blob:']],
    ['worker-src', ["'self'"]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
    ['manifest-src', ["'self'"]],
  ]
  return d.map(([k, v]) => `${k} ${[...new Set(v)].join(' ')}`).join('; ')
}

/** Atributa yazmaq üçün HTML-escape. */
export function escapeAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
