/** Çökmə hesabatı (Sentry) yalnız telefondadır (`crashReport.native.ts`). Vebdə xətalar öz sayğacımıza düşür (ADR 0020, 0021). */
export function initCrashReport(): boolean { return false }
export function reportCrash(_error: unknown, _source: string): void { /* vebdə yoxdur */ }
