// Windows-da uzun yollarla yığım üçün (docs/vault/Android, P4): SDK-nın CMake 3.22.1 / ninja 1.10.2 versiyası 260 simvoldan
// uzun yolda düşür. `KARYERAM_CMAKE_VERSION=3.31.6` verilsə, android/app/build.gradle-a CMake versiyası yazılır.
// Dəyişən verilməsə (CI, Linux) heç nə dəyişmir.
const { withAppBuildGradle } = require('expo/config-plugins')

module.exports = function withCmakeVersion(config) {
  const version = (process.env.KARYERAM_CMAKE_VERSION || '').trim()
  if (!/^\d+\.\d+\.\d+$/.test(version)) return config
  return withAppBuildGradle(config, (c) => {
    const line = `externalNativeBuild { cmake { version "${version}" } }`
    if (!c.modResults.contents.includes(line)) {
      c.modResults.contents = c.modResults.contents.replace(/android\s*\{\n/, (m) => `${m}    ${line}\n`)
    }
    return c
  })
}
