/** Birbaşa (RLS ilə qorunan) oxumalar. Suallar burada YOXDUR: onlar yalnız Edge API-dən gəlir. */
import { useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { useAuth } from './auth'
import { supabase } from './supabase'
import { dbFailure } from './errorMsg'
import { noteNet, noteRead, readOutcome, useForeground } from './online'

export interface Subject { id: string; name: string; sort: number }
export interface Topic { id: string; subject_id: string; name: string; sort: number; free: boolean }
export interface Enrollment { subject_id: string; access_until: string }
export interface LiveSession {
  id: string; title: string; description: string; starts_at: string; ends_at: string
  state: 'scheduled' | 'live' | 'ended' | 'cancelled'; access: 'enrolled' | 'invite' | 'public'
  subject_id: string | null; host_id: string | null; venue_id: string
  venues: { name: string; kind: 'classroom' | 'hall'; door_label: string | null; capacity: number } | null
}
export interface DiaryEntry { id: string; kind: 'test' | 'grade' | 'note'; title: string; payload: Record<string, unknown>; created_at: string }
export interface Venue { id: string; name: string; kind: 'classroom' | 'hall'; subject_id: string | null; capacity: number; door_label: string | null; owner_id: string | null }

async function rows<T>(p: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; status?: number }>): Promise<T> {
  const { data, error, status } = await p
  // Xam ingiliscə mətn ("TypeError: Failed to fetch") ekrana çıxmasın: kodlu ApiFailure (D-302).
  const failure = error ? dbFailure({ ...error, status }) : null
  // Bağlantı göstəricisi (D-303): HTTP cavabı → onlayn, şəbəkə xətası → şübhə/oflayn.
  noteNet(readOutcome(error, status, failure?.code === 'network'))
  if (failure) throw failure
  return data as T
}

export const useSubjects = () => useQuery({
  queryKey: ['subjects'],
  queryFn: () => rows<Subject[]>(supabase.from('subjects').select('id, name, sort').order('sort')),
})

export const useTopics = (subject?: string) => useQuery({
  queryKey: ['topics', subject ?? 'all'],
  queryFn: () => {
    let q = supabase.from('topics').select('id, subject_id, name, sort, free').order('sort')
    if (subject) q = q.eq('subject_id', subject)
    return rows<Topic[]>(q)
  },
})

/** Pulsuz mərhələ (app_config.free_access): server bütün mövzuları açır. Bayraq abunələrlə birlikdə oxunur ki,
 * `hasAccess` çağırılanda artıq məlum olsun. Oxuna bilməsə (köhnə server) abunə qaydası qüvvədədir. */
let freeAll = false
export const isFreeAccess = () => freeAll

export const useEnrollments = () => useQuery({
  queryKey: ['enrollments'],
  queryFn: async () => {
    const [list, cfg] = await Promise.all([
      rows<Enrollment[]>(supabase.from('enrollments').select('subject_id, access_until')),
      supabase.from('app_config').select('free_access').limit(1).maybeSingle(),
    ])
    freeAll = !cfg.error && (cfg.data as { free_access?: boolean } | null)?.free_access === true
    return list
  },
})

/** Serverin yoxlaması ilə eyni (`app_config_support_email` check): ən çox 254 simvol, `x@y.z` forması. */
const SUPPORT_EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** `app_config.support_email` dəyəri (saf): düzgün ünvandırsa kənar boşluqsuz, yoxsa null. */
export function normalizeSupportEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  return s.length > 0 && s.length <= 254 && SUPPORT_EMAIL_RE.test(s) ? s : null
}

/**
 * Dəstək e-poçtu (`app_config.support_email`, sahib SQL ilə təyin edir; kodda ünvan yoxdur). `app_config_read`
 * siyasəti anon oxumaya icazə verir: girişsiz `/account-delete` səhifəsi də oxuyur. Təyin olunmayıb, köhnə server
 * (sütun yoxdur) və ya şəbəkə xətası: null (heç vaxt atmır).
 */
export async function getSupportEmail(): Promise<string | null> {
  try {
    const { data, error } = await supabase.from('app_config').select('support_email').limit(1).maybeSingle()
    if (error) return null
    return normalizeSupportEmail((data as { support_email?: unknown } | null)?.support_email)
  } catch {
    return null
  }
}

