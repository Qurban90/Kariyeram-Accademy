/**
 * Sosial ekranlar üçün ortaq UI elementləri: istifadəçi sətri, ad sətri, abunə nişanı,
 * statistika şəbəkəsi, nailiyyət ikonu və tələbə nömrəsini kopyalama düyməsi.
 * `ui.tsx`-dən asılıdır (`ui.tsx` bu faylı idxal etmir).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from 'react-native'
import { t } from '../i18n/az'
import { tapSelect } from '../lib/haptics'
import { copyText } from '../lib/native'
import type { MilestoneKind, UserCard } from '../lib/social'
import { font, radius, space, touch, type, type Palette } from '../theme'
import { Avatar } from './Avatar'
import { Icon, type IconName } from './Icon'
import { Badge, Stat, Text, usePalette, useSheet } from './ui'

const MILESTONE_ICONS: Record<MilestoneKind, IconName> = {
  solved: 'target',
  streak: 'flame',
  exam: 'trophy',
  topic_done: 'medal',
}

/** Nailiyyət növünə uyğun ikon adı. */
export function milestoneIconName(kind: MilestoneKind): IconName {
  return MILESTONE_ICONS[kind]
}

/** İstifadəçinin görünən ləqəbi: istifadəçi adı varsa `@ad`, yoxdursa `#nömrə`. */
export function handleOf(card: UserCard): string {
  return card.username ? `@${card.username}` : `#${card.no}`
}

/** İstifadəçi kartının ekran oxuyucusu üçün tam təsviri. */
export function cardLabel(card: UserCard): string {
  return `${card.name}${card.premium ? `, ${t.social.a11yPremium}` : ''}${card.role ? `, ${t.social.role[card.role]}` : ''}, ${handleOf(card)}`
}

