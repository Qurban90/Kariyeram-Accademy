/** Story kartının mətn köməkçiləri (komponentdən ayrı ki, vahid testdə react-native-svg yüklənməsin). */

/** Uzun başlığı sözlərlə ən çox iki sətrə bölür (SVG mətni öz-özünə sətrə keçmir). */
export function wrap(s: string, max = 26): string[] {
  const out: string[] = []
  let line = ''
  for (const w of s.split(/\s+/u).filter(Boolean)) {
    if (line && (line + ' ' + w).length > max) { out.push(line); line = w } else line = line ? `${line} ${w}` : w
  }
  if (line) out.push(line)
  if (out.length > 2) return [out[0]!, `${out.slice(1).join(' ').slice(0, max - 1)}…`]
  return out
}
