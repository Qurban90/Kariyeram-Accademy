// APK-da yalnız lazım olan dillərin Android mətnləri qalır. Google Play Services, Material və AndroidX öz sətirlərini 80-dən çox
// dildə gətirir; tətbiqin öz mətni onsuz da Azərbaycancadır (`src/i18n/az.ts`). 2026-12-22 APK-sında ölçü: `resources.arsc`
// 2 084 684 → 821 556 bayt (`aapt2 optimize -c az,en,ru,tr`). Siyahıda olmayan dildə telefon Android qaydası ilə ingiliscəyə qayıdır.
const { withAppBuildGradle } = require('expo/config-plugins')

const LOCALES = ['az', 'en', 'ru', 'tr']

/** `android { ... }` blokuna AGP-nin `localeFilters` ayarını bir dəfə əlavə edir (təkrar prebuild-də çoxalmır). */
function addLocaleFilters(gradle, locales = LOCALES) {
  if (gradle.includes('localeFilters')) return gradle
  const line = `    androidResources { localeFilters += [${locales.map((l) => `"${l}"`).join(', ')}] }\n`
  const out = gradle.replace(/^android\s*\{\r?\n/m, (m) => m + line)
  if (out === gradle) throw new Error('withLocaleFilters: app/build.gradle-da `android {` bloku tapılmadı')
  return out
}

module.exports = function withLocaleFilters(config) {
  return withAppBuildGradle(config, (c) => {
    c.modResults.contents = addLocaleFilters(c.modResults.contents)
    return c
  })
}
