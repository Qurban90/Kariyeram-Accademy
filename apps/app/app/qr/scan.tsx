/**
 * Tətbiqdaxili QR skaneri (`/qr/scan`).
 * Köhnə APK-da `expo-camera` native kodu olmaya bilər: `loadCamera()` null qaytardıqda
 * tətbiq çökmür, ehtiyat boş ekran göstərilir. Əl ilə axtarış bütün hallarda aşağıda qalır.
 */
import { useQuery } from '@tanstack/react-query'
import type { BarcodeScanningResult, BarcodeSettings } from 'expo-camera'
import { router, useFocusEffect, useIsFocused } from 'expo-router'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AppState, Keyboard, Platform, StyleSheet, View } from 'react-native'
import { ScannerFrame } from '../../src/components/ScannerFrame'
import { UserRow } from '../../src/components/social'
import {
  Badge,
  Button,
  Empty,
  ErrorBox,
  Field,
  Group,
  H,
  Icon,
  Loading,
  P,
  Screen,
  Section,
  Text,
  usePalette,
  useSheet,
} from '../../src/components/ui'
import { errorText, t } from '../../src/i18n/az'
import { useAuth } from '../../src/lib/auth'
import { errorMessage } from '../../src/lib/errorMsg'
import { tapResult } from '../../src/lib/haptics'
import { loadCamera, openAppSettings, type CameraLib } from '../../src/lib/native'
import { QR_SAME_CODE_WINDOW_MS, QR_SCAN_MAX_INPUT, createScanGate, qrScanTarget } from '../../src/lib/qr'
import { searchBadgeLabel } from '../../src/lib/relationUi'
import { social } from '../../src/lib/social'
import { classifySearch } from '../../src/lib/username'
import { font, radius, space, type Palette } from '../../src/theme'

const QR_BARCODE_SETTINGS: BarcodeSettings = { barcodeTypes: ['qr'] }

/**
 * Kamera hissəsi (yalnız `loadCamera()` modul qaytardıqda quraşdırılır).
 * Vəziyyət maşını (sabit sıra):
 * 1) `perm === null` → icazə oxunur (`Loading`);
 * 2) `mountFailed` → kamera açılmadı / brauzerdə kamera yoxdur (`scan-error`);
 * 3) `perm.granted` → fokusda və tətbiq aktiv olanda skan görünüşü (fokusdan çıxanda və tətbiq arxa planda olanda `CameraView` ayrılır);
 * 4) icazə yoxdur və yenidən soruşula bilər → izah və qızılı düymə (`scan-allow`);
 * 5) icazə rədd edilib → ayarlar yönləndirməsi (`scan-denied`).
 */
