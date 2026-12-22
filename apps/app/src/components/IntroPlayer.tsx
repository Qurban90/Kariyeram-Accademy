/**
 * Açılış videosunun oynadıcısı (qaydalar `lib/intro.ts`, ADR 0016). Tətbiqin üstündə tam ekran örtükdür: tətbiq arxada
 * həmin vaxt yüklənir, yəni video gözləmə müddətini uzatmır, onu doldurur. Səssizdir və başqa tətbiqin musiqisini dayandırmır.
 */
import { useEffect, useState } from 'react'
import { Image, Pressable, StyleSheet } from 'react-native'
import Animated from 'react-native-reanimated'
import { t } from '../i18n/az'
import { crumb } from '../lib/diag'
import { FADE_MS, INTRO_BG, INTRO_END_S, INTRO_KEY, introLimitMs, introNext, type IntroEvent, type IntroPhase } from '../lib/intro'
import { secureStorage } from '../lib/storage'

export type VideoLib = typeof import('expo-video')

export function IntroPlayer({ video, onDone }: { video: VideoLib; onDone: () => void }) {
  const { VideoView, useVideoPlayer } = video
  const [phase, setPhase] = useState<IntroPhase>('waiting')
  const [canSkip, setCanSkip] = useState(false)
  const [started, setStarted] = useState(false)
  const player = useVideoPlayer(require('../../assets/intro.mp4') as number, (p) => {
    p.loop = false
    p.muted = true
    p.audioMixingMode = 'mixWithOthers'
  })
  const send = (e: IntroEvent) => setPhase((p) => introNext(p, e, canSkip))

  useEffect(() => {
    let alive = true
    secureStorage.getItem(INTRO_KEY).then((v) => { if (alive && v === '1') setCanSkip(true) }, () => {})
    return () => { alive = false }
  }, [])

  useEffect(() => {
    const subs = [
      player.addListener('playingChange', ({ isPlaying }) => { if (isPlaying) { setStarted(true); setPhase((p) => introNext(p, 'started', false)) } }),
      player.addListener('playToEnd', () => setPhase((p) => introNext(p, 'ended', false))),
      player.addListener('statusChange', ({ status }) => { if (status === 'error') { crumb('intro_fail'); setPhase((p) => introNext(p, 'failed', false)) } }),
    ]
    // Dinləyicilərdən sonra: "başladı" hadisəsi itmir (vebdə isə pleyer yalnız görünüş qoşulandan sonra başlayır).
    player.play()
    return () => { for (const s of subs) s.remove() }
  }, [player])

  useEffect(() => {
    if (phase === 'skipped') { try { player.pause(); player.currentTime = INTRO_END_S } catch { /* pleyer artıq bağlanıb */ } }
    if (phase === 'leaving') {
      void secureStorage.setItem(INTRO_KEY, '1').catch(() => {})
      const id = setTimeout(onDone, FADE_MS)
      return () => clearTimeout(id)
    }
    const ms = introLimitMs(phase)
    if (ms === null) return
    const id = setTimeout(() => setPhase((p) => introNext(p, phase === 'skipped' ? 'held' : 'timeout', false)), ms)
    return () => clearTimeout(id)
  }, [phase, player, onDone])

  const leaving = phase === 'leaving'
  const still = leaving && started
  return (
    <Animated.View testID="intro" accessibilityViewIsModal pointerEvents={leaving ? 'none' : 'auto'}
      style={[st.root, still && st.clear, { opacity: leaving ? 0 : 1, transitionProperty: 'opacity', transitionDuration: FADE_MS }]}>
      {still ? null : (
        <VideoView player={player} style={st.fill} contentFit="cover" nativeControls={false} surfaceType="textureView"
          useExoShutter={false} allowsPictureInPicture={false} />
      )}
      {/* Android video səthini şəffaflaşdırmır, qaraldır (ağ loqo → qara ekran → tətbiq). Ona görə sonda videonun yerinə
          onun son kadrının şəkli durur və şəffaflaşan odur. Şəkil əvvəldən, görünmədən yüklənir ki, keçiddə gecikməsin. */}
      <Image source={require('../../assets/intro-last.png') as number} resizeMode="cover" fadeDuration={0}
        style={[st.fill, { opacity: still ? 1 : 0 }]} accessibilityElementsHidden importantForAccessibility="no" />
      <Pressable testID="intro-skip" style={st.fill} onPress={() => send('tap')}
        accessibilityRole="button" accessibilityLabel={canSkip ? t.common.skip : t.brand} />
    </Animated.View>
  )
}

const st = StyleSheet.create({
  // En və hündürlük açıq verilir: vebdə `<video>` yalnız `inset` ilə dartılmır.
  fill: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  // Video hazır olana qədər sistem splash-ı ilə eyni rəng görünür.
  root: { ...StyleSheet.absoluteFill, backgroundColor: INTRO_BG },
  clear: { backgroundColor: 'transparent' },
})
