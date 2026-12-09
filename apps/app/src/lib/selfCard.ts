/**
 * Daxil olmuş hesabın auth profilindən öz `UserCard` obyektini qurur (saf köməkçi; yalnız tip idxalları).
 * Dalğa 3 serveri əlçatan olmadıqda `/qr` ekranı real hesab məlumatları ilə işləyir.
 */
import type { Profile } from './profileRead'
import type { UserCard } from './social'

/** Auth profili, abunə vəziyyəti və avatar ünvanından öz istifadəçi kartını yaradır. */
export function selfCardFromAuth(profile: Profile, premium: boolean, avatar: string | null): UserCard {
  return {
    no: profile.student_no,
    name: profile.display_name,
    username: profile.username ?? null,
    avatar_url: avatar,
    premium,
    role: profile.role === 'student' ? null : profile.role,
    private: false,
  }
}
