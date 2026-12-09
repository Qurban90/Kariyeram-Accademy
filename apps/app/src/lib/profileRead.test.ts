import { describe, expect, it } from 'vitest'
import { LEGACY_PROFILE_COLUMNS, PROFILE_COLUMNS, PROFILE_SELECTS, W2_PROFILE_COLUMNS, isMissingColumn, normalizeProfile } from './profileRead'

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

// ---- Dalğa 3: sosial sütunlar (CONTRACTS-WAVE-3, 1.1 və 6) ----
const W3 = ['username', 'avatar_path', 'is_private', 'show_in_feed']

describe('Dalğa 3 sütunları və pilləli geri düşmə', () => {
  it('tam siyahı Dalğa 3 sütunlarını əhatə edir, Dalğa 2 siyahısı onları əhatə etmir', () => {
    for (const c of W3) {
      expect(PROFILE_COLUMNS.split(', ')).toContain(c)
      expect(W2_PROFILE_COLUMNS.split(', ')).not.toContain(c)
    }
    for (const c of ['onboarding_done_at', 'tour_done_at', 'study_prefs', 'diagnostic_result']) expect(W2_PROFILE_COLUMNS.split(', ')).toContain(c)
  })
  it('oxuma sırası: w3 → w2 → legacy', () => {
    expect(PROFILE_SELECTS.map((x) => x.schema)).toEqual(['w3', 'w2', 'legacy'])
    expect(PROFILE_SELECTS.map((x) => x.columns)).toEqual([PROFILE_COLUMNS, W2_PROFILE_COLUMNS, LEGACY_PROFILE_COLUMNS])
  })
  it('Dalğa 3 sütunu olmayan bazanın xətası tanınır (kodsuz mətn də)', () => {
    expect(isMissingColumn({ code: '42703', message: 'column profiles.username does not exist' })).toBe(true)
    expect(isMissingColumn({ message: 'column profiles.show_in_feed does not exist' })).toBe(true)
    expect(isMissingColumn({ message: "Could not find the 'avatar_path' column of 'profiles' in the schema cache" })).toBe(true)
  })
  it('w3: sütunlar olduğu kimi, social_schema = true', () => {
    const p = normalizeProfile({ ...legacyRow, username: 'aysel', avatar_path: 'a/x.jpg', is_private: true, show_in_feed: false }, 'w3')
    expect(p).toMatchObject({ username: 'aysel', avatar_path: 'a/x.jpg', is_private: true, show_in_feed: false, social_schema: true, legacy_schema: false })
  })
  it('w2 bazası (Dalğa 3 migrasiyası yoxdur): giriş pozulmur, yeni sahələr null, Dalğa 2 sahələri qalır', () => {
    const p = normalizeProfile({ ...legacyRow, onboarding_done_at: AT, tour_done_at: AT, study_prefs: null, diagnostic_result: null, username: 'ignored' }, 'w2')
    expect(p).toMatchObject({
      onboarding_done_at: AT, tour_done_at: AT, legacy_schema: false,
      username: null, avatar_path: null, is_private: null, show_in_feed: null, social_schema: false,
    })
  })
  it('legacy bazası: Dalğa 2 və 3 sahələri null', () => {
    expect(normalizeProfile(legacyRow, 'legacy')).toMatchObject({
      onboarding_done_at: AT, legacy_schema: true, username: null, avatar_path: null, is_private: null, show_in_feed: null, social_schema: false,
    })
  })
  it('köhnə boolean çağırış forması işləyir: false = tam, true = legacy', () => {
    expect(normalizeProfile({ ...legacyRow, username: 'ali' }, false)).toMatchObject({ username: 'ali', social_schema: true, legacy_schema: false })
    expect(normalizeProfile({ ...legacyRow, username: 'ali' }, true)).toMatchObject({ username: null, social_schema: false, legacy_schema: true })
  })
})
