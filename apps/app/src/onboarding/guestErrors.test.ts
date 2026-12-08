import { describe, it, expect } from 'vitest'
import { guestFailure } from './guestErrors'

describe('guestFailure', () => {
  it('şəbəkə və vaxt aşımı kodlarını offline + yenidən cəhd kimi qaytarır', () => {
    for (const code of ['network', 'timeout']) {
      expect(guestFailure(code)).toEqual({ kind: 'offline', retry: true })
    }
  })

  it('limit və yüklənmə kodlarını busy + yenidən cəhd kimi qaytarır', () => {
    for (const code of ['rate_limited', 'capacity']) {
      expect(guestFailure(code)).toEqual({ kind: 'busy', retry: true })
    }
  })

  it('təkrar cəhdlə düzəlməyən bütün digər kodları unavailable + retry: false kimi qaytarır', () => {
    const codes = [
      'unauthorized',
      'not_found',
      'ip_unavailable',
      'diagnostic_not_configured',
      'maintenance',
      'upgrade_required',
      'internal',
      'bad_request',
      'bad_json',
      'bad_chosen',
      'unknown_error_code',
      '',
    ]
    for (const code of codes) {
      expect(guestFailure(code)).toEqual({ kind: 'unavailable', retry: false })
    }
  })
})
