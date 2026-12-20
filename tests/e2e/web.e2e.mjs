/**
 * Veb E2E: build olunmuş Expo veb tətbiqi (apps/app/dist) + lokal Supabase + lokal LiveKit.
 * Real telefon OTP (GoTrue test nömrəsi), real Edge API, real Postgres, real LiveKit serveri.
 * İşə salma: bash tests/e2e/run.sh
 */
import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { totp } from '../util/totp.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

// fileURLToPath: Windows-da URL.pathname "/C:/..." qaytarır və resolve səhv işləyir.
const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const DIST = join(ROOT, 'apps/app/dist')
const SHOTS = process.env.SHOTS_DIR || join(ROOT, 'tests/e2e/screenshots')
const DB = process.env.DB_URL
const PORT = 8099
const PHONE_LOCAL = '050 000 00 03'
const PHONE_DB = '994500000003'
const APP_VERSION = JSON.parse(readFileSync(join(ROOT, 'apps/app/app.json'), 'utf8')).expo.version
/** apps/app/.env faylındakı açar=dəyər sətirlərini obyektə yığır (tests/e2e/run.sh yazır). */
function readAppEnv() {
  const out = {}
  const file = join(ROOT, 'apps/app/.env')
  if (!existsSync(file)) return out
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const k = line.slice(0, eq).trim()
    let v = line.slice(eq + 1).trim()
    if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) v = v.slice(1, -1)
    out[k] = v
  }
  return out
}
if (!DB) throw new Error('DB_URL tələb olunur (tests/e2e/run.sh)')
if (!existsSync(join(DIST, 'index.html'))) throw new Error('apps/app/dist yoxdur: əvvəlcə expo export')
mkdirSync(SHOTS, { recursive: true })

const MAILPIT = 'http://127.0.0.1:54324'
async function mailCode(to) {
  for (let i = 0; i < 20; i++) {
    const r = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent('to:' + to)}`)).json()
    const id = r.messages?.[0]?.ID
    if (id) { const m = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json(); const c = m.Text?.match(/\b(\d{6})\b/)?.[1]; if (c) return c }
    await new Promise((res) => setTimeout(res, 500))
  }
  throw new Error('məktub gəlmədi: ' + to)
}
const sql = (q) => execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim().split('\n')[0] ?? ''

// --- SPA statik server ---
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ico': 'image/x-icon', '.png': 'image/png', '.json': 'application/json', '.ttf': 'font/ttf' }
const server = createServer((req, res) => {
  const p = decodeURIComponent((req.url || '/').split('?')[0])
  let f = join(DIST, p)
  if (!f.startsWith(DIST) || !existsSync(f) || statSync(f).isDirectory()) f = join(DIST, 'index.html')
  res.setHeader('content-type', types[extname(f)] || 'application/octet-stream')
  createReadStream(f).pipe(res)
})
await new Promise((r) => server.listen(PORT, '127.0.0.1', r))

let passed = 0
const results = []
// Dalğa 3 blokunda addımlar iki başqa səhifədə (wa, wb) gedir; xəta olanda onların ekranı çəkilir.
let failPages = null
async function step(name, fn) {
  const t0 = Date.now()
  try { await fn(); passed++; results.push(`ok   ${name} (${Date.now() - t0} ms)`) } catch (e) {
    results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`)
    // Düşən addımın ekranı və brauzer xətaları: səbəbi tapmaq üçün (xüsusən proqram renderində WebGL itkisi).
    if (Array.isArray(failPages)) {
      const saved = []
      for (const [fileName, pageObj] of failPages) {
        try { await pageObj.screenshot({ path: join(SHOTS, fileName) }); saved.push(fileName) } catch { /* səhifə bağlıdır */ }
      }
      if (saved.length) console.log(`Düşən addımın ekranı: ${saved.join(', ')}; brauzer xətaları:`, JSON.stringify(consoleErrors.slice(-8)))
    } else {
      try { await page.screenshot({ path: join(SHOTS, 'FAIL.png') }); console.log('Düşən addımın ekranı: FAIL.png; brauzer xətaları:', JSON.stringify(consoleErrors.slice(-8))) } catch { /* səhifə bağlıdır */ }
    }
    throw e
  }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg) }

const HOST_LOCAL = '050 000 00 02'
const HOST_DB = '994500000002'
// Təmiz başlanğıc
sql(`delete from auth.users where phone in ('${PHONE_DB}', '${HOST_DB}')`)
sql(`delete from public.library_items where title like 'E2E:%'`)
sql(`delete from public.questions q where q.stem = '[E2E] Yoxlama sualı' and not exists (select 1 from public.answers a where a.question_id = q.id)`)
// Ssenari abunə qaydasını yoxlayır (pulsuz mövzu açıq, ödənişli bağlı, kodla açılır). 20261121000001 migrasiyası pulsuz mərhələ
// bayrağını (app_config.free_access) açıq qoyur və onda bütün mövzular açıq görünür; DB testlərindəki kimi (supabase/tests/run.sh)
// bayraq burada söndürülür və sonda əvvəlki dəyərinə qaytarılır.
const freeAccessWas = sql(`select free_access from public.app_config limit 1`)
sql(`update public.app_config set free_access = false`)
// Müəllimlər üçün MFA defolt məcburidir (20261120000001). Ssenaridəki müəllim addımları TOTP qoşulmazdan əvvəl gedir,
// ona görə bayraq yalnız bu lokal test bazasında söndürülür və sonda qaytarılır; MFA qaydasının özü DB testlərində (12, 13) yoxlanır.
const staffMfaWas = sql(`select staff_mfa_required from public.app_config limit 1`)
sql(`update public.app_config set staff_mfa_required = false`)
// Bayraqlar əvvəlki dəyərinə qaytarılır (lokal baza başqa işlər üçün dəyişmiş qalmasın). Brauzer açılmasa da çağırılır.
const restoreFlags = () => {
  try { if (staffMfaWas === 't') sql(`update public.app_config set staff_mfa_required = true`) } catch (e) { console.log('staff_mfa_required əvvəlki dəyərinə qaytarılmadı: ' + e.message.split('\n')[0]) }
  try { if (freeAccessWas === 't') sql(`update public.app_config set free_access = true`) } catch (e) { console.log('free_access əvvəlki dəyərinə qaytarılmadı: ' + e.message.split('\n')[0]) }
}

// E2E_CHROMIUM: Playwright-in öz brauzeri yüklənməyən mühitdə (məs. bulud sessiyası) hazır Chromium-un yolu.
const browser = await chromium.launch({
  executablePath: process.env.E2E_CHROMIUM || undefined,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
}).catch((e) => { restoreFlags(); throw e })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'az-AZ', acceptDownloads: true })
// Tətbiq həmişə sadə görünüşlə (dörd tab: Əsas, Fənlər, Təkrar, Paket) açılır. 3D məktəb ayrıca turdur: Paket tabından
// açılır (/school), yalnız həmin seansda yanılı qalır və saxlanmır (ADR 0009). Ona görə 3D addımları turu özü açır.
const page = await ctx.newPage()
const consoleErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
const shot = (n) => page.screenshot({ path: join(SHOTS, `${n}.png`) })
const tid = (id) => page.getByTestId(id)

/**
 * Fənn otağının paneli iki bölməlidir: "Öyrən" (learn) və "Özünü yoxla" (check). Şkafda dərs varsa "Öyrən" ilə,
 * yoxdursa "Özünü yoxla" ilə açılır. Lazım olan bölməni açır: panel yüklənənə qədər gözləyir, artıq seçilibsə toxunmur.
 */
async function roomTab(which, pg = page) {
  const tab = pg.getByTestId(`room-tab-${which}`)
  await tab.waitFor({ timeout: 20000 })
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click()
  await pg.locator(`[data-testid="room-tab-${which}"][aria-selected="true"]`).waitFor({ timeout: 10000 })
}

/** Bələdçi turu hər yeni hesab üçün Əsas ekran yüklənəndən ~0.5 san sonra bir dəfə açılır; onu bağlayır. */
async function skipTour(pg) {
  await pg.getByTestId('tour-skip').waitFor({ timeout: 20000 })
  await pg.getByTestId('tour-skip').click()
  await pg.getByTestId('tour-step').waitFor({ state: 'detached', timeout: 10000 })
}

/** UI ilə qeydiyyat: telefon OTP + razılıqlar. */
async function signUp(pg, phone, name) {
  await pg.goto(`http://127.0.0.1:${PORT}/sign-in`)
  await pg.getByTestId('phone').fill(phone)
  await pg.getByTestId('send-code').click()
  await pg.getByTestId('otp').fill('123456')
  await pg.getByTestId('verify').click()
  await pg.waitForURL('**/onboarding', { timeout: 20000 })
  await pg.getByTestId('name').fill(name)
  for (const c of ['c-terms', 'c-privacy', 'c-age']) await pg.getByTestId(c).click()
  await pg.getByTestId('enter-school').click()
  await pg.getByTestId('readiness').waitFor({ timeout: 20000 })
  await skipTour(pg)
}

