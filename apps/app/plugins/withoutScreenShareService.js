// LiveKit-in WebRTC kitabxanası manifestə `MediaProjectionService` (ekran paylaşma, foregroundServiceType=mediaProjection) əlavə edir.
// Telefonda ekran paylaşma yoxdur (`src/live/platform.native.ts`, supportsScreenShare = false), servis heç vaxt başlamır. Play isə
// belə servis üçün ayrıca bəyannamə və video istəyə bilər. Ona görə manifest birləşəndə çıxarılır.
// Telefonda ekran paylaşma əlavə olunsa, bu plugin `app.json`-dan silinməlidir.
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins')

const SERVICE = 'com.oney.WebRTCModule.MediaProjectionService'

/** Manifestə `<service … tools:node="remove"/>` yazır (təkrar prebuild-də çoxalmır). */
function removeService(manifest) {
  manifest.manifest.$['xmlns:tools'] ??= 'http://schemas.android.com/tools'
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest)
  app.service = [
    ...(app.service ?? []).filter((s) => s.$['android:name'] !== SERVICE),
    { $: { 'android:name': SERVICE, 'tools:node': 'remove' } },
  ]
  return manifest
}

module.exports = function withoutScreenShareService(config) {
  return withAndroidManifest(config, (c) => {
    c.modResults = removeService(c.modResults)
    return c
  })
}
module.exports.removeService = removeService
