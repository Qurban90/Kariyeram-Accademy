import { describe, expect, it } from 'vitest'
import { scrubCrash } from './crashScrub'

const event = {
  event_id: 'e1', platform: 'javascript', release: 'az.karyeram@1.0.0', dist: 'abc1234',
  user: { id: 'install-1', email: 'ad@email.com', ip_address: '1.2.3.4' },
  request: { url: 'https://x/test/1?token=abc' }, breadcrumbs: [{ message: 'toxunuldu' }], extra: { profile: 'Ad Soyad' },
  server_name: 'Adın telefonu', tags: { user: 'Ad' },
  exception: { values: [{
    type: 'TypeError', value: 'ad@email.com üçün 994501234567 tapılmadı ?code=123456',
    mechanism: { type: 'generic', handled: false, data: { sirr: 1 } },
    stacktrace: { frames: [{ filename: 'app:///index.bundle', function: 'open', lineno: 1, colno: 20, vars: { ad: 'Ad Soyad' } }] },
  }] },
  contexts: { device: { model: 'SM-A155F', name: 'Adın telefonu', id: 'cihaz-1' }, os: { name: 'Android', version: '15' }, profil: { ad: 'Ad' } },
}

describe('çökmə hesabatının təmizlənməsi', () => {
  const out = scrubCrash(event)
  const text = JSON.stringify(out)

  it('şəxsi məlumat və naməlum sahələr göndərilmir', () => {
    for (const s of ['ad@email.com', '994501234567', '123456', '1.2.3.4', 'install-1', 'cihaz-1', 'Ad Soyad', 'Adın telefonu', 'token', 'toxunuldu', 'sirr', 'profil']) expect(text).not.toContain(s)
    for (const k of ['user', 'request', 'breadcrumbs', 'extra', 'server_name', 'tags']) expect(out).not.toHaveProperty(k)
  })

  it('xətanı tapmaq üçün lazım olanlar qalır', () => {
    expect(out).toMatchObject({ event_id: 'e1', dist: 'abc1234', contexts: { device: { model: 'SM-A155F' }, os: { version: '15' } } })
    expect(out.exception.values[0]).toMatchObject({ type: 'TypeError', mechanism: { type: 'generic', handled: false }, stacktrace: { frames: [{ function: 'open', lineno: 1, colno: 20 }] } })
  })

  it('xətasız və boş hadisədə çökmür', () => {
    expect(scrubCrash({ event_id: 'e2', message: 'salam a@b.az' })).toEqual({ event_id: 'e2', message: 'salam <email>', contexts: {} })
  })
})
