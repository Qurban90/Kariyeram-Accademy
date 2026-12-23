#!/usr/bin/env node
// Veb yığımından (`npx expo export --platform web`) sonra GitHub Pages üçün son addım:
//   1. index.html-ə CSP <meta> yazır (scripts/web/csp.mjs; Supabase ünvanı EXPO_PUBLIC_SUPABASE_URL-dən).
//   2. Şablondakı öz fayllarımızın kök ünvanlarına (/manifest.webmanifest, /apple-touch-icon.png) alt qovluğu
//      (EXPO_BASE_URL, məs. /Kariyeram-Accademy) əlavə edir; mütləq ünvanları SITE_URL ilə əvəzləyir.
//   3. Açıq səhifələr üçün index.html-in nüsxələri (öz başlığı və canonical-ı ilə): birbaşa açılanda 200 verir.
//   4. 404.html: qalan bütün ünvanlar (girişli ekranlar) tətbiqi yükləyir, amma status 404 və `noindex`-dir.
//   5. robots.txt, sitemap.xml, llms.txt (süni intellekt axtarışı üçün qısa təsvir), .nojekyll.
// İşə salma: node scripts/web/finalize.mjs [dist qovluğu]   (standart: apps/app/dist)
// Mühit: EXPO_PUBLIC_SUPABASE_URL (məcburi), EXPO_BASE_URL, SITE_URL, CSP_LIVEKIT_HOST (məcburi deyil).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildCsp, escapeAttr, findZxingCdn, inlineScripts, sha256Source } from './csp.mjs'

/** Şablona yazılmış istehsal ünvanı (apps/app/public/index.html). SITE_URL fərqlidirsə əvəzlənir. */
export const TEMPLATE_SITE = 'https://qurban90.github.io/Kariyeram-Accademy/'
const BRAND = 'Karyeram Accademy'

/**
 * Birbaşa açılışda 200 verməli ünvanlar. Girişsiz açılan və kənardan keçid verilən səhifələrdir:
 * şərtlər və məxfilik (Google Play, mağaza səhifəsi), hesab silmə (Google Play), giriş (sayt və Instagram keçidi).
 * Girişli ekranlar bura yazılmır: onlar 404.html ilə açılır və axtarışa düşmür.
 */
export const PUBLIC_ROUTES = [
  { path: 'legal/terms', title: 'İstifadə şərtləri', sitemap: true },
  { path: 'legal/privacy', title: 'Məxfilik siyasəti', sitemap: true },
  { path: 'legal/terms-en', title: 'Terms of Use', sitemap: true, lang: 'en' },
  { path: 'legal/privacy-en', title: 'Privacy Policy', sitemap: true, lang: 'en' },
  { path: 'account-delete', title: 'Hesabı silmək', sitemap: true },
  { path: 'sign-in', title: 'Daxil ol', sitemap: false },
]

const normBase = (b) => {
  const s = (b ?? '').trim().replace(/\/+$/, '')
  if (!s) return ''
  return s.startsWith('/') ? s : `/${s}`
}
const normSite = (s) => (s.endsWith('/') ? s : `${s}/`)

/** href="/x" → href="<base>/x" (Expo-nun öz ünvanları artıq bazalıdır, onlara toxunulmur). */
export function applyBase(html, base) {
  if (!base) return html
  return html.replace(/\b(href|src)="\/(?!\/)([^"]*)"/g, (m, attr, p) => (`/${p}`.startsWith(`${base}/`) ? m : `${attr}="${base}/${p}"`))
}

function setTag(html, re, replacement, what) {
  if (!re.test(html)) throw new Error(`index.html-də ${what} tapılmadı (apps/app/public/index.html dəyişib?)`)
  return html.replace(re, replacement)
}

