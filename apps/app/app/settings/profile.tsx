/** Profil redaktəsi: ad və soyad, istifadəçi adı və profil şəkli. */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, ActivityIndicator, StyleSheet, View } from 'react-native'
import { Avatar } from '../../src/components/Avatar'
import { Button, ErrorBox, Field, Loading, P, Screen, Text, usePalette, useSheet } from '../../src/components/ui'
import { errorText, t } from '../../src/i18n/az'
import { ApiFailure } from '../../src/lib/api'
import { useAuth } from '../../src/lib/auth'
import { fmtDate } from '../../src/lib/dates'
import { errorMessage } from '../../src/lib/errorMsg'
import { canPickAvatar, pickAvatar, settingsApi, settingsKey, useSettings } from '../../src/lib/settings'
import { invalidateAfter, type Settings } from '../../src/lib/social'
import { checkDisplayName, checkUsername, normalizeUsername } from '../../src/lib/username'
import { font, space, type Palette } from '../../src/theme'

const FIELD_DEBOUNCE_MS = 300
const SUCCESS_BANNER_MS = 3_000

const avatarPickErr = (e: unknown): string => {
  if (e instanceof ApiFailure) {
    if (e.code === 'unavailable') return t.avatarEdit.unavailable
    if (e.code === 'too_large') return t.avatarEdit.tooLarge
    return e.message
  }
  return t.avatarEdit.unavailable
}

