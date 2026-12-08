import { describe, expect, it } from 'vitest'
import { LEGACY_PROFILE_COLUMNS, PROFILE_COLUMNS, isMissingColumn, normalizeProfile } from './profileRead'

const AT = '2026-12-01T09:00:00Z'
const legacyRow = { id: 'u1', display_name: 'Aysel', student_no: 7, role: 'student', onboarded_at: AT, suspended_until: null, show_on_board: true }

describe('profil sütunları', () => {
  it('yeni siyahı köhnəni və Dalğa 2 sütunlarını əhatə edir', () => {
    for (const c of LEGACY_PROFILE_COLUMNS.split(', ')) expect(PROFILE_COLUMNS).toContain(c)
    for (const c of ['onboarding_done_at', 'tour_done_at', 'study_prefs', 'diagnostic_result']) {
      expect(PROFILE_COLUMNS.split(', ')).toContain(c)
      expect(LEGACY_PROFILE_COLUMNS.split(', ')).not.toContain(c)
    }
  })
})

describe('olmayan sütun xətası (isMissingColumn)', () => {
  it('Postgres 42703 və PostgREST sxem keşi xətası', () => {
    expect(isMissingColumn({ code: '42703', message: 'column profiles.tour_done_at does not exist' })).toBe(true)
    expect(isMissingColumn({ code: 'PGRST204', message: "Could not find the 'tour_done_at' column of 'profiles' in the schema cache" })).toBe(true)
  })

  it('kod yoxdursa, mətndə yeni sütunun adı və "does not exist" varsa', () => {
    expect(isMissingColumn({ message: 'column profiles.onboarding_done_at does not exist' })).toBe(true)
  })

  it('şəbəkə, icazə və digər xətalar köhnə siyahıya keçid səbəbi deyil', () => {
    expect(isMissingColumn(null)).toBe(false)
    expect(isMissingColumn({ message: 'TypeError: Network request failed' })).toBe(false)
    expect(isMissingColumn({ code: '42501', message: 'permission denied for table profiles' })).toBe(false)
    expect(isMissingColumn({ code: 'PGRST301', message: 'JWT expired' })).toBe(false)
  })
})

describe('profilin normallaşdırılması', () => {
  it('yeni bazada sütunlar olduğu kimi gəlir', () => {
    const p = normalizeProfile({ ...legacyRow, onboarding_done_at: AT, tour_done_at: null, study_prefs: { goal: 'dq', dailyMinutes: 20, level: 'new' }, diagnostic_result: null }, false)
    expect(p).toMatchObject({ onboarding_done_at: AT, tour_done_at: null, study_prefs: { goal: 'dq' }, diagnostic_result: null, legacy_schema: false })
  })

  it('yeni bazada sütun boşdursa (undefined) null olur', () => {
    expect(normalizeProfile({ ...legacyRow }, false)).toMatchObject({ onboarding_done_at: null, tour_done_at: null, study_prefs: null, diagnostic_result: null })
  })

  it('köhnə baza: onboarding_done_at = onboarded_at (migrasiyanın qaydası), qalanları null', () => {
    expect(normalizeProfile(legacyRow, true)).toMatchObject({
      onboarded_at: AT, onboarding_done_at: AT, tour_done_at: null, study_prefs: null, diagnostic_result: null, legacy_schema: true,
    })
    expect(normalizeProfile({ ...legacyRow, onboarded_at: null }, true)?.onboarding_done_at).toBeNull()
  })

  it('sətir yoxdursa null', () => {
    expect(normalizeProfile(null, false)).toBeNull()
  })
})
