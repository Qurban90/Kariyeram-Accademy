/**
 * Açılış videosu (telefon). Modul çağırış anında və qorunaraq yüklənir: köhnə yığımda native hissə yoxdursa tətbiq
 * videosuz açılır. `played` modul səviyyəsindədir: video hər soyuq açılışda bir dəfə, arxa plandan qayıdanda isə oynamır.
 */
import { requireOptionalNativeModule } from 'expo'
import { useCallback, useState } from 'react'
import { useWindowDimensions } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import { shouldPlayIntro } from '../lib/intro'
import { IntroPlayer, type VideoLib } from './IntroPlayer'

let played = false
let lib: VideoLib | null | undefined

function loadVideo(): VideoLib | null {
  if (lib === undefined) {
    // Əvvəl native hissə yoxlanır: Metro uğursuz `require`-ı `try`-a çatmadan ölümcül xəta kimi bildirir.
    try { lib = requireOptionalNativeModule('ExpoVideo') ? (require('expo-video') as VideoLib) : null } catch { lib = null }
  }
  return lib
}

export function IntroVideo() {
  const { width, height } = useWindowDimensions()
  const reduceMotion = useReducedMotion()
  const [show, setShow] = useState(() => shouldPlayIntro({ played, available: loadVideo() !== null, reduceMotion, width, height }))
  const done = useCallback(() => { played = true; setShow(false) }, [])
  return show && lib ? <IntroPlayer video={lib} onDone={done} /> : null
}
