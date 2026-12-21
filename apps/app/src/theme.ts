/**
 * Vizual dil (ADR 0013, krem-qızılı): krem fon, ağımtıl kartlar, tünd qəhvəyi mürəkkəb mətn və qızılı başlıq zolağı.
 * Əsas düymə həmişə tünddür; qızılı yalnız zolaq, irəliləyiş, seçim və vurğu rəngidir. Qaranlıq tema yoxdur.
 * Açar adları köhnə palitradan qalıb (ivory = əsas mətn, night = fon) ki, bütün ekranlar dəyişmədən keçsin.
 * Kontrast WCAG AA: mətn ≥ 4.5:1, mənalı ikon, sahə çərçivəsi və vəziyyət göstəricisi ≥ 3:1 (1.4.11).
 * Şərhlərdəki nisbətlər WCAG düsturu ilə hesablanıb; `theme.contrast.test.ts` cütləri yoxlayır (palitra geri düşməsin).
 */
export const colors = {
  night: '#F8F1E3',          // əsas fon (krem)
  nightDeep: '#FFFDF8',      // giriş sahələri
  surface: '#FFFDF8',        // kart
  surfaceHi: '#F3EADA',      // basılmış / seçilmiş sətir
  surfaceTop: '#FFFFFF',     // ən üst qat (modal)
  line: '#E8DCC4',           // incə xətt (bəzək: kart, ayırıcı)
  lineStrong: '#D6C6A5',     // bəzək xətti (pəncərə kənarı, çip); məna daşıyan çərçivə üçün `lineControl`
  lineControl: '#98845B',    // giriş sahəsi, kod xanası, söndürülmüş keçid: fonda 3.2, kartda 3.6, basılmış sətirdə 3.0
  ivory: '#2B1F0A',          // əsas mətn (fonda 14.3:1)
  ivoryDim: '#5E513A',       // ikinci dərəcəli mətn (fonda 6.9:1; qızılı zolaqda 3.9: orada `onBand`)
  ivoryFaint: '#6E5F45',     // üçüncü dərəcəli mətn (fonda 5.5:1, basılmış sətirdə 5.2)
  gold: '#D9A23A',           // qrafik qızılı (bəzək): irəliləyiş zolağı, nişan fonu; ikon və çərçivə üçün yox (fonda 2.0)
  goldBright: '#845C0E',     // qızılı mətn, ikon və fokus çərçivəsi (fonda 5.3, basılmış sətirdə 5.0, açıq qızılıda 4.8)
  goldDeep: '#845C0E',
  goldWash: 'rgba(227,176,75,0.20)',
  goldLine: 'rgba(176,122,18,0.45)',
  onGold: '#2B1F0A',         // qızılı üzərində mətn
  ok: '#24663F',
  okWash: '#E5F2E8',
  bad: '#A63426',
  badWash: '#FBE8E4',
  badSolid: '#A63426',       // təhlükəli düymə (ağ mətn 6.7:1)
  warn: '#9A5516',
  trap: '#6E44A6',
  live: '#C8402F',
  overlay: 'rgba(43,31,10,0.45)',
  band: '#E3B04B',           // başlıq zolağı
  onBand: '#2B1F0A',         // zolaq üzərində mətn (8.1:1)
  btn: '#2B1F0A',            // əsas düymə
  onBtn: '#FFF8EA',
  soft: '#FBEFD3',           // açıq qızılı səth (vurğulanmış fakt, seçilmiş variant)
  accent: '#F3D48A',         // tünd səth üzərində qızılı (seriya nişanı)

  // Köhnə adlar (ekranlar tədricən yeni adlara keçir).
  board: '#F8F1E3',
  boardDeep: '#FFFDF8',
  boardLine: '#E8DCC4',
  panel: '#FFFDF8',
  chalk: '#2B1F0A',
  chalkDim: '#5E513A',
  brass: '#D9A23A',
  brassDeep: '#845C0E',
  wood: '#F3EADA',
  woodLight: '#D6C6A5',
  ink: '#2B1F0A',
} as const

export type Palette = { readonly [K in keyof typeof colors]: string }

/**
 * Qatlar (Instagram analizi 2, §5): "işıq mənbəyinə yaxın olan daha parlaqdır". Açıq temada qatlar ağlıq və kölgə ilə
 * ayrılır: krem fon → ağımtıl kart → ağ, kölgəli pəncərə. Komponent rəngi qatın adı ilə seçir, rəqəmlə yox.
 * Qaranlıq rejim gəlsə (ADR 0013-ə görə hələlik yoxdur), qaranlıq palitra da bu üç qatı eyni sıra ilə verməlidir:
 * fon ən tünd, kart bir pillə açıq, pəncərə ən açıq — açıq temanın sadə tərsi deyil.
 */
export const layers = {
  base: colors.night,
  raised: colors.surface,
  overlay: colors.surfaceTop,
} as const

/** Əvvəllər ayrıca "işıqlı sinif" palitrası idi; ADR 0013-dən bütün tətbiq bir palitradadır. */
export const roomColors: Palette = colors

/**
 * İkon rəngi (`Icon`). Nazik xətt ikonu qrafik qızılıda (`gold`) krem fonda 2:1-dir (WCAG 1.4.11 tələbi 3:1): belə ikon
 * qızılı mətn rəngi ilə (`goldBright`, 5:1) çəkilir. Bəzək qızılı (zolaq, nişan fonu) dəyişmir.
 */