/** Açıq səhifə nüsxəsi: başlıq, og/twitter başlığı, canonical və og:url həmin ünvana. */
export function routeVariant(html, { title, url, lang }) {
  const full = escapeAttr(`${title} · ${BRAND}`)
  let h = setTag(html, /<title>[^<]*<\/title>/, `<title>${full}</title>`, '<title>')
  h = setTag(h, /(<meta property="og:title" content=")[^"]*(")/, `$1${full}$2`, 'og:title')
  h = setTag(h, /(<meta name="twitter:title" content=")[^"]*(")/, `$1${full}$2`, 'twitter:title')
  h = setTag(h, /(<link rel="canonical" href=")[^"]*(")/, `$1${escapeAttr(url)}$2`, 'canonical')
  h = setTag(h, /(<meta property="og:url" content=")[^"]*(")/, `$1${escapeAttr(url)}$2`, 'og:url')
  if (lang) h = setTag(h, /(<html lang=")[^"]*(")/, `$1${lang}$2`, 'html lang')
  return h
}

/** 404.html: canonical/og:url yox (ünvan naməlumdur), axtarışa düşməsin. */
export function notFoundVariant(html) {
  let h = setTag(html, /\s*<link rel="canonical" href="[^"]*" \/>/, '', 'canonical')
  h = setTag(h, /\s*<meta property="og:url" content="[^"]*" \/>/, '', 'og:url')
  return setTag(h, /(<meta charset="utf-8" \/>)/, '$1\n    <meta name="robots" content="noindex" />', 'charset')
}

export function injectCsp(html, csp) {
  if (/http-equiv="Content-Security-Policy"/i.test(html)) throw new Error('index.html-də CSP artıq var (finalize iki dəfə işləyib?)')
  // CSP <meta> ilk skript/stildən əvvəl olmalıdır: ondan əvvəlki elementlərə tətbiq olunmur.
  return setTag(html, /(<meta charset="utf-8" \/>)/, `$1\n    <meta http-equiv="Content-Security-Policy" content="${escapeAttr(csp)}" />`, '<meta charset>')
}

export function robotsTxt(site) {
  return `# Karyeram Accademy. Girişli ekranlar 404.html ilə açılır və orada "noindex" var; botlar onu görsün deyə burada bağlanmır.\nUser-agent: *\nAllow: /\n\nSitemap: ${site}sitemap.xml\n`
}

export function sitemapXml(site) {
  const urls = ['', ...PUBLIC_ROUTES.filter((r) => r.sitemap).map((r) => `${r.path}/`)]
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${escapeAttr(site + u)}</loc></url>`).join('\n')}\n</urlset>\n`
}

/** Süni intellekt axtarış sistemləri üçün qısa, faktlara əsaslanan təsvir (https://llmstxt.org). */
export function llmsTxt(site) {
  return `# ${BRAND}\n\n> Azərbaycanda dövlət qulluğu və magistratura imtahanlarına hazırlıq tətbiqi. Azərbaycan dilindədir, telefonda və brauzerdə işləyir, hazırda pulsuzdur.\n\n`
    + 'Mövzu üzrə testlər, hər cavabdan sonra izah, səhvlərin təkrarı, vaxtlı sınaq və səsli dərslər. Başlamaq üçün qeydiyyatsız qısa test var.\n\n'
    + `## Səhifələr\n\n- [Tətbiq](${site})\n${PUBLIC_ROUTES.filter((r) => r.sitemap).map((r) => `- [${r.title}](${site}${r.path}/)`).join('\n')}\n`
}

function readJs(dist) {
  const dir = join(dist, '_expo/static/js/web')
  if (!existsSync(dir)) return ''
  return readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n')
}

/** Bütün addımlar. Qaytarır: { csp, files } (yazılan fayllar, dist-ə nisbətən). */
export function finalize({ dist, supabaseUrl, baseUrl, siteUrl, livekitHost }) {
  if (!supabaseUrl) throw new Error('EXPO_PUBLIC_SUPABASE_URL verilməyib: CSP-nin connect-src-i qurula bilmir')
  const base = normBase(baseUrl)
  const site = normSite(siteUrl || TEMPLATE_SITE)
  const indexPath = join(dist, 'index.html')
  let html = readFileSync(indexPath, 'utf8')
  if (!/<html lang="az"/.test(html)) throw new Error('index.html apps/app/public/index.html şablonundan yığılmayıb (lang="az" yoxdur)')

  html = applyBase(html, base)
  html = html.split(TEMPLATE_SITE).join(site)
  const scriptHashes = inlineScripts(html).map(sha256Source)
  // QR oxuyucunun wasm ünvanı yığımdan oxunur. Yığımda zxing var, amma ünvan tanınmırsa (kitabxana yeniləndi) dayanırıq:
  // əks halda CSP wasm-ı səssizcə bloklayar və QR oxuyucu yalnız bəzi brauzerlərdə sınardı.
  const js = readJs(dist)
  if (!js) throw new Error('Yığılmış JS tapılmadı (_expo/static/js/web): CSP qurula bilmir')
  const zxingCdn = findZxingCdn(js)
  if (!zxingCdn && /zxing/i.test(js)) throw new Error('Yığımda zxing var, amma wasm CDN ünvanı tanınmadı: scripts/web/csp.mjs findZxingCdn yenilənməlidir')
  const csp = buildCsp({ supabaseUrl, livekitHost, zxingCdn, scriptHashes })
  html = injectCsp(html, csp)

  const files = []
  const write = (rel, text) => {
    const p = join(dist, rel)
    mkdirSync(resolve(p, '..'), { recursive: true })
    writeFileSync(p, text)
    files.push(rel)
  }
  write('index.html', html)
  write('404.html', notFoundVariant(html))
  for (const r of PUBLIC_ROUTES) write(`${r.path}/index.html`, routeVariant(html, { title: r.title, lang: r.lang, url: `${site}${r.path}/` }))
  write('robots.txt', robotsTxt(site))
  write('sitemap.xml', sitemapXml(site))
  write('llms.txt', llmsTxt(site))
  write('.nojekyll', '')
  return { csp, files, scriptHashes }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dist = resolve(process.argv[2] ?? 'apps/app/dist')
  const r = finalize({
    dist,
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    baseUrl: process.env.EXPO_BASE_URL,
    siteUrl: process.env.SITE_URL,
    livekitHost: process.env.CSP_LIVEKIT_HOST,
  })
  console.log(`CSP: ${r.csp}`)
  if (r.scriptHashes.length) console.log(`::warning::index.html-də ${r.scriptHashes.length} inline skript var, hash ilə icazə verildi`)
  console.log(`Yazıldı: ${r.files.join(', ')}`)
}
