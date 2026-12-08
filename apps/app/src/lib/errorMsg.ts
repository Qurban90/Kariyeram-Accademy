/** Naməlum xəta dəyərindən istifadəçiyə göstəriləcək mətni çıxarır. */
import { ApiFailure } from './api'

/** `ApiFailure`, `Error` və ya digər xəta dəyərini oxunaqlı mətnə çevirir. */
export function errorMessage(e: unknown): string {
  return e instanceof ApiFailure ? e.message : e instanceof Error ? e.message : String(e)
}
