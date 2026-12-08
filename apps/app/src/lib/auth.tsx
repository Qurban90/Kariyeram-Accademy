/**
 * Sessiya və profil vəziyyəti. Marşrutlaşdırma bu vəziyyətə əsaslanır:
 * sessiya yoxdur → giriş; profil razılıqsızdır → onboarding; əks halda məktəb.
 */
import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AppState, Platform } from 'react-native'
import { supabase } from './supabase'
import { queryClient } from './queryClient'
import { crumb } from './diag'
import { LEGACY_PROFILE_COLUMNS, PROFILE_COLUMNS, isMissingColumn, normalizeProfile, type Profile } from './profileRead'

export type { Profile } from './profileRead'

/**
 * Profil sətri. Əvvəl Dalğa 2 sütunları ilə oxunur; baza köhnədirsə (sütun yoxdur, 42703) bir dəfə köhnə siyahı ilə
 * təkrar oxunur və `legacy_schema = true` olur. Beləcə migrasiyadan əvvəl yayılan yığımda giriş pozulmur.
 */
async function fetchProfile(userId: string): Promise<{ data: Profile | null; error: { message: string } | null }> {
  const first = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle()
  if (!first.error) return { data: normalizeProfile(first.data as Record<string, unknown> | null, false), error: null }
  if (!isMissingColumn(first.error)) return { data: null, error: first.error }
  crumb('profile_legacy_schema')
  const old = await supabase.from('profiles').select(LEGACY_PROFILE_COLUMNS).eq('id', userId).maybeSingle()
  if (old.error) return { data: null, error: old.error }
  return { data: normalizeProfile(old.data as Record<string, unknown> | null, true), error: null }
}

interface AuthState {
  ready: boolean
  session: Session | null
  profile: Profile | null
  /** Profil yüklənərkən xəta (şəbəkə və s.). */
  profileError: string | null
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) { setProfile(null); return }
    const { data, error } = await fetchProfile(s.user.id)
    if (error) { setProfileError(error.message); return }
    setProfileError(null)
    if (!data) {
      // Token hələ etibarlıdır, amma profil yoxdur (hesab başqa cihazda silinib): sonsuz gözləmə əvəzinə çıxış.
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
      setSession(null)
    }
    setProfile(data)
  }, [])

  useEffect(() => {
    let alive = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return
      setSession(data.session)
      await loadProfile(data.session)
      if (alive) setReady(true)
    }).catch(() => {
      // SecureStore/Keystore oxunuşu uğursuz ola bilər: sonsuz yükləmə ekranı əvəzinə girişə keç.
      if (!alive) return
      crumb('session_restore_fail')
      setSession(null)
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      // TOKEN_REFRESHED zamanı profili yenidən oxumağa ehtiyac yoxdur.
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') void loadProfile(s).catch(() => {})
      // Çıxışda keşi təmizlə: növbəti istifadəçi əvvəlkinin gündəlik/nəticələrini görməsin.
      if (event === 'SIGNED_OUT') { queryClient.clear(); setProfile(null); setProfileError(null) }
    })
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [loadProfile])

  // Native: tətbiq ön plandadırsa tokeni avtomatik yenilə (Supabase tövsiyəsi).
  useEffect(() => {
    if (Platform.OS === 'web') return
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') supabase.auth.startAutoRefresh()
      else supabase.auth.stopAutoRefresh()
    })
    return () => sub.remove()
  }, [])

  const value = useMemo<AuthState>(() => ({
    ready, session, profile, profileError,
    refreshProfile: () => loadProfile(session),
    signOut: async () => {
      // Yalnız bu cihazdan çıxış; server tərəfdə refresh token ləğv olunur.
      await supabase.auth.signOut({ scope: 'local' })
      queryClient.clear()
      setProfile(null)
    },
  }), [ready, session, profile, profileError, loadProfile])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth AuthProvider daxilində çağırılmalıdır')
  return v
}
