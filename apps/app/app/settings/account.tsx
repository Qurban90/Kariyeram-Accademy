/** Hesab və təhlükəsizlik: giriş üsulları, iki mərhələli qoruma, paket statusu, məlumat ixracı (FR-007), çıxış və hesab silmə (FR-006). */
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { LinkIdentity } from '../../src/components/LinkIdentity'
import { MfaSetup } from '../../src/components/Mfa'
import { Badge, Button, ErrorBox, Icon, Field, Group, ListRow, P, Screen, Section, Sheet, usePalette, HoldButton } from '../../src/components/ui'
import { errorText, t } from '../../src/i18n/az'
import { ApiFailure, api } from '../../src/lib/api'
import { useAuth } from '../../src/lib/auth'
import { fmtDate } from '../../src/lib/dates'
import { saveJson } from '../../src/lib/download'
import { errorMessage } from '../../src/lib/errorMsg'
import { useEnrollments } from '../../src/lib/queries'
import { settingsApi, signOutEverywhere } from '../../src/lib/settings'
import { space } from '../../src/theme'

/** Hər klaviaturada İ hərfi olmaya bilər: "sil", "SIL", "SİL" eyni təsdiq sayılır, serverə dəqiq "SİL" gedir. */
const isDeleteWord = (v: string) => /^s[iİıI]l$/i.test(v.trim())

