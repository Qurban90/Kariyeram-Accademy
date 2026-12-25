/**
 * Mock-backend veb E2E (Docker tələb etmir). Build olunmuş Expo veb tətbiqi brauzerdə açılır; Supabase (Auth, REST,
 * Realtime, Storage) və Edge API sorğularının HAMISI Playwright marşrutları ilə yaddaşdakı saxta backend-ə
 * (`fake-backend.mjs`) gedir. Real server, RLS və telefon YOXLANMIR (bax docs/TESTING.md).
 *
 * İşə salma: npm run test:e2e:mock
 *   SKIP_BUILD=1      hazır build-i işlət (tests/e2e/mock/.dist)
 *   E2E_VIEWPORTS     phone,desktop (defolt hər ikisi)
 *   E2E_SCENARIOS     main,failure,gates,email,password,mix,slow (defolt hamısı)
 *   E2E_CHROMIUM      hazır Chromium-un yolu (Playwright-in öz brauzeri yoxdursa)
 *   E2E_HEADED=1      brauzeri görünən rejimdə aç
 *   E2E_CPU_THROTTLE  Chromium-un CPU-sunu N dəfə yavaşladır (defolt 1): yavaş CI maşınını təqlid edir, məs. 4 və ya 6
 *   E2E_PORT          statik serverin portu (defolt 0: əməliyyat sistemi boş port verir)
 * Xəta olanda ekran şəkli, Playwright izi (trace.zip) və brauzer jurnalı tests/e2e/mock/artifacts/-ə yazılır (gitignore).
 *
 * Seçicilər: testID (vebdə data-testid) — UI mətnləri dəyişə bilər, testID-lər kontraktdır. testID-i olmayan iki yer
 * rol ilə, məlum konteynerin içində seçilir: `ErrorBox`-un "yenidən cəhd" düyməsi (role=alert içində role=button; statik
 * testID eyni anda açıq ekranlarda təkrarlanardı) və sınaq paletinin xanaları (`palette-sheet` içində aria-label).
 * Gizli tab ekranı DOM-da qalır (z-index -1, aria-hidden) və Playwright onu "görünən" sayır: `ctx.tid` onu özü atır.
 * Mətn yoxlamaları əl ilə yazılmır: gözlənilən mətn `apps/app/src/i18n/az.ts`-dən (tətbiqin öz mənbəyi) idxal olunur.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DEMO_OLD_USER, DEMO_PASSWORDS, DEMO_PASSWORD_USER, QUESTIONS, SUBJECTS, TOPICS } from './demo-data.mjs'
import { FAKE_ANON_KEY, FAKE_OTP, FAKE_SUPABASE_URL, FakeBackend, installRoutes } from './fake-backend.mjs'
import { startStaticServer } from './static-server.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const HERE = resolve(fileURLToPath(new URL('.', import.meta.url)))
const ROOT = resolve(HERE, '../../..')
const DIST = join(HERE, '.dist')
const ART = join(HERE, 'artifacts')
const PORT = Number(process.env.E2E_PORT ?? 0)
const THROTTLE = Number(process.env.E2E_CPU_THROTTLE ?? 1)
const VIEWPORTS = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: false },
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, hasTouch: false },
}
if (!(THROTTLE >= 1)) { console.error(`E2E_CPU_THROTTLE 1 və ya daha böyük rəqəm olmalıdır: ${process.env.E2E_CPU_THROTTLE}`); process.exit(2) }
const PHONE = '050 000 00 03'
/** GoTrue-da saxlanan forma (E.164, "+" olmadan). */
const PHONE_KEY = '994500000003'
const NEW_EMAIL = 'demo.yeni@karyeram-e2e.invalid'

/**
 * GitHub-da xəta annotasiyası (`::error`): jurnal giriş tələb edir, annotasiya isə açıq repoda girişsiz görünür.
 * GitHub addım başına ən çox 10 xəta annotasiyası saxlayır; ssenaridə yalnız bir addım düşür (qalanı atlanır), yəni 8-dən çox olmur.
 */
function annotate(title, msg) {
  if (process.env.GITHUB_ACTIONS !== 'true') return
  const esc = (x) => String(x).replace(/\x1b\[[0-9;]*m/g, '').slice(0, 1_500).replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A')
  console.log(`::error title=${esc(title).replace(/:/g, '%3A').replace(/,/g, '%2C')}::${esc(msg)}`)
}
/** Xülasəyə çatmamış çökmə (build, brauzerin açılması, tutulmayan xəta) da annotasiya kimi görünür. */
function crash(what, e, code) {
  const msg = e?.stack ?? e?.message ?? String(e)
  console.error(`${what}: ${msg}`)
  annotate(`Mock E2E: ${what}`, msg.split('\n').slice(0, 6).join('\n'))
  process.exit(code)
}
process.on('uncaughtException', (e) => crash('tutulmayan xəta', e, 1))
process.on('unhandledRejection', (e) => crash('tutulmayan promise xətası', e, 1))

// Gözlənilən UI mətnləri tətbiqin öz mənbəyindən (Node 22.18+ TypeScript tiplərini özü atır).
let az
try {
  az = await import(pathToFileURL(join(ROOT, 'apps/app/src/i18n/az.ts')).href)
} catch (e) {
  crash('apps/app/src/i18n/az.ts yüklənmədi (Node 22.18+ lazımdır)', e, 2)
}
const { t, errorText } = az

// ---- 1. Build (saxta ünvan və açarla; real açar heç vaxt istifadə olunmur) ----
if (process.env.SKIP_BUILD !== '1') {
  console.log('Veb build: npx expo export --platform web (saxta Supabase ünvanı ilə)...')
  const t0 = Date.now()
  rmSync(DIST, { recursive: true, force: true })
  // Windows-da npx .cmd-dir və shell tələb edir: əmr bir sətir kimi verilir (arqumentlərdə boşluq yoxdur).
  const cmd = 'npx expo export --platform web --output-dir ../../tests/e2e/mock/.dist'
  const win = process.platform === 'win32'
  const r = spawnSync(win ? cmd : 'npx', win ? [] : cmd.split(' ').slice(1), {
    cwd: join(ROOT, 'apps/app'),
    stdio: ['ignore', 'inherit', 'inherit'],
    shell: win,
    env: {
      ...process.env,
      EXPO_OFFLINE: '1',
      EXPO_PUBLIC_SUPABASE_URL: FAKE_SUPABASE_URL,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: FAKE_ANON_KEY,
      // İstehsal (deploy-web.yml) yalnız "email" ilə yığılır; burada hər iki üsul açıqdır ki, telefon və e-poçt axını eyni
      // build-də yoxlansın. Fərq yalnız giriş ekranındakı üsul seçicisidir (sign-in.tsx: `authPhone && authEmail`).
      EXPO_PUBLIC_AUTH_METHODS: 'phone,email',
      EXPO_BASE_URL: '',
    },
  })
  if (r.status !== 0) crash('veb build', new Error(`Build alınmadı (kod ${r.status ?? r.signal ?? r.error?.message}).`), 2)
  console.log(`Build hazırdır (${Math.round((Date.now() - t0) / 1000)} s).`)
}
if (!existsSync(join(DIST, 'index.html'))) crash('veb build', new Error(`Build yoxdur: ${DIST}`), 2)

rmSync(ART, { recursive: true, force: true })
mkdirSync(ART, { recursive: true })

// ---- 2. Kiçik test çərçivəsi ----
class StepError extends Error {}
const expect = (cond, msg) => { if (!cond) throw new StepError(msg) }

/** Gizli (`aria-hidden`) ekranın içində olmayan elementlər. */
const ON_SCREEN = 'xpath=//*[not(ancestor::*[@aria-hidden="true"])]'

/** Node tərəfində (saxta backend-in vəziyyəti) şərt doğru olana qədər gözləyir. */
async function until(cond, msg, ms = 15_000) {
  const t0 = Date.now()
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new StepError(msg)
    await new Promise((r) => setTimeout(r, 50))
  }
}

/**
 * Bir ssenari: təmiz saxta backend + təmiz brauzer konteksti. Addımlar ardıcıldır; biri düşsə qalanları atlanır
 * (sonrakılar ondan asılıdır). Hər addımdan sonra tutulmayan səhifə xətası (pageerror), gözlənilməz konsol xətası,
 * saxta backend-in tanımadığı sorğu və klientin kontrakt pozuntusu (validasiya 400) yoxlanır.
 */
async function scenario(browser, origin, vpName, name, body) {
  const fake = new FakeBackend()
  const results = []
  let failed = false
  const t0 = Date.now()
  let page = null
  const log = []
  let context = null
  try {
    // Brauzer çöksə (kontekst açılmır) xəta bu ssenarinin nəticəsinə yazılır; qalan nəticələr itmir.
    context = await browser.newContext({ ...VIEWPORTS[vpName], locale: 'az-AZ', timezoneId: 'Asia/Baku', serviceWorkers: 'block' })
    context.setDefaultTimeout(15_000)
    await installRoutes(context, fake, origin)
    await context.tracing.start({ screenshots: true, snapshots: true })
    page = await context.newPage()
    if (THROTTLE > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })
    const pageErrors = []
    const consoleErrors = []
    /**
     * Bilərəkdən sındırılmış sorğuların URL parçaları (sayğacla): onların "Failed to load resource" konsol xətası
     * gözləniləndir. Yalnız `expectFail`/`breakRoute` ilə və addımın içində açılıb bağlanır (addımın sonunda boş olmalıdır).
     */
    const expected = new Map()
    page.on('pageerror', (e) => { pageErrors.push(`${e.name}: ${e.message}`); log.push(`[pageerror] ${e.stack ?? e.message}`) })
    page.on('console', (m) => {
      log.push(`[${m.type()}] ${m.text()}`)
      if (m.type() !== 'error') return
      const at = m.location()?.url ?? ''
      if (/^Failed to load resource/.test(m.text()) && [...expected.keys()].some((p) => at.includes(p))) return
      consoleErrors.push(`${m.text()}${at ? ` @ ${at}` : ''}`)
    })
    const diagnostics = () => [
      pageErrors.length ? `səhifə xətaları: ${pageErrors.join(' | ')}` : '',
      consoleErrors.length ? `konsol xətaları: ${consoleErrors.join(' | ')}` : '',
      fake.unhandled.length ? `saxta backend tanımır: ${fake.unhandled.join(' | ')}` : '',
      fake.rejected.length ? `klient kontraktı pozur (400): ${fake.rejected.join(' | ')}` : '',
    ].filter(Boolean)

    const ctx = {
      page, context, fake, origin, vp: vpName,
      /**
       * Tələbənin gördüyü element. Aktiv olmayan tab ekranı DOM-da və ölçülü qalır (z-index -1, `aria-hidden="true"`),
       * Playwright onu "görünən" sayır: süzgəcsiz "tab bas → ekranı gözlə" heç nə gözləmirdi və növbəti addım keçiddən
       * əvvəl işləyirdi (CI-də arabir düşən 401 addımı).
       */
      tid: (id) => page.getByTestId(id, { exact: true }).filter({ visible: true }).and(page.locator(ON_SCREEN)),
      /** Gözlənilən uğursuz sorğular (URL parçaları); qaytarılan funksiya onları bağlayır. */
      expectFail(...parts) {
        for (const p of parts) expected.set(p, (expected.get(p) ?? 0) + 1)
        let open = true
        return () => {
          if (!open) return
          open = false
          for (const p of parts) { const n = (expected.get(p) ?? 1) - 1; if (n > 0) expected.set(p, n); else expected.delete(p) }
        }
      },
      /** Marşrutu sındırır və konsol xətasını gözlənilən edir; `heal()` hər ikisini geri qaytarır. */
      breakRoute(key, urlPart, how) {
        fake.breakRoute(key, how)
        const release = ctx.expectFail(urlPart)
        return { heal() { fake.heal(key); release() } }
      },
      async step(title, fn) {
        if (failed) { results.push({ title, status: 'skip' }); return }
        const s0 = Date.now()
        try {
          await fn()
          if (expected.size) throw new StepError(`addımın sonunda gözlənilən xəta siyahısı bağlanmayıb: ${[...expected.keys()].join(', ')}`)
          const d = diagnostics()
          if (d.length) throw new StepError(d.join(' / '))
          results.push({ title, status: 'ok', ms: Date.now() - s0 })
        } catch (e) {
          failed = true
          const msg = (e?.message ?? String(e)).split('\n').slice(0, 6).join(' / ')
          // Uğursuz addımda saxta backend-in və brauzerin diaqnostikası da xülasəyə düşür (yalnız artefaktda qalmır).
          const extra = e instanceof StepError ? [] : diagnostics()
          results.push({ title, status: 'FAIL', ms: Date.now() - s0, msg: [msg, ...extra, `ünvan: ${page.url()}`].join(' / ') })
          expected.clear()
        }
      },
    }
    try { await body(ctx) } catch (e) { failed = true; results.push({ title: '(ssenari)', status: 'FAIL', msg: e.message }) }
  } catch (e) {
    failed = true
    results.push({ title: '(brauzer konteksti)', status: 'FAIL', msg: (e?.message ?? String(e)).split('\n')[0] })
  } finally {
    const slug = `${vpName}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`
    if (failed) {
      try { if (page) await page.screenshot({ path: join(ART, `${slug}.png`), fullPage: false }) } catch { /* səhifə bağlıdır */ }
      await context?.tracing.stop({ path: join(ART, `${slug}-trace.zip`) }).catch(() => {})
      try {
        writeFileSync(join(ART, `${slug}-browser.log`), [`URL: ${page?.url() ?? '-'}`, `Edge API çağırışları: ${fake.calls.join(', ')}`,
          `Tanınmayan: ${fake.unhandled.join(' | ')}`, `Rədd edilən: ${fake.rejected.join(' | ')}`, ...log].join('\n'))
      } catch { /* artefakt yazılmadı: nəticə yenə qaytarılır */ }
    } else {
      await context?.tracing.stop().catch(() => {})
    }
    await context?.close().catch(() => {})
  }
  return { vp: vpName, name, ok: !failed, ms: Date.now() - t0, results }
}

