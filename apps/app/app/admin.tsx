/**
 * Admin otağı (FR-064): istifadəçi axtarışı, dayandırma/bərpa, rol (tələbə ↔ müəllim), şikayətlər, audit jurnalı.
 * İcazə serverdə yoxlanır (is_admin); bu ekran yalnız rahatlıq üçündür. Əlaqə məlumatları maskalı gəlir.
 */
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { Avatar } from '../src/components/Avatar'
import { Button, Card, Chip, Empty, ErrorBox, Field, H, Loading, P, Screen } from '../src/components/ui'
import { t } from '../src/i18n/az'
import { api, type AdminUser } from '../src/lib/api'
import { moderationActions, type ModerationAction, type ModerationReport } from '../src/lib/social'
import { checkAppConfig } from '../src/lib/appStatus'
import { supabase } from '../src/lib/supabase'
import { config } from '../src/config'
import { colors, space } from '../src/theme'
import { fmtDateTime } from '../src/lib/dates'
import { dbFailure, errorMessage } from '../src/lib/errorMsg'

const msg = errorMessage
const HOURS = [24, 168, 720, 8760] as const
const fmt = fmtDateTime

export default function Admin() {
  const [tab, setTab] = useState<'users' | 'reports' | 'audit' | 'metrics' | 'app'>('users')
  return (
    <Screen back title={t.admin.title}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Chip testID="tab-users" label={t.admin.users} selected={tab === 'users'} onPress={() => setTab('users')} />
        <Chip testID="tab-reports" label={t.admin.reports} selected={tab === 'reports'} onPress={() => setTab('reports')} />
        <Chip testID="tab-audit" label={t.admin.audit} selected={tab === 'audit'} onPress={() => setTab('audit')} />
        <Chip testID="tab-metrics" label={t.admin.metrics} selected={tab === 'metrics'} onPress={() => setTab('metrics')} />
        <Chip testID="tab-app" label={t.admin.app} selected={tab === 'app'} onPress={() => setTab('app')} />
      </View>
      {/* İstifadəçilər bölməsi gizlədilir, silinmir: tab dəyişəndə axtarış və nəticələr itməsin. */}
      <View style={tab === 'users' ? undefined : { display: 'none' }}><Users /></View>
      {tab === 'reports' ? <Reports /> : tab === 'audit' ? <Audit /> : tab === 'metrics' ? <Metrics /> : tab === 'app' ? <AppConfig /> : null}
    </Screen>
  )
}

function Users() {
  const [q, setQ] = useState('')
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const search = async () => {
    if (!q.trim()) return
    setBusy(true); setErr(null)
    try { setUsers((await api.adminFind(q.trim()))?.users ?? []) } catch (e) { setErr(msg(e)) } finally { setBusy(false) }
  }
  const replace = (u: AdminUser) => setUsers((xs) => (xs ?? []).map((x) => (x.id === u.id ? u : x)))
  return (
    <View style={{ gap: space.md }}>
      <Field testID="admin-q" label={t.admin.search} placeholder={t.admin.searchPh} value={q} onChangeText={setQ}
        autoCapitalize="none" autoCorrect={false} maxLength={120} onSubmitEditing={search} returnKeyType="search" />
      <Button testID="admin-search" label={t.admin.search} onPress={search} loading={busy} />
      <ErrorBox message={err} />
      <P dim small>{t.admin.adminNote}</P>
      {users && users.length === 0 && !err ? (
        <Empty icon="search" title={t.admin.none} action={t.admin.clearSearch} onAction={() => { setQ(''); setUsers(null) }} testID="admin-none" headingLevel={2} />
      ) : null}
      {(users ?? []).map((u) => <UserCard key={u.id} u={u} onChange={replace} />)}
    </View>
  )
}