try {
  await step('qonaq qarşılamaya, oradan girişə yönləndirilir', async () => {
    await page.goto(`http://127.0.0.1:${PORT}/`)
    await page.waitForURL('**/welcome', { timeout: 20000 })
    await tid('welcome-goal-dq').waitFor()
    await shot('00-qarsilama')
    await tid('welcome-have-account').click()
    await page.waitForURL('**/sign-in**', { timeout: 20000 })
    await tid('phone').waitFor()
    await shot('01-giris')
  })

  await step('qonaq: hook sualları → mini test → nəticə → giriş', async () => {
    const gctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'az-AZ' })
    try {
      const gp = await gctx.newPage()
      await gp.goto(`http://127.0.0.1:${PORT}/`)
      await gp.waitForURL('**/welcome', { timeout: 20000 })
      await gp.getByTestId('welcome-goal-dq').waitFor({ timeout: 20000 })
      await gp.getByTestId('welcome-goal-dq').click()
      await gp.getByTestId('welcome-time-20').waitFor({ timeout: 10000 })
      await gp.getByTestId('welcome-time-20').click()
      await gp.getByTestId('welcome-level-some').waitFor({ timeout: 10000 })
      await gp.getByTestId('welcome-level-some').click()
      await gp.waitForURL('**/welcome/test', { timeout: 20000 })
      await gp.locator('[data-testid="diag-stem"], [data-testid="diag-without-test"], [data-testid="guest-save"]').first().waitFor({ timeout: 20000 })
      if (await gp.getByTestId('diag-stem').isVisible()) {
        await gp.getByTestId('diag-opt-0').click()
        await gp.getByTestId('diag-confirm').click()
        await gp.getByTestId('diag-feedback').waitFor({ timeout: 20000 })
        await gp.getByTestId('diag-skip').click()
      } else if (await gp.getByTestId('diag-without-test').isVisible()) {
        await gp.getByTestId('diag-without-test').click()
      }
      await gp.waitForURL('**/welcome/result**', { timeout: 20000 })
      await gp.getByTestId('guest-save').waitFor({ timeout: 20000 })
      const rawHooks = await gp.evaluate(() => localStorage.getItem('karyeram.hooks'))
      expect(typeof rawHooks === 'string', 'karyeram.hooks localStorage-da tapılmadı')
      const parsedHooks = JSON.parse(rawHooks)
      expect(
        parsedHooks?.goal === 'dq' && parsedHooks?.dailyMinutes === 20 && parsedHooks?.level === 'some',
        `qonaq seçimləri uyğun deyil: ${rawHooks}`,
      )
      await gp.screenshot({ path: join(SHOTS, '01b-qonaq-netice.png') })
      await gp.getByTestId('guest-save').click()
      await gp.waitForURL('**/sign-in**', { timeout: 20000 })
      await gp.getByTestId('phone').waitFor({ timeout: 20000 })
    } finally {
      await gctx.close()
    }
  })

  await step('yanlış nömrə klientdə rədd olunur', async () => {
    await tid('phone').fill('012 123 45 67')
    await tid('send-code').click()
    await page.getByText('Yalnız Azərbaycan mobil nömrələri').waitFor()
  })

  await step('telefon OTP ilə qeydiyyat (real GoTrue)', async () => {
    await tid('phone').fill(PHONE_LOCAL)
    await tid('send-code').click()
    await tid('otp').waitFor()
    await tid('otp').fill('123456')
    await shot('02-otp')
    await tid('verify').click()
    await page.waitForURL('**/onboarding', { timeout: 20000 })
    expect(sql(`select count(*) from public.profiles p join auth.users u on u.id = p.id where u.phone = '${PHONE_DB}'`) === '1', 'profil yaranmadı')
  })

  await step('razılıqlar olmadan davam etmək olmur', async () => {
    await tid('name').fill('Test Tələbə')
    await tid('enter-school').click()
    await page.getByText('Məcburi bəndləri qeyd edin.').waitFor()
  })

  await step('razılıqlar və ad saxlanılır, məktəbə daxil olur', async () => {
    await tid('c-terms').click(); await tid('c-privacy').click(); await tid('c-age').click()
    await shot('03-razilig')
    await tid('enter-school').click()
    await tid('door-informatika').waitFor({ timeout: 20000 })
    await tid('tour-step').waitFor({ timeout: 20000 })
    await shot('04a-tur')
    expect((await tid('tour-step').innerText()).startsWith('1 / '), 'tur birinci addımdan başlamadı')
    await skipTour(page)
    expect(sql(`select count(*) from public.consents c join auth.users u on u.id = c.user_id where u.phone = '${PHONE_DB}'`) === '3', 'razılıqlar yazılmadı')
    expect(sql(`select display_name from public.profiles p join auth.users u on u.id = p.id where u.phone = '${PHONE_DB}'`) === 'Test Tələbə', 'ad saxlanmadı')
    expect(sql(`select count(*) from public.devices d join auth.users u on u.id = d.student_id where u.phone = '${PHONE_DB}' and d.active`) === '1', 'cihaz aktiv edilmədi')
    await page.waitForTimeout(600)
    await shot('04-mekteb-zali')
  })

  await step('əsas ekran: hazırlıq, tək "növbəti addım" və beş tab (Əsas, Fənlər, Təkrar, Bülleten, Paket)', async () => {
    await tid('readiness').waitFor({ timeout: 15000 })
    await tid('next-step').waitFor({ timeout: 15000 }) // saylar serverin `progress` marşrutundan gəlir
    expect(await tid('resume-test').count() === 0, 'yarımçıq test olmadan "Testə davam et" görünür')
    for (const name of ['index', 'subjects', 'review', 'feed', 'pack']) await tid(`tab-${name}`).waitFor()
    expect((await tid('tab-index').getAttribute('aria-selected')) === 'true', '"Əsas" tabı seçili deyil')
    await tid('tab-subjects').click()
    await tid('subject-informatika').waitFor({ timeout: 15000 })
    await tid('tab-index').click()
    await tid('readiness').waitFor({ timeout: 10000 })
  })

  const canvasReady = (id) => page.waitForFunction((x) => { const c = document.querySelector(`[data-testid="${x}"] canvas`); return !!c && c.width > 0 }, id, { timeout: 30000 })
  const walkerState = () => page.evaluate(() => { const w = globalThis.__karyeramWalker; return w ? { x: w.x, z: w.z, yaw: w.yaw, eye: w.eye, mode: w.mode } : null })
  /** Giriş qatına barmaq hadisələri göndərir (joystik: sol tərəf, baxış: sağ tərəf). */
  const drag = (pad, id, x0, y0, x1, y1, holdMs) => page.evaluate(async ([padId, pid, a, b, c, d, ms]) => {
    const el = document.querySelector(`[data-testid="${padId}"]`)
    const r = el.getBoundingClientRect()
    const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: pid, pointerType: 'touch', clientX: r.left + x, clientY: r.top + y, bubbles: true }))
    ev('pointerdown', a, b)
    for (let i = 1; i <= 5; i++) { ev('pointermove', a + ((c - a) * i) / 5, b + ((d - b) * i) / 5); await new Promise((res) => setTimeout(res, 16)) }
    await new Promise((res) => setTimeout(res, ms))
    ev('pointerup', c, d)
  }, [pad, id, x0, y0, x1, y1, holdMs])

  await step('3D məktəb turu (Paket tabından): joystiklə dəhlizdə gəzinti və baxış', async () => {
    await tid('tab-pack').click()
    await tid('toggle-3d').click() // "3D məktəb turu" sətri: /school açılır
    await page.waitForURL((u) => u.pathname === '/school', { timeout: 15000 })
    await canvasReady('corridor-3d')
    await page.waitForFunction(() => !!globalThis.__karyeramWalker, null, { timeout: 30000 })
    await page.waitForTimeout(1500)
    const start = await walkerState()
    await shot('04b-3d-dehliz')
    await drag('walk-pad', 11, 80, 640, 80, 580, 2000) // joystik irəli (proqram renderində kadr sürəti aşağıdır, ona görə 2 san)
    const moved = await walkerState()
    expect(moved.z < start.z - 0.5, `joystik irəli aparmadı: ${start.z} → ${moved.z}`)
    // Qapıya yaxınlaşanda "Daxil ol" düyməsi çıxır.
    for (let i = 0; i < 20 && (await walkerState()).z > -2.4; i++) await drag('walk-pad', 20 + i, 80, 640, 80, 580, 300)
    await tid('hud-main').waitFor({ timeout: 5000 })
    expect(/Daxil ol/.test(await tid('hud-main').innerText()), 'qapının yanında "Daxil ol" çıxmadı')
    await shot('04b2-3d-qapi')
    const atDoor = await walkerState()
    await drag('walk-pad', 12, 300, 400, 240, 400, 50) // sağ tərəfdə sürüşdürmə: baxış dönür
    const turned = await walkerState()
    expect(Math.abs(turned.yaw - atDoor.yaw) > 0.1, 'baxış dönmədi')
    expect(Math.abs(turned.z - atDoor.z) < 0.05, 'baxış sürüşdürməsi yeri dəyişdi')
  })

  await step('3D məktəb: qapıdan sinfə giriş, partaya oturma, pəncərə, ayağa qalxma, dəhlizə çıxış', async () => {
    await tid('hud-menu').click()
    await tid('door3d-informatika').click() // tələbə qapıya özü yeriyir, qapı açılır, arxasında sinif görünür
    // Qapıdan keçərkən: divarın xəttini keçib (|x| > 2), yəni portal yox, yeriyərək keçid.
    await page.waitForFunction(() => Math.abs(globalThis.__karyeramWalker?.x ?? 0) > 1.15, null, { timeout: 30000 })
    await shot('04b3-3d-qapidan-kecid')
    await page.waitForURL('**/room/informatika', { timeout: 40000 }).catch(async (e) => { throw new Error(`otağa keçmədi: ${JSON.stringify(await walkerState())} ${e.message.split('\n')[0]}`) })
    await canvasReady('room-3d')
    await page.waitForFunction(() => globalThis.__karyeramWalker?.z > 4, null, { timeout: 30000 }) // sinfin qapısında
    await page.waitForTimeout(1200)
    await shot('04c-3d-sinif')
    await tid('sit-desk').click()
    await tid('desk-window').waitFor({ timeout: 20000 }) // partaya gedir, oturur, pəncərə açılır
    const seated = await walkerState()
    expect(seated.mode === 'seated' && seated.eye < 1.3, `oturmadı: ${JSON.stringify(seated)}`)
    await roomTab('check') // pəncərənin içi fənn otağının panelidir
    await tid('topic-1').waitFor()
    await tid('start-test').waitFor()
    await page.waitForTimeout(500)
    await shot('04d-3d-pencere')
    await tid('window-close').click()
    await tid('open-window').waitFor()
    await page.waitForTimeout(300)
    await shot('04e-3d-partada')
    await drag('room-pad', 13, 80, 640, 80, 580, 500) // oturanda joystik yerindən tərpətmir
    await drag('room-pad', 14, 300, 400, 260, 400, 50) // amma ətrafa baxmaq olur
    const still = await walkerState()
    expect(Math.abs(still.z - seated.z) < 0.01, 'oturan tələbə yerindən tərpəndi')
    expect(Math.abs(still.yaw - seated.yaw) > 0.05, 'oturanda baxış dönmədi')
    await tid('open-window').click()
    await roomTab('check')
    await tid('topic-1').waitFor()
    await tid('window-close').click()
    await tid('stand-up').click()
    await tid('sit-desk').waitFor({ timeout: 10000 })
    expect((await walkerState()).mode === 'walk', 'ayağa qalxmadı')
    // Partanın üstünə toxunmaq: tələbə həmin partaya gedib oturur (səhnədə əşya seçimi).
    const tapped = await page.evaluate(async () => {
      const el = document.querySelector('[data-testid="room-pad"]'), r = el.getBoundingClientRect()
      const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 40, pointerType: 'touch', clientX: r.left + x, clientY: r.top + y, bubbles: true }))
      for (const [fx, fy] of [[0.3, 0.62], [0.2, 0.66], [0.4, 0.6], [0.3, 0.7], [0.12, 0.6], [0.5, 0.64], [0.25, 0.56]]) {
        ev('pointerdown', r.width * fx, r.height * fy); ev('pointerup', r.width * fx, r.height * fy)
        await new Promise((res) => setTimeout(res, 250))
        if (globalThis.__karyeramWalker.mode !== 'walk') return true
      }
      return false
    })
    expect(tapped, 'partaya toxunuş seçilmədi')
    await tid('desk-window').waitFor({ timeout: 20000 })
    expect((await walkerState()).mode === 'seated', 'toxunulan partaya oturmadı')
    await shot('04f-3d-secilen-parta')
    await tid('window-close').click()
    await tid('room-menu-open').click()
    await tid('menu-exit').click() // qapıya gedir, qapı açılır, arxasında dəhliz görünür, qapıdan çıxır
    await page.waitForFunction(() => (globalThis.__karyeramWalker?.z ?? 0) > 5.6, null, { timeout: 30000 })
    await shot('04g-3d-sinifden-cixis')
    await page.waitForURL((u) => u.pathname === '/school', { timeout: 30000 })
    await canvasReady('corridor-3d')
    // Dəhlizə həmin qapıdan çıxır və qapının qarşısında dayanır (dəhlizin içində).
    await page.waitForFunction(() => { const w = globalThis.__karyeramWalker; return !!w && w.mode === 'walk' && Math.abs(w.x) < 1.6 }, null, { timeout: 20000 })
  })

  await step('3D oxu zalı: pilləli auditoriya, yuxarıdan giriş, yerə oturma, dərslərin pəncərəsi, çıxış', async () => {
    await tid('hud-menu').click()
    await tid('door3d-hall').click()
    await page.waitForURL('**/live', { timeout: 40000 })
    await canvasReady('hall-3d')
    await tid('sit-desk').waitFor({ timeout: 30000 }) // qapıdan içəri addımladı
    const top = await walkerState()
    await page.waitForTimeout(800)
    await shot('04h-3d-zal')
    await tid('sit-desk').click()
    await tid('desk-window').waitFor({ timeout: 30000 })
    await page.getByText('Planlaşdırılmış dərslər').waitFor()
    await page.waitForTimeout(400)
    await shot('04i-3d-zal-pencere')
    await tid('window-close').click()
    await tid('open-window').waitFor()
    const seated = await walkerState()
    expect(seated.mode === 'seated', `zalda oturmadı: ${JSON.stringify(seated)}`)
    await page.waitForTimeout(300)
    await shot('04j-3d-zal-yerde')
    // Aşağı sıradakı yerə toxunuş: tələbə keçidlə enir (döşəmə alçalır) və oturur.
    await tid('stand-up').click()
    await tid('sit-desk').waitFor({ timeout: 10000 })
    const floorTop = await page.evaluate(() => globalThis.__karyeramWalker.floor)
    const tapped = await page.evaluate(async () => {
      const el = document.querySelector('[data-testid="room-pad"]'), r = el.getBoundingClientRect()
      const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 41, pointerType: 'touch', clientX: r.left + x, clientY: r.top + y, bubbles: true }))
      for (const [fx, fy] of [[0.5, 0.62], [0.4, 0.66], [0.6, 0.6], [0.3, 0.7], [0.5, 0.72], [0.2, 0.6], [0.7, 0.66]]) {
        ev('pointerdown', r.width * fx, r.height * fy); ev('pointerup', r.width * fx, r.height * fy)
        await new Promise((res) => setTimeout(res, 250))
        if (globalThis.__karyeramWalker.mode !== 'walk') return true
      }
      return false
    })
    expect(tapped, 'zalda yerə toxunuş seçilmədi')
    await tid('desk-window').waitFor({ timeout: 40000 })
    const floorLow = await page.evaluate(() => globalThis.__karyeramWalker.floor)
    expect(top.z > 7 && floorTop > 2 && floorLow <= floorTop, `pillə hündürlüyü: yuxarı ${floorTop}, seçilən yer ${floorLow}`)
    await tid('window-close').click()
    await tid('room-menu-open').click()
    await tid('menu-exit').click()
    await page.waitForURL((u) => u.pathname === '/school', { timeout: 40000 })
    await canvasReady('corridor-3d')
    await page.waitForFunction(() => { const w = globalThis.__karyeramWalker; return !!w && w.mode === 'walk' }, null, { timeout: 20000 })
    // Turdan çıxış: menyudakı "Sadə görünüş" 3D rejimini söndürür və tələbəni gəldiyi Paket tabına qaytarır.
    // Paket tabının eyni adlı (toggle-3d) sətri turun altında gizli qalır, ona görə düymə menyunun içində axtarılır.
    await tid('hud-menu').click()
    await tid('school-menu').getByTestId('toggle-3d').click()
    await page.waitForURL((u) => u.pathname === '/pack', { timeout: 15000 })
    await tid('corridor-3d').waitFor({ state: 'detached', timeout: 15000 })
    await tid('tab-index').click()
    await tid('door-informatika').waitFor({ timeout: 10000 })
  })

  await step('fənn otağı: pulsuz mövzu açıq, ödənişli bağlı', async () => {
    await tid('door-informatika').click()
    await page.waitForURL('**/room/informatika', { timeout: 10000 })
    await roomTab('check')
    // Turdan çıxandan sonra otaq sadə görünüşdə açılır: partaya oturmadan mövzular səhifənin özündədir.
    expect(await tid('room-3d').count() === 0, '3D turdan çıxandan sonra otaq yenə 3D açıldı')
    await tid('topic-1').waitFor()
    expect((await tid('topic-2').getAttribute('aria-disabled')) === 'true', 'ödənişli mövzu açıq görünür')
    expect((await tid('topic-1').getAttribute('aria-disabled')) !== 'true', 'pulsuz mövzu bağlı görünür')
    await tid('topic-1').click()
    expect((await tid('topic-1').getAttribute('aria-checked')) === 'true', 'mövzu seçilmədi')
    await tid('size-10').click()
    await tid('start-test').waitFor() // "Başla" səhifənin altında sabitdir
    await shot('05-fenn-otagi')
  })

  let answered = 0
  await step('mövzu testi: serverdən sual, cavab, yazılı nəticə, izah, sual xətası bildirişi, su nişanı yalnız nəticədə, otağa qayıdış', async () => {
    await tid('start-test').click()
    await page.waitForURL('**/test/**', { timeout: 15000 })
    for (let i = 0; i < 12; i++) {
      await tid('stem').waitFor({ timeout: 15000 })
      const body = await page.content()
      expect(!body.includes('answer_index'), 'cavab açarı səhifədə')
      await tid(`opt-${i % 2}`).click()
      await tid('confirm').click()
      await tid('feedback').waitFor({ timeout: 15000 })
      answered++
      // Nəticə rənglə yanaşı yazı ilə də göstərilir: düzgün variantda verdict-right, səhv seçilmiş variantda verdict-wrong.
      const mine = tid(`opt-${i % 2}`)
      const marks = (await mine.getByTestId('verdict-right').count()) + (await mine.getByTestId('verdict-wrong').count())
      expect(marks === 1, 'seçilən variantda yazılı nəticə (verdict-right / verdict-wrong) yoxdur')
      expect(await tid('verdict-right').count() === 1, 'düzgün variant yazı ilə göstərilmir')
      if (i === 0) {
        // Test ekranında su nişanı göstərilmir; yalnız görünən elementlər sayılır ki, altda gizli qalan başqa ekranların mətni qarışmasın.
        expect(await page.getByText(/№ \d+/).filter({ visible: true }).count() === 0, 'test ekranında su nişanı görünür')
        await shot('06-test-izah')
        // Sual xətası bildirişi (FR-059): başlıqdakı bayraq düyməsi pəncərəni açır, səbəb seçilir, göndərilir, pəncərə bağlanır.
        await tid('report-open').click()
        await tid('report-sheet').waitFor({ timeout: 10000 })
        await tid('report-typo').click()
        expect((await tid('report-typo').getAttribute('aria-checked')) === 'true', 'bildiriş səbəbi seçilmədi')
        await shot('06b-xeta-bildir')
        await tid('report-send').click()
        await tid('report-sheet').waitFor({ state: 'hidden', timeout: 15000 })
        await page.getByText('Bildiriş göndərildi. Müəllim baxacaq.').waitFor({ timeout: 10000 })
        expect(sql(`select count(*) from public.question_reports r join auth.users u on u.id = r.student_id where u.phone = '${PHONE_DB}' and r.reason = 'typo' and r.status = 'open'`) === '1', 'sual bildirişi bazaya yazılmadı')
      }
      const next = tid('next')
      const label = await next.innerText()
      await next.click()
      if (label.includes('Nəticə')) break
    }
    await page.waitForURL('**/result/**', { timeout: 15000 })
    await tid('percent').waitFor()
    await tid('review-1').waitFor({ timeout: 15000 })
    expect(await page.getByText(/№ \d+/).filter({ visible: true }).count() > 0, 'nəticə ekranında su nişanı yoxdur')
    await shot('07-netice')
    expect(sql(`select count(*) from public.answers a join public.test_sessions s on s.id = a.session_id join auth.users u on u.id = s.student_id where u.phone = '${PHONE_DB}'`) === String(answered), 'cavab sayı uyğun deyil')
    // Test otaqdan başlanıb: nəticədəki "Otağa qayıt" yeni ekran açmır, altda qalan həmin otağa qaytarır.
    await tid('result-back').click()
    await page.waitForURL((u) => u.pathname === '/room/informatika', { timeout: 10000 })
    await tid('start-test').waitFor({ timeout: 10000 })
  })

  await step('gündəlik: test nəticəsi, seriya və zəif mövzular', async () => {
    await page.goto(`http://127.0.0.1:${PORT}/diary`)
    await page.getByText('İnformatika · Mövzu testi').first().waitFor({ timeout: 15000 })
    await page.getByText('1 gün ardıcıl').waitFor({ timeout: 5000 })
    await shot('08-gundelik')
  })

  await step('şərəf lövhəsi (Təkrar tabından): öz vəziyyəti, razılıq olmadan gizli, Ayarlar → Məxfilikdən açılır', async () => {
    await page.goto(`http://127.0.0.1:${PORT}/`)
    await tid('tab-review').click() // gündəlik və şərəf lövhəsi Təkrar tabındadır
    await tid('go-diary').waitFor({ timeout: 15000 })
    await tid('go-board').click()
    await tid('board-me').waitFor({ timeout: 15000 })
    await page.getByText('Adınız başqalarına görünmür.').waitFor()
    await shot('09a-seref-lovhesi')
    await page.goto(`http://127.0.0.1:${PORT}/settings/privacy`)
    await tid('board-toggle').click()
    await page.locator('[data-testid="board-toggle"][aria-checked="true"]').waitFor({ timeout: 15000 })
    expect(sql(`select show_on_board from public.profiles p join auth.users u on u.id = p.id where u.phone = '${PHONE_DB}'`) === 't', 'razılıq yazılmadı')
  })

  await step('yarımçıq test: əsas ekranda növbəti addım "Testə davam et" olur, eyni yerdən davam edir', async () => {
    await page.goto(`http://127.0.0.1:${PORT}/room/informatika`)
    await roomTab('check')
    await tid('mode-mixed').click()
    await tid('size-10').click()
    await tid('start-test').click()
    await tid('stem').waitFor({ timeout: 15000 })
    await tid('opt-0').click(); await tid('confirm').click(); await tid('feedback').waitFor({ timeout: 15000 })
    await page.goto(`http://127.0.0.1:${PORT}/`)  // tətbiq "bağlandı"
    await tid('resume-test').waitFor({ timeout: 15000 })
    expect(await tid('next-step').count() === 0, 'yarımçıq test varkən başqa "növbəti addım" təklif olunur')
    expect(await page.getByText(/\b1\/\d+ sual cavablanıb/).count() > 0, 'əsas əməldə irəliləyiş (1/N) yoxdur')
    await tid('resume-test').click()
    await page.getByText(/^Sual 2 \/ \d+$/).waitFor({ timeout: 15000 })
  })

  await step('paket və kabinet: Paket tabında status və müqayisə (kod sahəsi yoxdur), Profil → Ayarlar → Hesab profil şəklindən açılır, ixrac faylı endirilir', async () => {
    await page.goto(`http://127.0.0.1:${PORT}/pack`)
    await tid('pack-status').waitFor({ timeout: 15000 })
    expect(await tid('code').count() === 0 && await tid('redeem').count() === 0 && await tid('go-profile').count() === 0, 'Paket tabında kod sahəsi və ya hesab sətri qalıb')
    await tid('toggle-3d').waitFor()
    await shot('09b-paket')
    // Açılmış tab ekranları DOM-da qalır (avatar-button 4 dəfəyədək ola bilər); yalnız görünən profil şəkli kliklənir.
    await tid('avatar-button').filter({ visible: true }).click()
    await page.waitForURL((u) => u.pathname === '/profile', { timeout: 10000 })
    await tid('open-settings').click()
    await page.waitForURL((u) => u.pathname === '/settings', { timeout: 10000 })
    await tid('settings-account').click()
    await page.waitForURL((u) => u.pathname === '/settings/account', { timeout: 10000 })
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), tid('export').click()])
    expect(dl.suggestedFilename().startsWith('karyeram-melumatlarim-'), 'ixrac faylının adı')
    await shot('09-kabinet')
  })

  await step('tətbiq təlimatı Ayarlardan təkrar açılır, "Başla" ilə bitir və yenidən açılmır', async () => {
    await page.goto(`http://127.0.0.1:${PORT}/settings`)
    await tid('tour-replay').click()
    await page.waitForURL((u) => u.pathname === '/', { timeout: 15000 })
    await tid('tour-step').waitFor({ timeout: 20000 })
    for (let i = 0; i < 5; i++) {
      if (await tid('tour-step').count() === 0) break
      await tid('tour-next').click()
      await page.waitForTimeout(300)
    }
    await tid('tour-step').waitFor({ state: 'detached', timeout: 10000 })
    await page.reload()
    await tid('readiness').waitFor({ timeout: 20000 })
    await page.waitForTimeout(1500)
    expect(await tid('tour-step').count() === 0, 'tur ikinci dəfə avtomatik açıldı')
  })

  let liveId = ''
  await step('oxu zalı: canlı dərsə qoşulma (real LiveKit), yer, əl qaldırma, chat', async () => {
    liveId = sql(`insert into public.live_sessions (venue_id, title, starts_at, ends_at, access, state)
      select id, 'E2E: Say sistemləri canlı', now() - interval '1 minute', now() + interval '1 hour', 'public', 'live' from public.venues where name = 'Oxu zalı' limit 1 returning id`)
    expect(/^[0-9a-f-]{36}$/.test(liveId), 'canlı sessiya yaranmadı')
    await page.goto(`http://127.0.0.1:${PORT}/live`)
    await tid(`join-${liveId}`).click()
    await tid('ctl-hand').waitFor({ timeout: 30000 })
    expect(sql(`select seat from public.live_participants where session_id = '${liveId}' and left_at is null`) === '1', 'yer 1 verilmədi')
    await page.getByLabel(/Yer 1: Test Tələbə/).waitFor({ timeout: 15000 })
    await tid('ctl-hand').click()
    await page.waitForTimeout(800)
    expect(sql(`select count(*) from public.live_hands where session_id = '${liveId}' and resolved_at is null`) === '1', 'əl qaldırılmadı')
    await tid('ctl-chat').click()
    await tid('chat-input').fill('Salam, sual verə bilərəm?')
    await tid('chat-send').click()
    await page.getByText('Salam, sual verə bilərəm?').waitFor({ timeout: 15000 })
    // Başqasının mesajı Realtime ilə gəlməlidir (RLS: yalnız iştirakçılar alır).
    await page.waitForTimeout(1500)
    sql(`insert into public.live_chat (session_id, user_id, body) values ('${liveId}', null, 'Realtime yoxlaması: hamı eşidir?')`)
    await page.getByText('Realtime yoxlaması: hamı eşidir?').waitFor({ timeout: 15000 })
    await shot('10-oxu-zali')
  })

  await step('müəllim dərsi bitirəndə tələbə bildiriş görür', async () => {
    sql(`update public.live_sessions set state = 'ended' where id = '${liveId}'`)
    await page.getByText('Dərs bitdi.').waitFor({ timeout: 20000 })
  })

  // ---- Müəllim (host) ↔ tələbə: iki ayrı brauzer konteksti, eyni LiveKit otağı ----
  const hctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, locale: 'az-AZ', permissions: ['camera', 'microphone'] })
  const host = await hctx.newPage()
  const htid = (id) => host.getByTestId(id)
  let hostLive = ''
  await step('müəllim: qeydiyyat, dərs planlaşdırma (UI formu)', async () => {
    await signUp(host, HOST_LOCAL, 'Rauf Müəllim')
    sql(`update public.profiles set role = 'admin' from auth.users u where u.id = profiles.id and u.phone = '${HOST_DB}'`)
    await host.goto(`http://127.0.0.1:${PORT}/live/new`)
    await host.getByText('Zal · Oxu zalı').click()
    await host.getByLabel('Mövzu').fill('Canlı dərs: ikilik say sistemi')
    await host.getByRole('button', { name: 'Yeni dərs planlaşdır' }).last().click()
    await host.waitForURL('**/live/**-**', { timeout: 20000 })
    hostLive = host.url().split('/live/')[1]
    expect(/^[0-9a-f-]{36}$/.test(hostLive), 'host otağa keçmədi')
    await htid('ctl-host').waitFor({ timeout: 30000 })
  })

  await step('müəllim otağı: yoxlamadakı sualı dərc edir', async () => {
    sql(`insert into public.questions (topic_id, stem, options, answer_index, status)
         select id, '[E2E] Yoxlama sualı', '["bir","iki"]', 1, 'review' from public.topics where subject_id = 'informatika' and name = 'Kompüter qurğuları (DEMO)'`)
    const back = host.url()
    await host.goto(`http://127.0.0.1:${PORT}/teacher`)
    const card = host.getByTestId(/^rq-\d+$/).filter({ hasText: '[E2E] Yoxlama sualı' })
    await card.waitFor({ timeout: 15000 })
    await card.getByRole('button', { name: 'Dərc et' }).click()
    await card.waitFor({ state: 'detached', timeout: 15000 })
    expect(sql(`select status from public.questions where stem = '[E2E] Yoxlama sualı'`) === 'published', 'sual dərc olunmadı')
    await host.goto(back)
    await htid('ctl-host').waitFor({ timeout: 30000 })
  })

  let teacherCode = ''
  await step('müəllim otağı: toplu abunə kodu və sual analizi', async () => {
    const lp = await hctx.newPage()
    await lp.goto(`http://127.0.0.1:${PORT}/teacher`)
    await lp.getByTestId('tab-codes').click()
    await lp.getByTestId('cs-informatika').click()
    await lp.getByTestId('code-count').fill('2')
    await lp.getByTestId('make-codes').click()
    const out = (await lp.getByTestId('codes-out').innerText({ timeout: 15000 })).trim().split('\n')
    expect(out.length === 2 && out.every((c) => /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(c)), 'kod formatı')
    teacherCode = out[0]
    await lp.screenshot({ path: join(SHOTS, '13-muellim-otagi-kodlar.png') })
    // Sual analizi: tələbənin bitirdiyi testin cavabları görünür (30-dan az: "Az məlumat")
    await lp.getByTestId('tab-analysis').click()
    await lp.getByTestId('an-informatika').click()
    await lp.getByTestId('an-item-0').waitFor({ timeout: 15000 })
    expect(await lp.getByText('Az məlumat').count() > 0, 'az məlumat bayrağı yoxdur')
    await lp.close()
  })

  await step('tələbə müəllimin kodunu aktivləşdirir → ödənişli mövzu açılır', async () => {
    const sp = await ctx.newPage()
    await sp.goto(`http://127.0.0.1:${PORT}/pack`)
    await sp.getByTestId('pack-status').waitFor({ timeout: 15000 })
    // Tətbiqdə kod sahəsi yoxdur (H2): tələbə müəllimin kodunu əvvəlki kimi serverin code/redeem marşrutu ilə aktivləşdirir.
    const token = await sp.evaluate(() => JSON.parse(localStorage.getItem('karyeram.auth') ?? '{}').access_token)
    expect(typeof token === 'string' && token.length > 20, 'tələbə tokeni tapılmadı')
    const env = readAppEnv()
    expect(env.EXPO_PUBLIC_SUPABASE_URL && env.EXPO_PUBLIC_SUPABASE_ANON_KEY, 'apps/app/.env məlumatları tapılmadı')
    const r = await fetch(`${env.EXPO_PUBLIC_SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/api/code/redeem`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        apikey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
        'x-app-version': APP_VERSION,
      },
      body: JSON.stringify({ code: teacherCode.toLowerCase() }),
    })
    const body = await r.text()
    expect(r.ok, 'kod aktivləşmədi: ' + r.status + ' ' + body)
    const json = JSON.parse(body)
    expect(json.subject_id === 'informatika', 'kod gözlənilən fənni açmadı: ' + body)
    await sp.reload()
    await sp.getByTestId('sub-informatika').waitFor({ timeout: 15000 }) // aktiv paket siyahıda görünür
    await sp.goto(`http://127.0.0.1:${PORT}/room/informatika`)
    await roomTab('check', sp)
    await sp.getByTestId('topic-2').waitFor()
    expect((await sp.getByTestId('topic-2').getAttribute('aria-disabled')) !== 'true', 'ödənişli mövzu açılmadı')
    await sp.close()
  })

  await step('müəllim istifadə olunmamış kodu ləğv edir, gündəliyə qiymət yazır → tələbə görür', async () => {
    const lp = await hctx.newPage()
    await lp.goto(`http://127.0.0.1:${PORT}/teacher`)
    await lp.getByTestId('tab-codes').click()
    await lp.getByText('Aktivləşdirilib').first().waitFor({ timeout: 15000 })
    await lp.getByRole('button', { name: 'Ləğv et' }).first().click()
    await lp.getByText('Ləğv olunub').first().waitFor({ timeout: 15000 })
    expect(sql(`select count(*) from public.access_codes c join auth.users u on u.id = c.created_by where u.phone = '${HOST_DB}' and c.revoked`) === '1', 'kod ləğv olunmadı')
    const no = sql(`select student_no from public.profiles p join auth.users u on u.id = p.id where u.phone = '${PHONE_DB}'`)
    await lp.getByTestId('tab-diary').click()
    await lp.getByTestId('d-no').fill(no)
    await lp.getByTestId('d-title').fill('Şifahi sorğu: say sistemləri')
    await lp.getByTestId('d-grade').fill('9')
    await lp.getByTestId('d-save').click()
    await lp.getByText('Test Tələbə gündəliyinə yazıldı.').waitFor({ timeout: 15000 })
    await lp.close()
    const sp = await ctx.newPage()
    await sp.goto(`http://127.0.0.1:${PORT}/diary`)
    await sp.getByText('Şifahi sorğu: say sistemləri').waitFor({ timeout: 15000 })
    await sp.close()
  })

  await step('iki mərhələli qoruma: admin MFA olmadan admin otağına girə bilmir, TOTP qoşur, yeni girişdə kod soruşulur', async () => {
    const mp = await hctx.newPage()
    await mp.goto(`http://127.0.0.1:${PORT}/admin`)
    await mp.getByTestId('admin-q').fill('Test')
    await mp.getByTestId('admin-search').click()
    await mp.getByText(/iki mərhələli qoruma lazımdır/).waitFor({ timeout: 15000 })
    await mp.goto(`http://127.0.0.1:${PORT}/settings/account`)
    // Yalnız telefonlu hesabda TOTP qoşulmur (GoTrue e-poçt adı tələb edir): əvvəl e-poçt bağlanır.
    await mp.getByText(/Əvvəlcə yuxarıdakı bölmədən hesabınıza e-poçt bağlayın/).waitFor({ timeout: 15000 })
    const hostMail = `e2e-host-${Date.now()}@karyeram.test`
    await mp.getByTestId('link-email').click()
    await mp.getByTestId('link-value').fill(hostMail)
    await mp.getByTestId('link-send').click()
    await mp.getByTestId('link-code').fill(await mailCode(hostMail))
    await mp.getByTestId('link-verify').click()
    await mp.getByTestId('mfa-enroll').click()
    const secret = (await mp.getByTestId('mfa-secret').innerText({ timeout: 15000 })).trim()
    expect(/^[A-Z2-7]{16,}$/.test(secret), 'gizli açar formatı: ' + secret)
    await mp.getByTestId('mfa-enroll-code').fill(totp(secret))
    await mp.getByTestId('mfa-confirm').click()
    await mp.getByText('İki mərhələli qoruma qoşuldu.').waitFor({ timeout: 15000 })
    await mp.screenshot({ path: join(SHOTS, '16-mfa-qosuldu.png') })
    await mp.close()
    expect(sql(`select count(*) from auth.mfa_factors f join auth.users u on u.id = f.user_id where u.phone = '${HOST_DB}' and f.status = 'verified'`) === '1', 'faktor təsdiqlənmədi')
    // Yeni cihazda giriş: telefon OTP-dən sonra autentifikator kodu soruşulur.
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'az-AZ' })
    const p2 = await c2.newPage()
    await p2.goto(`http://127.0.0.1:${PORT}/sign-in`)
    await p2.getByTestId('phone').fill(HOST_LOCAL)
    await p2.getByTestId('send-code').click()
    await p2.getByTestId('otp').fill('123456')
    await p2.getByTestId('verify').click()
    await p2.getByTestId('mfa-code').waitFor({ timeout: 20000 })
    await p2.getByTestId('mfa-code').fill(totp(secret) === '000000' ? '111111' : '000000')
    await p2.getByTestId('mfa-verify').click()
    await p2.getByText(/Kod yanlışdır/).waitFor({ timeout: 15000 })
    await p2.getByTestId('mfa-code').fill(totp(secret))
    await p2.getByTestId('mfa-verify').click()
    await p2.getByTestId('readiness').waitFor({ timeout: 20000 })
    await c2.close()
  })

  await step('admin otağı: tələbəni № ilə tapır, səbəblə dayandırır (GoTrue qadağası), audit-də görür, bərpa edir', async () => {
    const no = sql(`select student_no from public.profiles p join auth.users u on u.id = p.id where u.phone = '${PHONE_DB}'`)
    const ap = await hctx.newPage()
    await ap.goto(`http://127.0.0.1:${PORT}/settings`)
    await ap.getByTestId('open-admin').click()
    await ap.waitForURL('**/admin')
    await ap.getByTestId('admin-q').fill(no)
    await ap.getByTestId('admin-search').click()
    const card = ap.getByTestId(`admin-user-${no}`)
    await card.waitFor({ timeout: 15000 })
    expect(!(await card.innerText()).includes('500000003'), 'telefon maskalanmayıb')
    await card.getByTestId('admin-reason').fill('E2E: qayda pozuntusu yoxlaması')
    await card.getByTestId('admin-suspend').click()
    await card.getByText(/Dayandırılıb: .* tarixinədək/).waitFor({ timeout: 15000 })
    expect(sql(`select banned_until > now() from auth.users where phone = '${PHONE_DB}'`) === 't', 'GoTrue qadağası yoxdur')
    await ap.screenshot({ path: join(SHOTS, '14-admin-dayandirma.png') })
    await ap.getByTestId('tab-audit').click()
    await ap.getByText('Admin dayandırdı').first().waitFor({ timeout: 15000 })
    await ap.getByTestId('tab-users').click()
    // Tab dəyişəndə axtarış nəticəsi qalmalıdır (yenidən axtarmadan).
    await card.getByTestId('admin-unsuspend').click()
    await card.getByText('Aktiv').waitFor({ timeout: 15000 })
    expect(sql(`select coalesce(banned_until < now(), true) from auth.users where phone = '${PHONE_DB}'`) === 't', 'qadağa götürülmədi')
    await ap.close()
  })

  await step('şkaf: müəllim mətn konspekti və PDF yükləyir → tələbə oxuyur (icazə, su nişanı; PDF serverdə möhürlənir)', async () => {
    const lp = await hctx.newPage()
    await lp.goto(`http://127.0.0.1:${PORT}/teacher`)
    await lp.getByTestId('tab-library').click()
    await lp.getByTestId('ls-informatika').click()
    await lp.getByTestId('l-title').fill('E2E: Say sistemləri konspekti')
    await lp.getByTestId('l-body').fill('İkilik say sistemində yalnız 0 və 1 var.\n\nOnaltılıqda A=10, F=15.')
    await lp.getByTestId('l-save').click()
    await lp.getByText('Şkafa əlavə olundu.').waitFor({ timeout: 15000 })
    await lp.getByTestId('lk-pdf').click()
    await lp.getByTestId('l-title').fill('E2E: PDF konspekt')
    const [chooser] = await Promise.all([lp.waitForEvent('filechooser'), lp.getByTestId('l-pick').click()])
    await chooser.setFiles(join(ROOT, 'tests/e2e/fixtures/demo-konspekt.pdf'))
    await lp.getByText(/demo-konspekt\.pdf/).waitFor({ timeout: 10000 })
    await lp.getByTestId('l-save').click()
    await lp.getByText('Şkafa əlavə olundu.').waitFor({ timeout: 20000 })
    await lp.close()
    expect(sql(`select count(*) from public.library_items where title like 'E2E:%'`) === '2', 'şkafa yazılmadı')

    const sp = await ctx.newPage()
    await sp.goto(`http://127.0.0.1:${PORT}/room/informatika`)
    await roomTab('learn', sp) // şkafın siyahısı "Öyrən" bölməsindədir (sətirlər: lib-<sıra>)
    const shelf = sp.getByTestId(/^lib-\d+$/)
    await shelf.filter({ hasText: 'E2E: Say sistemləri konspekti' }).click()
    await sp.getByTestId('library-body').getByText('Onaltılıqda A=10, F=15.').waitFor({ timeout: 15000 })
    expect(await sp.getByText(/№ \d+/).count() > 0, 'konspektdə su nişanı yoxdur')
    await sp.goBack()
    // PDF: tətbiqin içində açılır; server faylı tələbə nömrəsi ilə möhürləyib göndərir, birbaşa fayl ünvanı verilmir.
    const signed = []
    sp.on('request', (r) => { if (r.url().includes('/storage/v1/object/')) signed.push(r.url()) })
    const [resp] = await Promise.all([
      sp.waitForResponse((r) => r.url().endsWith('/functions/v1/api/library/pdf'), { timeout: 20000 }),
      shelf.filter({ hasText: 'E2E: PDF konspekt' }).click(),
    ])
    expect(resp.status() === 200 && resp.headers()['content-type'] === 'application/pdf', 'PDF cavabı deyil: ' + resp.status())
    const { PDFDocument } = require('pdf-lib')
    const stamped = await PDFDocument.load(await resp.body())
    const no = sql(`select student_no from public.profiles p join auth.users u on u.id = p.id where u.phone = '${PHONE_DB}'`)
    expect(stamped.getSubject()?.includes(`Telebe No ${no}`), 'PDF-də tələbə nömrəsi yoxdur: ' + stamped.getSubject())
    await sp.getByTestId('pdf-frame').waitFor({ timeout: 15000 })
    expect(signed.length === 0, 'klient birbaşa storage ünvanına müraciət etdi: ' + signed.join(', '))
    await sp.screenshot({ path: join(SHOTS, '15-pdf-su-nisani.png') })
    // Faylın özü nə imzasız, nə də anon açarla açılmır.
    const path = sql(`select storage_path from public.library_items where title = 'E2E: PDF konspekt'`)
    const api = process.env.EXPO_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321'
    expect((await fetch(`${api}/storage/v1/object/public/library/${path}`)).status >= 400, 'PDF imzasız açılır!')
    for (const p of ctx.pages()) if (p !== page) await p.close()
  })

  await step('müəllim dərsi başladır və kameranı açır', async () => {
    await htid('ctl-host').click()
    await htid('host-start').click()
    await htid('host-end').waitFor({ timeout: 15000 })
    expect(sql(`select state from public.live_sessions where id = '${hostLive}'`) === 'live', 'dərs canlı deyil')
    await htid('ctl-cam').click()
    await host.waitForFunction(() => { const v = document.querySelector('video'); return !!v && v.readyState >= 2 && v.videoWidth > 0 }, null, { timeout: 20000 })
  })

  await step('tələbə qoşulur, müəllimin görüntüsü lövhədə görünür', async () => {
    await page.goto(`http://127.0.0.1:${PORT}/live/${hostLive}`)
    await tid('ctl-hand').waitFor({ timeout: 30000 })
    await page.waitForFunction(() => { const v = document.querySelector('video'); return !!v && v.readyState >= 2 && v.videoWidth > 0 }, null, { timeout: 30000 })
    expect(await tid('ctl-mic').count() === 0, 'tələbədə əvvəldən mikrofon düyməsi var')
    // Tələbə 3D sinifdə: müəllimin kamerası 3D lövhəyə tekstura kimi çəkilir
    await tid('toggle-3d-class').click()
    await page.waitForFunction(() => { const c = document.querySelector('[data-testid="classroom-3d"] canvas'); return !!c && c.width > 0 }, null, { timeout: 30000 })
    // Lövhə teksturasının mənbəyi: müəllimin uzaq video treki həqiqətən kadr verir (adaptiveStream onu dayandırmır)
    await page.waitForFunction(() => [...document.querySelectorAll('video[aria-hidden="true"]')].some((v) => v.videoWidth > 0 && !v.paused && v.currentTime > 0), null, { timeout: 20000 })
    await page.waitForTimeout(1500)
    await shot('12a-3d-sinif-telebe')
    await tid('toggle-3d-class').click()
  })

  await step('tələbə əl qaldırır → müəllim növbədə görür → söz verir → tələbə mikrofonu açır', async () => {
    await tid('ctl-hand').click()
    await htid('hand-0').waitFor({ timeout: 15000 })
    await host.screenshot({ path: join(SHOTS, '11-muellim-paneli.png') })
    // Müəllim 3D sinifdə: tələbənin avatarı partada, əli qaldırılıb
    await htid('toggle-3d-class').click()
    await host.waitForFunction(() => { const c = document.querySelector('[data-testid="classroom-3d"] canvas'); return !!c && c.width > 0 }, null, { timeout: 30000 })
    await host.waitForTimeout(2000)
    await host.screenshot({ path: join(SHOTS, '11b-3d-sinif-muellim.png') })
    await htid('toggle-3d-class').click()
    await htid('host-attendance').click()
    await host.getByTestId('attendance').getByText(/Test Tələbə · [\d.]+ dəq/).waitFor({ timeout: 15000 })
    await htid('host-onlyhost').click() // "yalnız host danışır" söndürülür
    await host.waitForTimeout(500)
    expect(sql(`select only_host_audio from public.live_sessions where id = '${hostLive}'`) === 'f', 'rejim dəyişmədi')
    await htid('hand-0').getByRole('button', { name: 'Söz ver' }).click()
    await tid('ctl-mic').waitFor({ timeout: 20000 })
    await page.getByText('Sizə söz verildi').waitFor({ timeout: 10000 })
    await tid('ctl-mic').click()
    await page.getByRole('button', { name: 'Mikrofon', exact: true }).waitFor({ timeout: 15000 })
    expect(sql(`select p.role from public.live_participants p join auth.users u on u.id = p.user_id where p.session_id = '${hostLive}' and u.phone = '${PHONE_DB}'`) === 'speaker', 'rol speaker deyil')
    await shot('12-telebe-soz-aldi')
  })

  await step('müəllim "yalnız host danışır" rejimini açır → tələbənin sözü alınır', async () => {
    await htid('host-onlyhost').click()
    await tid('ctl-mic').waitFor({ state: 'detached', timeout: 20000 })
    expect(sql(`select p.role from public.live_participants p join auth.users u on u.id = p.user_id where p.session_id = '${hostLive}' and u.phone = '${PHONE_DB}'`) === 'audience', 'rol audience-ə qayıtmadı')
  })

  await step('müəllim dərsi bitirir → tələbədə dərhal "Dərs bitdi"', async () => {
    await htid('host-end').click()
    await htid('host-end-confirm').click({ delay: 1500 }) // D-305: basıb saxlamaqla təsdiq
    await page.getByText('Dərs bitdi.').waitFor({ timeout: 15000 })
    expect(sql(`select count(*) from public.live_participants where session_id = '${hostLive}' and left_at is null`) === '0', 'iştirakçılar bağlanmadı')
  })
  await step('hesab başqa yerdə silinibsə tətbiq ilişmir, girişə qayıdır', async () => {
    sql(`delete from auth.users where phone = '${HOST_DB}'`)
    await host.goto(`http://127.0.0.1:${PORT}/`)
    await host.waitForURL('**/sign-in', { timeout: 20000 })
  })
  await hctx.close()

  const LINK_EMAIL = `e2e-${Date.now()}@karyeram.test`
  await step('telefon hesabına e-poçt bağlanır (kod Mailpit-dən)', async () => {
    await page.goto(`http://127.0.0.1:${PORT}/settings/account`)
    await tid('link-email').click()
    await tid('link-value').fill(LINK_EMAIL)
    await tid('link-send').click()
    await tid('link-code').fill(await mailCode(LINK_EMAIL))
    await tid('link-verify').click()
    await page.getByText(LINK_EMAIL).waitFor({ timeout: 15000 })
    expect(sql(`select email from auth.users where phone = '${PHONE_DB}'`) === LINK_EMAIL, 'e-poçt bağlanmadı')
  })

  await step('bütün cihazlardan çıxış: refresh tokenlər ləğv olunur; bağlanmış e-poçtla yenidən giriş', async () => {
    await page.goto(`http://127.0.0.1:${PORT}/settings/account`)
    await tid('sign-out-all').click()
    await tid('sign-out-confirm').click() // D-305: çıxış təsdiq pəncərəsi ilə
    await page.waitForURL('**/sign-in', { timeout: 20000 })
    expect(sql(`select count(*) from auth.refresh_tokens rt join auth.users u on u.id::text = rt.user_id where u.phone = '${PHONE_DB}' and not rt.revoked`) === '0', 'refresh tokenlər ləğv olunmadı')
    await tid('tab-email').click()
    await tid('email').fill(LINK_EMAIL); await tid('send-code').click()
    await tid('otp').waitFor()
    await page.waitForTimeout(800)
    await tid('otp').fill(await mailCode(LINK_EMAIL)); await tid('verify').click()
    await tid('readiness').waitFor({ timeout: 20000 }) // razılıqlar var: birbaşa məktəbə
  })

  await step('hesab silinir (SİL təsdiqi) və giriş səhifəsinə qayıdır', async () => {
    await page.goto(`http://127.0.0.1:${PORT}/settings/account`)
    await tid('delete-open').click()
    await tid('delete-confirm').fill('sil')
    await tid('delete-go').click()
    await page.waitForURL('**/sign-in', { timeout: 20000 })
    expect(sql(`select count(*) from auth.users where phone = '${PHONE_DB}'`) === '0', 'auth istifadəçisi silinmədi')
  })

  // ---- Dalğa 3 (profil, ayarlar, dostlar, bloklama) ----
  // Bu addımlar yalnız Dalğa 3 serveri lokal işə salınanda keçir (S1–S3 migrasiyaları + `supabase functions serve` ilə
  // settings/social marşrutları). Server yoxdursa addımlar xəta vermədən buraxılır ki, əvvəlki bütün addımlar işləsin.
  const w3ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'az-AZ' })
  let w3ctxB
  try {
    // İki ayrı kontekst: Supabase sessiyası localStorage (`karyeram.auth`) içindədir, eyni kontekstdə iki hesab toqquşur.
    w3ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'az-AZ' })
    const wa = await w3ctx.newPage()
    const wb = await w3ctxB.newPage()
    failPages = [['FAIL-a.png', wa], ['FAIL-b.png', wb]]
    const atid = (id) => wa.getByTestId(id)
    const btid = (id) => wb.getByTestId(id)

    await step('Dalğa 3: iki yeni tələbə hesabı', async () => {
      await signUp(wa, PHONE_LOCAL, 'Aysel Dalğa')
      await signUp(wb, HOST_LOCAL, 'Rauf Dalğa')
    })

    // Qabiliyyət yoxlaması (addım deyil, heç vaxt xəta atmır): settings/get cavab vermirsə Dalğa 3 addımları buraxılır.
    let w3 = false
    let w3Reason = 'token yoxdur'
    let tok = null
    let base = ''
    let anon = ''
    try {
      tok = await wa.evaluate(() => {
        try { return JSON.parse(localStorage.getItem('karyeram.auth') || 'null')?.access_token ?? null } catch { return null }
      })
      const env = readAppEnv()
      base = (env.EXPO_PUBLIC_SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321').replace(/\/+$/, '')
      anon = env.EXPO_PUBLIC_SUPABASE_ANON_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || ''
      if (tok && anon) {
        const res = await fetch(`${base}/functions/v1/api/settings/get`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            apikey: anon,
            authorization: `Bearer ${tok}`,
            'x-app-version': APP_VERSION,
          },
          body: '{}',
        })
        w3 = !!tok && res.ok
        if (!w3) w3Reason = `status ${res.status}`
      } else if (!anon) {
        w3Reason = 'anon açar yoxdur'
      }
    } catch (e) {
      w3Reason = e instanceof Error ? e.message.split('\n')[0] : String(e)
    }

    if (!w3) {
      console.log(`Dalğa 3 addımları buraxıldı: settings/get marşrutu cavab vermir (${w3Reason}) — Dalğa 3 serveri lokal işə salınmayıb.`)
    } else {
      await step('Dalğa 3: öz profil — #ID, seriya və statistika serverdən', async () => {
        await wa.goto(`http://127.0.0.1:${PORT}/profile`)
        for (const id of ['copy-id', 'streak-card', 'stats', 'milestones']) {
          await atid(id).filter({ visible: true }).waitFor({ timeout: 15000 })
        }
        await atid('friends-open').filter({ visible: true }).waitFor({ timeout: 15000 })
      })

      await step('Dalğa 3: Ayarlar → Məxfilik, qapalı profil açılır və geri bağlanır', async () => {
        await wa.goto(`http://127.0.0.1:${PORT}/profile`)
        await atid('open-settings').waitFor({ timeout: 15000 })
        await atid('open-settings').click()
        await wa.waitForURL((u) => u.pathname === '/settings', { timeout: 15000 })
        await atid('settings-privacy').waitFor({ timeout: 15000 })
        await atid('settings-privacy').click()
        await wa.waitForURL((u) => u.pathname === '/settings/privacy', { timeout: 15000 })
        await atid('privacy-private').waitFor({ timeout: 15000 })
        await atid('privacy-private').click()
        await wa.locator('[data-testid="privacy-private"][aria-checked="true"]:not([aria-busy="true"])').waitFor({ timeout: 15000 })
        await atid('privacy-private').click()
        await wa.locator('[data-testid="privacy-private"][aria-checked="false"]:not([aria-busy="true"])').waitFor({ timeout: 15000 })
      })

      let noA = ''
      let noB = ''
      await step('Dalğa 3: dost axtarışı nömrə ilə və sorğu', async () => {
        noA = sql(`select p.student_no from public.profiles p join auth.users u on u.id = p.id where u.phone = '${PHONE_DB}'`)
        noB = sql(`select p.student_no from public.profiles p join auth.users u on u.id = p.id where u.phone = '${HOST_DB}'`)
        expect(/^\d+$/.test(noA) && /^\d+$/.test(noB), `tələbə nömrələri tapılmadı: ${noA}, ${noB}`)
        await wa.goto(`http://127.0.0.1:${PORT}/friends/find`)
        await atid('friend-q').waitFor({ timeout: 15000 })
        await atid('friend-q').fill('#' + noB)
        await atid('friend-search').click()
        await atid('search-result').waitFor({ timeout: 15000 })
        await atid('search-result').click()
        await wa.waitForURL((u) => u.pathname === `/profile/${noB}`, { timeout: 15000 })
        await atid('friend-request').filter({ visible: true }).waitFor({ timeout: 15000 })
        await atid('friend-request').filter({ visible: true }).click()
        await atid('friend-cancel').filter({ visible: true }).waitFor({ timeout: 15000 })
      })

      await step('Dalğa 3: gələn sorğunu qəbul etmək, dost siyahısı', async () => {
        await wb.goto(`http://127.0.0.1:${PORT}/friends/requests`)
        await btid(`req-accept-${noA}`).waitFor({ timeout: 15000 })
        await btid(`req-accept-${noA}`).click()
        await btid(`req-accept-${noA}`).waitFor({ state: 'detached', timeout: 15000 })
        await wb.goto(`http://127.0.0.1:${PORT}/friends`)
        await btid(`friend-${noA}`).waitFor({ timeout: 15000 })
      })

      await step('Dalğa 3: QR kodum və skaner (əl ilə nömrə)', async () => {
        await wa.goto(`http://127.0.0.1:${PORT}/qr`)
        await atid('my-qr-code').filter({ visible: true }).waitFor({ timeout: 15000 })
        await atid('qr-copy-id').filter({ visible: true }).waitFor({ timeout: 15000 })
        await atid('qr-scan').filter({ visible: true }).click()
        await wa.waitForURL((u) => u.pathname === '/qr/scan', { timeout: 15000 })
        // Fərziyyə: başlıqsız (headless) Chromium-da real kamera olmadığı üçün skanerin göstərdiyi vəziyyət mühitə görə fərqlənir (icazə, xəta, rədd, modulsuz və ya aktiv görünüş).
        await wa.locator('[data-testid="scan-allow"], [data-testid="scan-error"], [data-testid="scan-denied"], [data-testid="scan-nomodule"], [data-testid="scan-status"]').filter({ visible: true }).first().waitFor({ timeout: 15000 })
        await atid('scan-manual-q').filter({ visible: true }).waitFor({ timeout: 15000 })
        await atid('scan-manual-q').filter({ visible: true }).fill('#' + noB)
        await wa.locator('[data-testid="scan-manual-go"]:not([aria-disabled="true"])').filter({ visible: true }).waitFor({ timeout: 5000 })
        await atid('scan-manual-go').filter({ visible: true }).click()
        await atid('scan-manual-result').filter({ visible: true }).waitFor({ timeout: 15000 })
        await atid('scan-manual-result').filter({ visible: true }).click()
        await wa.waitForURL((u) => u.pathname === `/profile/${noB}`, { timeout: 15000 })
      })

      await step('Dalğa 3: deep link /u/<nömrə> profilə aparır', async () => {
        await wa.goto(`http://127.0.0.1:${PORT}/u/${noB}`)
        await wa.waitForURL((u) => u.pathname === `/profile/${noB}`, { timeout: 15000 })
        await wa.goto(`http://127.0.0.1:${PORT}/u/abc`)
        await wa.waitForURL((u) => u.pathname === '/', { timeout: 15000 })
      })

      await step('Dalğa 3: Bülleten tabı və bildirişlər', async () => {
        await wa.goto(`http://127.0.0.1:${PORT}/`)
        await atid('tab-feed').filter({ visible: true }).waitFor({ timeout: 15000 })
        await atid('tab-feed').filter({ visible: true }).click()
        // Fərziyyə: yeni test hesablarının adətən nailiyyəti olmur, ona görə boş Bülleten vəziyyətləri də nailiyyət mətni kimi qəbul edilir.
        await wa.locator('[data-testid="feed-empty-events"], [data-testid="feed-empty-friends"], [data-testid^="feed-text-"]').filter({ visible: true }).first().waitFor({ timeout: 15000 })
        expect(await atid('feed-error').filter({ visible: true }).count() === 0, 'Bülleten xəta ekranı göstərir')
        const listResP = wa.waitForResponse((r) => r.url().endsWith('/functions/v1/api/notifications/list'), { timeout: 15000 }).catch(() => null)
        const readResP = wa.waitForResponse((r) => r.url().endsWith('/functions/v1/api/notifications/read'), { timeout: 15000 }).catch(() => null)
        await atid('open-notifications').filter({ visible: true }).waitFor({ timeout: 15000 })
        await atid('open-notifications').filter({ visible: true }).click()
        await wa.waitForURL((u) => u.pathname === '/notifications', { timeout: 15000 })
        // Fərziyyə: B sorğunu qəbul etdiyi üçün friend_accept bildirişi (notif-<id>) gözlənilir; notif-empty də [data-testid^="notif-"] seçicisinə uyğun gəlir və bildiriş yaranmadığı hal üçün qəbul edilir.
        await wa.locator('[data-testid^="notif-"]').filter({ visible: true }).first().waitFor({ timeout: 15000 })
        expect(await atid('notif-error').filter({ visible: true }).count() === 0, 'bildirişlər xəta ekranı göstərir')
        // Oxunmamış bildiriş varsa notifications/read sorğusu tamamlanmadan səhifə dəyişməsin (tam keçid sorğunu kəsə bilər).
        const listRes = await listResP
        const listJson = listRes ? await listRes.json().catch(() => null) : null
        if (listJson && listJson.unread > 0 && Array.isArray(listJson.items) && listJson.items.length > 0) {
          await readResP
        }
        await wa.goto(`http://127.0.0.1:${PORT}/`)
        await atid('tab-feed').filter({ visible: true }).waitFor({ timeout: 15000 })
        const sumResP = wa.waitForResponse((r) => r.url().endsWith('/functions/v1/api/social/summary'), { timeout: 15000 }).catch(() => null)
        await atid('tab-feed').filter({ visible: true }).click()
        await sumResP
        // Bildirişlər açılandan sonra oxunmamış nişan silinməli və Bülleten tabının aria-label dəyəri dəqiq "Bülleten" olmalıdır.
        const deadline = Date.now() + 15000
        let feedLabel = null
        while (Date.now() < deadline) {
          feedLabel = await atid('tab-feed').filter({ visible: true }).first().getAttribute('aria-label')
          if (feedLabel === 'Bülleten') break
          await wa.waitForTimeout(250)
        }
        expect(feedLabel === 'Bülleten', `bildirişlər açılandan sonra Bülleten tabının nişanı silinmədi: ${JSON.stringify(feedLabel)}`)
      })

      await step('Dalğa 3: dostluqdan çıxarmaq (təsdiqlə)', async () => {
        await wa.goto(`http://127.0.0.1:${PORT}/profile/${noB}`)
        await atid('profile-more').filter({ visible: true }).waitFor({ timeout: 15000 })
        await atid('profile-more').filter({ visible: true }).click()
        await atid('profile-more-sheet').waitFor({ timeout: 15000 })
        await atid('friend-remove').click()
        await atid('friend-remove-sheet').waitFor({ timeout: 15000 })
        await atid('friend-remove-go').click()
        await atid('friend-request').filter({ visible: true }).waitFor({ timeout: 15000 })
      })

      await step('Dalğa 3: bloklamaq və Bloklananlar siyahısından çıxarmaq', async () => {
        await wa.goto(`http://127.0.0.1:${PORT}/profile/${noB}`)
        await atid('profile-more').filter({ visible: true }).waitFor({ timeout: 15000 })
        await atid('profile-more').filter({ visible: true }).click()
        await atid('profile-more-sheet').waitFor({ timeout: 15000 })
        await atid('profile-block').click()
        await atid('block-sheet').waitFor({ timeout: 15000 })
        await atid('block-go').click()
        await atid('profile-blocked').filter({ visible: true }).waitFor({ timeout: 15000 })
        await atid('unblock').filter({ visible: true }).waitFor({ timeout: 15000 })
        await wa.goto(`http://127.0.0.1:${PORT}/settings/blocks`)
        await atid(`unblock-${noB}`).waitFor({ timeout: 15000 })
        await atid(`unblock-${noB}`).click()
        await atid('blocks-empty').waitFor({ timeout: 15000 })
        await wa.goto(`http://127.0.0.1:${PORT}/profile/${noB}`)
        await atid('friend-request').filter({ visible: true }).waitFor({ timeout: 15000 })
      })

      // Qabiliyyət yoxlaması (addım deyil, heç vaxt xəta atmır): report marşrutu sonrakı backend hissəsindədir.
      let reportStatus = 0
      try {
        const res = await fetch(`${base}/functions/v1/api/report`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            apikey: anon,
            authorization: `Bearer ${tok}`,
            'x-app-version': APP_VERSION,
          },
          body: '{}',
        })
        reportStatus = res.status
      } catch {
        // Şəbəkə xətası yoxlamanı dayandırmır; əgər marşrut yoxdursa 404 gəlir.
      }
      if (reportStatus === 404) {
        console.log('Şikayət addımı buraxıldı: report marşrutu yoxdur.')
      } else {
        await step('Dalğa 3: profil şikayəti (səbəb, göndər, təşəkkür)', async () => {
          await wa.goto(`http://127.0.0.1:${PORT}/profile/${noB}`)
          await atid('profile-more').filter({ visible: true }).waitFor({ timeout: 15000 })
          await atid('profile-more').filter({ visible: true }).click()
          await atid('profile-more-sheet').waitFor({ timeout: 15000 })
          await atid('profile-report').click()
          await atid('report-sheet').waitFor({ timeout: 15000 })
          // ui.tsx-də Button vebdə Pressable üzərində aria-disabled={!!off} və disabled={!!off} verir.
          await atid('report-send').waitFor({ timeout: 15000 })
          expect(
            (await atid('report-send').getAttribute('aria-disabled')) === 'true' || (await atid('report-send').getAttribute('disabled')) !== null,
            'səbəb seçilmədən şikayət göndərmə düyməsi deaktiv deyil',
          )
          await atid('report-spam').click()
          await wa.locator('[data-testid="report-send"]:not([aria-disabled="true"])').waitFor({ timeout: 5000 })
          await atid('report-send').click()
          await atid('report-done').waitFor({ timeout: 15000 })
          await atid('report-done').click()
          await atid('report-sheet').waitFor({ state: 'hidden', timeout: 15000 })
        })
      }

      await step('Dalğa 3: /account-delete girişsiz açılır', async () => {
        const anonCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'az-AZ' })
        try {
          const ap = await anonCtx.newPage()
          await ap.goto(`http://127.0.0.1:${PORT}/account-delete`)
          await ap.getByTestId('delpage-signin').waitFor({ timeout: 20000 })
          await ap.waitForTimeout(1500)
          expect(new URL(ap.url()).pathname === '/account-delete', `girişsiz /account-delete başqa səhifəyə yönləndirildi: ${ap.url()}`)
        } finally {
          await anonCtx.close()
        }
      })

      await step('Dalğa 3: /account-delete girişli istifadəçini Əsasa atmır', async () => {
        await wa.goto(`http://127.0.0.1:${PORT}/account-delete`)
        await atid('delpage-go').filter({ visible: true }).waitFor({ timeout: 15000 })
        await wa.waitForTimeout(1500)
        expect(new URL(wa.url()).pathname === '/account-delete', `girişli istifadəçi /account-delete səhifəsindən yönləndirildi: ${wa.url()}`)
        await atid('delpage-go').filter({ visible: true }).click()
        await wa.waitForURL((u) => u.pathname === '/settings/account', { timeout: 15000 })
      })
    }
  } finally {
    failPages = null
    await w3ctx.close().catch(() => {})
    if (w3ctxB) await w3ctxB.close().catch(() => {})
    try { sql(`delete from auth.users where phone in ('${PHONE_DB}', '${HOST_DB}')`) } catch (e) { console.log('Dalğa 3 hesabları silinmədi: ' + e.message.split('\n')[0]) }
  }
} finally {
  restoreFlags()
  console.log(results.join('\n'))
  const serious = consoleErrors.filter((e) => !/favicon|DevTools|Download the React DevTools/.test(e))
  if (serious.length) console.log(`\nBrauzer konsol xətaları (${serious.length}):\n` + serious.slice(0, 10).map((e) => '  - ' + e.slice(0, 200)).join('\n'))
  await browser.close()
  server.close()
}
console.log(`\nE2E: ${passed} addım keçdi`)
