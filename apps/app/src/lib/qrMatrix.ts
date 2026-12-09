/**
 * QR kodun modul matrisi və SVG yolu (saf məntiq: react-native idxalı yoxdur).
 * Hər tünd modul vahid 1×1 kvadrat kimi tək SVG yoluna yığılır.
 */
import { create } from 'qrcode'

/** QR kodun dörd tərəfindəki boş zona (modul vahidi ilə). */
export const QR_QUIET = 4

export type QrModules = {
  size: number
  dark: (row: number, col: number) => boolean
}

/** Mətni M xəta düzəlişi ilə QR modul matrisinə çevirir. İstənilən xətada null qaytarır. */
export function qrModules(text: string): QrModules | null {
  if (!text) return null
  try {
    const { modules } = create(text, { errorCorrectionLevel: 'M' })
    return {
      size: modules.size,
      dark: (row: number, col: number) => modules.get(row, col) === 1,
    }
  } catch {
    return null
  }
}

/** Bütün tünd modulları tək SVG `d` yoluna yığır; hər tərəfdə `QR_QUIET` qədər boş zona qalır. */
export function qrPath(text: string): { path: string; viewBox: number } | null {
  if (!text) return null
  const m = qrModules(text)
  if (!m) return null
  const parts: string[] = []
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) {
      if (m.dark(r, c)) {
        parts.push(`M${c + QR_QUIET} ${r + QR_QUIET}h1v1h-1z`)
      }
    }
  }
  return { path: parts.join(''), viewBox: m.size + 2 * QR_QUIET }
}