function UserCard({ u, onChange }: { u: AdminUser; onChange: (u: AdminUser) => void }) {
  const [reason, setReason] = useState('')
  const [hours, setHours] = useState<number>(24)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [warn, setWarn] = useState<string | null>(null)
  const run = async (key: string, f: () => Promise<Partial<AdminUser>>) => {
    setBusy(key); setErr(null); setWarn(null)
    try { onChange({ ...u, ...(await f()) }) } catch (e) { setErr(msg(e)) } finally { setBusy(null) }
  }
  const suspend = () => {
    if (reason.trim().length < 3) { setErr(t.admin.reasonBad); return }
    void run('suspend', async () => {
      const r = await api.adminSuspend(u.id, hours, reason.trim())
      if (!r.authBan) setWarn(t.admin.banWarn)
      setReason('')
      return { suspended_until: r.until, suspension_reason: `admin: ${reason.trim()}` }
    })
  }
  const isAdmin = u.role === 'admin'
  return (
    <Card testID={`admin-user-${u.student_no}`}>
      <H level={2} look={3}>{u.display_name || '—'} · № {u.student_no}</H>
      <P dim small>{t.profile.role[u.role]} · {[u.email, u.phone].filter(Boolean).join(' · ')}</P>
      <P small style={{ color: u.suspended_until ? colors.bad : colors.ok }}>
        {u.suspended_until ? `${t.admin.suspendedUntil(fmt(u.suspended_until))} — ${u.suspension_reason ?? ''}` : t.admin.active}
      </P>
      {!isAdmin && (
        <View style={{ gap: space.sm, marginTop: space.sm }}>
          {u.suspended_until ? (
            <Button small testID="admin-unsuspend" variant="ghost" label={t.admin.unsuspend} loading={busy === 'unsuspend'}
              onPress={() => run('unsuspend', async () => {
                const r = await api.adminUnsuspend(u.id)
                if (!r.authBan) setWarn(t.admin.banWarn)
                return { suspended_until: null, suspension_reason: null }
              })} />
          ) : (
            <>
              <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                {HOURS.map((h) => <Chip key={h} label={t.admin.hours[h]!} selected={hours === h} onPress={() => setHours(h)} />)}
              </View>
              <Field testID="admin-reason" label={t.admin.reason} value={reason} onChangeText={setReason} maxLength={300} />
              <Button small testID="admin-suspend" variant="danger" label={t.admin.suspend} loading={busy === 'suspend'} onPress={suspend} />
            </>
          )}
          <Button small testID="admin-role" variant="quiet" loading={busy === 'role'}
            label={u.role === 'teacher' ? t.admin.makeStudent : t.admin.makeTeacher}
            onPress={() => run('role', async () => {
              const role = u.role === 'teacher' ? 'student' : 'teacher'
              await api.adminSetRole(u.id, role)
              return { role }
            })} />
        </View>
      )}
      <ErrorBox message={err} />
      {warn ? <P small style={{ color: colors.warn }}>{warn}</P> : null}
    </Card>
  )
}

/** Şikayətlər: şərh, nailiyyət və profil (Google Play istifadəçi məzmunu üçün işləyən moderasiya istəyir). */
function Reports() {
  const [status, setStatus] = useState<'open' | 'closed'>('open')
  const q = useInfiniteQuery({
    queryKey: ['admin-reports', status],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => api.adminReports({ status, before: pageParam }),
    getNextPageParam: (last) => {
      const xs = last?.reports ?? []
      return xs.length === 50 ? xs[xs.length - 1]?.id : undefined
    },
  })
  const reports = q.data?.pages.flatMap((p) => p?.reports ?? []) ?? []
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        <Chip testID="reports-open" label={t.admin.reportsOpen} selected={status === 'open'} onPress={() => setStatus('open')} />
        <Chip testID="reports-closed" label={t.admin.reportsClosed} selected={status === 'closed'} onPress={() => setStatus('closed')} />
      </View>
      <P dim small>{t.admin.reportsNote}</P>
      <ErrorBox message={q.error ? msg(q.error) : null} onRetry={q.error ? () => q.refetch() : undefined} />
      {q.isLoading ? <Loading /> : reports.length === 0 ? (q.error ? null : (
        <Empty icon="notebook" title={status === 'open' ? t.admin.reportsNone : t.admin.empty} action={t.system.checkAgain}
          onAction={() => { void q.refetch() }} testID="admin-reports-empty" headingLevel={2} />
      )) : reports.map((r) => <ReportCard key={r.id} r={r} onDone={() => q.refetch()} />)}
      {q.hasNextPage && <Button variant="ghost" label={t.admin.more} loading={q.isFetchingNextPage} onPress={() => q.fetchNextPage()} />}
    </View>
  )
}