/** `getSupportEmail` keşlənmiş (1 saat). Yüklənərkən və boş olanda null: UI əlaqə sətrini gizlədir. */
export function useSupportEmail(): string | null {
  const q = useQuery({
    queryKey: ['support-email'],
    queryFn: getSupportEmail,
    staleTime: 3600_000,
    retry: false,
  })
  return q.data ?? null
}

export function hasAccess(enr: Enrollment[] | undefined, subject: string, now = Date.now()): Enrollment | undefined {
  const real = enr?.find((e) => e.subject_id === subject && Date.parse(e.access_until) > now)
  if (real) return real
  // Pulsuz mərhələ: hamı bütün mövzulara girir (server də eyni bayrağı yoxlayır; canlı dərs abunəli qalır).
  if (freeAll) return { subject_id: subject, access_until: new Date(now + 86400_000).toISOString() }
  return undefined
}

/**
 * Canlı dərs siyahısının sorğu ritmi (D-603). Birbaşa REST oxumadır (PostgREST, RLS), Edge funksiyası deyil: funksiya
 * həddinə düşmür. Yenə də boşuna getməsin: yalnız siyahını göstərən ekran fokusdadırsa və tətbiq ön plandadırsa,
 * 60 saniyədən bir (əvvəl 30 s, həm də Əsas tab yaddaşda qaldığı üçün bütün seans boyu). Fokusa/ön plana qayıdışda
 * siyahı `staleMs`-dən köhnədirsə dərhal yenilənir: dərsin başlamasını gözləyən tələbə onu ən gec ~1 dəqiqəyə görür.
 */
export const LIVE_POLL = { intervalMs: 60_000, staleMs: 45_000 } as const

/**
 * Fokus/ön plana qayıdışda yeniləmək lazımdırmı (saf). Son CƏHD (uğurlu və ya xətalı) `staleMs`-dən köhnədirsə və ya
 * heç cəhd olmayıbsa. Xəta vaxtı da sayılır: oflaynda tablar arasında tez keçid hər dəfə yeni sorğu göndərmir.
 */
export function liveRefreshOnReturn(dataUpdatedAt: number, now: number, errorUpdatedAt = 0): boolean {
  const last = Math.max(dataUpdatedAt || 0, errorUpdatedAt || 0)
  return last <= 0 || now - last >= LIVE_POLL.staleMs
}

/** Sorğunun ritm parametrləri (saf): yalnız ekran fokusda və tətbiq ön plandadırsa 60 s-dən bir; köhnəlmə 45 s. */
export function livePollOptions(running: boolean) {
  return {
    refetchInterval: running ? LIVE_POLL.intervalMs : (false as const),
    refetchIntervalInBackground: false,
    staleTime: LIVE_POLL.staleMs,
  }
}

const LIVE_KEY = ['live-sessions'] as const

export function useLiveSessions() {
  const [focused, setFocused] = useState(false)
  useFocusEffect(useCallback(() => {
    setFocused(true)
    return () => setFocused(false)
  }, []))
  const foreground = useForeground()
  const running = focused && foreground
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: LIVE_KEY,
    ...livePollOptions(running),
    queryFn: () => rows<LiveSession[]>(
      supabase.from('live_sessions')
        .select('id, title, description, starts_at, ends_at, state, access, subject_id, host_id, venue_id, venues(name, kind, door_label, capacity)')
        .in('state', ['scheduled', 'live'])
        .gte('ends_at', new Date(Date.now() - 3600_000).toISOString())
        .order('starts_at')
        .limit(50),
    ),
  })
  // Ekrana (tab dəyişəndə ekran yaddaşda qalır, yenidən montaj olmur) və ya ön plana qayıdış: köhnədirsə dərhal yenilə.
  // Vaxtlar render-də yox, burada keşdən oxunur: hər 60 s-lik sorğu Əsas ekranı əlavə render etməsin.
  const was = useRef(running)
  const { refetch } = q
  useEffect(() => {
    if (running && !was.current) {
      const st = qc.getQueryState(LIVE_KEY)
      if (liveRefreshOnReturn(st?.dataUpdatedAt ?? 0, Date.now(), st?.errorUpdatedAt ?? 0)) void refetch({ cancelRefetch: false })
    }
    was.current = running
  }, [running, refetch, qc])
  return q
}

