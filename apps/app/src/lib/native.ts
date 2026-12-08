/**
 * İsteğe bağlı native modullar (expo-clipboard, expo-camera, expo-notifications) və sistem əməlləri.
 * Modullar çağırış anında və qorunaraq yüklənir; yoxdursa (köhnə APK) funksiya false/null/'unavailable' qaytarır
 * və tətbiq dayanmır.
 */
import { Linking, Platform, Share } from 'react-native'

type ClipboardLib = { setStringAsync(text: string): Promise<boolean | void> }
type NotificationsLib = { getPermissionsAsync(): Promise<{ status?: unknown }> }

/** `expo-camera` modulunun forması (sonrakı mərhələdə dəqiqləşdirilir). */
export type CameraLib = Record<string, unknown>

let clipboardLib: ClipboardLib | null | undefined
let cameraLib: CameraLib | null | undefined
let notificationsLib: NotificationsLib | null | undefined

// Metro: `try` içində sabit sətirlə `require` isteğe bağlı asılılıqdır — paket quraşdırılmayıbsa yığım pozulmur.
function loadClipboard(): ClipboardLib | null {
  if (Platform.OS === 'web') return null
  if (clipboardLib === undefined) {
    try {
      const m = require('expo-clipboard') as Partial<ClipboardLib> | null | undefined
      clipboardLib = m && typeof m === 'object' && typeof m.setStringAsync === 'function' ? (m as ClipboardLib) : null
    } catch {
      clipboardLib = null
    }
  }
  return clipboardLib
}

function loadNotifications(): NotificationsLib | null {
  if (Platform.OS === 'web') return null
  if (notificationsLib === undefined) {
    try {
      const m = require('expo-notifications') as Partial<NotificationsLib> | null | undefined
      notificationsLib = m && typeof m === 'object' && typeof m.getPermissionsAsync === 'function' ? (m as NotificationsLib) : null
    } catch {
      notificationsLib = null
    }
  }
  return notificationsLib
}

/** Mətni mübadilə buferinə kopyalayır. Uğurda true; xəta və ya modul yoxluğunda false. */
export async function copyText(text: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    try {
      const nav = typeof navigator !== 'undefined' ? navigator : undefined
      const clip = nav?.clipboard
      if (!clip || typeof clip.writeText !== 'function') return false
      await clip.writeText(text)
      return true
    } catch {
      return false
    }
  }
  try {
    const clip = loadClipboard()
    if (!clip) return false
    return (await clip.setStringAsync(text)) !== false
  } catch {
    return false
  }
}

/** `expo-camera` modulunu çağırış anında və qorunaraq yükləyir (vebdə də); yoxdursa null. */
export function loadCamera(): CameraLib | null {
  if (cameraLib === undefined) {
    try {
      const m: unknown = require('expo-camera')
      cameraLib = m !== null && typeof m === 'object' ? (m as CameraLib) : null
    } catch {
      cameraLib = null
    }
  }
  return cameraLib
}

/** Cihazda tətbiqin ayarlarını açır (yalnız telefonda; vebdə heç nə etmir). */
export function openAppSettings(): void {
  if (Platform.OS === 'web') return
  try {
    void Linking.openSettings().catch(() => {})
  } catch {
    /* ayarlar açılmadısa tətbiq dayanmır */
  }
}

/**
 * Mətni paylaşır: telefonda sistem pəncərəsi, vebdə `navigator.share`, yoxdursa buferə kopyalayır (`copied`).
 * İstifadəçi ləğv edərsə və ya xəta olarsa `failed`.
 */
export async function shareText(message: string): Promise<'shared' | 'copied' | 'failed'> {
  if (Platform.OS === 'web') {
    try {
      const nav = typeof navigator !== 'undefined' ? navigator : undefined
      if (nav && typeof nav.share === 'function') {
        await nav.share({ text: message })
        return 'shared'
      }
    } catch {
      return 'failed'
    }
    return (await copyText(message)) ? 'copied' : 'failed'
  }
  try {
    const res = await Share.share({ message })
    return res.action === Share.dismissedAction ? 'failed' : 'shared'
  } catch {
    return 'failed'
  }
}

/** Bildiriş icazəsini yalnız oxuyur (soruşmur). Vebdə, modul yoxdursa və ya xətada `unavailable`. */
export async function notificationPermission(): Promise<'granted' | 'denied' | 'undetermined' | 'unavailable'> {
  if (Platform.OS === 'web') return 'unavailable'
  const mod = loadNotifications()
  if (!mod) return 'unavailable'
  try {
    const res = await mod.getPermissionsAsync()
    const status = res?.status
    if (status === 'granted' || status === 'denied' || status === 'undetermined') return status
    return 'undetermined'
  } catch {
    return 'unavailable'
  }
}
