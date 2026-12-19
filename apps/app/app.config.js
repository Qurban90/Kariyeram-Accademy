// app.json-u genişləndirir: veb tətbiq alt qovluqda (məs. GitHub Pages: /Kariyeram-Accademy) yerləşəndə
// EXPO_BASE_URL verilir ki, fayl və marşrut ünvanları düzgün qurulsun. Verilməsə kök ünvan işlənir.
// ANDROID_VERSION_CODE: Play hər yükləmədə daha böyük versionCode tələb edir. CI-də run_number verilir;
// verilməsə app.json-dakı dəyər (və ya 1) işlənir.
const versionCode = Number.parseInt(process.env.ANDROID_VERSION_CODE ?? '', 10)
// AdMob tətbiq ID-si (sirr deyil, manifestə yazılır). Verilməsə Google-un rəsmi test ID-si işlənir: reklam
// "Test Ad" kimi görünür. Real ID AdMob hesabı açılandan sonra GitHub-da `ADMOB_ANDROID_APP_ID` dəyişəni ilə verilir.
const ADMOB_TEST_ANDROID = 'ca-app-pub-3940256099942544~3347511713'
const ADMOB_TEST_IOS = 'ca-app-pub-3940256099942544~1458002511'
const admobId = (v, test) => (v && /^ca-app-pub-\d+~\d+$/.test(v) ? v : test)

module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    ...(Number.isInteger(versionCode) && versionCode > 0 ? { versionCode } : {}),
  },
  plugins: [
    ...(config.plugins ?? []),
    ['react-native-google-mobile-ads', {
      androidAppId: admobId(process.env.ADMOB_ANDROID_APP_ID, ADMOB_TEST_ANDROID),
      iosAppId: admobId(process.env.ADMOB_IOS_APP_ID, ADMOB_TEST_IOS),
      delayAppMeasurementInit: true,
    }],
  ],
  experiments: { ...config.experiments, ...(process.env.EXPO_BASE_URL ? { baseUrl: process.env.EXPO_BASE_URL } : {}) },
})
