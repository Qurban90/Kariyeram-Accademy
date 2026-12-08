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
import { PROFILE_SELECTS, isMissingColumn, normalizeProfile, type Profile } from './profileRead'

export type { Profile } from './profileRead'

/**
 * Profil sətri. Əvvəl ən yeni (Dalğa 3) sütunlarla oxunur; baza köhnədirsə (sütun yoxdur, 42703) bir pillə köhnə
 * siyahı ilə təkrar oxunur: w3 → w2 → legacy (`social_schema`, `legacy_schema` bayraqları). Beləcə migrasiyadan
 * əvvəl yayılan yığımda giriş pozulmur. Şəbəkə, icazə və digər xətalarda pillə dəyişmir.
 */
async function fetchProfile(userId: string): Promise<{ data: Profile | null; error: { message: string } | null }> {
  let lastError: { message: string } | null = null
  for (const [i, sel] of PROFILE_SELECTS.entries()) {
    if (i > 0) crumb(`profile_${sel.schema}_schema`) // profile_w2_schema, profile_legacy_schema (köhnə iz adı)
    const r = await supabase.from('profiles').select(sel.columns).eq('id', userId).maybeSingle()
    if (!r.error) return { data: normalizeProfile(r.data as Record<string, unknown> | null, sel.schema), error: null }
    lastError = r.error
    if (!isMissingColumn(r.error)) break
  }
  return { data: null, error: lastError }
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