export function iconColor(color: string | undefined, palette: Pick<Palette, 'ivory' | 'gold' | 'goldBright'>): string {
  if (!color) return palette.ivory
  return color.toUpperCase() === palette.gold.toUpperCase() ? palette.goldBright : color
}

/** Fənn rəngləri (torpaq tonları; ağ ikon üzərində AA). Tanınmayan fənn neytral alır. */
const SUBJECT_COLORS: Record<string, string> = {
  qanun: '#34557F', 'az-dili': '#B4532F', informatika: '#3F7A6B', mentiq: '#7E4256', dunyagorusu: '#6B5A2E',
}
export const subjectColor = (id: string | undefined): string => (id && SUBJECT_COLORS[id]) || '#8C8270'

/** Sinifdəki real materiallar (yazı lövhəsi, taxta, mis): illüstrasiyalar üçün. */
export const materials = {
  slate: '#22362E', slateDeep: '#182821', slateLine: 'rgba(240,236,224,0.16)',
  chalk: '#F2EEE3', chalkDim: 'rgba(242,238,227,0.72)',
  walnut: '#6B4426', walnutLight: '#8A5C36', walnutDeep: '#42270F',
  wallLight: '#F7F0E2', wallShade: '#E4D8C2',
  brass: '#C9A14A', brassDeep: '#8E6B21',
} as const

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const
export const radius = { sm: 8, md: 12, lg: 18, xl: 26, pill: 999 } as const

/** Şrift: yalnız Hanken Grotesk (ADR 0013); başlıqlar qalın. Hər çəki ayrı fayldır. */
export const type = {
  display: 'HankenGrotesk_700Bold',
  displayBold: 'HankenGrotesk_700Bold',
  displayItalic: 'HankenGrotesk_600SemiBold',
  body: 'HankenGrotesk_400Regular',
  medium: 'HankenGrotesk_500Medium',
  semibold: 'HankenGrotesk_600SemiBold',
  bold: 'HankenGrotesk_700Bold',
} as const

export const font = {
  display: 34, title: 28, h2: 22, h3: 17, body: 16, small: 14, tiny: 12,
  serif: type.display as string,
} as const

/** Toxunma hədəfi ən azı 44×44 (iOS HIG, WCAG 2.5.5). */
export const touch = 44

export const motion = { fast: 120, base: 200, slow: 360 } as const

/** Təkrar işlənən işıq və kölgə effektləri (RN 0.88 və veb: backgroundImage, boxShadow). */
export const fx = {
  goldFill: 'none',
  goldGlow: 'none',
  /** Fənər şüası: kartın küncündən düşən isti işıq. */
  beam: 'none',
  lamp: 'none',
  sheen: 'none',
  lift: '0px 18px 48px rgba(43,31,10,0.28)',
} as const

/** Səth effektləri: kağızın yumşaq kölgəsi (bir palitra; imza köhnə çağırışlar üçün qalır). */
export function fxOf(_c: Palette) {
  return {
    light: true,
    sheen: 'none',
    beam: 'none',
    cardShadow: '0px 1px 2px rgba(43,31,10,0.06), 0px 6px 16px rgba(43,31,10,0.07)',
    goldGlow: 'none',
    lift: '0px 18px 48px rgba(43,31,10,0.28)',
    focusRing: '0px 0px 0px 3px rgba(176,122,18,0.22)',
  }
}

type Weight = string | number | undefined

function weightNum(w: Weight): number {
  if (w === 'bold') return 700
  if (w === 'normal' || w === undefined) return 400
  const n = Number(w)
  return Number.isFinite(n) ? n : 400
}

const HANKEN_WEIGHT: Record<string, number> = {
  HankenGrotesk_400Regular: 400, HankenGrotesk_500Medium: 500, HankenGrotesk_600SemiBold: 600, HankenGrotesk_700Bold: 700,
}

/**
 * Xüsusi şriftlərdə hər çəki ayrı ailədir: `fontWeight` brauzerə saxta qalınlıq çəkdirir,
 * native-də isə ümumiyyətlə işləmir. Bu funksiya (ailə, çəki) cütünü düzgün Hanken faylına çevirir.
 * Çəki verilməyibsə ailənin öz çəkisi saxlanır (məs. `type.display` qalın qalır). Köhnə Fraunces adları qalın Hanken-ə keçir.
 * Tanımadığı ailəyə (məs. monospace) toxunmur.
 */
export function resolveFont(family: string | undefined, weight: Weight, _italic?: boolean): { fontFamily: string; fontWeight: 'normal'; fontStyle: 'normal' } | null {
  const isDisplay = family?.startsWith('Fraunces')
  const isBody = !family || family.startsWith('HankenGrotesk') || family === 'System'
  if (!isDisplay && !isBody) return null
  const own = family ? HANKEN_WEIGHT[family] : undefined
  const w = weight === undefined ? (isDisplay ? 700 : own ?? 400) : Math.max(weightNum(weight), isDisplay ? 600 : 0)
  const fontFamily = w >= 700 ? type.bold : w >= 600 ? type.semibold : w >= 500 ? type.medium : type.body
  return { fontFamily, fontWeight: 'normal', fontStyle: 'normal' }
}