function ReportCard({ r, onDone }: { r: ModerationReport; onDone: () => Promise<unknown> }) {
  const [busy, setBusy] = useState<ModerationAction | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const act = async (action: ModerationAction) => {
    setBusy(action); setErr(null)
    try { await api.adminModerate(r.id, action); await onDone() } catch (e) { setErr(msg(e)) } finally { setBusy(null) }
  }
  return (
    <Card testID={`report-${r.id}`}>
      <H level={2} look={3}>{t.abuse.reportTitle[r.kind]}: {t.abuse.reasons[r.reason]}</H>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        {r.kind === 'profile' ? <Avatar name={r.target.name} premium={false} uri={r.target.avatar_url} size={72} /> : null}
        <P small style={{ flex: 1 }}>{r.target.name} · № {r.target.no}</P>
        <Button small variant="ghost" testID={`report-${r.id}-profile`} label={t.admin.reportProfile} onPress={() => router.push({ pathname: '/profile/[no]', params: { no: String(r.target.no) } })} />
      </View>
      {r.snapshot ? <P>{r.snapshot}</P> : null}
      {r.note ? <P small dim>{t.admin.reportNote(r.note)}</P> : null}
      <P small dim>{fmt(r.created_at)}{r.open_count > 1 ? ` · ${t.admin.reportCount(r.open_count)}` : ''}{r.hidden ? ` · ${t.admin.reportHidden}` : ''}</P>
      {r.status !== 'open' ? <P small dim>{r.action ? t.admin.reportActions[r.action] ?? r.action : null}</P> : null}
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', marginTop: space.sm }}>
        {moderationActions(r).map((a) => (
          <Button key={a} small testID={`report-${r.id}-${a}`} variant={a === 'dismiss' || a === 'unhide' ? 'quiet' : 'danger'}
            label={t.admin.reportActions[a]!} loading={busy === a} disabled={busy !== null && busy !== a} onPress={() => { void act(a) }} />
        ))}
      </View>
      <ErrorBox message={err} />
    </Card>
  )
}

function Audit() {
  const [kind, setKind] = useState<string | undefined>(undefined)
  const q = useInfiniteQuery({
    queryKey: ['admin-audit', kind],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => api.adminAudit({ kind, before: pageParam }),
    getNextPageParam: (last) => {
      const ev = last?.events ?? []
      return ev.length === 50 ? ev[ev.length - 1]?.id : undefined
    },
  })
  const events = q.data?.pages.flatMap((p) => p?.events ?? []) ?? []
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        <Chip label={t.admin.allKinds} selected={!kind} onPress={() => setKind(undefined)} />
        {['admin_suspended', 'admin_role', 'suspended_pace', 'device_replaced', 'live_banned', 'client_screenshot'].map((k) => (
          <Chip key={k} label={t.admin.kinds[k] ?? k} selected={kind === k} onPress={() => setKind(k)} />
        ))}
      </View>
      <ErrorBox message={q.error ? msg(q.error) : null} onRetry={q.error ? () => q.refetch() : undefined} />
      {q.isLoading ? <Loading /> : events.length === 0 ? (q.error ? null : (
        <Empty icon="notebook" title={t.admin.empty} action={kind ? t.admin.showAllKinds : t.system.checkAgain}
          onAction={() => { if (kind) setKind(undefined); else void q.refetch() }} testID="admin-audit-empty" headingLevel={2} />
      )) : events.map((e) => (
        <Card key={e.id}>
          <P small dim>{fmt(e.at)} · {t.admin.kinds[e.kind] ?? e.kind}</P>
          <P small>{e.display_name ? `${e.display_name} · № ${e.student_no}` : '—'}</P>
          {Object.keys(e.detail).length > 0 && <P small dim>{JSON.stringify(e.detail).slice(0, 240)}</P>}
        </Card>
      ))}
      {q.hasNextPage && <Button variant="ghost" label={t.admin.more} loading={q.isFetchingNextPage} onPress={() => q.fetchNextPage()} />}
    </View>
  )
}