export default function AccountSettings() {
  const { profile, session, signOut } = useAuth()
  const colors = usePalette()
  const enr = useEnrollments()
  const sec = useQuery({ queryKey: ['account-security'], queryFn: () => settingsApi.security() })
  const hasPassword = sec.data?.has_password ?? false
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null)
  const [signOutBusy, setSignOutBusy] = useState<'local' | 'global' | null>(null)
  const signOutBusyRef = useRef(false)
  const deleteBusyRef = useRef(false)
  const [exportErr, setExportErr] = useState<string | null>(null)
  const [signOutErr, setSignOutErr] = useState<string | null>(null)
  const [deleteErr, setDeleteErr] = useState<string | null>(null)
  const [del, setDel] = useState('')
  const [showDel, setShowDel] = useState(false)
  // Çıxış təsdiqi (D-305): tək toxunuşla çıxış olmur.
  const [askSignOut, setAskSignOut] = useState<'local' | 'global' | null>(null)

  const staff = profile?.role === 'teacher' || profile?.role === 'admin'

  let packTitle: string
  if (enr.isLoading) {
    packTitle = t.common.loading
  } else {
    const now = Date.now()
    let latestMs = -Infinity
    let latestUntil: string | null = null
    for (const e of enr.data ?? []) {
      const ms = Date.parse(e.access_until)
      if (ms > now && ms > latestMs) {
        latestMs = ms
        latestUntil = e.access_until
      }
    }
    packTitle = latestUntil ? t.settings.packActive(fmtDate(latestUntil)) : t.settings.packNone
  }

  const exportData = async () => {
    setBusy('export')
    setExportErr(null)
    try {
      const data = await api.exportData()
      await saveJson(`karyeram-melumatlarim-${new Date().toISOString().slice(0, 10)}.json`, data)
    } catch (e) {
      setExportErr(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const doSignOut = async (scope: 'local' | 'global') => {
    if (signOutBusyRef.current) return
    signOutBusyRef.current = true
    setSignOutBusy(scope)
    setSignOutErr(null)
    try {
      // Çıxış uğurlu olanda auth dinləyicisi və Gate avtomatik /sign-in ekranına yönləndirir.
      await signOutEverywhere(scope)
    } catch (e) {
      setSignOutErr(errorMessage(e))
    } finally {
      signOutBusyRef.current = false
      setSignOutBusy(null)
    }
  }

  const deleteAccount = async () => {
    if (deleteBusyRef.current) return
    deleteBusyRef.current = true
    setBusy('delete')
    setDeleteErr(null)
    try {
      await api.deleteAccount('SİL')
    } catch (e) {
      deleteBusyRef.current = false
      setDeleteErr(e instanceof ApiFailure && e.code === 'mfa_required' ? errorText('delete_mfa_required') : errorMessage(e))
      setBusy(null)
      return
    }
    // Hesab artıq silinib: çıxış xətası istifadəçini bu ekranda saxlamamalıdır.
    try {
      await signOutEverywhere('local')
    } catch {
      await signOut().catch(() => {})
    }
    router.replace('/sign-in')
  }

  return (
    <Screen back title={t.settings.security}>
      <LinkIdentity />

      {sec.data || sec.isLoading ? (
        <Section title={t.pw.section}>
          <Group>
            <ListRow
              testID="password-open"
              icon="lock"
              title={hasPassword ? t.pw.change : t.pw.set}
              sub={sec.data ? (hasPassword ? t.pw.hasSub : t.pw.noneSub) : t.common.loading}
              onPress={() => router.push('/settings/password')}
              label={sec.data && !hasPassword ? `${t.pw.set}, ${t.pw.noneBadge}` : undefined}
              right={sec.data && !hasPassword ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <Badge testID="password-missing" tone="warn" icon="alert" label={t.pw.noneBadge} />
                  <Icon name="chevron" size={18} color={colors.ivoryFaint} />
                </View>
              ) : undefined}
            />
          </Group>
        </Section>
      ) : null}

      {staff ? <MfaSetup hasEmail={!!session?.user.email} /> : null}

      <Section title={t.settings.pack}>
        <Group>
          <ListRow
            testID="pack-info"
            icon="key"
            title={packTitle}
            onPress={() => router.navigate('/pack')}
          />
        </Group>
      </Section>

      <Section title={t.settings.data}>
        <Button
          variant="ghost"
          testID="export"
          label={t.profile.export}
          loading={busy === 'export'}
          onPress={() => { void exportData() }}
        />
        <ErrorBox message={exportErr} />
        <P dim small>{t.settings.exportNote}</P>
      </Section>

      <Section title={t.settings.signOutSection}>
        <Group>
          <ListRow
            testID="sign-out"
            icon="exit"
            title={t.profile.signOut}
            onPress={() => { setSignOutErr(null); setAskSignOut('local') }}
            right={signOutBusy === 'local' ? <ActivityIndicator color={colors.gold} /> : undefined}
          />
          <ListRow
            testID="sign-out-all"
            icon="exit"
            title={t.profile.signOutAll}
            sub={t.settings.signOutAllSub}
            onPress={() => { setSignOutErr(null); setAskSignOut('global') }}
            right={signOutBusy === 'global' ? <ActivityIndicator color={colors.gold} /> : undefined}
          />
        </Group>
        <ErrorBox message={signOutErr} />
        <P dim small>{t.profile.deviceNote}</P>
      </Section>

      <Button
        variant="danger"
        testID="delete-open"
        label={t.profile.delete}
        onPress={() => { setDeleteErr(null); setDel(''); setShowDel(true) }}
      />

      <Sheet testID="sign-out-sheet" visible={askSignOut !== null} title={askSignOut === 'global' ? t.settings.signOutAllTitle : t.settings.signOutTitle}
        onClose={() => setAskSignOut(null)}>
        <P small dim>{t.settings.signOutLead}</P>
        {askSignOut === 'global' ? <P small dim>{t.settings.signOutAllSub}</P> : null}
        <ErrorBox message={signOutErr} />
        <Button
          variant="danger"
          testID="sign-out-confirm"
          label={askSignOut === 'global' ? t.profile.signOutAll : t.profile.signOut}
          loading={signOutBusy !== null}
          onPress={() => { if (askSignOut) void doSignOut(askSignOut) }}
        />
        <Button variant="quiet" testID="sign-out-cancel" label={t.common.cancel} onPress={() => setAskSignOut(null)} />
      </Sheet>

      <Sheet visible={showDel} title={t.profile.delete} onClose={() => { setShowDel(false); setDel('') }}>
        <P small dim>{t.profile.deleteWarn}</P>
        <Field
          testID="delete-confirm"
          label={t.profile.deleteType}
          value={del}
          onChangeText={setDel}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        <ErrorBox message={deleteErr} />
        <HoldButton
          variant="danger"
          testID="delete-go"
          label={t.profile.deleteBtn}
          hint={t.hold.hint}
          disabled={!isDeleteWord(del) || busy === 'delete'}
          onConfirm={() => { void deleteAccount() }}
          loading={busy === 'delete'}
        />
        <Button
          variant="quiet"
          testID="delete-cancel"
          label={t.common.cancel}
          onPress={() => { setShowDel(false); setDel('') }}
        />
      </Sheet>
    </Screen>
  )
}
