/**
 * Vizual dil (ADR 0017, loqo palitrası): ağa yaxın çox açıq krem fon, ağ kartlar, loqonun tünd göyü ilə mətn və düymələr.
 * Sarı loqodakı fənər işığıdır: yalnız başlıq zolağı, irəliləyiş, seçim və vurğu. Qəhvəyi-qara yoxdur. Qaranlıq tema yoxdur.
 * Açar adları köhnə palitradan qalıb (ivory = əsas mətn, night = fon) ki, bütün ekranlar dəyişmədən keçsin.
 * Kontrast WCAG AA: mətn ≥ 4.5:1, mənalı ikon, sahə çərçivəsi və vəziyyət göstəricisi ≥ 3:1 (1.4.11).
 * Şərhlərdəki nisbətlər WCAG düsturu ilə hesablanıb; `theme.contrast.test.ts` cütləri yoxlayır (palitra geri düşməsin).
 */
export const colors = {
  night: '#FDFBF6',          // əsas fon (ağa yaxın krem)
  nightDeep: '#FFFFFF',      // giriş sahələri
  surface: '#FFFFFF',        // kart
  surfaceHi: '#F4F1E8',      // basılmış / seçilmiş sətir
  surfaceTop: '#FFFFFF',     // ən üst qat (modal)
  line: '#E9E5DA',           // incə xətt (bəzək: kart, ayırıcı)
  lineStrong: '#D3CEC0',     // bəzək xətti (pəncərə kənarı, çip); məna daşıyan çərçivə üçün `lineControl`
  lineControl: '#7E8798',    // giriş sahəsi, kod xanası, söndürülmüş keçid: fonda 3.5, basılmış sətirdə 3.2
  ivory: '#0D2140',          // əsas mətn (fonda 15.5:1), loqonun göyü
  ivoryDim: '#44536C',       // ikinci dərəcəli mətn (fonda 7.5:1, basılmış sətirdə 6.9)
  ivoryFaint: '#5B6880',     // üçüncü dərəcəli mətn (fonda 5.4:1, basılmış sətirdə 5.0)
  gold: '#E0AF4F',           // qrafik qızılı (bəzək): irəliləyiş zolağı, nişan fonu; ikon və çərçivə üçün yox (fonda 1.9)
  goldBright: '#80590F',     // qızılı mətn, ikon və fokus çərçivəsi (fonda 6.1, basılmış sətirdə 5.5, açıq qızılıda 5.6)
  goldDeep: '#80590F',
  goldWash: 'rgba(236,192,107,0.22)',
  goldLine: 'rgba(195,138,34,0.45)',
  onGold: '#0D2140',         // qızılı üzərində mətn
  ok: '#24663F',
  okWash: '#E5F2E8',
  bad: '#A63426',
  badWash: '#FBE8E4',
  badSolid: '#A63426',       // təhlükəli düymə (ağ mətn 6.7:1)
  warn: '#9A5516',
  trap: '#6E44A6',
  live: '#C8402F',
  overlay: 'rgba(13,33,64,0.45)',
  band: '#F2D594',           // başlıq zolağı
  onBand: '#0D2140',         // zolaq üzərində mətn (11.2:1)
  btn: '#0D2140',            // əsas düymə
  onBtn: '#FFFFFF',
  soft: '#FBF1DA',           // açıq qızılı səth (vurğulanmış fakt, seçilmiş variant)
  silver: '#C9CDD2', bronze: '#C08A5A', // şərəf lövhəsində 2-ci və 3-cü yerin çərçivəsi (yalnız bəzək)
  accent: '#ECC06B',         // tünd göy üzərində qızılı (9.4:1)

  // Tünd göy səhnə (yalnız Əsas ekranın baş hissəsi): fənər işığı bu fonda görünür.
  hero: '#0D2140',
  heroHi: '#1A3358',         // səhnə üzərində lövhə
  heroLine: '#2C4770',       // səhnə üzərində bəzək xətti
  onHero: '#FDFBF6',         // səhnədə mətn (15.5:1)
  onHeroDim: '#BAC6D9',      // səhnədə ikinci dərəcəli mətn (9:1; lövhədə 7:1)

  // Köhnə adlar (ekranlar tədricən yeni adlara keçir).
  board: '#FDFBF6',
  boardDeep: '#FFFFFF',
  boardLine: '#E9E5DA',
  panel: '#FFFFFF',
  chalk: '#0D2140',
  chalkDim: '#44536C',
  brass: '#E0AF4F',
  brassDeep: '#80590F',
  wood: '#F4F1E8',
  woodLight: '#D3CEC0',
  ink: '#0D2140',
} as const

/** Rəsmi loqonun öz rəngləri (yalnız `Brand.tsx` və story kartı): palitra dəyişsə də loqo dəyişmir. */
export const brand = {
  navy: '#0D2140',
  beam: '#ECC06B',
  gold: '#C38A22',
  goldLight: '#E6CB86',
  goldDark: '#C9A04A',
  paper: '#FFFFFF',
} as const

export type Palette = { readonly [K in keyof typeof colors]: string }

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

export const motion = { fast: 90, base: 140, slow: 200 } as const

/** Təkrar işlənən işıq və kölgə effektləri (RN 0.88 və veb: backgroundImage, boxShadow). */
export const fx = {
  goldFill: 'none',
  goldGlow: 'none',
  /** Fənər şüası: kartın küncündən düşən isti işıq. */
  beam: 'none',
  lamp: 'none',
  sheen: 'none',
  lift: '0px 18px 48px rgba(13,33,64,0.28)',
} as const

/** Səth effektləri: kağızın yumşaq kölgəsi (bir palitra; imza köhnə çağırışlar üçün qalır). */
export function fxOf(_c: Palette) {
  return {
    light: true,
    sheen: 'none',
    beam: 'none',
    cardShadow: '0px 1px 2px rgba(13,33,64,0.06), 0px 6px 16px rgba(13,33,64,0.07)',
    goldGlow: 'none',
    lift: '0px 18px 48px rgba(13,33,64,0.28)',
    focusRing: '0px 0px 0px 3px rgba(195,138,34,0.28)',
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
 * Çəki verilməyibsə ailənin öz çəkisi saxlanır (məs. `type.display` qalın qalır).
 * Tanımadığı ailəyə (məs. monospace) toxunmur.
 */
export function resolveFont(family: string | undefined, weight: Weight, _italic?: boolean): { fontFamily: string; fontWeight: 'normal'; fontStyle: 'normal' } | null {
  const isBody = !family || family.startsWith('HankenGrotesk') || family === 'System'
  if (!isBody) return null
  const own = family ? HANKEN_WEIGHT[family] : undefined
  const w = weight === undefined ? own ?? 400 : weightNum(weight)
  const fontFamily = w >= 700 ? type.bold : w >= 600 ? type.semibold : w >= 500 ? type.medium : type.body
  return { fontFamily, fontWeight: 'normal', fontStyle: 'normal' }
}
