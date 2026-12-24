/** Google Play yığımının qaydaları (2026-12-24): reklamsız faylda reklam icazəsi yoxdur, ekran paylaşma servisi çıxarılır, çat gizlidir. */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const app = join(__dirname, '..', '..')
const req = createRequire(__filename)
const base = JSON.parse(readFileSync(join(app, 'app.json'), 'utf8')).expo

function blocked(ads: string | undefined): string[] {
  vi.stubEnv('EXPO_PUBLIC_ADS', ads as string)
  const file = join(app, 'app.config.js')
  delete req.cache[req.resolve(file)]
  return req(file)({ config: base }).android.blockedPermissions
}
afterEach(() => { vi.unstubAllEnvs() })

describe('reklam icazələri', () => {
  const AD = ['com.google.android.gms.permission.AD_ID', 'android.permission.ACCESS_ADSERVICES_AD_ID', 'android.permission.ACCESS_ADSERVICES_ATTRIBUTION', 'android.permission.ACCESS_ADSERVICES_TOPICS']
  it('reklamsız yığımda hamısı çıxarılır, əvvəlki siyahı qalır', () => {
    for (const v of ['0', undefined]) expect(blocked(v)).toEqual([...base.android.blockedPermissions, ...AD])
  })
  it('reklam açıq olanda (ADS=1) heç biri çıxarılmır', () => {
    expect(blocked('1')).toEqual(base.android.blockedPermissions)
  })
})

describe('ekran paylaşma servisi', () => {
  it('manifestdə tools:node="remove" ilə bir dəfə yazılır', () => {
    expect(base.plugins).toContain('./plugins/withoutScreenShareService')
    const { removeService } = req(join(app, 'plugins', 'withoutScreenShareService.js'))
    const manifest = { manifest: { $: {}, application: [{ $: { 'android:name': '.MainApplication' }, service: [{ $: { 'android:name': 'x.Other' } }] }] } }
    removeService(removeService(manifest))
    expect(manifest.manifest.application[0]!.service).toEqual([
      { $: { 'android:name': 'x.Other' } },
      { $: { 'android:name': 'com.oney.WebRTCModule.MediaProjectionService', 'tools:node': 'remove' } },
    ])
  })
  it('telefonda ekran paylaşma həqiqətən yoxdur', () => {
    expect(readFileSync(join(app, 'src', 'live', 'platform.native.ts'), 'utf8')).toContain('supportsScreenShare = false')
  })
})
