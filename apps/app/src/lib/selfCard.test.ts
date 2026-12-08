import { describe, expect, it } from 'vitest'
import type { Profile } from './profileRead'
import { selfCardFromAuth } from './selfCard'

const BASE_PROFILE: Profile = {
  id: '00000000-0000-0000-0000-000000000001',
  display_name: 'Aysel Məmmədova',
  student_no: 104829,
  role: 'student',
  onboarded_at: '2026-12-01T09:00:00Z',
  suspended_until: null,
  show_on_board: true,
  onboarding_done_at: '2026-12-01T09:00:00Z',
  tour_done_at: null,
  study_prefs: null,
  diagnostic_result: null,
  legacy_schema: false,
  username: 'aysel.m',
  avatar_path: 'a/00000000-0000-0000-0000-000000000002.jpg',
  is_private: true,
  show_in_feed: true,
  social_schema: true,
}

describe('öz istifadəçi kartı (selfCardFromAuth)', () => {
  it('tələbə profilini köçürür: rol null, private false olur', () => {
    const avatar = 'https://example.com/storage/v1/object/public/avatars/a/00000000-0000-0000-0000-000000000002.jpg'
    expect(selfCardFromAuth(BASE_PROFILE, true, avatar)).toEqual({
      no: 104829,
      name: 'Aysel Məmmədova',
      username: 'aysel.m',
      avatar_url: avatar,
      premium: true,
      role: null,
      private: false,
    })
  })

  it('müəllim rolunu saxlayır, boş sahələri null edir', () => {
    const teacher: Profile = {
      ...BASE_PROFILE,
      display_name: 'Elvin Əliyev',
      student_no: 200015,
      role: 'teacher',
      username: null,
      avatar_path: null,
      is_private: false,
    }
    expect(selfCardFromAuth(teacher, false, null)).toEqual({
      no: 200015,
      name: 'Elvin Əliyev',
      username: null,
      avatar_url: null,
      premium: false,
      role: 'teacher',
      private: false,
    })
  })

  it('admin rolunu saxlayır', () => {
    const admin: Profile = { ...BASE_PROFILE, role: 'admin' }
    expect(selfCardFromAuth(admin, false, null).role).toBe('admin')
  })
})
