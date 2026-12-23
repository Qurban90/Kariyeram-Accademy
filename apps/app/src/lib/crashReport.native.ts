/**
 * Çökmə hesabatı: Sentry (ADR 0021). `EXPO_PUBLIC_SENTRY_DSN` verilməyibsə SDK işə düşmür və heç nə göndərilmir.
 * DSN sirr deyil (yalnız hesabat göndərməyə icazə verir), amma açıq repoya yazılmır: GitHub Variables-dan gəlir.
 * Göndərilmir: hesab, ad, e-poçt, ekran şəkli, ekran yazısı, gəzinti izi, şəbəkə sorğuları, sürət ölçüləri.
 */
import * as Sentry from '@sentry/react-native'
import { scrubCrash, type CrashEvent } from './crashScrub'

const dsn = (process.env.EXPO_PUBLIC_SENTRY_DSN ?? '').trim()
let ready = false

export function initCrashReport(): boolean {
  if (ready || !dsn || __DEV__) return ready
  try {
    Sentry.init({
      dsn,
      environment: 'production',
      dist: (process.env.EXPO_PUBLIC_BUILD ?? 'dev').slice(0, 7),
      sendDefaultPii: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      enableAutoSessionTracking: false,
      enableAutoPerformanceTracing: false,
      enableCaptureFailedRequests: false,
      enableLogs: false,
      maxBreadcrumbs: 0,
      beforeBreadcrumb: () => null,
      beforeSend: (event) => scrubCrash(event as unknown as CrashEvent) as unknown as typeof event,
      // Tutulmayan JS xətasını `diag.ts` özü tutur və `reportCrash` ilə verir: SDK da tutsaydı, eyni xəta iki dəfə gedərdi.
      integrations: (defaults) => [
        ...defaults.filter((i) => i.name !== 'ReactNativeErrorHandlers'),
        Sentry.reactNativeErrorHandlersIntegration({ onerror: false, onunhandledrejection: true, patchGlobalPromise: true }),
      ],
    })
    ready = true
  } catch { /* hesabat sistemi tətbiqin açılışını heç vaxt dayandırmasın */ }
  return ready
}

/** Tutulmuş xəta. `source`: harada tutulduğu (`js_fatal`, `js_error`, `render`). */
export function reportCrash(error: unknown, source: string): void {
  if (!ready) return
  try { Sentry.captureException(error, { fingerprint: ['{{ default }}', source] }) } catch { /* yuxarıdakı səbəb */ }
}