export default function ProfileSettings() {
  const { refreshProfile } = useAuth()
  const colors = usePalette()
  const styles = useSheet(makeStyles)
  const qc = useQueryClient()
  const s = useSettings()

  const d = s.data
  const [seeded, setSeeded] = useState(() => Boolean(d))
  const [name, setName] = useState(() => d?.display_name ?? '')
  const [username, setUsername] = useState(() => d?.username ?? '')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() => d?.avatar_url ?? null)

  const [nameErr, setNameErr] = useState<string | null>(null)
  const [nameShown, setNameShown] = useState(false)
  const [userErr, setUserErr] = useState<string | null>(null)
  const [formErr, setFormErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const [avatarBusy, setAvatarBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [avatarErr, setAvatarErr] = useState<string | null>(null)
  const [avatarDone, setAvatarDone] = useState(false)

  const aliveRef = useRef(true)
  const savingRef = useRef(false)
  const avatarBusyRef = useRef(false)
  const nameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const userTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const avatarDoneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const refreshProfileRef = useRef(refreshProfile)

  useEffect(() => {
    refreshProfileRef.current = refreshProfile
  }, [refreshProfile])

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      if (nameTimerRef.current !== null) {
        clearTimeout(nameTimerRef.current)
        nameTimerRef.current = null
      }
      if (userTimerRef.current !== null) {
        clearTimeout(userTimerRef.current)
        userTimerRef.current = null
      }
      if (avatarDoneTimerRef.current !== null) {
        clearTimeout(avatarDoneTimerRef.current)
        avatarDoneTimerRef.current = null
      }
      if (savedTimerRef.current !== null) {
        clearTimeout(savedTimerRef.current)
        savedTimerRef.current = null
      }
    }
  }, [])

  // Forma sahələri ilk gələn məlumatdan yalnız bir dəfə doldurulur: istifadəçi yazarkən üstünə yazılmır.
  if (d && !seeded) {
    setSeeded(true)
    setName(d.display_name)
    setUsername(d.username ?? '')
    setAvatarUrl(d.avatar_url)
  }

  const clearAvatarDone = () => {
    if (avatarDoneTimerRef.current !== null) {
      clearTimeout(avatarDoneTimerRef.current)
      avatarDoneTimerRef.current = null
    }
    setAvatarDone(false)
  }

  const showAvatarDone = () => {
    if (avatarDoneTimerRef.current !== null) {
      clearTimeout(avatarDoneTimerRef.current)
    }
    setAvatarDone(true)
    avatarDoneTimerRef.current = setTimeout(() => {
      avatarDoneTimerRef.current = null
      if (aliveRef.current) setAvatarDone(false)
    }, SUCCESS_BANNER_MS)
  }

  const clearSaved = () => {
    if (savedTimerRef.current !== null) {
      clearTimeout(savedTimerRef.current)
      savedTimerRef.current = null
    }
    setSaved(false)
  }

  const showSaved = () => {
    if (savedTimerRef.current !== null) {
      clearTimeout(savedTimerRef.current)
    }
    setSaved(true)
    savedTimerRef.current = setTimeout(() => {
      savedTimerRef.current = null
      if (aliveRef.current) setSaved(false)
    }, SUCCESS_BANNER_MS)
  }

  // Ad və soyad: yazış dayandıqdan 300 ms sonra format xətası göstərilir.
  const onName = (value: string) => {
    setName(value)
    setNameShown(false)
    if (nameErr) setNameErr(null)
    if (formErr) setFormErr(null)
    if (nameTimerRef.current !== null) {
      clearTimeout(nameTimerRef.current)
      nameTimerRef.current = null
    }
    nameTimerRef.current = setTimeout(() => {
      nameTimerRef.current = null
      if (aliveRef.current) setNameShown(true)
    }, FIELD_DEBOUNCE_MS)
  }

  // İstifadəçi adı: kiçik hərf, öndəki bir `@` və bütün boşluqlar atılır; 300 ms sonra format yoxlanır.
  const onUser = (raw: string) => {
    const next = normalizeUsername(raw).replace(/\s+/g, '')
    setUsername(next)
    setUserErr(null)
    if (formErr) setFormErr(null)
    if (userTimerRef.current !== null) {
      clearTimeout(userTimerRef.current)
      userTimerRef.current = null
    }
    if (next !== '') {
      userTimerRef.current = setTimeout(() => {
        userTimerRef.current = null
        if (!aliveRef.current) return
        const res = checkUsername(next)
        if (!res.ok) setUserErr(errorText(res.code))
      }, FIELD_DEBOUNCE_MS)
    }
  }

  const pick = async () => {
    if (avatarBusyRef.current) return
    avatarBusyRef.current = true
    setAvatarBusy(true)
    setAvatarErr(null)
    clearAvatarDone()
    try {
      const b64 = await pickAvatar()
      if (b64 === null || !aliveRef.current) return
      setUploading(true)
      const r = await settingsApi.avatar(b64)
      if (aliveRef.current) setAvatarUrl(r.avatar_url)
      qc.setQueryData<Settings>(settingsKey, (prev) => (prev ? { ...prev, avatar_url: r.avatar_url } : prev))
      await invalidateAfter(qc, { kind: 'settings' })
      await refreshProfileRef.current()
      if (aliveRef.current) {
        AccessibilityInfo.announceForAccessibility(t.avatarEdit.done)
        showAvatarDone()
      }
    } catch (e) {
      if (aliveRef.current) setAvatarErr(avatarPickErr(e))
    } finally {
      avatarBusyRef.current = false
      if (aliveRef.current) {
        setUploading(false)
        setAvatarBusy(false)
      }
    }
  }

  const remove = async () => {
    if (avatarBusyRef.current) return
    avatarBusyRef.current = true
    setAvatarBusy(true)
    setRemoving(true)
    setAvatarErr(null)
    clearAvatarDone()
    try {
      await settingsApi.removeAvatar()
      if (aliveRef.current) setAvatarUrl(null)
      qc.setQueryData<Settings>(settingsKey, (prev) => (prev ? { ...prev, avatar_url: null } : prev))
      await invalidateAfter(qc, { kind: 'settings' })
      await refreshProfileRef.current()
      if (aliveRef.current) {
        AccessibilityInfo.announceForAccessibility(t.avatarEdit.done)
        showAvatarDone()
      }
    } catch (e) {
      if (aliveRef.current) setAvatarErr(errorMessage(e))
    } finally {
      avatarBusyRef.current = false
      if (aliveRef.current) {
        setRemoving(false)
        setAvatarBusy(false)
      }
    }
  }

  const cooldownAt =
    d && d.username_next_change_at != null && Date.parse(d.username_next_change_at) > Date.now()
      ? d.username_next_change_at
      : null
  const cooldown = cooldownAt !== null

  const nameCheck = checkDisplayName(name)
  const userCheck = username !== '' ? checkUsername(username) : null

  const nameChanged = d ? name.trim() !== d.display_name : false
  const userChanged = d ? username !== (d.username ?? '') : false
  const nameLive = nameShown && nameChanged && !nameCheck.ok ? errorText(nameCheck.code) : null
  const changed = nameChanged || userChanged
  const valid =
    (!nameChanged || nameCheck.ok) &&
    (!userChanged || username === '' || Boolean(userCheck?.ok)) &&
    !(userChanged && cooldown)

  let hint: string | undefined
  if (cooldownAt !== null) {
    hint = t.username.cooldownHint(fmtDate(cooldownAt))
  } else if (username === '' && d?.username) {
    hint = t.username.clearHint
  } else if (userCheck?.ok) {
    hint = t.username.preview(username)
  } else if (username === '') {
    hint = t.username.emptyHint
  }

  const save = async () => {
    if (!d || savingRef.current || !changed || !valid) return
    const patch: { displayName?: string; username?: string | null } = {}
    if (nameChanged) {
      const nc = checkDisplayName(name)
      if (!nc.ok) {
        setNameErr(errorText(nc.code))
        return
      }
      patch.displayName = nc.name
    }
    if (userChanged) {
      if (cooldown) return
      if (username === '') {
        patch.username = null
      } else {
        const uc = checkUsername(username)
        if (!uc.ok) {
          setUserErr(errorText(uc.code))
          return
        }
        patch.username = uc.username
      }
    }
    const sentName = patch.displayName !== undefined
    const sentUser = patch.username !== undefined
    if (!sentName && !sentUser) return

    if (nameTimerRef.current !== null) {
      clearTimeout(nameTimerRef.current)
      nameTimerRef.current = null
    }
    if (userTimerRef.current !== null) {
      clearTimeout(userTimerRef.current)
      userTimerRef.current = null
    }
    savingRef.current = true
    setSaving(true)
    setNameErr(null)
    setUserErr(null)
    setFormErr(null)
    clearSaved()
    try {
      const result = await settingsApi.profile(patch)
      qc.setQueryData<Settings>(settingsKey, result)
      await invalidateAfter(qc, { kind: 'settings' })
      await refreshProfileRef.current()
      if (aliveRef.current) {
        AccessibilityInfo.announceForAccessibility(t.settings.saved)
        showSaved()
      }
    } catch (e) {
      if (!aliveRef.current) return
      if (e instanceof ApiFailure) {
        if (e.code === 'bad_displayName' || e.code === 'name_reserved' || e.code === 'name_mixed_script') {
          setNameErr(e.message)
        } else if (e.code === 'content_blocked' || e.code === 'bad_chars') {
          if (sentName) setNameErr(e.message)
          else setUserErr(e.message)
        } else if (
          e.code === 'bad_username' ||
          e.code === 'username_reserved' ||
          e.code === 'username_taken' ||
          e.code === 'username_cooldown'
        ) {
          setUserErr(e.message)
        } else {
          setFormErr(e.message)
        }
      } else {
        setFormErr(errorMessage(e))
      }
    } finally {
      savingRef.current = false
      if (aliveRef.current) setSaving(false)
    }
  }

  const canPick = canPickAvatar()

  return (
    <Screen back keyboard title={t.settings.profile}>
      {s.isLoading ? (
        <Loading />
      ) : s.error ? (
        <ErrorBox message={errorMessage(s.error)} onRetry={() => { void s.refetch() }} />
      ) : d ? (
        <>
          <View style={styles.photoBlock}>
            <View style={styles.avatarWrap}>
              <Avatar size={96} uri={avatarUrl} name={d.display_name} premium={d.premium} />
              {uploading ? (
                <View
                  style={styles.avatarOverlay}
                  accessible
                  accessibilityLabel={t.avatarEdit.uploading}
                >
                  <ActivityIndicator color={colors.gold} />
                </View>
              ) : null}
            </View>

            <View style={styles.photoActions}>
              {canPick ? (
                <Button
                  small
                  variant="ghost"
                  icon="pencil"
                  testID="avatar-pick"
                  label={t.avatarEdit.pick}
                  disabled={avatarBusy}
                  onPress={() => { void pick() }}
                />
              ) : (
                <P dim small style={styles.centerText}>{t.avatarEdit.unavailable}</P>
              )}
              {avatarUrl ? (
                <Button
                  small
                  variant="quiet"
                  testID="avatar-remove"
                  label={t.avatarEdit.remove}
                  disabled={avatarBusy}
                  loading={removing}
                  onPress={() => { void remove() }}
                />
              ) : null}
            </View>

            {avatarErr ? (
              <View style={styles.fullWidth}>
                <ErrorBox message={avatarErr} />
              </View>
            ) : null}

            {avatarDone ? (
              <Text accessibilityLiveRegion="polite" style={[styles.okMsg, styles.centerText]}>
                {t.avatarEdit.done}
              </Text>
            ) : null}
          </View>

          <Field
            testID="name-input"
            label={t.onboarding.nameLabel}
            value={name}
            onChangeText={onName}
            maxLength={80}
            autoComplete="name"
            error={nameErr ?? nameLive}
          />

          <Field
            testID="username-input"
            label={t.username.label}
            placeholder={t.username.ph}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={20}
            editable={!cooldown}
            value={username}
            onChangeText={onUser}
            error={userErr}
            hint={hint}
            style={cooldown ? styles.inputLocked : undefined}
          />

          <P dim small>{t.username.idNote(d.no)}</P>

          <ErrorBox message={formErr} />

          <Button
            testID="profile-save"
            label={t.common.save}
            style={styles.saveBtn}
            disabled={!changed || !valid}
            loading={saving}
            onPress={() => { void save() }}
          />

          {saved ? (
            <Text accessibilityLiveRegion="polite" style={styles.okMsg}>
              {t.settings.saved}
            </Text>
          ) : null}
        </>
      ) : null}
    </Screen>
  )
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  photoBlock: {
    alignItems: 'center',
    gap: space.md,
  },
  avatarWrap: {
    width: 96,
    height: 96,
    position: 'relative',
  },
  avatarOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoActions: {
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  centerText: {
    textAlign: 'center',
  },
  inputLocked: {
    color: colors.ivoryDim,
  },
  saveBtn: {
    minHeight: 54,
  },
  okMsg: {
    color: colors.ok,
    fontSize: font.small,
    lineHeight: 20,
  },
})