/** Tab fokusunda məlumat bu qədər təzədirsə yeniləmə getmir. */
export const FOCUS_STALE_MS = 30_000

interface FreshState { status: 'pending' | 'error' | 'success'; dataUpdatedAt: number; isInvalidated: boolean }

/**
 * Ekran fokusa qayıdanda sorğu yenilənməlidirmi (saf). Yalnız son UĞURLU cavab `staleMs`-dən təzədirsə yox:
 * xəta, heç yüklənməmiş və köhnəlmiş sayılan (`invalidateQueries`, məs. testdən sonra) məlumat həmişə yenilənir.
 */
export function focusRefreshNeeded(s: FreshState, now: number, staleMs: number = FOCUS_STALE_MS): boolean {
  return s.isInvalidated || s.status !== 'success' || now - s.dataUpdatedAt >= staleMs
}

/**
 * Ekran fokusa gələndə verilən açarları (başlanğıcına görə) yeniləyir, amma yalnız lazım olanları (`focusRefreshNeeded`).
 * Tablar yaddaşda qaldığı üçün əvvəl hər keçid bütün sorğuları təkrar göndərirdi. Eyni anda gedən sorğu təkrarlanmır
 * (`cancelRefetch: false`), söndürülmüş və heç yerdə işlənməyən sorğulara toxunulmur. `keys` modul sabiti ola bilər və
 * ya hər render-də yeni massiv: müqayisə məzmunla gedir.
 */
export function useFocusRefresh(keys: readonly QueryKey[], staleMs: number = FOCUS_STALE_MS): void {
  const qc = useQueryClient()
  const id = JSON.stringify(keys)
  useFocusEffect(useCallback(() => { void refreshStale(qc, JSON.parse(id) as QueryKey[], staleMs) }, [qc, id, staleMs]))
}

/** `useFocusRefresh`-in React-siz hissəsi. */
export async function refreshStale(qc: QueryClient, keys: readonly QueryKey[], staleMs: number = FOCUS_STALE_MS): Promise<void> {
  const now = Date.now()
  await Promise.all(keys.map((queryKey) => qc.refetchQueries(
    { queryKey, type: 'active', predicate: (q) => focusRefreshNeeded(q.state, now, staleMs) },
    { cancelRefetch: false },
  )))
}

/** Test cavabının dəyişdiyi oxumalar: irəliləyiş, gündəlik və yarımçıq sessiya. */
const TEST_KEYS: readonly QueryKey[] = [['progress'], ['diary'], ['active-session']]

/**
 * Test başlayıb və ya cavab göndərilib: məlumat köhnəlmiş sayılır, amma sorğu dərhal getmir (tələbə hələ testdədir).
 * Növbəti fokus (`useFocusRefresh`) onu 30 saniyəni gözləmədən yeniləyir: "davam et" və rəqəmlər düzgün görünür.
 */
export async function markTestDataStale(qc: QueryClient): Promise<void> {
  await Promise.all(TEST_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey, refetchType: 'none' })))
}

/** Test bitib (nəticə alınıb): ekranda olan sorğular dərhal, bir dəfə yenilənir. */
export async function refreshAfterTest(qc: QueryClient): Promise<void> {
  await Promise.all(TEST_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey })))
}

/** Şəxsi gündəlik: müəllim/admin aal2 sessiyasında RLS başqalarının sətirlərinə də icazə verir, ona görə sahib süzgəci məcburidir. */
export const useDiary = () => {
  const { session } = useAuth()
  const uid = session?.user.id
  return useQuery({
    queryKey: ['diary', uid],
    enabled: !!uid,
    queryFn: () => rows<DiaryEntry[]>(
      supabase.from('diary_entries').select('id, kind, title, payload, created_at').eq('student_id', uid ?? '').order('created_at', { ascending: false }).limit(100),
    ),
  })
}

export const useVenues = () => useQuery({
  queryKey: ['venues'],
  queryFn: () => rows<Venue[]>(supabase.from('venues').select('id, name, kind, subject_id, capacity, door_label, owner_id').order('sort')),
})