/** Adsız yekunlar (ADR 0020): fəal tələbə, xəta, açılış vaxtı. */
function Metrics() {
  const q = useQuery({ queryKey: ['admin-metrics'], queryFn: () => api.adminMetrics(7) })
  const m = q.data
  if (q.isLoading) return <Loading />
  if (!m) return <ErrorBox message={q.error ? msg(q.error) : null} onRetry={() => q.refetch()} />
  const block = (title: string, lines: string[]) => (
    <Card key={title}>
      <H level={2} look={3}>{title}</H>
      {lines.length ? lines.map((x) => <P key={x} small>{x}</P>) : <P small dim>{t.admin.metricsNone}</P>}
    </Card>
  )
  return (
    <View testID="admin-metrics" style={{ gap: space.md }}>
      <P dim small>{t.admin.metricsNote}</P>
      {block(t.admin.metrics, m.days.map((d) => t.admin.metricsDay(d.day, d.students, d.finished, d.errors)))}
      {block(t.admin.metricsErrors, m.errors.map((e) => `${t.admin.metricsRow(e.name, e.n)}${e.detail ? ` · ${e.detail}` : ''}`))}
      {block(t.admin.metricsStarts, m.starts.map((x) => t.admin.metricsMs(x.platform, x.avg, x.max, x.n)))}
      {block(t.admin.metricsSlow, m.slow.map((x) => t.admin.metricsMs(x.name, x.avg, x.max, x.n)))}
      {block(t.admin.metricsScreens, m.screens.map((x) => t.admin.metricsRow(x.name, x.n)))}
    </View>
  )
}

function AppConfig() {
  const q = useQuery({
    queryKey: ['app-config'],
    queryFn: async () => {
      const { data, error } = await supabase.from('app_config').select('min_version, maintenance, message, staff_mfa_required').limit(1).single()
      if (error) throw dbFailure(error)
      return data as { min_version: string; maintenance: boolean; message: string | null; staff_mfa_required: boolean }
    },
  })
  const [minV, setMinV] = useState<string | null>(null)
  const [msgText, setMsgText] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [ok, setOk] = useState(false)
  if (q.isLoading) return <Loading />
  const cur = q.data
  const save = async (b: { maintenance?: boolean; staffMfaRequired?: boolean }) => {
    const v = (minV ?? cur?.min_version ?? '').trim()
    if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v)) { setErr(t.admin.versionBad); return }
    setBusy(true); setErr(null); setOk(false)
    try {
      await api.adminConfig({ minVersion: v, message: msgText ?? cur?.message ?? '', ...b })
      await q.refetch(); await checkAppConfig(); setOk(true)
    } catch (e) { setErr(msg(e)) } finally { setBusy(false) }
  }
  return (
    <View style={{ gap: space.md }}>
      <ErrorBox message={q.error ? msg(q.error) : err} onRetry={q.error ? () => q.refetch() : undefined} />
      <P dim small>{t.admin.thisVersion(config.appVersion)}</P>
      <Field testID="cfg-min" label={t.admin.minVersion} value={minV ?? cur?.min_version ?? ''} onChangeText={setMinV} autoCapitalize="none" maxLength={11} />
      <Field testID="cfg-msg" label={t.admin.message} value={msgText ?? cur?.message ?? ''} onChangeText={setMsgText} maxLength={500} multiline />
      <Button testID="cfg-save" label={t.admin.saveConfig} onPress={() => save({})} loading={busy} />
      <H level={2} look={3}>{t.admin.maintenance}: {cur?.maintenance ? t.admin.on : t.admin.off}</H>
      <P dim small>{t.admin.maintenanceWarn}</P>
      <Button testID="cfg-maint" variant={cur?.maintenance ? 'primary' : 'danger'} loading={busy}
        label={cur?.maintenance ? `${t.admin.maintenance}: ${t.admin.off}` : `${t.admin.maintenance}: ${t.admin.on}`}
        onPress={() => save({ maintenance: !cur?.maintenance })} />
      <H level={2} look={3}>{t.admin.staffMfa}: {cur?.staff_mfa_required ? t.admin.on : t.admin.off}</H>
      <P dim small>{t.admin.staffMfaWarn}</P>
      <Button testID="cfg-staff-mfa" variant={cur?.staff_mfa_required ? 'quiet' : 'ghost'} loading={busy}
        label={`${t.admin.staffMfa}: ${cur?.staff_mfa_required ? t.admin.off : t.admin.on}`}
        onPress={() => save({ staffMfaRequired: !cur?.staff_mfa_required })} />
      {ok ? <P small style={{ color: colors.ok }}>{t.admin.saved}</P> : null}
    </View>
  )
}
