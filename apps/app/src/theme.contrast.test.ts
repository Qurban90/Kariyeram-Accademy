/**
 * Palitranın kontrastı (WCAG 2.2 AA, audit D-701): mətn ≥ 4.5:1 (1.4.3), mənalı ikon, sahə çərçivəsi və vəziyyət
 * göstəricisi ≥ 3:1 (1.4.11). Rəng dəyişəndə bu test düşürsə, yeni rəng bu cütlərdən birini pozur.
 * Bəzək rəngləri (`gold` zolaq/nişan fonu, `line`, `lineStrong`) burada yoxdur: onlar üzərində məna daşınmır.
 */
import { describe, expect, it } from 'vitest'
import { colors, iconColor, subjectColor } from './theme'

const rgb = (c: string): [number, number, number] => {
  const h = /^#[0-9a-f]{6}$/i.test(c) ? c.slice(1) : null
  if (!h) throw new Error(`hex deyil: ${c}`)
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}
const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
const lum = (c: string) => { const [r, g, b] = rgb(c); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) }
const ratio = (a: string, b: string) => {
  const x = lum(a), y = lum(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
/** Şəffaf rəngi (rgba) altındakı səthə qatır: nəticə ekranda görünən hex-dir. */
const over = (rgba: string, base: string) => {
  const p = rgba.match(/[\d.]+/g)?.map(Number) ?? []
  const [r = NaN, g = NaN, bl = NaN, a = NaN] = p
  if (p.length !== 4) throw new Error(`rgba deyil: ${rgba}`)
  const [br, bg, bb] = rgb(base)
  const mix = (x: number, y: number) => Math.round(x * a + y * (1 - a)).toString(16).padStart(2, '0')
  return `#${mix(r, br)}${mix(g, bg)}${mix(bl, bb)}`
}

const washOnCard = over(colors.goldWash, colors.surface)
const washOnBg = over(colors.goldWash, colors.night)

// [ad, ön rəng, arxa rəng]
const TEXT: [string, string, string][] = [
  ['əsas mətn / fon', colors.ivory, colors.night],
  ['əsas mətn / kart', colors.ivory, colors.surface],
  ['əsas mətn / basılmış sətir', colors.ivory, colors.surfaceHi],
  ['ikinci dərəcəli mətn / fon', colors.ivoryDim, colors.night],
  ['ikinci dərəcəli mətn / basılmış sətir', colors.ivoryDim, colors.surfaceHi],
  ['üçüncü dərəcəli mətn / fon', colors.ivoryFaint, colors.night],
  ['üçüncü dərəcəli mətn / basılmış sətir', colors.ivoryFaint, colors.surfaceHi],
  ['yer tutucu / giriş sahəsi', colors.ivoryFaint, colors.nightDeep],
  ['qızılı mətn / fon', colors.goldBright, colors.night],
  ['qızılı mətn / kart', colors.goldBright, colors.surface],
  ['qızılı mətn / basılmış sətir', colors.goldBright, colors.surfaceHi],
  ['qızılı mətn / açıq qızılı səth', colors.goldBright, colors.soft],
  ['qızılı nişan / kartda qızılı fon', colors.goldBright, washOnCard],
  ['qızılı nişan / fonda qızılı fon', colors.goldBright, washOnBg],
  ['zolaq üzərində mətn', colors.onBand, colors.band],
  ['əsas düymə mətni', colors.onBtn, colors.btn],
  ['qızılı / tünd düymə', colors.accent, colors.btn],
  ['səhnədə mətn', colors.onHero, colors.hero],
  ['səhnə lövhəsində mətn', colors.onHero, colors.heroHi],
  ['səhnədə ikinci dərəcəli mətn', colors.onHeroDim, colors.hero],
  ['səhnə lövhəsində ikinci dərəcəli mətn', colors.onHeroDim, colors.heroHi],
  ['səhnə lövhəsində qızılı', colors.accent, colors.heroHi],
  ['qızılı nişan rəqəmi', colors.onGold, colors.gold],
  ['təhlükəli düymə', '#FFFFFF', colors.badSolid],
  ['uğur nişanı', colors.ok, colors.okWash],
  ['xəta nişanı', colors.bad, colors.badWash],
  ['xəbərdarlıq nişanı', colors.warn, over('rgba(154,85,22,0.08)', colors.surface)],
  ['tələ nişanı', colors.trap, over('rgba(110,68,166,0.08)', colors.surface)],
]

const GRAPHIC: [string, string, string][] = [
  ['sahə çərçivəsi / fon', colors.lineControl, colors.night],
  ['sahə çərçivəsi / sahənin içi', colors.lineControl, colors.nightDeep],
  ['söndürülmüş keçid / basılmış sətir', colors.lineControl, colors.surfaceHi],
  ['keçidin düyməsi / söndürülmüş zolaq', colors.surfaceTop, colors.lineControl],
  ['fokus çərçivəsi / sahənin içi', colors.goldBright, colors.nightDeep],
  ['qızılı ikon / fon', iconColor(colors.gold, colors), colors.night],
  ['qızılı ikon / kart', iconColor(colors.gold, colors), colors.surface],
  ['qızılı ikon / basılmış sətir', iconColor(colors.gold, colors), colors.surfaceHi],
  ['qızılı ikon / sətir ikonunun fonu', colors.goldBright, washOnCard],
  ['işarə qutusu çərçivəsi / kart', colors.ivoryFaint, colors.surface],
  ...['qanun', 'az-dili', 'informatika', 'mentiq', 'dunyagorusu', undefined].map(
    (id): [string, string, string] => [`ağ ikon / fənn rəngi ${id ?? 'neytral'}`, '#FFFFFF', subjectColor(id)],
  ),
]

describe('palitra kontrastı (WCAG 2.2 AA)', () => {
  it.each(TEXT)('mətn: %s ≥ 4.5', (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })
  it.each(GRAPHIC)('qrafika: %s ≥ 3', (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3)
  })
  it('qızılı ikon qızılı mətn rəngi ilə çəkilir, başqa rəng dəyişmir', () => {
    expect(iconColor(colors.gold, colors)).toBe(colors.goldBright)
    expect(iconColor(colors.gold.toLowerCase(), colors)).toBe(colors.goldBright)
    expect(iconColor(colors.ivoryDim, colors)).toBe(colors.ivoryDim)
    expect(iconColor(undefined, colors)).toBe(colors.ivory)
  })
  it('köhnə adlar yeni rənglə eynidir', () => {
    expect(colors.goldDeep).toBe(colors.goldBright)
    expect(colors.brassDeep).toBe(colors.goldBright)
  })
})