// ---- 3. Köməkçilər ----
async function waitPath(ctx, re) {
  await ctx.page.waitForURL((u) => re.test(new URL(u).pathname), { timeout: 20_000 })
}
const pathIs = (ctx, re) => re.test(new URL(ctx.page.url()).pathname)

/**
 * Səhifəni `re` ünvanında yeniləyir. Ünvan gözlənilir, çünki `reload` brauzerin O ANDAKI ünvanını açır: keçid bitməyibsə
 * əvvəlki ekran yüklənərdi.
 */
async function reloadAt(ctx, re) {
  await waitPath(ctx, re)
  await ctx.page.reload()
}

/**
 * HoldButton: basıb saxlamaq (vebdə Pressable onPressIn/onPressOut, göstərici hadisələri). Defolt müddət 1200 ms.
 * `until`: rəqəm (ms) → sabit basış (qısa basış və ya söndürülmüş düymə: heç nə olmamalıdır); funksiya → təsdiqin
 * nəticəsi görünənə qədər saxlayır (yavaş maşında sabit müddət düymənin taymerindən tez bitə bilər).
 * `hover` düymənin yerinin sabitləşməsini gözləyir (pəncərə açılış animasiyası zamanı basış düymədən yan keçməsin).
 */
async function hold(ctx, loc, until) {
  await loc.hover()
  await ctx.page.mouse.down()
  try {
    if (typeof until === 'number') await ctx.page.waitForTimeout(until)
    else await until()
  } finally {
    await ctx.page.mouse.up()
  }
}

const profileOf = (fake, key) => {
  const u = fake.userByKey(key)
  return u ? fake.profiles.get(u.id) : null
}

/**
 * Tur: təmiz hesabda Əsas ekran açılanda MƏCBURİ görünməlidir (15 s; görünməsə addım düşür). "Keç" turu bağlayır və
 * bitmə serverə (`account/tour` → `tour_done_at`) yazılmalıdır.
 */
async function passTour(ctx, key) {
  const step = ctx.tid('tour-step')
  await step.waitFor({ timeout: 15_000 }).catch(() => { throw new StepError('yeni hesabda bələdçi turu açılmadı') })
  await ctx.tid('tour-skip').click()
  await step.waitFor({ state: 'detached', timeout: 10_000 })
  await until(() => !!profileOf(ctx.fake, key)?.tour_done_at, 'turun bitməsi serverə yazılmadı (account/tour)')
}

/** Əsas ekran yüklənib: başlıqda fənnin adı (seçim düyməsi) var. */
const atHome = (ctx) => ctx.tid('subject-pick').waitFor({ timeout: 20_000 })
/** Bu gün üçün Bakı tarixi (YYYY-MM-DD). */
const bakuToday = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10)

/** UI ilə giriş: telefon → saxta OTP. Yeni hesab razılıq ekranına, köhnə hesab birbaşa Əsasa gedir. */
async function signIn(ctx) {
  await ctx.tid('use-code').click()
  await ctx.tid('phone').fill(PHONE)
  await ctx.tid('send-code').click()
  await ctx.tid('otp').waitFor()
  await ctx.tid('otp').fill(FAKE_OTP)
  await ctx.tid('verify').click()
}

/** Parol addımı (/set-password): iki sahə doldurulur və yadda saxlanır. */
async function fillPassword(ctx, pw) {
  await ctx.tid('pw-new').fill(pw)
  await ctx.tid('pw-repeat').fill(pw)
  await ctx.tid('pw-save').click()
}

/** UI ilə razılıq (ad + üç məcburi bənd), məcburi parol addımı, Əsas ekranın yüklənməsi və turun bağlanması. */
async function consent(ctx, key) {
  await waitPath(ctx, /\/onboarding$/)
  await ctx.tid('name').fill('Demo Tələbə')
  for (const c of ['c-terms', 'c-privacy', 'c-age']) await ctx.tid(c).click()
  await ctx.tid('enter-school').click()
  await waitPath(ctx, /\/set-password$/)
  await fillPassword(ctx, DEMO_PASSWORDS.fresh)
  await atHome(ctx)
  await passTour(ctx, key)
}

/** Ekrandakı xəta qutusu (role=alert) Azərbaycan dilindədir və xam texniki mətn deyil. `exact`: gözlənilən mətn. */
async function expectAzError(ctx, { scope, exact } = {}) {
  const alert = (scope ?? ctx.page).getByRole('alert').filter({ visible: true }).first()
  await alert.waitFor({ timeout: 20_000 })
  const txt = (await alert.innerText()).trim()
  expect(txt.length > 0, 'xəta qutusu boşdur')
  expect(/[əğıöüşçƏĞİÖÜŞÇ]/.test(txt), `xəta mətni Azərbaycan dilində deyil: "${txt}"`)
  expect(!/TypeError|Failed to fetch|undefined|\b500\b|internal server/i.test(txt), `xam texniki xəta göstərilir: "${txt}"`)
  if (exact !== undefined) expect(txt.includes(exact), `xəta mətni gözləniləndən fərqlidir: "${txt}" (gözlənilən: "${exact}")`)
  return alert
}

/** Ekrandakı sual mətni saxta backend-in göndərdiyi mətnə bərabər olana qədər gözləyir. */
async function stemIs(ctx, stem) {
  await ctx.page.waitForFunction((txt) => [...document.querySelectorAll('[data-testid="stem"]')].some((e) => e.textContent === txt), stem, { timeout: 15_000 })
}

/** Saxta backend-də sessiyanın kursoru `pos`-a çatana qədər gözləyir (cavab serverə çatıb). */
async function expectCursor(s, pos) {
  await until(() => s.cursor >= pos, `cavab serverə çatmadı (sual ${pos})`)
}

/** Brauzerdə Supabase sessiyası saxlanıbmı (localStorage `karyeram.auth*`). */
const storedSessions = (ctx) => ctx.page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('karyeram.auth') && localStorage.getItem(k)).length)

