/** Öz QR kodum ekranı (`/qr`): QR kodun göstərilməsi, paylaşılması, nömrənin kopyalanması və skanerə keçid. */
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Platform, StyleSheet, View, useWindowDimensions } from 'react-native'
import type Svg from 'react-native-svg'
import { QrCode } from '../../src/components/QrCode'
import { NameLine, handleOf } from '../../src/components/social'
import { Button, Card, Dock, ErrorBox, Group, ListRow, Loading, P, Screen } from '../../src/components/ui'
import { errorText, t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { tapSelect } from '../../src/lib/haptics'
import { copyText, shareText } from '../../src/lib/native'
import { isPremium } from '../../src/lib/premium'
import { buildProfileQr } from '../../src/lib/qr'
import { shareQrPng } from '../../src/lib/qrShare'
import { useEnrollments } from '../../src/lib/queries'
import { selfCardFromAuth } from '../../src/lib/selfCard'
import { avatarUrl } from '../../src/lib/settings'
import { useMyProfile, type UserCard } from '../../src/lib/social'
import { space } from '../../src/theme'

type CopyState = 'idle' | 'done' | 'failed'

export default function MyQrScreen() {
  const { width } = useWindowDimensions()
  const me = useMyProfile()
  const { profile } = useAuth()
  const enr = useEnrollments()

  const svgRef = useRef<Svg>(null)
  const aliveRef = useRef(true)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const shareTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sharingRef = useRef(false)

  const [copyState, setCopyState] = useState<CopyState>('idle')
  const [imgErr, setImgErr] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const [shareNote, setShareNote] = useState<string | null>(null)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current)
        copyTimerRef.current = null
      }
      if (shareTimerRef.current !== null) {
        clearTimeout(shareTimerRef.current)
        shareTimerRef.current = null
      }
    }
  }, [])

  const premium = isPremium(enr.data, new Date())
  const card: UserCard | null =
    me.data?.card ?? (profile ? selfCardFromAuth(profile, premium, avatarUrl(profile.avatar_path ?? null)) : null)

  if (!card) {
    return (
      <Screen back title={t.qr.mine}>
        <Loading />
      </Screen>
    )
  }

  const value = buildProfileQr(card.no)
  const qrSize = Math.max(0, Math.min(width - 96, 280))
  const copySub =
    copyState === 'done'
      ? t.common.copied
      : copyState === 'failed'
        ? t.profile.copyFailed
        : `#${card.no}`

  const onCopyId = async () => {
    if (copyTimerRef.current !== null) {
      clearTimeout(copyTimerRef.current)
      copyTimerRef.current = null
    }
    const ok = await copyText(`#${card.no}`)
    if (!aliveRef.current) return
    if (copyTimerRef.current !== null) {
      clearTimeout(copyTimerRef.current)
      copyTimerRef.current = null
    }
    if (ok) {
      setCopyState('done')
      AccessibilityInfo.announceForAccessibility(t.profile.idCopied)
      tapSelect()
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null
        if (aliveRef.current) setCopyState('idle')
      }, 2000)
    } else {
      setCopyState('failed')
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null
        if (aliveRef.current) setCopyState('idle')
      }, 3000)
    }
  }

  const onShareImage = () => {
    setImgErr(null)
    const svg = svgRef.current
    if (!svg) {
      setImgErr(t.qr.shareFailed)
      return
    }
    try {
      svg.toDataURL((b64) => {
        if (!aliveRef.current) return
        void shareQrPng(b64, card.no).then((ok) => {
          if (!aliveRef.current) return
          if (!ok) setImgErr(t.qr.shareFailed)
        })
      })
    } catch {
      if (aliveRef.current) setImgErr(t.qr.shareFailed)
    }
  }

  const onShare = async () => {
    if (sharingRef.current) return
    sharingRef.current = true
    setSharing(true)
    try {
      const r = await shareText(t.qr.shareMessage(card.no, card.username))
      if (!aliveRef.current) return
      if (r === 'copied') {
        if (shareTimerRef.current !== null) {
          clearTimeout(shareTimerRef.current)
          shareTimerRef.current = null
        }
        setShareNote(t.qr.linkCopied)
        AccessibilityInfo.announceForAccessibility(t.qr.linkCopied)
        shareTimerRef.current = setTimeout(() => {
          shareTimerRef.current = null
          if (aliveRef.current) setShareNote(null)
        }, 3000)
      }
    } finally {
      sharingRef.current = false
      if (aliveRef.current) setSharing(false)
    }
  }

  return (
    <Screen
      back
      title={t.qr.mine}
      dock={
        <Dock>
          <Button
            testID="qr-share"
            icon="share"
            label={t.qr.share}
            onPress={() => { void onShare() }}
            loading={sharing}
            style={styles.shareBtn}
          />
        </Dock>
      }
    >
      <Card style={styles.qrCard}>
        {value ? (
          <QrCode
            value={value}
            size={qrSize}
            testID="my-qr-code"
            label={t.qr.imageA11y(card.no)}
            svgRef={svgRef}
          />
        ) : (
          <ErrorBox message={errorText('not_found')} />
        )}
        <NameLine card={card} level={3} />
        <P dim>{handleOf(card)}</P>
      </Card>

      <P dim small style={styles.center}>{t.qr.mineLead}</P>

      <Group>
        <ListRow
          testID="qr-copy-id"
          icon="copy"
          title={t.qr.copyId}
          sub={copySub}
          onPress={() => { void onCopyId() }}
        />
        {Platform.OS !== 'web' ? (
          <ListRow
            testID="qr-share-image"
            icon="share"
            title={t.qr.shareImage}
            sub={imgErr ?? t.qr.saveHint}
            onPress={onShareImage}
          />
        ) : null}
        <ListRow
          testID="qr-scan"
          icon="scan"
          title={t.qr.scan}
          onPress={() => router.push('/qr/scan')}
        />
      </Group>

      <View accessibilityLiveRegion="polite">
        {shareNote ? <P small dim style={styles.center}>{shareNote}</P> : null}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  qrCard: {
    alignItems: 'center',
    gap: space.md,
  },
  center: {
    textAlign: 'center',
  },
  shareBtn: {
    minHeight: 54,
  },
})