function CameraPart({ cam }: { cam: CameraLib }) {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  const [perm, requestPermission, getPermission] = cam.useCameraPermissions()
  const focused = useIsFocused()
  const myNo = useAuth().profile?.student_no ?? null

  const [appActive, setAppActive] = useState(
    () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  )
  const [mountFailed, setMountFailed] = useState(false)
  const [badQr, setBadQr] = useState(false)
  const [busy, setBusy] = useState(false)

  const gateRef = useRef(createScanGate())
  const badQrTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const aliveRef = useRef(true)
  const busyRef = useRef(false)
  const askingRef = useRef(false)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      if (badQrTimerRef.current !== null) {
        clearTimeout(badQrTimerRef.current)
        badQrTimerRef.current = null
      }
    }
  }, [])

  // Ekran yenidən fokuslandıqda icazəni təkrar oxu (məs. başqa ekrandan qayıdanda).
  useFocusEffect(
    useCallback(() => {
      void getPermission().catch(() => {})
    }, [getPermission]),
  )

  // Tətbiq arxa plana keçəndə kameranı ayır; ön plana qayıdanda aktivləşdir və icazəni yenilə.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setAppActive(true)
        void getPermission().catch(() => {})
      } else if (state === 'background' || state === 'inactive') {
        setAppActive(false)
      }
    })
    return () => {
      sub?.remove()
    }
  }, [getPermission])

  const onMountError = useCallback(() => {
    setMountFailed(true)
  }, [])

  const onAllow = useCallback(async () => {
    if (askingRef.current) return
    askingRef.current = true
    try {
      // Vebdə kamera yalnız `getUserMedia` (HTTPS) və video qurğusu olduqda işləyir; yoxdursa xəta halına keç.
      if (Platform.OS === 'web') {
        const nav = typeof navigator !== 'undefined' ? navigator : undefined
        if (typeof nav?.mediaDevices?.getUserMedia !== 'function') {
          if (aliveRef.current) setMountFailed(true)
          return
        }
        if (typeof cam.CameraView.isAvailableAsync === 'function') {
          const available = await cam.CameraView.isAvailableAsync()
          if (!aliveRef.current) return
          if (!available) {
            setMountFailed(true)
            return
          }
        }
      }
      await requestPermission()
    } catch {
      if (Platform.OS === 'web' && aliveRef.current) setMountFailed(true)
    } finally {
      askingRef.current = false
    }
  }, [cam, requestPermission])

  // Hər oxunuş qapıdan keçir: uzun/təkrar kodlar səssiz atılır, dostluq sorğusu heç vaxt avtomatik göndərilmir.
  const onScan = useCallback(
    ({ data }: BarcodeScanningResult) => {
      if (busyRef.current) return
      if (typeof data !== 'string' || data.length > QR_SCAN_MAX_INPUT) return
      if (!gateRef.current(data)) return

      const target = qrScanTarget(data, myNo)
      switch (target.kind) {
        case 'ignore':
          return
        case 'bad_qr':
          setBadQr(true)
          tapResult(false)
          if (badQrTimerRef.current !== null) {
            clearTimeout(badQrTimerRef.current)
          }
          badQrTimerRef.current = setTimeout(() => {
            badQrTimerRef.current = null
            if (aliveRef.current) setBadQr(false)
          }, QR_SAME_CODE_WINDOW_MS)
          return
        case 'self':
          if (badQrTimerRef.current !== null) {
            clearTimeout(badQrTimerRef.current)
            badQrTimerRef.current = null
          }
          busyRef.current = true
          setBusy(true)
          tapResult(true)
          router.replace('/profile')
          return
        case 'profile':
          if (badQrTimerRef.current !== null) {
            clearTimeout(badQrTimerRef.current)
            badQrTimerRef.current = null
          }
          busyRef.current = true
          setBusy(true)
          tapResult(true)
          router.replace({ pathname: '/profile/[no]', params: { no: String(target.no) } })
          return
      }
    },
    [myNo],
  )

  if (perm === null) {
    return <Loading />
  }

  if (mountFailed) {
    return (
      <Empty
        icon="camera"
        title={t.qr.noCamera}
        sub={t.qr.cameraFailedSub}
        testID="scan-error"
      />
    )
  }

  if (perm.granted) {
    const CameraView = cam.CameraView
    return (
      <View style={s.cameraWrap}>
        <View style={s.cameraBox}>
          {focused && appActive ? (
            <>
              <CameraView
                facing="back"
                barcodeScannerSettings={QR_BARCODE_SETTINGS}
                onBarcodeScanned={busy ? undefined : onScan}
                onMountError={onMountError}
                style={StyleSheet.absoluteFill}
              />
              <ScannerFrame />
            </>
          ) : null}
        </View>
        <View accessibilityLiveRegion="polite" style={s.statusRow}>
          {badQr ? (
            <>
              <Icon name="alert" size={18} color={colors.bad} />
              <Text testID="scan-status" style={s.statusBad}>
                {errorText('bad_qr')}
              </Text>
            </>
          ) : (
            <Text testID="scan-status" style={s.statusAim}>
              {t.qr.aim}
            </Text>
          )}
        </View>
      </View>
    )
  }

  // Vebdə `expo-camera` rədd halında da `canAskAgain: true` qaytarır; brauzer rədd etdikdən sonra təkrar soruşmur.
  const permStatus: string = perm.status
  const canAskAgain = perm.canAskAgain && !(Platform.OS === 'web' && permStatus === 'denied')

  if (canAskAgain) {
    return (
      <View style={s.prime}>
        <Icon name="scan" size={32} color={colors.gold} />
        <H level={2} style={s.center}>
          {t.qr.primeTitle}
        </H>
        <P dim style={s.center}>
          {t.qr.primeBody}
        </P>
        <Button
          testID="scan-allow"
          label={t.qr.allow}
          onPress={() => {
            void onAllow()
          }}
          style={s.allowBtn}
        />
      </View>
    )
  }

  return (
    <Empty
      icon="lock"
      title={t.qr.deniedTitle}
      sub={Platform.OS === 'web' ? t.qr.deniedWeb : t.qr.deniedSub}
      action={Platform.OS === 'web' ? undefined : t.common.openSettings}
      onAction={Platform.OS === 'web' ? undefined : openAppSettings}
      testID="scan-denied"
    />
  )
}

