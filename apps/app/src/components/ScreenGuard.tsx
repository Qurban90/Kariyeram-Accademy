/**
 * Qorunan ekran (SEC-008): Android-də ekran şəkli/yazısı sistem səviyyəsində bloklanır (FLAG_SECURE),
 * iOS-da bloklamaq mümkün deyil — ekran şəkli aşkarlanır və audit-ə bildirilir. Vebdə ekran şəkli/yazısı
 * qoruması yoxdur; su nişanı yalnız nəticə icmalı və konspekt ekranlarını qoruyur, test ekranında isə heç biri
 * yoxdur (D-02, docs/SECURITY.md R-09). Bu, sızmanı tam dayandırmır (başqa telefonla çəkmək mümkündür) — məqsəd çətinləşdirmək və izləməkdir.
 *
 * Ekran YAZISI (screen recording): Android-də FLAG_SECURE yazını da bloklayır. iOS-da expo-screen-capture
 * yazını aşkar etmir (yalnız screenshot listener var) — 'screen_recording' hadisəsi ona görə hələ göndərilmir;
 * UIScreen.isCaptured izləyicisi mağaza buraxılışından əvvəl kiçik native modulla əlavə olunacaq (docs/SECURITY).
 */
import * as ScreenCapture from 'expo-screen-capture'
import { useEffect } from 'react'
import { Platform } from 'react-native'
import { api } from '../lib/api'

export function useScreenGuard(context: string) {
  useEffect(() => {
    if (Platform.OS === 'web') return
    const key = `guard-${context}`
    let sub: { remove(): void } | null = null
    ScreenCapture.preventScreenCaptureAsync(key).catch(() => {})
    try {
      sub = ScreenCapture.addScreenshotListener(() => { api.clientEvent('screenshot', context).catch(() => {}) })
    } catch { /* bəzi platformalarda dəstəklənmir */ }
    return () => {
      sub?.remove()
      ScreenCapture.allowScreenCaptureAsync(key).catch(() => {})
    }
  }, [context])
}
