/**
 * Profil şəkli düyməsi və aktiv paket nişanı. Tab ekranlarının yuxarı sol küncündə və sosial siyahılarda
 * göstərilir. `ui.tsx`-dən asılı deyil (`ui.tsx` bu faylı idxal edir).
 */
import { router } from 'expo-router'
import { useEffect, useState, type ComponentRef } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import { t } from '../i18n/az'
import { useAuth } from '../lib/auth'
import { isPremium } from '../lib/premium'
import { useEnrollments } from '../lib/queries'
import { avatarUrl } from '../lib/settings'
import { useTourTarget } from '../lib/tour'
import { type, type Palette } from '../theme'
import { Icon } from './Icon'
import { Text } from './Text'
import { usePalette, useSheet } from './Theme'

/** Aktiv ödənişli abunə olduqda profil dairəsinin aşağı sağ küncündə görünən dekorativ qızılı nişan. */
export function PremiumMark() {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  return (
    <View
      testID="premium-badge"
      style={s.mark}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
    >
      <Icon name="check" size={10} strokeWidth={3} color={colors.onGold} />
    </View>
  )
}

/** İstifadəçinin şəklini və ya baş hərfini (boşdursa istifadəçi ikonunu) göstərən dairəvi profil nişanı. */
export function Avatar({ name, premium, onPress, testID, label, targetRef, uri = null, size = 44 }: {
  name: string
  premium: boolean
  onPress?: () => void
  testID?: string
  label?: string
  targetRef?: (n: ComponentRef<typeof View> | null) => void | (() => void)
  uri?: string | null
  size?: 32 | 40 | 44 | 72 | 96
}) {
  const s = useSheet(makeStyles)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [uri])

  const trimmed = name.trim()
  const initial = trimmed ? trimmed.charAt(0).toLocaleUpperCase('az') : ''
  const r = size / 2
  const circle = { width: size, height: size, borderRadius: r }
  const content = (
    <>
      {uri && !failed ? (
        <View style={[s.clip, { borderRadius: r }]}>
          <Image
            source={{ uri }}
            style={{ width: size, height: size, borderRadius: r }}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
            onError={() => setFailed(true)}
          />
        </View>
      ) : initial ? (
        <Text style={[s.letter, { fontSize: Math.round(size * 0.43) }]}>{initial}</Text>
      ) : (
        <Icon name="user" size={Math.round(size * 0.45)} />
      )}
      {premium && size >= 44 ? <PremiumMark /> : null}
    </>
  )

  if (!onPress) {
    return (
      <View
        ref={targetRef}
        testID={testID}
        accessible={false}
        style={[s.avatar, circle, premium && s.avatarPremium]}
      >
        {content}
      </View>
    )
  }

  return (
    <Pressable
      ref={targetRef}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={Math.max(4, (44 - size) / 2)}
      onPress={onPress}
      style={({ pressed }) => [s.avatar, circle, premium && s.avatarPremium, pressed && s.avatarPressed]}
    >
      {content}
    </Pressable>
  )
}

/** Mövcud hesabın profilini və aktiv abunəsini oxuyaraq `/profile` ekranına aparan profil düyməsi. */
export function ProfileAvatar() {
  const { profile } = useAuth()
  const enr = useEnrollments()
  const premium = isPremium(enr.data, new Date())
  const name = (profile?.display_name ?? '').trim()
  const targetRef = useTourTarget('avatar')
  const label = premium ? t.avatar.labelPremium(name) : name ? t.avatar.label(name) : t.avatar.noName
  return (
    <Avatar
      name={name}
      premium={premium}
      uri={avatarUrl(profile?.avatar_path ?? null)}
      onPress={() => router.push('/profile')}
      testID="avatar-button"
      targetRef={targetRef}
      label={label}
    />
  )
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  avatarPremium: {
    borderWidth: 1.5,
    borderColor: colors.gold,
  },
  avatarPressed: {
    backgroundColor: colors.surfaceTop,
  },
  clip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: {
    fontFamily: type.display,
    fontSize: 19,
    color: colors.ivory,
  },
  mark: {
    width: 16,
    height: 16,
    borderRadius: 8,
    position: 'absolute',
    right: -2,
    bottom: -2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
    borderWidth: 2,
    borderColor: colors.night,
  },
})
