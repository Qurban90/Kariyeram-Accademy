// Veb CSP generatoru və yığımdan sonrakı addım (scripts/web/csp.mjs, scripts/web/finalize.mjs).
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildCsp, findZxingCdn, inlineScripts, livekitSources, originPair, sha256Source } from '../../scripts/web/csp.mjs'
import { applyBase, finalize, PUBLIC_ROUTES, TEMPLATE_SITE } from '../../scripts/web/finalize.mjs'

const directives = (csp) => Object.fromEntries(csp.split('; ').map((d) => { const [k, ...v] = d.split(' '); return [k, v] }))

describe('CSP generatoru', () => {
  it('istehsal Supabase ünvanından https + wss', () => {
    expect(originPair('https://abc.supabase.co/')).toEqual(['https://abc.supabase.co', 'wss://abc.supabase.co'])
  })
  it('lokal http ünvanından http + ws (port saxlanır)', () => {
    expect(originPair('http://127.0.0.1:54321')).toEqual(['http://127.0.0.1:54321', 'ws://127.0.0.1:54321'])
  })
  it('http(s) olmayan ünvanı rədd edir', () => {
    expect(() => originPair('ftp://x.y')).toThrow()
  })
  it('LiveKit: boş dəyərdə standart *.livekit.cloud, tam ünvandan host, səhv dəyərdə xəta', () => {
    expect(livekitSources(undefined)).toEqual(['wss://*.livekit.cloud', 'https://*.livekit.cloud'])
    expect(livekitSources('  ')).toEqual(['wss://*.livekit.cloud', 'https://*.livekit.cloud'])
    expect(livekitSources('wss://lk.example.az/')).toEqual(['wss://lk.example.az', 'https://lk.example.az'])
    // Yazılmış, amma səhv dəyər səssizcə standarta qayıtmır (yeridilmə cəhdi də daxil): yığım dayanır.
    expect(() => livekitSources("x'; script-src *")).toThrow(/CSP_LIVEKIT_HOST/)
    expect(() => livekitSources('lk')).toThrow(/CSP_LIVEKIT_HOST/)
  })
  it('skriptlər üçün unsafe-inline və unsafe-eval yoxdur, obyekt bağlıdır', () => {
    const d = directives(buildCsp({ supabaseUrl: 'https://abc.supabase.co' }))
    expect(d['script-src']).toEqual(["'self'"])
    expect(d['object-src']).toEqual(["'none'"])
    expect(d['base-uri']).toEqual(["'self'"])
    expect(d['connect-src']).toEqual(["'self'", 'blob:', 'data:', 'https://abc.supabase.co', 'wss://abc.supabase.co', 'wss://*.livekit.cloud', 'https://*.livekit.cloud'])
    expect(d['img-src']).toContain('https://abc.supabase.co')
    expect(d['frame-src']).toEqual(["'self'", 'blob:'])
    // meta ilə işləməyən direktivlər yazılmır (brauzer konsolda xəta verir)
    expect(d['frame-ancestors']).toBeUndefined()
    expect(d['report-uri']).toBeUndefined()
  })
  it('QR wasm: yalnız tapılan versiyanın yolu və wasm-unsafe-eval', () => {
    const cdn = findZxingCdn('x="https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.8/dist/"+t')
    expect(cdn).toBe('https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.8/')
    const d = directives(buildCsp({ supabaseUrl: 'https://abc.supabase.co', zxingCdn: cdn }))
    expect(d['script-src']).toEqual(["'self'", "'wasm-unsafe-eval'"])
    expect(d['connect-src']).toContain(cdn)
    expect(findZxingCdn('no cdn here')).toBeNull()
  })
  it('inline skriptləri tapır (src-li və JSON bloklarını yox), hash formatı', () => {
    const html = '<script src="/a.js"></script><script>a()</script><script type="application/ld+json">{}</script>'
    expect(inlineScripts(html)).toEqual(['a()'])
    expect(sha256Source('')).toBe("'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='")
  })
})