/**
 * Əl ilə axtarış bölməsi: kamera işləməsə də hər vəziyyətdə əlçatan qalır.
 * `friends/find` ekranı altda quraşdırılı qala bildiyi üçün `testID`-lər ayrıca adlandırılıb.
 */
function ManualSearch() {
  const [q, setQ] = useState('')
  const [qErr, setQErr] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState<string | null>(null)

  // Eyni normallaşdırılmış sorğu 30 san ərzində keşdən gəlir (server limiti: 10/dəq).
  const res = useQuery({
    queryKey: ['search', submitted],
    queryFn: () => social.search(submitted ?? ''),
    enabled: submitted !== null,
    staleTime: 30_000,
  })

  // Yazarkən sorğu göndərilmir: yalnız mətn yenilənir və sahə xətası təmizlənir.
  const onChange = (value: string) => {
    setQ(value)
    if (qErr !== null) setQErr(null)
  }

  const search = () => {
    const s = classifySearch(q)
    if (s.kind === 'bad') {
      setQErr(errorText('bad_q'))
      return
    }
    if (res.isFetching) return
    setQErr(null)
    Keyboard.dismiss()
    const norm = s.kind === 'no' ? String(s.no) : s.username
    if (submitted === norm) {
      if (res.isStale) void res.refetch()
    } else {
      setSubmitted(norm)
    }
  }

  let resultNode: ReactNode = null
  if (submitted !== null) {
    if (res.isFetching && !res.data) {
      resultNode = null
    } else if (res.error) {
      resultNode = <ErrorBox message={errorMessage(res.error)} />
    } else if (res.data?.result) {
      const c = res.data.result
      const label = searchBadgeLabel(c.relation)
      resultNode = (
        <Group>
          <UserRow
            testID="scan-manual-result"
            card={c}
            right={label ? <Badge label={label} /> : undefined}
            onPress={() =>
              c.relation === 'self'
                ? router.push('/profile')
                : router.push({ pathname: '/profile/[no]', params: { no: String(c.no) } })
            }
          />
        </Group>
      )
    } else if (res.data && res.data.result === null) {
      resultNode = (
        <Empty
          icon="search"
          title={t.friends.notFound}
          sub={t.friends.notFoundSub}
          testID="scan-manual-empty"
        />
      )
    }
  }

  return (
    <Section title={t.qr.manual}>
      <Field
        testID="scan-manual-q"
        label={t.friends.qLabel}
        placeholder={t.friends.qPh}
        value={q}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={32}
        returnKeyType="search"
        onSubmitEditing={search}
        error={qErr}
      />

      <Button
        variant="ghost"
        icon="search"
        testID="scan-manual-go"
        label={t.friends.search}
        disabled={q.trim() === ''}
        loading={res.isFetching}
        onPress={search}
      />

      <View accessibilityLiveRegion="polite">{resultNode}</View>
    </Section>
  )
}

export default function ScanScreen() {
  // Köhnə APK ehtiyat yolu: modul yoxdursa `CameraPart` quraşdırılmır və hook-lar şərtli çağırılmır.
  const [cam] = useState(() => loadCamera())

  return (
    <Screen back keyboard title={t.qr.scan}>
      {cam === null ? (
        <Empty
          icon="camera"
          title={t.qr.noCamera}
          sub={t.qr.noModuleSub}
          testID="scan-nomodule"
        />
      ) : (
        <CameraPart cam={cam} />
      )}
      <ManualSearch />
    </Screen>
  )
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    cameraWrap: {
      gap: space.md,
    },
    cameraBox: {
      aspectRatio: 1,
      width: '100%',
      maxWidth: 360,
      alignSelf: 'center',
      borderRadius: radius.lg,
      overflow: 'hidden',
      backgroundColor: colors.surfaceHi,
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm,
    },
    statusAim: {
      color: colors.ivoryDim,
      fontSize: font.small,
      textAlign: 'center',
      flexShrink: 1,
    },
    statusBad: {
      color: colors.bad,
      fontSize: font.small,
      flexShrink: 1,
    },
    prime: {
      alignItems: 'center',
      gap: space.md,
      paddingVertical: space.lg,
    },
    center: {
      textAlign: 'center',
    },
    allowBtn: {
      alignSelf: 'stretch',
      minHeight: 54,
    },
  })
