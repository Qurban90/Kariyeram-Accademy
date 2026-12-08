/** Kabinet: profil, giriş üsulları, tətbiq təlimatını təkrar izləmə, məlumat ixracı (FR-007), razılıqlar, hesab silmə (FR-006), çıxış. */
import { maskPhone } from '@karyeram/core/src/phone.ts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { LinkIdentity } from '../src/components/LinkIdentity'
import { Badge, Button, Card, ErrorBox, Field, H, P, Screen, Sheet } from '../src/components/ui'
import { t } from '../src/i18n/az'
import { api, ApiFailure } from '../src/lib/api'
import { useAuth } from '../src/lib/auth'
import { saveJson } from '../src/lib/download'
import { isPremium } from '../src/lib/premium'
import { useEnrollments } from '../src/lib/queries'
import { supabase } from '../src/lib/supabase'
import { requestTourReplay } from '../src/lib/tour'
import { resetTour } from '../src/lib/tourState'
import { colors, space } from '../src/theme'
import { MfaSetup } from '../src/components/Mfa'

/** Hər klaviaturada İ hərfi olmaya bilər: "sil", "SIL", "SİL" eyni təsdiq sayılır, serverə dəqiq "SİL" gedir. */
const isDeleteWord = (v: string) => /^s[iİıI]l$/i.test(v.trim())

const msg = (e: unknown) => (e instanceof ApiFailure ? e.message : e instanceof Error ? e.message : String(e))

export default function Profile() {
  const { profile, session, signOut, refreshProfile } = useAuth()
  const qc = useQueryClient()
  const enr = useEnrollments()
  const consents = useQuery({
    queryKey: ['consents'],
    queryFn: async () => {
      const { data, error } = await supabase.from('consents').select('doc, version, revoked_at')
      if (error) throw new Error(error.message)
      return data as { doc: string; version: string; revoked_at: string | null }[]
    },
  })
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [del, setDel] = useState('')
  const [showDel, setShowDel] = useState(false)

  const active = (doc: string) => (consents.data ?? []).some((c) => c.doc === doc && !c.revoked_at)

  const exportData = async () => {
    setBusy('export'); setErr(null)
    try {
      const data = await api.exportData()
      await saveJson(`karyeram-melumatlarim-${new Date().toISOString().slice(0, 10)}.json`, data)
    } catch (e) { setErr(msg(e)) } finally { setBusy(null) }
  }

  const toggleConsent = async (doc: 'marketing' | 'recording') => {
    setBusy(doc); setErr(null)
    try {
      if (active(doc)) await api.revoke(doc); else await api.consent([doc])
      await consents.refetch()
    } catch (e) { setErr(msg(e)) } finally { setBusy(null) }
  }

  const deleteAccount = async () => {
    setBusy('delete'); setErr(null)
    try {
      await api.deleteAccount('SİL')
      qc.clear()
      await signOut()
      router.replace('/sign-in')
    } catch (e) { setErr(msg(e)); setBusy(null) }
  }

  const contact = session?.user.phone ? maskPhone(session.user.phone) : session?.user.email ?? ''
  const staff = profile?.role === 'teacher' || profile?.role === 'admin'
  const premium = isPremium(enr.data, new Date())
  // Serverə "bitməyib" qeydi çatmadan tur açılmamalıdır: tələbə turu tez keçsə "bitdi" sorğusu əvvəl çata bilər.
  const replay = async () => {
    setBusy('tour')
    try {
      await resetTour()
      requestTourReplay()
      router.navigate('/')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Screen back title={t.profile.title}>
      <Card>
        <H level={2}>{profile?.display_name || '—'}</H>
        {premium ? <Badge tone="gold" icon="check" label={t.avatar.premium} /> : null}
        <P dim>{t.profile.role[profile?.role ?? 'student']} · № {profile?.student_no}</P>
        <P dim small>{contact}</P>
      </Card>

      <LinkIdentity />

      <Button variant="ghost" testID="tour-replay" label={t.tour.replay} onPress={replay} loading={busy === 'tour'} />

      {staff && (
        <>
          <H level={2}>{t.live.title}</H>
          <Button variant="ghost" label={t.live.create} onPress={() => router.push('/live/new')} />
          <Button variant="ghost" testID="open-teacher" label={t.teacher.open} onPress={() => router.push('/teacher')} />
          <MfaSetup hasEmail={!!session?.user.email} />
          {profile?.role === 'admin' && <Button variant="ghost" testID="open-admin" label={t.admin.open} onPress={() => router.push('/admin')} />}
        </>
      )}

      <H level={2}>{t.profile.privacy}</H>
      <ErrorBox message={err} />
      <Button variant="ghost" testID="export" label={t.profile.export} onPress={exportData} loading={busy === 'export'} />
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        <Button small variant={active('marketing') ? 'primary' : 'quiet'} label={`${t.profile.marketing}: ${active('marketing') ? t.common.yes : t.common.no}`}
          onPress={() => toggleConsent('marketing')} loading={busy === 'marketing'} />
        <Button small variant={active('recording') ? 'primary' : 'quiet'} label={`${t.profile.recording}: ${active('recording') ? t.common.yes : t.common.no}`}
          onPress={() => toggleConsent('recording')} loading={busy === 'recording'} />
      </View>
      <Button small testID="board-toggle" variant={profile?.show_on_board ? 'primary' : 'quiet'}
        label={`${t.profile.board}: ${profile?.show_on_board ? t.common.yes : t.common.no}`} loading={busy === 'board'}
        onPress={async () => {
          setBusy('board'); setErr(null)
          try { await api.setBoardVisibility(!profile?.show_on_board); await refreshProfile() } catch (e) { setErr(msg(e)) } finally { setBusy(null) }
        }} />
      <P dim small>{t.profile.deviceNote}</P>

      <Button variant="quiet" testID="sign-out" label={t.profile.signOut} onPress={async () => { qc.clear(); await signOut() }} />
      <Button variant="quiet" testID="sign-out-all" label={t.profile.signOutAll} onPress={async () => {
        // Bütün refresh tokenlər serverdə ləğv olunur (FR-009); digər cihazlarda access token müddəti bitəndə çıxış olur.
        qc.clear(); await supabase.auth.signOut({ scope: 'global' }).catch(() => {}); await signOut()
      }} />

      <Button variant="danger" testID="delete-open" label={t.profile.delete} onPress={() => setShowDel(true)} />
      <Sheet visible={showDel} title={t.profile.delete} onClose={() => { setShowDel(false); setDel('') }}>
        <P small dim>{t.profile.deleteWarn}</P>
        <Field testID="delete-confirm" label={t.profile.deleteType} value={del} onChangeText={setDel} autoCapitalize="characters" autoCorrect={false} />
        <ErrorBox message={err} />
        <Button variant="danger" testID="delete-go" label={t.profile.deleteBtn} disabled={!isDeleteWord(del)} onPress={deleteAccount} loading={busy === 'delete'} />
        <Button variant="quiet" label={t.common.cancel} onPress={() => { setShowDel(false); setDel('') }} />
      </Sheet>
    </Screen>
  )
}
