/**
 * Ekranın altındakı reklam banneri (AdMob, uyğunlaşan ölçü). Vebdə, reklam söndürüləndə, paketi olan
 * tələbədə və reklam yüklənməyəndə heç nə göstərmir (boş yer qalmır).
 */
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { t } from '../i18n/az'
import { isPremium } from '../lib/premium'
import { useEnrollments } from '../lib/queries'
import { adUnits, adsLib, initAds } from '../lib/adsRuntime'
import { space, type Palette } from '../theme'
import { useSheet } from './Theme'
import { Text } from './Text'

export function AdBanner({ testID = 'ad-banner' }: { testID?: string }) {
  const enr = useEnrollments()
  const premium = isPremium(enr.data, new Date())
  const m = adsLib()
  const [ok, setOk] = useState(false)
  const [failed, setFailed] = useState(false)
  const st = useSheet(makeStyles)
  useEffect(() => {
    if (!m || premium) return
    let live = true
    void initAds().then((r) => { if (live) setOk(r) })
    return () => { live = false }
  }, [m, premium])
  if (!m || premium || !ok || failed) return null
  const { BannerAd, BannerAdSize } = m
  return (
    <View testID={testID} style={st.wrap} accessibilityLabel={t.ads.label}>
      <Text style={st.label}>{t.ads.label}</Text>
      <BannerAd unitId={adUnits().banner} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} onAdFailedToLoad={() => setFailed(true)} />
    </View>
  )
}

const makeStyles = (c: Palette) => StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.xs, paddingTop: space.sm },
  label: { fontSize: 12, color: c.ivoryFaint, letterSpacing: 0.4 },
})
