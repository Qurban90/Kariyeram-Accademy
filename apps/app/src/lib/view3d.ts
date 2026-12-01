/**
 * Görünüş rejimi: sadə görünüş (defolt, dörd tab) və ya 3D məktəb turu. Rejim bütün ekranlar üçün ortaqdır.
 * Telefonda (native) həmişə sadə görünüş (3D telefonda çökür, bax `view3dSupported`).
 *
 * Qoruma (yalnız native): 3D səhnə açılmazdan əvvəl "açılır" nişanı yazılır və səhnə sabit işləyəndə silinir.
 * Tətbiq 3D açılarkən donub bağlanarsa nişan qalır; növbəti açılışda tətbiq sadə görünüşə qayıdır, yoxsa hər açılışda yenə donardı.
 */
import { useCallback, useEffect, useState } from 'react'
import { Platform } from 'react-native'
import { secureStorage } from './storage'

const PENDING = 'karyeram.view3d.pending'
const native = Platform.OS !== 'web'
/**
 * 3D görünüş yalnız vebdə işləyir. Telefonda (Android) 3D kitabxanası (react-three-fiber native + expo-gl) yüklənən kimi
 * tətbiq "undefined is not a function" xətası ilə çökür (2026-11-16, iki ayrı işə salmada cihaz izi ilə təsdiqlənib).
 * Səbəb tapılıb düzələnə və real telefonda yoxlanana qədər native-də 3D söndürülüb: bu sabit `true` edilməzdən əvvəl
 * `docs/AI_HANDOFF.md`-dəki "Android-də 3D" bəndinə bax.
 */
export const view3dSupported = !native
let current = false
const subs = new Set<(v: boolean) => void>()

function emit(v: boolean) {
  current = v
  subs.forEach((f) => f(v))
}

/**
 * 3D rejimi seans daxilindədir və saxlanmır: tətbiq həmişə sadə görünüşlə (dörd tab) açılır,
 * 3D yalnız "3D məktəb turu" ekranından yandırılır və oradan çıxanda sönür (ADR 0009).
 */
export function setView3d(v: boolean) {
  if (v && !view3dSupported) return
  if (v !== current) emit(v)
}

export function useView3d(): [boolean, (v: boolean) => void] {
  const [v, set] = useState(current)
  useEffect(() => {
    subs.add(set)
    set(current)
    return () => { subs.delete(set) }
  }, [])
  return [v, setView3d]
}

/**
 * 3D səhnənin qoruması. `armed` true olandan sonra səhnəni qur (nişan artıq yazılıb); səhnə sabit işləyəndə `settle()` çağır.
 * Vebdə nişan yazılmır (səhifəni yükləmə zamanı bağlamaq donma sayılmamalıdır).
 */
export function use3dGuard(): { armed: boolean; settle: () => void } {
  const [armed, setArmed] = useState(!native)
  useEffect(() => {
    if (!native) return
    let alive = true
    secureStorage.setItem(PENDING, '1').catch(() => {}).then(() => { if (alive) setArmed(true) })
    return () => { alive = false }
  }, [])
  const settle = useCallback(() => { if (native) secureStorage.removeItem(PENDING).catch(() => {}) }, [])
  return { armed, settle }
}