export interface ActiveSession {
  id: string; subject_id: string
  /** Çoxfənli qarışıq testin bütün fənləri; null = tək fənn (və ya köhnə server). */
  subject_ids?: string[] | null
  mode: string; cursor: number; total: number; started_at: string; time_limit_s: number | null
}

/** Yarımçıq test (tətbiq bağlanıbsa belə kursor serverdədir). Server eyni anda yalnız bir aktiv sessiya saxlayır.
 * `total` server sütunudur: sual ID-ləri və toxum klientə verilmir (bank qorunması). */
export const useActiveSession = () => useQuery({
  queryKey: ['active-session'],
  queryFn: async () => {
    const { data, error, status } = await supabase.from('test_sessions')
      .select('id, subject_id, mode, cursor, total, started_at, time_limit_s')
      .eq('state', 'active').order('started_at', { ascending: false }).limit(1)
    // Bağlantı göstəricisi (D-303): yalnız bildirir; xəta mətni və təkrar qaydası dəyişmir (`rows()`-a keçirilmədi).
    noteRead(error, status)
    if (error) throw dbFailure(error)
    const s = ((data ?? [])[0] as ActiveSession | undefined) ?? null
    return s?.mode === 'mixed' ? { ...s, subject_ids: await readSubjectIds(s.id) } : s
  },
})

/**
 * `subject_ids` ayrıca və yalnız yarımçıq qarışıq test üçün oxunur: sütun hələ olmayan serverdə (və ya xətada) bu sorğu
 * null qaytarır, "Testə davam et" isə işləyir. Əsas sorğuya əlavə olunsaydı, köhnə serverdə davam etmək itərdi.
 */
export async function readSubjectIds(session: string): Promise<string[] | null> {
  try {
    const { data, error } = await supabase.from('test_sessions').select('subject_ids').eq('id', session).limit(1).maybeSingle()
    const ids = error ? null : (data as { subject_ids?: unknown } | null)?.subject_ids
    return Array.isArray(ids) && ids.length ? ids.filter((x): x is string => typeof x === 'string') : null
  } catch {
    return null
  }
}

/** İrəliləyiş xülasəsi (Əsas, Fənlər, Təkrar ekranları): saylar serverdə hesablanır. */
export const useProgress = () => useQuery({
  queryKey: ['progress'],
  queryFn: async () => (await api.progress()).topics,
})

export interface LibraryItem { id: string; subject_id: string; topic_id: string | null; title: string; kind: 'text' | 'pdf'; free: boolean; created_at: string }
/** Şkafın siyahısı (yalnız metadata; məzmun API-dən icazə ilə). */
export const useLibrary = (subject?: string) => useQuery({
  queryKey: ['library', subject ?? 'all'],
  queryFn: () => {
    let q = supabase.from('library_items').select('id, subject_id, topic_id, title, kind, free, created_at').order('created_at', { ascending: false }).limit(200)
    if (subject) q = q.eq('subject_id', subject)
    return rows<LibraryItem[]>(q)
  },
})

export interface VoicedLesson { id: string; subject_id: string; title: string; sub: string; sort: number; free: boolean }

/** Cədvəl hələ yoxdur (miqrasiyadan əvvəlki server): PostgREST `PGRST205`, Postgres `42P01`. */
const NO_TABLE = new Set(['PGRST205', '42P01'])

/** Fənnin səsli dərsləri (dərsin özü `lesson/ticket` ilə açılır). Köhnə serverdə boş siyahı. */
export async function fetchVoicedLessons(subject: string): Promise<VoicedLesson[]> {
  const r = await supabase.from('voiced_lessons').select('id, subject_id, title, sub, sort, free').eq('subject_id', subject).order('sort')
  if (r.error && NO_TABLE.has(r.error.code)) { noteNet('ok'); return [] }
  return rows<VoicedLesson[]>(Promise.resolve(r))
}

const voicedLessons = (subject: string) => ({ queryKey: ['voiced-lessons', subject], queryFn: () => fetchVoicedLessons(subject) })
export const useVoicedLessons = (subject: string) => useQuery(voicedLessons(subject))
/** Yalnız keş (Əsas ekran): sorğu göndərmir, amma fənn otağı siyahını yükləyəndə yenilənir. */
export const useCachedVoicedLessons = (subject: string) => useQuery({ ...voicedLessons(subject), enabled: false })
