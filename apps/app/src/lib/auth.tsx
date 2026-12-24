/**
 * Sessiya və profil vəziyyəti. Marşrutlaşdırma bu vəziyyətə əsaslanır:
 * sessiya yoxdur → giriş; profil razılıqsızdır → onboarding; əks halda məktəb.
 */
import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppState, Platform } from 'react-native'
import { supabase } from './supabase'
import { queryClient } from './queryClient'
import { crumb } from './diag'
import { connectivity, noteNet, noteRead, onReconnect } from './online'
import { clearPasswordGate } from './passwordGate'
import { createProfileLoadGuard } from './profileLoadGuard'
import { forgetRefreshFailure, readSession } from './sessionRestore'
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
    // Bağlantı göstəricisi (D-303): oflayn soyuq açılışda "profil yüklənmədi" ekranının üstündə zolaq da görünsün.
    noteRead(r.error, r.status)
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
  /** Cihazda sessiya var, amma internetsiz açılışda oxunmayıb (vaxtı keçmiş token yenilənməyib): çıxış deyil. */
  restoreOffline: boolean
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [restoreOffline, setRestoreOffline] = useState(false)
  // Gec gələn profil nəticəsi çıxışdan / hesab dəyişməsindən sonra yazılmasın (`profileLoadGuard.ts`).
  const [guard] = useState(createProfileLoadGuard)
  /** Sessiya + qoruyucunun aktiv istifadəçisi birlikdə (sinxron) yenilənir. */
  const applySession = useCallback((s: Session | null) => {
    guard.setUser(s?.user.id ?? null)
    setSession(s)
  }, [guard])

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) { setProfile(null); return }
    const ticket = guard.begin(s.user.id)
    const { data, error } = await fetchProfile(s.user.id)
    // Arada çıxış və ya başqa hesab: nəticə (o cümlədən aşağıdakı `!data` çıxışı) atılır.
    if (!guard.isCurrent(ticket)) return
    if (error) { setProfileError(error.message); return }
    setProfileError(null)
    if (!data) {
      // Token hələ etibarlıdır, amma profil yoxdur (hesab başqa cihazda silinib): sonsuz gözləmə əvəzinə çıxış.
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
      applySession(null)
    }
    setProfile(data)
  }, [guard, applySession])

  // Effektlərin köhnə render-i görməməsi üçün son vəziyyət.
  const latest = useRef<{ session: Session | null; profileError: string | null; hasProfile: boolean; offline: boolean }>({ session: null, profileError: null, hasProfile: false, offline: false })
  useEffect(() => { latest.current = { session, profileError, hasProfile: profile !== null, offline: restoreOffline } }, [session, profileError, profile, restoreOffline])

  /** Açılışda (və internetsiz açılışdan sonra yenidən) saxlanmış sessiyanın bərpası. Eyni anda bir dəfə gedir. */
  const restoring = useRef(false)
  const alive = useRef(true)
  const restore = useCallback(async () => {
    if (restoring.current) return
    restoring.current = true
    setReady(false)
    try {
      const r = await readSession(supabase.auth)
      if (!alive.current) return
      if (r.offline) {
        // İnternet yoxdur, sessiya cihazda qalır: giriş ekranı yox, "internet yoxdur" ekranı (`_layout.tsx`).
        crumb('session_restore_offline')
        noteNet('fail')
        setRestoreOffline(true)
      } else {
        setRestoreOffline(false)
        applySession(r.session)
        await loadProfile(r.session)
      }
    } catch {
      // SecureStore/Keystore oxunuşu uğursuz ola bilər: sonsuz yükləmə ekranı əvəzinə girişə keç.
      if (!alive.current) return
      crumb('session_restore_fail')
      setRestoreOffline(false)
      applySession(null)
    } finally {
      restoring.current = false
      if (alive.current) setReady(true)
    }
  }, [applySession, loadProfile])

  useEffect(() => {
    alive.current = true
    void restore()
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      applySession(s)
      if (s || event === 'SIGNED_OUT') setRestoreOffline(false)
      if (event === 'SIGNED_OUT') guard.invalidate()
      // TOKEN_REFRESHED zamanı profil yalnız hələ yoxdursa oxunur (internetsiz açılışdan sonra sessiya belə qayıdır);
      // bərpa gedirsə profili `restore` özü oxuyur.
      const missing = event === 'TOKEN_REFRESHED' && !latest.current.hasProfile && !restoring.current
      if (missing || event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') void loadProfile(s).catch(() => {})
      // Çıxışda keşi təmizlə: növbəti istifadəçi əvvəlkinin gündəlik/nəticələrini görməsin.
      if (event === 'SIGNED_OUT') { queryClient.clear(); setProfile(null); setProfileError(null); void clearPasswordGate() }
    })
    return () => { alive.current = false; sub.subscription.unsubscribe() }
  }, [restore, loadProfile, applySession, guard])

  /** "Yenidən cəhd": sessiya oxunmayıbsa əvvəlcə o, sonra profil. */
  const refresh = useCallback(async () => {
    const { session: s, offline } = latest.current
    if (!s && offline) { forgetRefreshFailure(supabase.auth); await restore() } else await loadProfile(s)
  }, [restore, loadProfile])

  // İnternet qayıdanda (oflayn → onlayn) "profil yüklənmədi" ekranı görünürsə profil özü yenidən oxunur: "Yenidən cəhd
  // et" düyməsi ilə eyni çağırış. Profil artıq varsa və ya xəta yoxdursa heç nə etmir. Açılışda sessiya internetsiz
  // bərpa olunmayıbsa o da yenidən oxunur. (Ref effektdə yenilənir; arada köhnə sessiya ilə başlasa da qoruyucu nəticəni atır.)
  useEffect(() => onReconnect(connectivity, () => {
    const { session: s, profileError: pe, hasProfile, offline } = latest.current
    if ((s && pe && !hasProfile) || (!s && offline)) void refresh().catch(() => {})
  }), [refresh])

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
    ready, session, profile, profileError, restoreOffline,
    refreshProfile: refresh,
    signOut: async () => {
      // Yalnız bu cihazdan çıxış; server tərəfdə refresh token ləğv olunur.
      await supabase.auth.signOut({ scope: 'local' })
      // Gedən profil yükləməsi çıxışdan sonra yazılmasın (SIGNED_OUT hadisəsi də eyni şeyi edir; burada dərhal).
      guard.invalidate()
      queryClient.clear()
      setProfile(null)
    },
  }), [ready, session, profile, profileError, restoreOffline, refresh, guard])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth AuthProvider daxilində çağırılmalıdır')
  return v
}
