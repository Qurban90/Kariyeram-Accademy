/**
 * Native modullar (expo-clipboard, expo-camera, expo-notifications) və sistem əməlləri.
 * Paketlər `package.json`-da quraşdırılıb, amma köhnə APK-da native kod olmaya bilər — buna görə yükləmə
 * çağırış anında və qorunaraq qalır; modul yoxdursa funksiya false/null/'unavailable' qaytarır və tətbiq dayanmır.
 */
import { Linking, Platform, Share } from 'react-native'

type ClipboardLib = Pick<typeof import('expo-clipboard'), 'setStringAsync'>
type NotificationsLib = Pick<typeof import('expo-notifications'), 'getPermissionsAsync'>

/** `expo-camera` modulunun tipi (yalnız tip importu; icrada statik yükləmə yaratmır). */
export type CameraLib = typeof import('expo-camera')

let clipboardLib: ClipboardLib | null | undefined
let cameraLib: CameraLib | null | undefined
let notificationsLib: NotificationsLib | null | undefined

function isRecord(m: unknown): m is Record<string, unknown> {
  return typeof m === 'object' && m !== null
}

function isClipboardLib(m: unknown): m is ClipboardLib {
  return isRecord(m) && typeof m.setStringAsync === 'function'
}

function isNotificationsLib(m: unknown): m is NotificationsLib {
  return isRecord(m) && typeof m.getPermissionsAsync === 'function'
}

function isCameraLib(m: unknown): m is CameraLib {
  return isRecord(m) && typeof m.CameraView === 'function' && typeof m.useCameraPermissions === 'function'
}

// Metro: `try` içində sabit sətirlə `require` isteğe bağlı kimi işlənir — köhnə APK-da native hissə yoxdursa xəta tutulur.
function loadClipboard(): ClipboardLib | null {
  if (Platform.OS === 'web') return null
  if (clipboardLib === undefined) {
    try {
      const m = require('expo-clipboard') as unknown
      clipboardLib = isClipboardLib(m) ? m : null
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
      const m = require('expo-notifications') as unknown
      notificationsLib = isNotificationsLib(m) ? m : null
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
      const m = require('expo-camera') as unknown
      cameraLib = isCameraLib(m) ? m : null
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
    const status: string | undefined = res?.status
    if (status === 'granted' || status === 'denied' || status === 'undetermined') return status
    return 'undetermined'
  } catch {
    return 'unavailable'
  }
}