/** Bakı vaxtı ilə bu gündən `days` gün sonrakı tarix (dd.mm.yyyy), tətbiqin `parseDate` formatı. */
function bakuDatePlus(days) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]))
  const d = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + days))
  return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`
}

const topicA = TOPICS[0]
/** Girişsiz səviyyə testinin ilk sualı (saxta backend-in diaqnostika hovuzu: hər fəndən ilk sual). */
const DIAG_Q = QUESTIONS.find((q) => q.subject_id === SUBJECTS[0].id)

// ---- 4. Ssenarilər ----
async function mainFlow(ctx) {
  const { page, tid, fake } = ctx
  const prof = () => profileOf(fake, PHONE_KEY)

  await ctx.step('ilk açılış birbaşa mini testdir: qarşılama sualı yoxdur → rəy və izah → nəticə → qeydiyyat', async () => {
    await page.goto(`${ctx.origin}/`)
    await waitPath(ctx, /\/welcome\/test$/)
    await tid('diag-stem').waitFor()
    await tid('welcome-have-account').waitFor()
    expect((await tid('diag-stem').innerText()).trim() === DIAG_Q.stem, 'səviyyə testinin ilk sualı serverin sualı deyil')
    // Düzgün variant (public/diagnostic variantları qarışdırmır): rəy "düz" olmalı və izah serverdən gəlməlidir.
    await tid(`diag-opt-${DIAG_Q.answer}`).click()
    await tid('diag-confirm').click()
    await tid('diag-feedback').waitFor()
    expect((await tid('diag-feedback').innerText()).includes(DIAG_Q.explanation), 'səviyyə testinin rəyində serverin izahı yoxdur')
    await tid('diag-next').click()
    await tid('diag-blank').click()
    await tid('diag-feedback').waitFor()
    await tid('diag-next').click()
    await waitPath(ctx, /\/welcome\/result$/)
    await tid('guest-score').waitFor()
    expect((await tid('guest-score').innerText()).includes('1/2'), `qonaq nəticəsi 1/2 deyil: ${await tid('guest-score').innerText()}`)
    await tid(`guest-subject-${DIAG_Q.subject_id}`).waitFor()
    await tid('guest-save').click()
    await waitPath(ctx, /\/sign-in$/)
    await tid('sign-up').waitFor()
    expect(await tid('password-sign-in').count() === 0, 'nəticədən sonra qeydiyyat yox, giriş açıldı')
  })

  await ctx.step('qeydiyyat: boş ad, zəif parol və razılıqsız kod göndərilmir; Google/Apple "tezliklə" deyir', async () => {
    await tid('sign-up').click()
    await page.getByText(t.auth.nameBad).filter({ visible: true }).waitFor()
    await tid('name').fill('Demo Tələbə')
    await tid('phone').fill(PHONE)
    await tid('password').fill('12345678')
    await tid('sign-up').click()
    await page.getByText(t.auth.pwBad).filter({ visible: true }).waitFor()
    await tid('password').fill(DEMO_PASSWORDS.fresh)
    await tid('sign-up').click()
    await expectAzError(ctx, { exact: t.onboarding.required })
    expect(!fake.userByKey(PHONE_KEY), 'razılıqsız kod göndərildi')
    await tid('google-sign-in').click()
    await tid('social-soon').waitFor()
    await tid('apple-sign-in').waitFor()
  })

  await ctx.step('qeydiyyat: kod bir dəfə; səhv kod rədd olunur; düz kodla ad, razılıq, parol və qonaq cavabları yazılır → birbaşa Əsas; tur', async () => {
    for (const c of ['c-terms', 'c-privacy', 'c-age']) await tid(c).click()
    await tid('sign-up').click()
    await tid('otp').waitFor()
    // GoTrue səhv kodu 403 ilə rədd edir: brauzerin "Failed to load resource" qeydi yalnız bu hissədə gözləniləndir.
    const release = ctx.expectFail('/auth/v1/verify')
    await tid('otp').fill('000000')
    await tid('verify').click()
    await expectAzError(ctx, { exact: t.auth.badCode })
    release()
    expect(pathIs(ctx, /\/sign-in$/), 'səhv kodla girişdən sonra sign-in səhifəsindən çıxdı')
    expect(fake.tokens.size === 0, 'səhv kodla sessiya verildi')
    const seen = []
    const onNav = (f) => { if (f === page.mainFrame()) seen.push(new URL(f.url()).pathname) }
    page.on('framenavigated', onNav)
    await tid('otp').fill(FAKE_OTP)
    await tid('verify').click()
    await atHome(ctx)
    page.off('framenavigated', onNav)
    expect(!seen.some((x) => /onboarding|set-password/.test(x)), `qeydiyyat əlavə ekran açdı: ${seen.join(' → ')}`)
    const p = prof()
    expect(p.onboarded_at && p.display_name === 'Demo Tələbə', 'profil razılıq/ad saxlanmadı')
    expect(fake.consented(p.id), 'məcburi razılıqlar (terms, privacy, age18) cari versiya ilə yazılmadı')
    expect(fake.userByKey(PHONE_KEY).password === DEMO_PASSWORDS.fresh, 'qeydiyyatda yazılan parol serverə yazılmadı')
    expect(fake.devices.has(p.id), 'qeydiyyatdan sonra cihaz aktiv edilmədi')
    // Mini testin cavabları serverə çatıb (server özü qiymətləndirir).
    await until(() => fake.onboardingCalls.length > 0, 'onboarding/complete çağırılmadı')
    const call = fake.onboardingCalls[0]
    expect(call.diagnostic?.length === 2 && call.diagnostic[0].question === DIAG_Q.id && call.diagnostic[0].chosen === DIAG_Q.answer && call.diagnostic[1].chosen === null,
      `səviyyə testinin cavabı serverə düzgün getmədi: ${JSON.stringify(call.diagnostic)}`)
    expect(p.diagnostic_result?.correct === 1, 'onboarding nəticəsi profildə saxlanmadı')
    const store = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
    expect(!store.includes(DEMO_PASSWORDS.fresh), 'parol brauzerin yaddaşında qaldı')
    await passTour(ctx, PHONE_KEY)
  })

  await ctx.step('Əsas: beş tab, bir əsas düymə, rəqəm yoxdur; fənn seçimi yadda qalır; Fənlər tabı', async () => {
    await tid('next-step').waitFor()
    for (const n of ['index', 'subjects', 'exam', 'review', 'me']) await tid(`tab-${n}`).waitFor()
    expect(await page.locator('[role="tab"][data-testid^="tab-"]').filter({ visible: true }).count() === 5, 'tab sayı 5 deyil')
    expect(await tid('tab-feed').count() === 0 && await tid('tab-pack').count() === 0, 'Bülleten/Paket tab kimi görünür')
    expect((await tid('tab-index').getAttribute('aria-selected')) === 'true', '"Əsas" tabı seçili deyil')
    // ADR 0019: rəqəmlər yalnız Profildədir.
    for (const id of ['readiness', 'exam-date', 'streak', 'week', 'stats', 'quick-mix', 'quick-mistakes']) expect(await tid(id).count() === 0, `Əsas ekranda artıq blok var: ${id}`)
    expect(!/\d/.test(await page.locator('body').innerText()), `Əsas ekranda rəqəm var: ${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300)}`)
    await tid(`door-${topicA.subject_id}`).waitFor()
    await tid('subject-pick').click()
    await tid('subject-sheet').waitFor()
    await tid('path-subject-qanun').click()
    await tid('subject-sheet').waitFor({ state: 'detached' })
    await tid('door-qanun').waitFor()
    await reloadAt(ctx, /^\/$/)
    await tid('door-qanun').waitFor({ timeout: 20_000 })
    await tid('subject-pick').click()
    await tid(`path-subject-${topicA.subject_id}`).click()
    await tid('subject-sheet').waitFor({ state: 'detached' })
    await tid('tab-subjects').click()
    await tid('subject-informatika').waitFor()
    await tid('subject-qanun').waitFor()
    await tid('tab-index').click()
    await tid(`path-${topicA.id}`).waitFor()
  })

  await ctx.step('mövzu testi: düz cavab → rəy paneli → növbəti', async () => {
    await tid(`path-${topicA.id}`).click()
    await waitPath(ctx, /^\/test\//)
    await tid('stem').waitFor()
    const s = fake.sessionList().at(-1)
    expect(s.mode === 'topic' && s.items.every((i) => i.q.topic_id === topicA.id), 'mövzu testi düzgün başlamadı')
    expect(await tid('feedback').count() === 0, 'cavabdan əvvəl rəy paneli görünür')
    await tid(`opt-${fake.currentCorrectDisplay()}`).click()
    await tid('confirm').click()
    await tid('feedback').waitFor()
    await tid('verdict-right').waitFor()
    expect(await tid('verdict-wrong').count() === 0, 'düz cavabda "səhv" işarəsi var')
    // Rəy paneli serverin `correct` dəyərinə görə qurulur: düz cavabda "xəta bildir" keçidi (yalnız səhvdə olur) yoxdur.
    expect(await tid('report-open-fb').count() === 0, 'düz cavab rəy panelində səhv kimi göstərildi')
    expect((await tid('feedback').innerText()).includes(s.items[0].q.explanation), 'izah göstərilmədi')
    await tid('next').click()
  })

  await ctx.step('mövzu testi: səhv cavab → düzgün cavab və izah; boş cavab (chosen=null) → nəticə', async () => {
    const s = fake.sessionList().at(-1)
    await tid('feedback').waitFor({ state: 'detached' })
    const right = fake.currentCorrectDisplay()
    await tid(`opt-${(right + 1) % 4}`).click()
    await tid('confirm').click()
    await tid('feedback').waitFor()
    await tid('verdict-wrong').waitFor()
    await tid('verdict-right').waitFor()
    await tid('report-open-fb').waitFor()
    expect((await tid('feedback').innerText()).includes(s.items[1].q.explanation), 'səhv cavabda izah göstərilmədi')
    await tid('next').click()
    await tid('feedback').waitFor({ state: 'detached' })
    await tid('skip').click()
    await tid('feedback').waitFor()
    // Boş cavab serverə `chosen: null` kimi getməlidir (0 və ya başqa variant yox).
    expect(s.items[2].answered && s.items[2].chosen === null, `boş cavab serverə boş kimi getmədi: chosen=${s.items[2].chosen}`)
    await tid('next').click()
    await waitPath(ctx, /^\/result\//)
    await tid('score').waitFor()
    expect((await tid('score').innerText()).trim() === '1', `nəticədə düz sayı 1 deyil: ${await tid('score').innerText()}`)
    expect(s.state === 'finished', 'sessiya serverdə bitməyib')
    expect(s.res.correct === 1 && s.res.wrong === 1 && s.res.blank === 1, `server nəticəsi 1/1/1 deyil: ${JSON.stringify(s.res)}`)
  })

  await ctx.step('səhvlərə baxış: səhv və boş suallar, sonra nəticəyə qayıdış', async () => {
    await tid('see-mistakes').click()
    await waitPath(ctx, /^\/mistakes\//)
    await tid('review-2').waitFor()
    expect(await tid('review-1').count() === 0, 'düz cavab səhvlər siyahısındadır')
    // Su nişanı: serverin session/review cavabındakı tələbə nömrəsi (mətn tətbiqdən yox, saxta backend-in məlumatından).
    expect(await page.getByText(`№ ${prof().student_no}`).filter({ visible: true }).count() > 0, 'səhvlərə baxışda su nişanı (tələbə №) yoxdur')
    await tid('mistake-next').click()
    await tid('review-3').waitFor()
    await tid('mistake-next').click()
    await waitPath(ctx, /^\/result\//)
    await tid('result-close').click()
    await atHome(ctx)
  })

  await ctx.step('sınaq: vaxtlı (taymer), izahsız; işarə paletdə və bitirmə pəncərəsində; pəncərədən qayıdış', async () => {
    await tid('tab-exam').click()
    await tid('exam-start').click()
    await waitPath(ctx, /^\/test\//)
    await tid('stem').waitFor()
    const s = fake.sessionList().at(-1)
    expect(s.mode === 'exam' && s.limit > 0, 'sınaq vaxt limiti ilə başlamadı')
    // Taymer serverin qalan vaxtını göstərir (mm:ss, limitdən çox deyil və 2 dəqiqədən çox geri qalmır).
    const timer = page.locator(`[aria-label^="${t.test.timeLeft} "]`).filter({ visible: true }).first()
    await timer.waitFor()
    const m = /(\d+):(\d{2})$/.exec((await timer.getAttribute('aria-label')) ?? '')
    const secs = m ? Number(m[1]) * 60 + Number(m[2]) : -1
    expect(secs > s.limit - 120 && secs <= s.limit, `taymer serverin limitinə uyğun deyil: ${secs} s (limit ${s.limit} s)`)
    await tid('opt-0').click()
    expect((await tid('exam-mark').innerText()).trim() === t.run.mark, 'işarə düyməsi başlanğıcda "işarələ" deyil')
    await tid('exam-mark').click()
    expect((await tid('exam-mark').innerText()).trim() === t.run.marked, 'işarə düyməsi basılandan sonra "işarəli" olmadı')
    await tid('confirm').click()
    await expectCursor(s, 1)
    await stemIs(ctx, s.items[1].q.stem)
    expect(s.items[0].chosen === 0, `sınaqda seçilən variant serverə düzgün getmədi: ${s.items[0].chosen}`)
    expect(await tid('feedback').count() === 0, 'sınaqda cavabdan sonra izah göstərildi')
    expect((await tid('exam-mark').innerText()).trim() === t.run.mark, 'işarə növbəti suala keçdi (işarə sual üzrədir)')
    await tid('exam-palette').click()
    await tid('palette-sheet').waitFor()
    const cell = (p, state) => tid('palette-sheet').locator(`[aria-label="${t.run.cellA11y(p, t.run.cellState[state])}"]`)
    expect(await cell(1, 'marked').count() === 1, 'paletdə 1-ci sual işarəli görünmür')
    expect(await cell(2, 'current').count() === 1, 'paletdə 2-ci sual "indiki" görünmür')
    await tid('exam-finish-open').click()
    await tid('finish-sheet').waitFor()
    expect((await tid('finish-sheet').innerText()).includes(t.run.markedList('1')), 'bitirmə pəncərəsində işarəli sual siyahısı yoxdur')
    await tid('finish-back').click()
    await tid('finish-sheet').waitFor({ state: 'detached' })
  })

  await ctx.step('sınaq: "testdən çıx" pəncərəsi açılır, "qal" testdə saxlayır', async () => {
    await tid('test-close').click()
    await tid('leave-sheet').waitFor()
    await tid('leave-lead').waitFor()
    await tid('leave-stay').click()
    await tid('leave-sheet').waitFor({ state: 'detached' })
    await tid('stem').waitFor()
    expect(pathIs(ctx, /^\/test\//), '"qal"-dan sonra testdən çıxdı')
  })

  await ctx.step('sınaq: qısa basış bitirmir, basıb saxlamaq (HoldButton) bitirir → nəticə, son cavab serverdə', async () => {
    const s = fake.sessionList().at(-1)
    while (s.cursor < s.items.length - 1) {
      const before = s.cursor
      await stemIs(ctx, s.items[before].q.stem)
      await tid('opt-1').click()
      await tid('confirm').click()
      await expectCursor(s, before + 1)
    }
    // Son sual: seçim edilir, "nəticələr" bitirmə pəncərəsini açır (cavab hələ göndərilmir).
    await stemIs(ctx, s.items.at(-1).q.stem)
    await tid('opt-2').click()
    await tid('confirm').click()
    await tid('finish-sheet').waitFor()
    expect(!s.items.at(-1).answered, 'son sualın cavabı bitirmə təsdiqindən əvvəl göndərildi')
    await hold(ctx, tid('finish-now'), 250)
    await page.waitForTimeout(1_500)
    expect(s.state === 'active', 'qısa basış sınağı bitirdi (HoldButton saxlamağı tələb etməlidir)')
    await tid('finish-sheet').waitFor()
    await hold(ctx, tid('finish-now'), () => waitPath(ctx, /^\/result\//))
    await tid('score').waitFor()
    expect(s.state === 'finished' && s.items.every((i) => i.answered), 'son sualın cavabı göndərilmədən sınaq bitdi')
    expect(s.items.at(-1).chosen === 2, `son sualda seçilən variant serverə düzgün getmədi: ${s.items.at(-1).chosen}`)
    const shown = (await tid('score').innerText()).trim()
    expect(shown === String(s.res.correct), `nəticə ekranındakı düz sayı (${shown}) serverin nəticəsi (${s.res.correct}) deyil`)
  })

  await ctx.step('Təkrar tabı: səhvlər sırası → "səhvlərim" testi → testdən çıxış (leave-go)', async () => {
    await tid('result-close').click()
    await tid('tab-review').click()
    await tid('mistakes-informatika').click()
    await waitPath(ctx, /^\/test\//)
    await tid('stem').waitFor()
    expect(fake.sessionList().at(-1).mode === 'mistakes', '"səhvlərim" rejimi başlamadı')
    await tid('test-close').click()
    await tid('leave-sheet').waitFor()
    await tid('leave-go').click()
    await tid('mistakes-informatika').waitFor()
    expect((await tid('tab-review').getAttribute('aria-selected')) === 'true', 'çıxışdan sonra Təkrar tabına qayıtmadı')
  })

  await ctx.step('Profil "Nəticələrim": imtahan tarixi, hazırlıq, statistika (3 mövzu + 6 sınaq = 9 cavab) → Ayarlar → Hesab', async () => {
    await tid('tab-me').click()
    await tid('stats').waitFor()
    await tid('readiness').waitFor()
    await tid('week').waitFor()
    await tid('exam-date').click()
    await tid('exam-date-field').fill(bakuDatePlus(60))
    await tid('exam-date-save').click()
    await tid('exam-date-sheet').waitFor({ state: 'detached' })
    const examLabel = await tid('exam-date').getAttribute('aria-label')
    expect(examLabel?.includes(t.home.examIn(60)), `yazılan imtahan tarixi görünmür: "${examLabel}"`)
    const solved = (await tid('stat-solved').innerText()).replace(/\D/g, '')
    const server = fake.stats(prof().id).answered_total
    expect(server === 9, `serverdə cavab sayı 9 deyil: ${server}`)
    expect(solved === '9', `profildəki "həll edilib" sayı 9 deyil: ${solved}`)
    await tid('open-settings-row').click()
    await waitPath(ctx, /^\/settings$/)
    await tid('settings-account').click()
    await waitPath(ctx, /^\/settings\/account$/)
    await tid('sign-out').waitFor()
  })

  await ctx.step('çıxış: təsdiq pəncərəsi → giriş; access və refresh tokenlər ləğv; yenidən giriş Əsasa, tur təkrar açılmır', async () => {
    const uid = prof().id
    await tid('sign-out').click()
    await tid('sign-out-sheet').waitFor()
    await tid('sign-out-confirm').click()
    await waitPath(ctx, /\/sign-in$/)
    expect(fake.tokens.size === 0, 'çıxışdan sonra access token serverdə ləğv olunmadı')
    expect(![...fake.refresh.values()].some((s) => s.userId === uid), 'çıxışdan sonra refresh token serverdə qaldı')
    expect(await storedSessions(ctx) === 0, 'çıxışdan sonra sessiya brauzerdə qaldı')
    await signIn(ctx)
    await atHome(ctx)
    expect(!pathIs(ctx, /\/onboarding$/), 'köhnə hesab yenidən razılıq ekranına düşdü')
    // Çıxış turun lokal açarını silir; səhifə yenidən yüklənəndə tur yalnız serverdəki `tour_done_at` ilə gizli qalır.
    await reloadAt(ctx, /^\/$/)
    await atHome(ctx)
    await page.waitForTimeout(2_500)
    expect(await tid('tour-step').count() === 0, 'bitmiş tur yenidən açıldı (serverdəki tour_done_at nəzərə alınmadı)')
  })

  await ctx.step('hesab silmə: "SİL" yazılmadan və qısa basışla silinmir; saxlamaqla silinir → giriş; serverdə heç nə qalmır', async () => {
    const uid = prof().id
    const no = prof().student_no
    await tid('tab-me').click()
    await tid('open-settings-row').click()
    await tid('settings-account').click()
    await waitPath(ctx, /^\/settings\/account$/)
    await tid('delete-open').click()
    await tid('delete-confirm').waitFor()
    await hold(ctx, tid('delete-go'), 1_700)
    await page.waitForTimeout(500)
    expect(fake.deleted.length === 0, 'təsdiq sözü yazılmadan hesab silindi')
    await tid('delete-confirm').fill('sil')
    await hold(ctx, tid('delete-go'), 250)
    await page.waitForTimeout(1_000)
    expect(fake.deleted.length === 0, 'qısa basış hesabı sildi (HoldButton saxlamağı tələb etməlidir)')
    // Silinmiş istifadəçinin sessiyası GoTrue-da yoxdur: lokal çıxışın `logout` sorğusu 403 alır (supabase-js bunu çıxış sayır).
    const release = ctx.expectFail('/auth/v1/logout')
    await hold(ctx, tid('delete-go'), () => waitPath(ctx, /\/sign-in$/))
    release()
    expect(fake.deleted.includes(uid), 'account/delete serverə çatmadı')
    expect(!fake.userByKey(PHONE_KEY) && !fake.profiles.has(uid), 'istifadəçi və ya profil serverdə qaldı')
    expect(!fake.sessionList().some((s) => s.userId === uid) && !fake.consents.some((c) => c.user === uid), 'test sessiyaları və ya razılıqlar serverdə qaldı')
    expect(![...fake.refresh.values()].some((s) => s.userId === uid), 'silinmiş hesabın refresh tokeni qaldı')
    expect(await storedSessions(ctx) === 0, 'hesab silindikdən sonra sessiya brauzerdə qaldı')
    // Eyni nömrə ilə giriş TƏZƏ hesab açır (razılıq ekranı, yeni tələbə nömrəsi).
    await signIn(ctx)
    await waitPath(ctx, /\/onboarding$/)
    expect(prof() && prof().id !== uid && prof().student_no !== no && !prof().onboarded_at, 'silinmiş hesab bərpa olundu')
  })
}

async function failureFlow(ctx) {
  const { page, tid, fake } = ctx
  const uid = () => fake.userByKey(PHONE_KEY).id

  await ctx.step('yeni istifadəçi internetsiz: tanıtım ekranı və üstündə bildiriş; bağlayanda ekran qalır; internet qayıdanda mini test açılır', async () => {
    const broken = ctx.breakRoute('public/diagnostic', '/functions/v1/api/public/diagnostic', { abort: true })
    await page.goto(`${ctx.origin}/`)
    await waitPath(ctx, /\/welcome\/test$/)
    await tid('offline-notice').waitFor({ timeout: 20_000 })
    expect((await tid('offline-notice').innerText()).includes(t.guest.offlineText), 'bildirişdə "interneti yoxla" mətni yoxdur')
    await tid('offline-notice-close').click()
    await tid('offline-notice').waitFor({ state: 'detached' })
    await tid('offline-preview').waitFor()
    await tid('welcome-have-account').waitFor()
    // Hələ internet yoxdur: təkrar cəhd ekranı boşaltmır, bildiriş yenidən çıxır.
    await tid('diag-retry').click()
    await tid('offline-notice').waitFor({ timeout: 20_000 })
    expect(await tid('offline-preview').count() === 1, 'təkrar cəhddə tanıtım ekranı itdi')
    // İnternet qayıdır: heç bir düyməyə basılmadan mini test özü açılır.
    const release = ctx.expectFail(FAKE_SUPABASE_URL)
    await ctx.context.setOffline(true)
    await tid('offline-banner').waitFor({ timeout: 10_000 })
    broken.heal()
    await ctx.context.setOffline(false)
    await tid('diag-stem').waitFor({ timeout: 20_000 })
    release()
    expect(await tid('offline-notice').count() === 0, 'test açılandan sonra bildiriş qaldı')
    expect(await tid('offline-preview').count() === 0, 'test açılandan sonra tanıtım ekranı qaldı')
  })

  await ctx.step('hazırlıq: girişli hesab (qarşılamadan "hesabım var")', async () => {
    await page.goto(`${ctx.origin}/`)
    await waitPath(ctx, /\/welcome\/test$/)
    await tid('welcome-have-account').click()
    await waitPath(ctx, /\/sign-in$/)
    await signIn(ctx)
    await consent(ctx, PHONE_KEY)
  })

  await ctx.step('API 500 (question/next): Azərbaycanca xəta və "yenidən cəhd", boş ekran yox; bərpadan sonra sual; 1 cavab, çıxış', async () => {
    const broken = ctx.breakRoute('question/next', '/functions/v1/api/question/next', { status: 500 })
    await tid(`path-${topicA.id}`).click()
    await waitPath(ctx, /^\/test\//)
    await tid('test-retry').waitFor({ timeout: 20_000 })
    await expectAzError(ctx, { exact: errorText('internal') })
    expect(await tid('stem').count() === 0, 'xətada sual göstərilir')
    broken.heal()
    await tid('test-retry').click()
    await tid('stem').waitFor()
    const s = fake.sessionList().at(-1)
    await stemIs(ctx, s.items[0].q.stem)
    await tid(`opt-${fake.currentCorrectDisplay()}`).click()
    await tid('confirm').click()
    await tid('feedback').waitFor()
    await tid('next').click()
    await stemIs(ctx, s.items[1].q.stem)
    await tid('test-close').click()
    await tid('leave-sheet').waitFor()
    await tid('leave-go').click()
    await tid('resume-test').waitFor({ timeout: 20_000 })
    expect(s.state === 'active' && s.cursor === 1, `yarımçıq sessiya serverdə düzgün qalmadı: ${s.state}/${s.cursor}`)
  })

  await ctx.step('yarımçıq test: "davam et" eyni sessiyanı eyni sualdan açır; sual xətası bildirişi serverə yazılır', async () => {
    const s = fake.sessionList().at(-1)
    const count = fake.sessions.size
    await tid('resume-test').click()
    await waitPath(ctx, /^\/test\//)
    expect(new URL(page.url()).pathname.includes(s.id), `"davam et" başqa sessiya açdı: ${page.url()}`)
    await stemIs(ctx, s.items[1].q.stem)
    expect(fake.sessions.size === count && s.state === 'active', '"davam et" yeni sessiya başlatdı')
    await tid(`opt-${(fake.currentCorrectDisplay() + 1) % 4}`).click()
    await tid('confirm').click()
    await tid('feedback').waitFor()
    await tid('report-open-fb').click()
    await tid('report-sheet').waitFor()
    await tid('report-typo').click()
    await tid('report-note').fill('[DEMO] qeyd')
    await tid('report-send').click()
    await tid('report-sheet').waitFor({ state: 'detached' })
    const r = fake.reports.at(-1)
    expect(fake.reports.length === 1 && r.question === s.items[1].q.id && r.reason === 'typo' && r.note === '[DEMO] qeyd',
      `sual xətası bildirişi serverə düzgün getmədi: ${JSON.stringify(fake.reports)}`)
    await tid('test-close').click()
    await tid('leave-sheet').waitFor()
    await tid('leave-go').click()
    await tid('resume-test').waitFor({ timeout: 20_000 })
  })

  await ctx.step('şəbəkə qırılması (progress): Əsasda "internet yoxdur" xətası; bərpadan sonra Əsas yüklənir', async () => {
    const broken = ctx.breakRoute('progress', '/functions/v1/api/progress', { abort: true })
    await reloadAt(ctx, /^\/$/)
    const alert = await expectAzError(ctx, { exact: errorText('network') })
    expect(await tid('next-step').count() === 0 && await tid('resume-test').count() === 0, 'irəliləyiş alınmadan "növbəti addım" göstərildi')
    broken.heal()
    await alert.getByRole('button').click()
    // Sessiya serverdə aktiv qalır: növbəti addım "testə davam et"dir.
    await tid('resume-test').waitFor({ timeout: 20_000 })
    await alert.waitFor({ state: 'detached' })
  })

  await ctx.step('REST 500 (subjects): xəta göstərilir, fənnə bağlı yol yoxdur; bərpa + "yenidən cəhd" → yol qayıdır', async () => {
    const broken = ctx.breakRoute('rest:subjects', '/rest/v1/subjects', { status: 500 })
    await reloadAt(ctx, /^\/$/)
    const alert = await expectAzError(ctx)
    // Fənlər gəlməyibsə mövzu yolu (fəndən asılıdır) qurulmamalıdır; yalnız aktiv sessiyanın "davam et"i qala bilər.
    expect(await tid(`path-${topicA.id}`).count() === 0, 'fənlər alınmadan mövzu yolu göstərildi')
    const calls = fake.calls.length
    broken.heal()
    await alert.getByRole('button').click()
    await alert.waitFor({ state: 'detached', timeout: 20_000 })
    await tid(`path-${topicA.id}`).waitFor({ timeout: 20_000 })
    await tid('resume-test').waitFor()
    expect(fake.calls.slice(calls).includes('progress'), '"yenidən cəhd" irəliləyişi yeniləmədi')
  })

  await ctx.step('oflayn: zolaq görünür; internet qayıdanda zolaq gedir və düşmüş sorğu "yenidən cəhd"siz özü yenilənir', async () => {
    // Əvvəl irəliləyiş şəbəkədə düşür (məlumatsız xəta vəziyyəti), sonra brauzer oflayn olur.
    // Qeyd: oflaynda hələ açılmamış ekrana keçid vebdə JS parçasını yükləyə bilmir (hesabatda) — ona görə yalnız açıq ekran.
    const broken = ctx.breakRoute('progress', '/functions/v1/api/progress', { abort: true })
    await reloadAt(ctx, /^\/$/)
    const alert = await expectAzError(ctx, { exact: errorText('network') })
    const release = ctx.expectFail(FAKE_SUPABASE_URL)
    await ctx.context.setOffline(true)
    await tid('offline-banner').waitFor({ timeout: 10_000 })
    // Server bərpa olunur, amma brauzer hələ oflayndır: heç nə dəyişməməlidir.
    broken.heal()
    const before = fake.calls.filter((c) => c === 'progress').length
    await page.waitForTimeout(1_000)
    expect(await tid('offline-banner').count() === 1 && await tid('resume-test').count() === 0, 'oflaynda zolaq itdi və ya məlumat göründü')
    await ctx.context.setOffline(false)
    await tid('offline-banner').waitFor({ state: 'detached', timeout: 15_000 })
    // "Yenidən cəhd" basılmadan: yenidən qoşulma düşmüş sorğunu özü təkrarlayır.
    await tid('resume-test').waitFor({ timeout: 20_000 })
    await alert.waitFor({ state: 'detached' })
    expect(fake.calls.filter((c) => c === 'progress').length > before, 'internet qayıdandan sonra irəliləyiş serverdən yenilənmədi')
    release()
  })

  await ctx.step('internetsiz soyuq açılış: vaxtı keçmiş sessiya giriş ekranına atmır; "yenidən cəhd" və ya öz-özünə yenilənən token hesabı açır', async () => {
    /** Tokeni vaxtı keçmiş edir, yeniləməni şəbəkədə kəsir və tətbiqi yenidən açır. */
    const coldStart = async () => {
      const saved = await page.evaluate(() => {
        const k = Object.keys(localStorage).find((x) => x.includes('karyeram.auth') && (localStorage.getItem(x) ?? '').includes('refresh_token'))
        const v = JSON.parse(localStorage.getItem(k))
        localStorage.setItem(k, JSON.stringify({ ...v, expires_at: Math.floor(Date.now() / 1000) - 7200 }))
        return v
      })
      const broken = ctx.breakRoute('auth:/token', '/auth/v1/token', { abort: true })
      await reloadAt(ctx, /^\/$/)
      // Kitabxana təxminən 25 saniyə özü təkrar edir.
      await page.getByText(t.system.restoreOffline).waitFor({ timeout: 60_000 })
      expect(new URL(page.url()).pathname === '/', `giriş ekranına atdı: ${page.url()}`)
      return { broken, saved }
    }
    const a = await coldStart()
    a.broken.heal()
    await page.getByRole('alert').getByRole('button').click()
    await tid('resume-test').waitFor({ timeout: 15_000 })

    // İkinci yol: heç nə basılmır, kitabxana tokeni özü yeniləyir (TOKEN_REFRESHED). Profil oxunmalıdır.
    const b = await coldStart()
    b.broken.heal()
    await page.evaluate((session) => { new BroadcastChannel('karyeram.auth').postMessage({ event: 'TOKEN_REFRESHED', session }) }, b.saved)
    await tid('resume-test').waitFor({ timeout: 15_000 })
  })
}

async function gatesFlow(ctx) {
  const { page, tid, fake } = ctx
  const uid = () => fake.userByKey(PHONE_KEY).id

  await ctx.step('hazırlıq: girişli hesab', async () => {
    await page.goto(`${ctx.origin}/`)
    await waitPath(ctx, /\/welcome\/test$/)
    await tid('welcome-have-account').click()
    await waitPath(ctx, /\/sign-in$/)
    await signIn(ctx)
    await consent(ctx, PHONE_KEY)
  })

  await ctx.step('texniki iş: açılışda (app_config) ümumi ekran; API 503 maintenance da eyni ekranı açır; bitəndə "yenidən yoxla" qaytarır', async () => {
    fake.config.maintenance = true
    fake.config.message = '[DEMO] Texniki iş gedir'
    // app_config oxunana qədər açılan ekranların API sorğuları 503 ala bilər (gözləniləndir).
    const boot = ctx.expectFail('/functions/v1/api/')
    await reloadAt(ctx, /^\/$/)
    await tid('app-status-retry').waitFor({ timeout: 20_000 })
    expect(await tid('tab-index').count() === 0, 'texniki işdə tablar göstərilir')
    expect((await page.locator('body').innerText()).includes('[DEMO] Texniki iş gedir'), 'serverin texniki iş mesajı göstərilmədi')
    fake.config.maintenance = false
    await tid('app-status-retry').click()
    await atHome(ctx)
    boot()
    // İşləyən tətbiqdə (app_config hələ yenidən oxunmayıb) API cavabı (503 maintenance) da ümumi ekranı açır.
    const release = ctx.expectFail('/functions/v1/api/session/start')
    const sessions = fake.sessions.size
    fake.config.maintenance = true
    await tid(`path-${topicA.id}`).click()
    await tid('app-status-retry').waitFor({ timeout: 20_000 })
    expect(fake.sessions.size === sessions, 'texniki işdə test sessiyası yaradıldı')
    fake.config.maintenance = false
    fake.config.message = null
    await tid('app-status-retry').click()
    await atHome(ctx)
    release()
  })

  await ctx.step('köhnə versiya (min_version): yeniləmə ekranı; minimum endiriləndə "yenidən yoxla" qaytarır', async () => {
    fake.config.min_version = '999.0.0'
    const boot = ctx.expectFail('/functions/v1/api/')
    await reloadAt(ctx, /^\/$/)
    await tid('app-status-retry').waitFor({ timeout: 20_000 })
    expect(await tid('tab-index').count() === 0, 'köhnə versiyada tablar göstərilir')
    fake.config.min_version = '0.0.0'
    await tid('app-status-retry').click()
    await tid('tab-index').waitFor({ timeout: 20_000 })
    boot()
  })

  await ctx.step('yeni şərtlər (consent_required): razılıq ekranına yönləndirir; yeni versiyaya razılıqdan sonra Əsas', async () => {
    await tid('tab-index').click()
    await atHome(ctx)
    fake.legalVersion = '2027-01-01'
    const release = ctx.expectFail('/functions/v1/api/')
    await reloadAt(ctx, /^\/$/)
    await waitPath(ctx, /\/onboarding$/)
    release()
    // Hesabı olan istifadəçiyə "Xoş gəldin, qeydiyyatı bitir" yox, "Şərtlər yeniləndi" deyilir.
    await page.getByText(t.onboarding.againTitle, { exact: true }).filter({ visible: true }).waitFor()
    expect(!(await page.locator('body').innerText()).includes(t.onboarding.title), 'köhnə hesaba yeni qeydiyyat mətni göstərilir')
    await tid('name').fill('Demo Tələbə')
    for (const c of ['c-terms', 'c-privacy', 'c-age']) await tid(c).click()
    await tid('enter-school').click()
    await atHome(ctx)
    expect(fake.consented(uid()), 'yeni versiyaya razılıq serverə yazılmadı')
    await tid('tab-me').click()
    await tid('stats').waitFor()
  })

  await ctx.step('401: access token serverdə etibarsız → klient tokeni yeniləyir və sorğunu təkrarlayır (xəta yoxdur)', async () => {
    await tid('tab-index').click()
    await atHome(ctx)
    const grants = fake.refreshGrants
    fake.expireAccessTokens(uid())
    const release = ctx.expectFail('/functions/v1/api/')
    await reloadAt(ctx, /^\/$/)
    await atHome(ctx)
    await until(() => fake.refreshGrants > grants, 'klient 401-dən sonra tokeni yeniləmədi')
    await tid(`path-${topicA.id}`).waitFor({ timeout: 20_000 })
    expect(await page.getByRole('alert').filter({ visible: true }).count() === 0, 'token yeniləndikdən sonra xəta qutusu qaldı')
    release()
    expect(fake.tokens.size > 0, 'yenilənmiş token yoxdur')
  })

  await ctx.step('device_not_active: başqa cihaz aktivdir → testdə xəta və "bu cihazda davam et" → cihaz qaytarılır, sual gəlir', async () => {
    await tid(`path-${topicA.id}`).click()
    await waitPath(ctx, /^\/test\//)
    await tid('stem').waitFor()
    const s = fake.sessionList().at(-1)
    const mine = fake.devices.get(uid())
    await tid('test-close').click()
    await tid('leave-sheet').waitFor()
    await tid('leave-go').click()
    await tid('resume-test').waitFor({ timeout: 20_000 })
    fake.devices.set(uid(), 'demo-other-device-0001')
    const release = ctx.expectFail('/functions/v1/api/question/next')
    await tid('resume-test').click()
    await waitPath(ctx, /^\/test\//)
    await expectAzError(ctx, { exact: errorText('device_not_active') })
    expect(await tid('stem').count() === 0, 'cihaz aktiv deyilkən sual göstərildi')
    release()
    // Düymənin testID-si yoxdur (hesabatda qeyd olunub): rol və tətbiqin öz mətni (az.ts) ilə seçilir.
    await page.getByRole('button', { name: t.test.claimDevice, exact: true }).filter({ visible: true }).click()
    await stemIs(ctx, s.items[0].q.stem)
    expect(fake.devices.get(uid()) === mine, 'cihaz serverdə bu brauzerə qaytarılmadı')
    await tid('test-close').click()
    await tid('leave-sheet').waitFor()
    await tid('leave-go').click()
    await tid('resume-test').waitFor({ timeout: 20_000 })
  })

  await ctx.step('şikayət: tələbə profildən şikayət edir; tələbəyə admin siyahısı bağlıdır; admin görür, "Tədbir görüldü" ilə bağlayır', async () => {
    const mine = fake.profiles.get(uid())
    const other = { ...mine, id: 'dddddddd-0000-4000-8000-000000000042', student_no: 7042, display_name: '[DEMO] Pis Ad', username: 'demo.pis' }
    fake.profiles.set(other.id, other)
    await page.goto(`${ctx.origin}/profile/${other.student_no}`)
    await tid('profile-more').click({ timeout: 20_000 })
    await tid('profile-report').click()
    await tid('report-harassment').click()
    await tid('report-note').fill('[DEMO] adı təhqirdir')
    await tid('report-send').click()
    await tid('report-done').waitFor()
    expect((await tid('report-sheet').innerText()).includes(t.abuse.sentBody), 'şikayətdən sonra təsdiq mətni yoxdur')
    await tid('report-done').click()
    expect(fake.contentReports.length === 1 && fake.contentReports[0].target === other.id && fake.contentReports[0].reason === 'harassment', 'şikayət serverə düzgün yazılmadı')

    // Admin olmayan: server rədd edir, siyahı görünmür.
    const denied = ctx.expectFail('/functions/v1/api/admin/')
    await page.goto(`${ctx.origin}/admin`)
    await tid('tab-reports').click({ timeout: 20_000 })
    await expectAzError(ctx, { exact: errorText('forbidden') })
    expect(await tid('report-1').count() === 0, 'tələbə şikayətləri görür')
    denied()

    mine.role = 'admin'
    await page.reload()
    await tid('tab-reports').click({ timeout: 20_000 })
    const txt = await tid('report-1').innerText({ timeout: 20_000 })
    expect(txt.includes(other.display_name) && txt.includes('[DEMO] adı təhqirdir') && txt.includes(t.abuse.reasons.harassment), `şikayət kartı natamamdır: ${txt}`)
    await tid('report-1-handled').click()
    await tid('admin-reports-empty').waitFor()
    await tid('reports-closed').click()
    expect((await tid('report-1').innerText({ timeout: 20_000 })).includes(t.admin.reportActions.handled), 'bağlanmış şikayətdə əməl göstərilmir')
    await tid('report-1-profile').click()
    await waitPath(ctx, /^\/profile\/7042$/)
    mine.role = 'student'
    fake.profiles.delete(other.id)
  })

  await ctx.step('bütün sessiyalar ləğv (refresh də): klient yeniləyə bilmir → lokal çıxış və giriş ekranı', async () => {
    fake.revokeAllSessions(uid())
    const release = ctx.expectFail('/functions/v1/api/', '/auth/v1/token', '/auth/v1/logout')
    await reloadAt(ctx, /^\/$/)
    await waitPath(ctx, /\/sign-in$/)
    expect(await storedSessions(ctx) === 0, 'etibarsız sessiya brauzerdə qaldı')
    await tid('phone').waitFor()
    release()
  })
}

async function emailFlow(ctx) {
  const { page, tid, fake } = ctx

  await ctx.step('ictimai hesab silmə səhifəsi girişsiz açılır (yönləndirmə və API sorğusu yoxdur)', async () => {
    await page.goto(`${ctx.origin}/account-delete`)
    await tid('delpage-signin').waitFor({ timeout: 20_000 })
    await page.waitForTimeout(1_000)
    expect(pathIs(ctx, /\/account-delete$/), `girişsiz hesab silmə səhifəsindən yönləndirildi: ${page.url()}`)
    expect(await tid('delpage-go').count() === 0, 'girişsiz səhifədə "ayarlara keç" düyməsi var')
    expect(fake.calls.length === 0, `girişsiz səhifə Edge API çağırdı: ${fake.calls.join(', ')}`)
  })

  await ctx.step('e-poçt OTP ilə yeni hesab: giriş → razılıq → Əsas; atlanmış qarşılama serverə boş gedir', async () => {
    await tid('delpage-signin').click()
    await waitPath(ctx, /\/sign-in$/)
    await tid('tab-email').click()
    await tid('use-code').click()
    await tid('email').fill(NEW_EMAIL)
    await tid('send-code').click()
    await tid('otp').waitFor()
    await tid('otp').fill(FAKE_OTP)
    await tid('verify').click()
    await consent(ctx, NEW_EMAIL)
    const u = fake.userByKey(NEW_EMAIL)
    expect(u && u.app_metadata.provider === 'email' && !u.phone, 'hesab e-poçt ilə yaradılmadı')
    await until(() => fake.onboardingCalls.length > 0, 'onboarding/complete çağırılmadı')
    const c = fake.onboardingCalls[0]
    expect(c.hooks === null && c.diagnostic === null, `qarşılama keçilmədən qonaq məlumatı göndərildi: ${JSON.stringify(c)}`)
  })

  await ctx.step('hesab silmə səhifəsi girişli: "ayarlara keç" Hesab ekranını açır; çıxış', async () => {
    await page.goto(`${ctx.origin}/account-delete`)
    await tid('delpage-go').click()
    await waitPath(ctx, /^\/settings\/account$/)
    await tid('sign-out').click()
    await tid('sign-out-sheet').waitFor()
    await tid('sign-out-confirm').click()
    await waitPath(ctx, /\/sign-in$/)
  })

  await ctx.step('mövcud e-poçtla "Qeydiyyat": hesabın adı və parolu dəyişmir, yeni parol təklif olunur', async () => {
    await tid('mode-signup').click()
    await tid('tab-email').click()
    await tid('name').fill('Başqa Ad')
    await tid('email').fill(DEMO_PASSWORD_USER.email)
    await tid('password').fill(DEMO_PASSWORDS.fresh)
    for (const c of ['c-terms', 'c-privacy', 'c-age']) await tid(c).click()
    await tid('sign-up').click()
    await tid('otp').fill(FAKE_OTP)
    await tid('verify').click()
    await waitPath(ctx, /\/set-password$/)
    const u = fake.userByKey(DEMO_PASSWORD_USER.email)
    expect(u.password === DEMO_PASSWORD_USER.password && fake.profiles.get(u.id).display_name === DEMO_PASSWORD_USER.name, 'mövcud hesabın adı və ya parolu dəyişdi')
    await page.goto(`${ctx.origin}/settings/account`)
    await tid('sign-out').click()
    await tid('sign-out-sheet').waitFor()
    await tid('sign-out-confirm').click()
    await waitPath(ctx, /\/sign-in$/)
  })

  await ctx.step('parolla giriş: səhv parol rədd olunur, düzgün parolla razılığı olan hesab birbaşa Əsasa', async () => {
    await tid('tab-email').click()
    await tid('email').fill(DEMO_PASSWORD_USER.email)
    await tid('password').fill('demo-yanlis-parol')
    const release = ctx.expectFail('/auth/v1/token')
    await tid('password-sign-in').click()
    await expectAzError(ctx, { exact: errorText('invalid_credentials') })
    release()
    expect(pathIs(ctx, /\/sign-in$/) && fake.tokens.size === 0, 'səhv parolla sessiya verildi')
    // Hesab ekranı (əvvəlki addım) bu marşrutu özü çağırır: yalnız girişdən sonrakı çağırışlar sayılır.
    const asked = fake.calls.filter((c) => c === 'account/security').length
    await tid('password').fill(DEMO_PASSWORD_USER.password)
    await tid('password-sign-in').click()
    await atHome(ctx)
    expect(!pathIs(ctx, /\/onboarding$/), 'razılığı olan parol hesabı razılıq ekranına düşdü')
    const u = fake.userByKey(DEMO_PASSWORD_USER.email)
    expect([...fake.tokens.values()].some((s) => s.userId === u.id), 'parol hesabına sessiya verilmədi')
    expect(fake.devices.has(u.id), 'parolla girişdən sonra cihaz aktiv edilmədi (device/claim)')
    await page.waitForTimeout(1_500)
    expect(fake.calls.filter((c) => c === 'account/security').length === asked, 'parolla girişdən sonra serverdən parolun olub-olmaması soruşuldu')
  })
}

/** Parol (ADR 0018): məcburi addım, qaydalar, sızmış parol, digər cihazlar, artan gözləmə, "unutdum", köhnə hesab, server xətası. */
async function passwordFlow(ctx) {
  const { page, tid, fake } = ctx
  const user = () => fake.userByKey(NEW_EMAIL)
  const stored = (key) => page.evaluate((k) => localStorage.getItem(k), key)
  const patchStored = (key, patch) => page.evaluate(([k, p]) => localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), ...p })), [key, patch])
  const securityCalls = () => fake.calls.filter((c) => c === 'account/security').length
  const ruleOk = async (key) => (await tid(`pw-rule-${key}`).getAttribute('aria-label')).endsWith(`, ${t.pw.ruleMet}`)
  const codeSignIn = async (email) => {
    await tid('tab-email').click()
    await tid('use-code').click()
    await tid('email').fill(email)
    await tid('send-code').click()
    await tid('otp').waitFor()
    await tid('otp').fill(FAKE_OTP)
    await tid('verify').click()
  }
  const signOut = async () => {
    await page.goto(`${ctx.origin}/settings/account`)
    await tid('sign-out').click()
    await tid('sign-out-sheet').waitFor()
    await tid('sign-out-confirm').click()
    await waitPath(ctx, /\/sign-in$/)
  }
  /** Brauzerdən çıxan bütün sorğular (ünvan + gövdə): parolun və heşin hara getdiyini yoxlamaq üçün. */
  const wire = []
  page.on('request', (r) => wire.push({ url: r.url(), method: r.method(), body: r.postData() ?? '' }))

  await ctx.step('yeni hesab: razılıqdan sonra parol məcburidir; atlanmır, səhifə yenilənəndə və başqa ünvanda yenə açılır', async () => {
    await page.goto(`${ctx.origin}/`)
    await waitPath(ctx, /\/welcome\/test$/)
    await tid('welcome-have-account').click()
    await waitPath(ctx, /\/sign-in$/)
    await codeSignIn(NEW_EMAIL)
    await waitPath(ctx, /\/onboarding$/)
    await tid('name').fill('Demo Tələbə')
    for (const c of ['c-terms', 'c-privacy', 'c-age']) await tid(c).click()
    await tid('enter-school').click()
    await waitPath(ctx, /\/set-password$/)
    await tid('pw-new').waitFor()
    expect(await tid('pw-later').count() === 0 && await tid('pw-continue').count() === 0, 'məcburi addımda keçid düyməsi var')
    for (const path of ['/set-password', '/', '/review', `/room/${SUBJECTS[0].id}`]) {
      await page.goto(`${ctx.origin}${path}`)
      await tid('pw-new').waitFor({ timeout: 20_000 })
      expect(pathIs(ctx, /\/set-password$/), `parol qoyulmadan açıldı: ${path}`)
    }
  })

  await ctx.step('qaydalar canlı işarələnir; qısa, adlı, ardıcıl, məşhur və fərqli təkrarla düymə sönülüdür; göstər/gizlət', async () => {
    for (const [pw, rule] of [['gemi yel2', 'length'], ['sari gemi ay', 'digit'], ['tələbə gemi 27', 'personal'], ['karyeram gemi 2', 'personal'], ['gemi 1234 yel', 'pattern'], ['Password2026', 'common']]) {
      await tid('pw-new').fill(pw)
      await tid('pw-repeat').fill(pw)
      expect(!(await ruleOk(rule)), `qayda pozulub, amma ödənilmiş görünür: ${rule}`)
      expect(await tid('pw-save').isDisabled(), `zəif parolla düymə aktivdir: ${rule}`)
    }
    await tid('pw-new').fill(DEMO_PASSWORDS.pwned)
    for (const k of ['length', 'letter', 'digit', 'personal', 'pattern', 'common']) expect(await ruleOk(k), `düzgün parolda qayda ödənmədi: ${k}`)
    expect((await tid('pw-strength').innerText()).includes(t.pw.strength('').trim()), 'parolun gücü mətnlə göstərilmədi')
    await tid('pw-repeat').fill('basqa parol 2')
    await page.getByText(t.pw.mismatch).filter({ visible: true }).waitFor()
    expect(await tid('pw-save').isDisabled(), 'təkrar fərqlidir, düymə aktivdir')
    const attrs = () => tid('pw-new').evaluate((e) => [e.type, e.autocomplete])
    expect((await attrs()).join() === 'password,new-password', `sahənin növü: ${await attrs()}`)
    await tid('pw-show').click()
    expect((await attrs())[0] === 'text', '"Göstər" işləmir')
    await tid('pw-show').click()
  })

  await ctx.step('sızmış parol rədd olunur: serverə yalnız SHA-1-in 5 simvolu gedir; digər cihazın sessiyası bağlanır → Əsas', async () => {
    const other = fake.issueSession(user())
    await fillPassword(ctx, DEMO_PASSWORDS.pwned)
    await expectAzError(ctx, { exact: errorText('pwned_password') })
    expect(!user().password, 'sızmış parol qoyuldu')
    await fillPassword(ctx, DEMO_PASSWORDS.fresh)
    await atHome(ctx)
    expect(user().password === DEMO_PASSWORDS.fresh, 'parol serverə yazılmadı')
    expect(!fake.tokens.has(other.access_token) && !fake.refresh.has(other.refresh_token), 'digər cihazın sessiyası qaldı')
    expect(fake.tokens.size > 0, 'bu cihazın sessiyası bağlandı')
    const sha = (x) => createHash('sha1').update(x).digest('hex').toUpperCase()
    expect(JSON.stringify(fake.passwordChecks) === JSON.stringify([DEMO_PASSWORDS.pwned, DEMO_PASSWORDS.fresh].map((x) => ({ prefix: sha(x).slice(0, 5) }))), `yoxlamaya artıq məlumat getdi: ${JSON.stringify(fake.passwordChecks)}`)
    // Parol yalnız GoTrue-ya (PUT /user), tam heş heç yerə.
    const bodies = wire.map((r) => ({ ...r, all: `${decodeURIComponent(r.url)} ${r.body}` }))
    const leaks = bodies.filter((r) => [DEMO_PASSWORDS.pwned, DEMO_PASSWORDS.fresh].some((x) => r.all.includes(x) || r.all.toUpperCase().includes(sha(x).slice(5, 20))))
    expect(leaks.length === 1 && leaks[0].method === 'PUT' && leaks[0].url.includes('/auth/v1/user'), `parol və ya heş başqa yerə getdi: ${leaks.map((r) => `${r.method} ${r.url}`).join(', ')}`)
    const store = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + location.href + JSON.stringify(history.state))
    expect(!store.includes(DEMO_PASSWORDS.fresh) && !store.includes(DEMO_PASSWORDS.pwned), 'parol brauzerin yaddaşında və ya ünvanda qaldı')
    await passTour(ctx, NEW_EMAIL)
  })

  await ctx.step('parol varsa növbəti açılışda serverdən soruşulmur; çıxışda cihazdakı qeyd silinir', async () => {
    const n = securityCalls()
    await reloadAt(ctx, /^\/$/)
    await atHome(ctx)
    await page.waitForTimeout(1_500)
    expect(securityCalls() === n, 'parol bilindiyi halda account/security çağırıldı')
    expect(JSON.parse(await stored('karyeram.pw.state')).uid === user().id, 'vəziyyət hesab ID-si ilə saxlanmayıb')
    await signOut()
    expect(await stored('karyeram.pw.state') === null, 'çıxışdan sonra parol qeydi cihazda qaldı')
  })

  await ctx.step('5 yanlış cəhd: 30 s gözləmə (yeniləmə sıfırlamır), kodla giriş açıq qalır; mətn hesabın olub-olmadığını bildirmir', async () => {
    await tid('tab-email').click()
    const release = ctx.expectFail('/auth/v1/token')
    const texts = new Set()
    for (let i = 0; i < 5; i++) {
      // Növbə ilə: olan hesab və heç vaxt açılmamış hesab. Mətn eyni olmalıdır.
      await tid('email').fill(i % 2 ? 'demo.yoxdur@karyeram-e2e.invalid' : NEW_EMAIL)
      const before = JSON.parse((await stored('karyeram.pw.lock')) ?? '{"fails":0}').fails
      await tid('password').fill('demo yanlis 1')
      await tid('password-sign-in').click()
      await page.waitForFunction(([k, n]) => (JSON.parse(localStorage.getItem(k) ?? '{"fails":0}').fails) === n + 1, ['karyeram.pw.lock', before])
      if (i < 4) texts.add((await (await expectAzError(ctx, { exact: errorText('invalid_credentials') })).innerText()).trim())
    }
    expect(texts.size === 1, `xəta mətni hesaba görə dəyişir: ${[...texts].join(' | ')}`)
    await expectAzError(ctx, { exact: t.pw.locked })
    expect(await tid('password-sign-in').isDisabled() && /\d+/.test(await tid('password-sign-in').innerText()), 'gözləmə göstərilmir')
    expect(Object.keys(JSON.parse(await stored('karyeram.pw.lock'))).sort().join() === 'at,fails,until', 'gözləmə qeydində artıq məlumat var')
    release()
    await reloadAt(ctx, /\/sign-in$/)
    await tid('tab-email').click()
    await tid('email').fill(NEW_EMAIL)
    await tid('password').fill(DEMO_PASSWORDS.fresh)
    await page.getByText(t.pw.locked).filter({ visible: true }).waitFor()
    expect(await tid('password-sign-in').isDisabled(), 'səhifə yenilənəndə gözləmə sıfırlandı')
    expect(await tid('use-code').isEnabled(), 'gözləmədə kodla giriş bağlıdır')
  })

  await ctx.step('"Parolu unutmusan?": kodla giriş → yeni parol ekranı; köhnə parol qəbul olunmur; "Hazırdır" → Əsas; yeni parolla giriş', async () => {
    await tid('forgot-password').click()
    await tid('forgot-lead').waitFor()
    await tid('send-code').click()
    await tid('otp').waitFor()
    await tid('otp').fill(FAKE_OTP)
    await tid('verify').click()
    await waitPath(ctx, /\/set-password$/)
    await page.getByText(t.pw.resetTitle, { exact: true }).filter({ visible: true }).waitFor()
    const release = ctx.expectFail('/auth/v1/user')
    await fillPassword(ctx, DEMO_PASSWORDS.fresh)
    await expectAzError(ctx, { exact: errorText('same_password') })
    release()
    await fillPassword(ctx, DEMO_PASSWORDS.next)
    await tid('pw-others').filter({ hasText: t.pw.othersOut }).waitFor()
    expect(user().password === DEMO_PASSWORDS.next, 'yeni parol serverə yazılmadı')
    await tid('pw-done').click()
    await atHome(ctx)
    await signOut()
    await patchStored('karyeram.pw.lock', { until: 0 })
    await reloadAt(ctx, /\/sign-in$/)
    await tid('tab-email').click()
    await tid('email').fill(NEW_EMAIL)
    await tid('password').fill(DEMO_PASSWORDS.next)
    await tid('password-sign-in').click()
    await atHome(ctx)
    expect(await stored('karyeram.pw.lock') === null, 'uğurlu girişdən sonra cəhd sayı qaldı')
    await signOut()
  })

  await ctx.step('köhnə parolsuz hesab: bir dəfə təklif, "Sonra" 7 gün susdurur (sorğu da yoxdur), sonra yenidən', async () => {
    await codeSignIn(DEMO_OLD_USER.email)
    await waitPath(ctx, /\/set-password$/)
    await tid('pw-later').click()
    await atHome(ctx)
    const n = securityCalls()
    await reloadAt(ctx, /^\/$/)
    await atHome(ctx)
    await page.waitForTimeout(1_500)
    expect(pathIs(ctx, /^\/$/) && securityCalls() === n, '"Sonra"dan sonra yenə soruşuldu')
    const { snoozeUntil } = JSON.parse(await stored('karyeram.pw.state'))
    expect(Math.abs(snoozeUntil - Date.now() - 7 * 86_400_000) < 120_000, `susma müddəti 7 gün deyil: ${snoozeUntil}`)
    await patchStored('karyeram.pw.state', { snoozeUntil: Date.now() - 1_000 })
    await page.reload()
    await waitPath(ctx, /\/set-password$/)
    await tid('pw-later').click()
    await atHome(ctx)
  })

  await ctx.step('Ayarlar: parolsuz hesabda nişan; köhnə sessiyada kod sahəsi açılır, səhv kod rədd, düz kodla qoyulur; nişan itir', async () => {
    const old = fake.userByKey(DEMO_OLD_USER.email)
    fake.ageSessions(old.id)
    await tid('tab-me').click()
    await tid('open-settings-row').click()
    await tid('settings-account').click()
    await tid('password-missing').waitFor()
    await tid('password-open').click()
    await waitPath(ctx, /^\/settings\/password$/)
    expect(await tid('pw-code').count() === 0, 'kod lazım olmadan istənildi')
    const release = ctx.expectFail('/auth/v1/user')
    await fillPassword(ctx, DEMO_PASSWORDS.fresh)
    await tid('pw-code').waitFor()
    expect(fake.reauthSent.has(old.id) && !old.password, 'təsdiq kodu göndərilmədi')
    expect(await tid('pw-new').inputValue() === DEMO_PASSWORDS.fresh, 'kod istəniləndə yazılmış parol itdi')
    await tid('pw-code').fill('000000')
    await tid('pw-save').click()
    await tid('pw-code-error').filter({ hasText: errorText('reauthentication_not_valid') }).waitFor()
    release()
    await tid('pw-code').fill(FAKE_OTP)
    await tid('pw-save').click()
    await tid('pw-others').waitFor()
    expect(old.password === DEMO_PASSWORDS.fresh, 'parol kodla qoyulmadı')
    await tid('pw-done').click()
    await waitPath(ctx, /^\/settings\/account$/)
    await tid('password-missing').waitFor({ state: 'detached' })
    await signOut()
  })

  await ctx.step('server xətası bloklamır: vəziyyət bilinməyəndə Əsas açılır; məcburi addımda "İndilik davam et", növbəti açılışda yenə addım', async () => {
    // Yeni dövrün parolsuz hesabı, cihazda qeyd yoxdur (yeni telefon).
    const u = user()
    delete u.password
    const sec = ctx.breakRoute('account/security', '/functions/v1/api/account/security', { status: 500 })
    await codeSignIn(NEW_EMAIL)
    await atHome(ctx)
    await until(() => securityCalls() > 0, 'account/security çağırılmadı')
    await page.waitForTimeout(3_000)
    expect(pathIs(ctx, /^\/$/), 'server cavab vermədiyi halda istifadəçi bloklandı')
    sec.heal()
    await page.reload()
    await waitPath(ctx, /\/set-password$/)
    expect(await tid('pw-later').count() === 0, 'yeni hesabda "Sonra" var')
    const put = ctx.breakRoute('auth:/user', '/auth/v1/user', { status: 500 })
    await fillPassword(ctx, DEMO_PASSWORDS.fresh)
    await expectAzError(ctx)
    await tid('pw-continue').click()
    await atHome(ctx)
    put.heal()
    await page.reload()
    await waitPath(ctx, /\/set-password$/)
    await fillPassword(ctx, DEMO_PASSWORDS.fresh)
    await atHome(ctx)
    expect(user().password === DEMO_PASSWORDS.fresh, 'parol sonda qoyulmadı')
  })
}

/** Çoxfənli qarışıq test (/mix) və fənn otağında səsli dərslərin siyahısı. */
async function mixFlow(ctx) {
  const { page, tid, fake } = ctx
  const topicC = TOPICS.find((x) => x.subject_id === SUBJECTS[1].id)
  const names = SUBJECTS.map((x) => x.name).join(', ')

  await ctx.step('hazırlıq: girişli hesab', async () => {
    await page.goto(`${ctx.origin}/`)
    await waitPath(ctx, /\/welcome\/test$/)
    await tid('welcome-have-account').click()
    await waitPath(ctx, /\/sign-in$/)
    await signIn(ctx)
    await consent(ctx, PHONE_KEY)
  })

  await ctx.step('qarışıq test: Təkrardan açılır, seçimsiz başlamır, iki fəndən iki mövzu ilə hər ikisindən sual gəlir', async () => {
    await tid('tab-review').click()
    await waitPath(ctx, /^\/review$/)
    await tid('go-mix').click()
    await waitPath(ctx, /^\/mix$/)
    await tid('mix-start').filter({ hasText: t.mix.none }).waitFor()
    await tid(`mix-topic-${topicA.id}`).click()
    await tid(`mix-topic-${topicC.id}`).click()
    // Hər mövzuda 3 demo sual var: 20 seçilsə də düymə olmayan sualı vəd etmir.
    await tid('mix-start').filter({ hasText: t.mix.start(2, 6) }).waitFor()
    await tid('mix-start').click()
    await waitPath(ctx, /^\/test\//)
    const s = fake.sessionList().at(-1)
    expect(s.mode === 'mixed' && s.subjects.length === 2 && s.items.length === 6, `sessiya çoxfənli deyil: ${s.mode}/${s.subjects}/${s.items.length}`)
    expect(new Set(s.items.map((i) => i.q.topic_id)).size === 2, 'seçilən mövzulardan birinə sual düşmədi')
    await stemIs(ctx, s.items[0].q.stem)
    expect(s.items[0].q.subject_id !== s.items[1].q.subject_id, 'fənlər növbələşmir')
  })

  await ctx.step('qarışıq test: yarıda çıxış → "davam et" → bitir; nəticə sadədir (yalnız hesab və növbəti addım), gündəlikdə hər iki fənn', async () => {
    const s = fake.sessionList().at(-1)
    await tid('test-close').click()
    await tid('leave-sheet').waitFor()
    await tid('leave-go').click()
    // Çıxış /mix-ə qaytarır: keçid bitməmiş `goto` etsək, tətbiq ünvanı yenidən /mix edir.
    await waitPath(ctx, /^\/mix$/)
    await tid('mix-start').waitFor()
    await page.goto(`${ctx.origin}/`)
    await waitPath(ctx, /^\/$/)
    await tid('resume-test').waitFor({ timeout: 20_000 })
    await tid('resume-test').click()
    await waitPath(ctx, /^\/test\//)
    for (let i = 0; i < s.items.length; i++) {
      await stemIs(ctx, s.items[i].q.stem)
      await tid(`opt-${fake.currentCorrectDisplay()}`).click()
      await tid('confirm').click()
      await tid('feedback').waitFor()
      await expectCursor(s, i + 1)
      await tid('next').click()
    }
    await waitPath(ctx, /^\/result\//)
    await tid('score').waitFor()
    expect((await tid('score').innerText()).trim() === '6', 'nəticə 6 düz cavabı göstərmir')
    for (const id of ['percent', 'bonus-card', 'mix-again', 'all-questions', 'story-open']) expect(await tid(id).count() === 0, `nəticədə artıq blok var: ${id}`)
    expect(fake.diary[0].title === `Qarışıq test · ${names}`, `gündəlik başlığı: ${fake.diary[0].title}`)
  })

  await ctx.step('son seçim yadda qalır; fənn otağında səsli dərslər siyahısı görünür', async () => {
    await page.goto(`${ctx.origin}/mix`)
    await tid('mix-start').filter({ hasText: t.mix.start(2, 6) }).waitFor({ timeout: 20_000 })
    await page.goto(`${ctx.origin}/room/${SUBJECTS[0].id}`)
    await tid('lesson-hw').waitFor({ timeout: 20_000 })
  })

  await ctx.step('sınaq yarıda bitirilir: ekranda seçilmiş cavab da serverə gedir, qalan suallar boş qalır', async () => {
    await page.goto(`${ctx.origin}/`)
    await waitPath(ctx, /^\/$/)
    await tid('tab-exam').click()
    await tid('exam-start').click()
    await waitPath(ctx, /^\/test\//)
    const s = fake.sessionList().at(-1)
    await stemIs(ctx, s.items[0].q.stem)
    await tid('opt-0').click()
    await tid('confirm').click()
    await expectCursor(s, 1)
    // 2-ci sualda seçim edilir, amma "növbəti" basılmır: sınaq paletdən bitirilir.
    await stemIs(ctx, s.items[1].q.stem)
    await tid('opt-1').click()
    await tid('exam-palette').click()
    await tid('exam-finish-open').click()
    await tid('finish-sheet').waitFor()
    await hold(ctx, tid('finish-now'), () => waitPath(ctx, /^\/result\//))
    await tid('score').waitFor()
    expect(s.state === 'finished', 'sınaq bitmədi')
    expect(s.items[1].answered && s.items[1].chosen === 1, 'yarıda bitirəndə ekrandakı seçilmiş cavab itdi')
    expect(s.items.slice(2).every((i) => !i.answered), 'baxılmamış sual cavablı sayıldı')
  })
}

/** Motivasiya pəncərəsi (ADR 0019) və zəif internet: gec gələn cavab, birdəfəlik qırılma, təkrar basış. */
async function slowFlow(ctx) {
  const { page, tid, fake } = ctx
  const DAY = 'karyeram.nudge.day'
  const day = () => page.evaluate((k) => localStorage.getItem(k), DAY)
  const yesterday = () => page.evaluate((k) => localStorage.setItem(k, '2026-01-01'), DAY)

  await ctx.step('hazırlıq: girişli hesab', async () => {
    await page.goto(`${ctx.origin}/`)
    await waitPath(ctx, /\/welcome\/test$/)
    await tid('welcome-have-account').click()
    await waitPath(ctx, /\/sign-in$/)
    await signIn(ctx)
    await consent(ctx, PHONE_KEY)
  })

  await ctx.step('motivasiya: ilk gün çıxmır; ertəsi gün bir dəfə; real say yoxdursa ümumi mətn; bağlananda həmin gün təkrar çıxmır', async () => {
    await page.waitForTimeout(1_000)
    expect(await tid('nudge').count() === 0, 'ilk açılışda pəncərə çıxdı')
    await page.waitForFunction((k) => localStorage.getItem(k) !== null, DAY)
    expect(await day() === bakuToday(), `gün yazılmadı: ${await day()}`)
    await yesterday()
    await reloadAt(ctx, /^\/$/)
    await tid('nudge-text').waitFor({ timeout: 20_000 })
    const txt = (await tid('nudge-text').innerText()).trim()
    expect(t.nudge.daily.includes(txt), `ümumi mətn deyil: ${txt}`)
    await page.keyboard.press('Escape')
    await tid('nudge').waitFor({ state: 'detached' })
    await reloadAt(ctx, /^\/$/)
    await atHome(ctx)
    await page.waitForTimeout(1_500)
    expect(await tid('nudge').count() === 0, 'eyni gündə ikinci dəfə çıxdı')
  })

  await ctx.step('motivasiya: serverin real sayı ilə; Ayarlarda söndürüləndə çıxmır; "Başla" növbəti mövzunu açır', async () => {
    fake.motivation = { solved: 34, name: null }
    await yesterday()
    await page.goto(`${ctx.origin}/settings/notifications`)
    await tid('notify-nudge').click()
    await page.waitForFunction(() => localStorage.getItem('karyeram.nudge.off') === '1')
    await page.goto(`${ctx.origin}/`)
    await atHome(ctx)
    await page.waitForTimeout(1_500)
    expect(await tid('nudge').count() === 0, 'söndürülmüş pəncərə çıxdı')
    await page.evaluate(() => localStorage.setItem('karyeram.nudge.off', '0'))
    await page.reload()
    await tid('nudge-text').waitFor({ timeout: 20_000 })
    expect((await tid('nudge-text').innerText()).trim() === t.nudge.social(t.nudge.someone, 34), 'serverin sayı göstərilmədi')
    await tid('nudge-start').click()
    await waitPath(ctx, /^\/test\//)
    await tid('stem').waitFor()
    await tid('test-close').click()
    await tid('leave-go').click()
    await atHome(ctx)
  })

  await ctx.step('zəif internet (hər cavab 1,5 s, bir qırılma): Əsas xətasız yüklənir, cavab bir dəfə yazılır, test bitir', async () => {
    fake.delayMs = 1_500
    // İlk cəhd qırılır, tətbiq özü təkrarlayır: tələbə xəta görmür.
    const broken = ctx.breakRoute('progress', '/functions/v1/api/progress', { abort: true, times: 1 })
    await page.reload()
    await tid('resume-test').waitFor({ timeout: 40_000 })
    expect(await page.getByRole('alert').filter({ visible: true }).count() === 0, 'zəif internetdə xəta göstərildi')
    broken.heal()
    await tid('resume-test').click()
    await waitPath(ctx, /^\/test\//)
    await tid('stem').waitFor({ timeout: 20_000 })
    const s = fake.sessionList().at(-1)
    for (let i = 0; i < s.items.length; i++) {
      await stemIs(ctx, s.items[i].q.stem)
      await tid(`opt-${fake.currentCorrectDisplay()}`).click()
      // Səbirsiz ikiqat basış: ikinci cavab növbəti suala düşməməlidir.
      await tid('confirm').dblclick()
      await tid('feedback').waitFor({ timeout: 20_000 })
      expect(s.cursor === i + 1, `ikiqat basış ${s.cursor} cavab yazdı (gözlənilən ${i + 1})`)
      await tid('next').click()
    }
    await waitPath(ctx, /^\/result\//)
    await tid('score').waitFor({ timeout: 20_000 })
    expect((await tid('score').innerText()).trim() === String(s.items.length), 'nəticə düzgün deyil')
    fake.delayMs = 0
  })

  await ctx.step('adsız sayğac: ekran və vaxt göndərilir, istifadəçi məlumatı yoxdur', async () => {
    await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { error: new RangeError('demo ad@email.com 0501234567') })))
    await until(() => fake.metrics.some((m) => m.items.some((i) => i.kind === 'error')), 'xəta sayğacı göndərilmədi', 20_000)
    const all = JSON.stringify(fake.metrics)
    expect(all.includes('js:RangeError') && all.includes('"kind":"screen"') && all.includes('"kind":"api"'), `sayğac natamamdır: ${all.slice(0, 400)}`)
    const p = profileOf(fake, PHONE_KEY)
    for (const x of [p.id, PHONE_KEY, 'ad@email.com', '0501234567', 'Demo Tələbə', fake.sessionList().at(-1).id]) expect(!all.includes(x), `sayğacda şəxsi məlumat var: ${x}`)
  })
}

// ---- 5. İşə salma ----
const SCENARIOS = { main: mainFlow, failure: failureFlow, gates: gatesFlow, email: emailFlow, password: passwordFlow, mix: mixFlow, slow: slowFlow }
const wanted = (process.env.E2E_VIEWPORTS || 'phone,desktop').split(',').map((s) => s.trim()).filter(Boolean)
const scenarios = (process.env.E2E_SCENARIOS || Object.keys(SCENARIOS).join(',')).split(',').map((s) => s.trim()).filter(Boolean)
for (const vp of wanted) if (!VIEWPORTS[vp]) { console.error(`naməlum ölçü: ${vp}`); process.exit(2) }
for (const sc of scenarios) if (!SCENARIOS[sc]) { console.error(`naməlum ssenari: ${sc}`); process.exit(2) }

const started = new Date()
const runs = []
let server = null
let browser = null
let closing = false
try {
  server = await startStaticServer(DIST, PORT)
  browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM || undefined, headless: process.env.E2E_HEADED !== '1' })
  browser.on('disconnected', () => { if (!closing) console.error(`Chromium bağlantısı kəsildi (${new Date().toISOString()}): brauzer çökdü və ya kənardan bağlandı`) })
  for (const vp of wanted) {
    for (const sc of scenarios) runs.push(await scenario(browser, server.origin, vp, sc, SCENARIOS[sc]))
  }
} catch (e) {
  // Brauzer və ya server açılmadı / çökdü: indiyədək yığılan nəticələr itmir, xəta xülasəyə və annotasiyaya düşür.
  runs.push({ vp: '-', name: '(çərçivə)', ok: false, ms: 0, results: [{ title: '(brauzer və ya server)', status: 'FAIL', msg: (e?.message ?? String(e)).split('\n').slice(0, 6).join(' / ') }] })
} finally {
  closing = true
  if (browser) await browser.close().catch(() => {})
  if (server) await server.close()
}

let pass = 0, fail = 0, skip = 0
console.log(`\nMock E2E (${started.toISOString()}), viewport: ${wanted.join(', ')}; ssenari: ${scenarios.join(', ')}${THROTTLE > 1 ? `; CPU ${THROTTLE}× yavaş` : ''}`)
for (const r of runs) {
  console.log(`\n[${r.vp}] ${r.name}: ${r.ok ? 'KEÇDİ' : 'DÜŞDÜ'} (${(r.ms / 1000).toFixed(1)} s)`)
  for (const s of r.results) {
    if (s.status === 'ok') pass++; else if (s.status === 'skip') skip++; else fail++
    console.log(`  ${s.status === 'ok' ? 'ok  ' : s.status === 'skip' ? 'skip' : 'FAIL'} ${s.title}${s.ms !== undefined ? ` (${s.ms} ms)` : ''}${s.msg ? `\n       ${s.msg}` : ''}`)
    if (s.status === 'FAIL') annotate(`[${r.vp}] ${r.name} › ${s.title}`, s.msg)
  }
}
console.log(`\nCəmi: ${pass} keçdi, ${fail} düşdü, ${skip} atlandı; ${((Date.now() - started.getTime()) / 1000).toFixed(1)} s.`)
if (fail || skip) console.log(`Xəta materialları: ${ART}`)
process.exit(fail || skip ? 1 : 0)