describe('finalize (yığımdan sonra)', () => {
  let dir
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }) })
  const tpl = readFileSync(new URL('../../apps/app/public/index.html', import.meta.url), 'utf8')
  const fakeExport = () => {
    dir = mkdtempSync(join(tmpdir(), 'fin-'))
    // Expo-nun etdiyi kimi: favicon və skriptlər baza ilə əlavə olunur.
    const html = tpl.replace('</head>', '<link rel="icon" href="/Kariyeram-Accademy/favicon.ico"/></head>')
      .replace('</body>', '<script src="/Kariyeram-Accademy/_expo/static/js/web/entry-1.js" defer></script></body>')
    writeFileSync(join(dir, 'index.html'), html)
    mkdirSync(join(dir, '_expo/static/js/web'), { recursive: true })
    writeFileSync(join(dir, '_expo/static/js/web/entry-1.js'), 'const u="https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.8/dist/"')
    return dir
  }

  it('baza: yalnız bazasız kök ünvanlara əlavə olunur', () => {
    const h = applyBase('<link href="/m.json"><link href="/B/f.ico"><a href="//cdn.x/y"><script src="/B/a.js">', '/B')
    expect(h).toBe('<link href="/B/m.json"><link href="/B/f.ico"><a href="//cdn.x/y"><script src="/B/a.js">')
  })

  it('CSP meta ilk sırada, açıq səhifələr, 404, robots və sitemap', () => {
    const d = fakeExport()
    const r = finalize({ dist: d, supabaseUrl: 'https://abc.supabase.co', baseUrl: '/Kariyeram-Accademy', siteUrl: undefined })
    const index = readFileSync(join(d, 'index.html'), 'utf8')
    expect(index.indexOf('http-equiv="Content-Security-Policy"')).toBeLessThan(index.indexOf('<style'))
    expect(index.indexOf('http-equiv="Content-Security-Policy"')).toBeLessThan(index.indexOf('<script'))
    expect(index).toContain('href="/Kariyeram-Accademy/manifest.webmanifest"')
    expect(index).toContain('href="/Kariyeram-Accademy/apple-touch-icon.png"')
    expect(index).not.toContain('/Kariyeram-Accademy/Kariyeram-Accademy/')
    expect(index).toContain('<html lang="az"')
    expect(r.csp).toContain("'wasm-unsafe-eval'")
    expect(r.scriptHashes).toEqual([])

    const nf = readFileSync(join(d, '404.html'), 'utf8')
    expect(nf).toContain('<meta name="robots" content="noindex" />')
    expect(nf).not.toContain('rel="canonical"')
    expect(nf).toContain('http-equiv="Content-Security-Policy"')

    for (const route of PUBLIC_ROUTES) {
      const h = readFileSync(join(d, route.path, 'index.html'), 'utf8')
      expect(h).toContain(`<link rel="canonical" href="${TEMPLATE_SITE}${route.path}/" />`)
      expect(h).toContain(`<title>${route.title} · Karyeram Accademy</title>`)
      expect(h).toContain(`<html lang="${route.lang ?? 'az'}"`)
      expect(h).toContain('http-equiv="Content-Security-Policy"')
      expect(h).not.toContain('name="robots"')
    }
    const sm = readFileSync(join(d, 'sitemap.xml'), 'utf8')
    expect([...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])).toEqual([
      TEMPLATE_SITE, `${TEMPLATE_SITE}legal/terms/`, `${TEMPLATE_SITE}legal/privacy/`,
      `${TEMPLATE_SITE}legal/terms-en/`, `${TEMPLATE_SITE}legal/privacy-en/`, `${TEMPLATE_SITE}account-delete/`,
    ])
    expect(readFileSync(join(d, 'robots.txt'), 'utf8')).toContain(`Sitemap: ${TEMPLATE_SITE}sitemap.xml`)
    expect(existsSync(join(d, '.nojekyll'))).toBe(true)
    const llms = readFileSync(join(d, 'llms.txt'), 'utf8')
    expect(llms).toMatch(/^# Karyeram Accademy\n\n> /)
    expect(llms).toContain(`(${TEMPLATE_SITE}legal/privacy/)`)
    const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(index)[1])
    expect(ld['@graph'].map((x) => x['@type'])).toEqual(['EducationalOrganization', 'WebApplication'])
  })

  it('başqa sayt ünvanı və kök baza; ikinci dəfə işləmir; Supabase ünvanı məcburidir', () => {
    const d = fakeExport()
    finalize({ dist: d, supabaseUrl: 'http://127.0.0.1:54321', baseUrl: '', siteUrl: 'https://app.example.az' })
    const index = readFileSync(join(d, 'index.html'), 'utf8')
    expect(index).toContain('<link rel="canonical" href="https://app.example.az/" />')
    expect(index).toContain('content="https://app.example.az/og-image.png"')
    expect(index).not.toContain(TEMPLATE_SITE)
    expect(index).toContain('href="/manifest.webmanifest"')
    expect(index).toContain("connect-src 'self' blob: data: http://127.0.0.1:54321 ws://127.0.0.1:54321 ")
    expect(() => finalize({ dist: d, supabaseUrl: 'http://127.0.0.1:54321', baseUrl: '' })).toThrow(/artıq var/)
    expect(() => finalize({ dist: d, supabaseUrl: '', baseUrl: '' })).toThrow(/EXPO_PUBLIC_SUPABASE_URL/)
  })
})
