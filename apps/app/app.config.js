// app.json-u genişləndirir: veb tətbiq alt qovluqda (məs. GitHub Pages: /Kariyeram-Accademy) yerləşəndə
// EXPO_BASE_URL verilir ki, fayl və marşrut ünvanları düzgün qurulsun. Verilməsə kök ünvan işlənir.
// ANDROID_VERSION_CODE: Play hər yükləmədə daha böyük versionCode tələb edir. CI-də run_number verilir;
// verilməsə app.json-dakı dəyər (və ya 1) işlənir.
const versionCode = Number.parseInt(process.env.ANDROID_VERSION_CODE ?? '', 10)
// AdMob tətbiq ID-si (sirr deyil, manifestə yazılır). Verilməsə Google-un rəsmi test ID-si işlənir: reklam
// "Test Ad" kimi görünür (pilot və lokal yığım). Real ID AdMob hesabı açılandan sonra GitHub-da `ADMOB_ANDROID_APP_ID`
// dəyişəni ilə verilir. Mağaza (store) yığımında reklam açıqdırsa real ID məcburidir: əsas yoxlama CI-dədir
// (.github/scripts/ads-guard.mjs), bu isə ikinci qoruyucudur (audit D-201). Reklamsız yığımda (ADS=0) test ID-si
// manifestdə qalır: SDK işə salınmır, sorğu getmir, amma ID olmadan kitabxana açılışda çökərdi.
const ADMOB_TEST_ANDROID = 'ca-app-pub-3940256099942544~3347511713'
const ADMOB_TEST_IOS = 'ca-app-pub-3940256099942544~1458002511'
const admobId = (v, test) => (v && /^ca-app-pub-\d+~\d+$/.test(v) ? v : test)
const androidAppId = admobId(process.env.ADMOB_ANDROID_APP_ID, ADMOB_TEST_ANDROID)
if (process.env.BUILD_TYPE === 'store' && process.env.EXPO_PUBLIC_ADS === '1' && androidAppId.includes('3940256099942544')) {
  throw new Error('Reklam yoxlaması: store yığımında ADMOB_ANDROID_APP_ID real AdMob ID-si olmalıdır (və ya ADS=0).')
}

// Reklam SDK-sı manifestə reklam ID-si icazələrini özü əlavə edir. Reklamsız yığımda (EXPO_PUBLIC_ADS=1 deyilsə) onlar çıxarılır ki,
// Play-dəki "reklam ID-si işlənmir" cavabı fayla uyğun olsun. Reklam açılanda özü qayıdır, burada heç nə dəyişmək lazım deyil.
const AD_PERMISSIONS = [
  'com.google.android.gms.permission.AD_ID',
  'android.permission.ACCESS_ADSERVICES_AD_ID',
  'android.permission.ACCESS_ADSERVICES_ATTRIBUTION',
  'android.permission.ACCESS_ADSERVICES_TOPICS',
]
const adsOn = process.env.EXPO_PUBLIC_ADS === '1'

module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    blockedPermissions: [...(config.android?.blockedPermissions ?? []), ...(adsOn ? [] : AD_PERMISSIONS)],
    ...(Number.isInteger(versionCode) && versionCode > 0 ? { versionCode } : {}),
  },
  plugins: [
    ...(config.plugins ?? []),
    ['react-native-google-mobile-ads', {
      androidAppId,
      iosAppId: admobId(process.env.ADMOB_IOS_APP_ID, ADMOB_TEST_IOS),
      delayAppMeasurementInit: true,
    }],
  ],
  experiments: { ...config.experiments, ...(process.env.EXPO_BASE_URL ? { baseUrl: process.env.EXPO_BASE_URL } : {}) },
})