/** Adın yanında görünən sətirdaxili qızılı abunə nişanı (dekorativdir). */
export function PremiumTick({ size = 16 }: { size?: 14 | 16 }) {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  return (
    <View
      style={[s.tick, { width: size, height: size, borderRadius: size / 2 }]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
    >
      <Icon name="check" size={10} color={colors.onGold} strokeWidth={3} />
    </View>
  )
}

/**
 * İstifadəçinin adı, paket nişanı, rol və "Sən" etiketi bir sətirdə. `h1`: sətir ekranın 1-ci səviyyəli başlığıdır
 * (başqasının profili: ekranın başlıq sətri boşdur, adın özü başlıqdır). `level` yalnız ölçüdür.
 */
export function NameLine({ card, level = 3, me, h1 }: { card: UserCard; level?: 2 | 3; me?: boolean; h1?: boolean }) {
  const s = useSheet(makeStyles)
  const heading = h1 ? { accessibilityRole: 'header' as const, ...(Platform.OS === 'web' ? { 'aria-level': 1 } : {}) } : {}
  return (
    <View style={s.nameLine} accessible accessibilityLabel={cardLabel(card)} {...heading}>
      <Text numberOfLines={1} style={[s.nameBase, level === 2 ? s.nameL2 : s.nameL3]}>
        {card.name}
      </Text>
      {card.premium ? <PremiumTick /> : null}
      {card.role ? (
        <View style={s.noShrink}>
          <Badge tone="neutral" label={t.social.role[card.role]} />
        </View>
      ) : null}
      {me ? (
        <View style={s.noShrink}>
          <Badge label={t.social.you} />
        </View>
      ) : null}
    </View>
  )
}

/** `Group` daxilində göstərilən istifadəçi sətri: avatar, ad, alt mətn və isteğe bağlı əməllər. */
export function UserRow({ card, sub, right, actions, onPress, testID }: {
  card: UserCard
  sub?: string
  right?: ReactNode
  actions?: ReactNode
  onPress?: () => void
  testID?: string
}) {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  const topContent = (
    <>
      <Avatar size={40} uri={card.avatar_url} name={card.name} premium={false} />
      <View style={s.userCol}>
        <NameLine card={card} level={3} />
        <Text style={s.userSub} numberOfLines={1}>{sub ?? handleOf(card)}</Text>
      </View>
      {right !== undefined ? right : onPress ? <Icon name="chevron" size={18} color={colors.ivoryFaint} /> : null}
    </>
  )
  return (
    <View style={s.userRow} testID={onPress ? undefined : testID}>
      {onPress ? (
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={cardLabel(card)}
          onPress={onPress}
          style={({ pressed }) => [s.userTop, pressed && s.pressed]}
        >
          {topContent}
        </Pressable>
      ) : (
        <View style={s.userTop}>{topContent}</View>
      )}
      {actions ? <View style={s.userActions}>{actions}</View> : null}
    </View>
  )
}

/** İki sütunlu statistika şəbəkəsi (çağıran tərəf `Card` içinə qoyur). */
export function StatGrid({ items }: { items: { value: string; label: string; testID?: string }[] }) {
  const s = useSheet(makeStyles)
  return (
    <View style={s.statGrid}>
      {items.map((item, i) => (
        <View
          key={item.testID ?? `${item.label}-${i}`}
          style={s.statCell}
          accessible
          accessibilityLabel={`${item.value} ${item.label}`}
          testID={item.testID}
        >
          <Stat value={item.value} label={item.label} align="left" />
        </View>
      ))}
    </View>
  )
}

/** Nailiyyət növü üçün dairəvi dekorativ ikon. */
export function MilestoneIcon({ kind }: { kind: MilestoneKind }) {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  return (
    <View
      style={s.milestoneIcon}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
    >
      <Icon name={milestoneIconName(kind)} size={20} color={colors.gold} />
    </View>
  )
}

type CopyState = 'idle' | 'done' | 'failed'

/** Tələbə nömrəsini (`#104829`) bir toxunuşla mübadilə buferinə kopyalayan düymə. */
export function CopyId({ no, testID }: { no: number; testID?: string }) {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  const [state, setState] = useState<CopyState>('idle')
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [])

  const handleCopy = async () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const ok = await copyText(`#${no}`)
    if (!aliveRef.current) return
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (ok) {
      setState('done')
      AccessibilityInfo.announceForAccessibility(t.profile.idCopied)
      tapSelect()
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        setState('idle')
      }, 2000)
    } else {
      setState('failed')
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        setState('idle')
      }, 3000)
    }
  }

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={t.profile.copyIdA11y(no)}
      onPress={() => { void handleCopy() }}
      style={({ pressed }) => [s.copyBtn, pressed && s.pressed]}
    >
      <Text style={[s.copyText, state === 'failed' && s.copyFailed]}>
        {state === 'done' ? t.common.copied : state === 'failed' ? t.profile.copyFailed : `#${no}`}
      </Text>
      {state === 'done' ? (
        <Icon name="check" size={16} color={colors.ok} />
      ) : (
        <Icon name="copy" size={16} color={state === 'failed' ? colors.warn : colors.ivory} />
      )}
    </Pressable>
  )
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  tick: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
    flexShrink: 0,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    flexWrap: 'nowrap',
    minWidth: 0,
  },
  nameBase: {
    flexShrink: 1,
    color: colors.ivory,
  },
  nameL2: {
    fontFamily: type.display,
    fontSize: 22,
  },
  nameL3: {
    fontSize: 16,
    fontWeight: '600',
  },
  noShrink: {
    flexShrink: 0,
  },
  userRow: {
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    minHeight: 64,
    justifyContent: 'center',
  },
  userTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: touch,
  },
  userCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  userSub: {
    color: colors.ivoryDim,
    fontSize: font.small,
    lineHeight: 19,
  },
  userActions: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.sm,
    flexWrap: 'wrap',
    paddingLeft: 40 + space.md,
  },
  pressed: {
    backgroundColor: colors.surfaceHi,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  statCell: {
    width: '50%',
    paddingVertical: space.md,
    paddingRight: space.sm,
  },
  milestoneIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.goldWash,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  copyBtn: {
    minHeight: touch,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    alignSelf: 'flex-start',
  },
  copyText: {
    color: colors.ivory,
    fontSize: font.small,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  copyFailed: {
    color: colors.warn,
  },
})
