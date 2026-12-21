#!/usr/bin/env node
/**
 * Reklam (AdMob) yığım yoxlaması (yayım auditi D-201). android-apk.yml-də `expo prebuild`-dən ƏVVƏL işləyir.
 * İstifadə: node .github/scripts/ads-guard.mjs   (dəyərlər env-dən: BUILD_TYPE, ADS_VAR, ADMOB_ANDROID_APP_ID,
 *           EXPO_PUBLIC_ADMOB_INTERSTITIAL_ANDROID, EXPO_PUBLIC_ADMOB_REWARDED_ANDROID)
 *
 * Qayda:
 * - pilot: ADS boşdursa reklam açıqdır ('1'); real ID verilməyibsə Google-un test reklamı (inkişaf üçün düzgündür).
 * - store: ADS açıq yazılmalıdır ('1' real reklam və ya '0' reklamsız). ADS=1 olanda tətbiq ID-si və iki vahid ID-si
 *   real formatda, Google-un test nəşriyyatçısı (3940256099942544) olmadan, eyni nəşriyyatçıdan və boşluqsuz
 *   (kəsilmir: tətbiq dəyəri olduğu kimi oxuyur) olmalıdır; əks halda yığım dayanır. Beləcə mağazaya səhvən "Test Ad" göstərən yığım getmir.
 * Nəticə: EXPO_PUBLIC_ADS dəyəri $GITHUB_ENV-ə yazılır (sonrakı addımlar, Metro bundle-ı onu görür).
 * ID-lər sirr deyil (manifestə və bundle-a yazılır), amma log-a çap olunmur.
 */
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const TEST_PUBLISHER = '3940256099942544'
const APP_RE = /^ca-app-pub-(\d+)~\d+$/
const UNIT_RE = /^ca-app-pub-(\d+)\/\d+$/

/**
 * Saf yoxlama. Qaytarır: { ads: '0'|'1'|null, errors: string[], notes: string[] }.
 * errors boş deyilsə yığım dayanmalıdır (ads onda null ola bilər).
 */
export function checkAds({ buildType, ads, appId, interstitial, rewarded }) {
  const errors = []
  const notes = []
  const t = (v) => (typeof v === 'string' ? v.trim() : '')
  const mode = t(buildType) || 'pilot'
  const raw = t(ads)
  if (mode !== 'pilot' && mode !== 'store') return { ads: null, errors: [`naməlum yığım növü: ${mode} (pilot və ya store)`], notes }
  if (raw !== '' && raw !== '0' && raw !== '1') {
    return { ads: null, errors: [`ADS dəyişəni yalnız 1 (reklam var) və ya 0 (reklam yoxdur) ola bilər, indi: "${raw}"`], notes }
  }

  if (mode === 'pilot') {
    const on = raw === '' ? '1' : raw
    if (on === '0') { notes.push('Reklam söndürülüb (ADS=0).'); return { ads: on, errors, notes } }
    const ids = [t(appId), t(interstitial), t(rewarded)]
    const real = ids.filter((v) => {
      const pub = (APP_RE.exec(v) ?? UNIT_RE.exec(v))?.[1]
      return pub !== undefined && pub !== TEST_PUBLISHER
    }).length
    if (real === 0) notes.push('Pilot yığımı: Google-un TEST reklamları göstərilir ("Test Ad"). Bu, sınaq üçün düzgündür.')
    else notes.push('Pilot yığımında real AdMob ID-ləri var: öz reklamına basma, telefonunu AdMob-da test cihazı kimi əlavə et.')
    return { ads: on, errors, notes }
  }

  // store
  if (raw === '') {
    errors.push('store yığımında reklam seçimi açıq yazılmalıdır: GitHub → Settings → Secrets and variables → Actions → '
      + 'Variables → ADS = 1 (real reklam; ADMOB_ANDROID_APP_ID, ADMOB_INTERSTITIAL_ANDROID, ADMOB_REWARDED_ANDROID lazımdır) '
      + 'və ya ADS = 0 (reklamsız yığım).')
    return { ads: null, errors, notes }
  }
  if (raw === '0') { notes.push('store yığımı REKLAMSIZDIR (ADS=0).'); return { ads: '0', errors, notes } }

  // ID-lər KƏSİLMİR: tətbiq (`ads.ts` unitsFor, `app.config.js`) env dəyərini olduğu kimi oxuyur və boşluqlu ID-ni
  // tanımayıb səssizcə Google-un TEST vahidinə keçir. Ona görə boşluqlu dəyər burada xətadır.
  const s = (v) => (typeof v === 'string' ? v : '')
  const checks = [
    ['ADMOB_ANDROID_APP_ID', s(appId), APP_RE, 'ca-app-pub-<rəqəm>~<rəqəm>'],
    ['ADMOB_INTERSTITIAL_ANDROID', s(interstitial), UNIT_RE, 'ca-app-pub-<rəqəm>/<rəqəm>'],
    ['ADMOB_REWARDED_ANDROID', s(rewarded), UNIT_RE, 'ca-app-pub-<rəqəm>/<rəqəm>'],
  ]
  const pubs = new Set()
  for (const [name, v, re, shape] of checks) {
    const m = re.exec(v)
    if (!v.trim()) errors.push(`${name} verilməyib (GitHub → Settings → Secrets and variables → Actions → Variables).`)
    else if (v !== v.trim()) errors.push(`${name}-də boşluq var (əvvəlində və ya sonunda boşluq və ya yeni sətir): dəyəri boşluqsuz yenidən yaz, yoxsa tətbiq Google-un TEST reklamını göstərər.`)
    else if (!m) errors.push(`${name} formatı səhvdir: ${shape} olmalıdır.`)
    else if (m[1] === TEST_PUBLISHER) errors.push(`${name} Google-un TEST ID-sidir: mağaza yığımına real AdMob ID-si lazımdır.`)
    else pubs.add(m[1])
  }
  if (errors.length === 0 && pubs.size > 1) errors.push('AdMob ID-ləri fərqli hesablardandır (ca-app-pub-<nömrə> eyni olmalıdır).')
  if (errors.length > 0) {
    errors.push('Reklamsız yığmaq istəyirsənsə ADS = 0 qoy.')
    return { ads: null, errors, notes }
  }
  notes.push('store yığımı real AdMob ID-ləri ilə (ADS=1).')
  return { ads: '1', errors, notes }
}

function main() {
  const e = process.env
  const r = checkAds({
    buildType: e.BUILD_TYPE,
    ads: e.ADS_VAR,
    appId: e.ADMOB_ANDROID_APP_ID,
    interstitial: e.EXPO_PUBLIC_ADMOB_INTERSTITIAL_ANDROID,
    rewarded: e.EXPO_PUBLIC_ADMOB_REWARDED_ANDROID,
  })
  for (const n of r.notes) console.log(`::notice::${n}`)
  if (r.errors.length > 0) {
    for (const x of r.errors) console.error(`::error::Reklam yoxlaması: ${x}`)
    process.exit(1)
  }
  const line = `EXPO_PUBLIC_ADS=${r.ads}\n`
  if (e.GITHUB_ENV) appendFileSync(e.GITHUB_ENV, line)
  else process.stdout.write(line)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
