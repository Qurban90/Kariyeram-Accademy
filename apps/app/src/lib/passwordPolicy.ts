/**
 * Yeni parolun qaydaları (ADR 0018), saf: ekrandakı canlı siyahı, güc göstəricisi və serverə göndərməzdən əvvəlki yoxlama
 * eyni mənbədəndir. Qayda YALNIZ parol qoyanda işləyir: girişdə heç nə yoxlanmır (köhnə 8 simvolluq parol işləməlidir).
 *
 * GoTrue ilə uyğunluq (supabase/auth `checkPasswordStrength`): uzunluq kod nöqtəsi ilə, yuxarı hədd 72 BAYT (bcrypt), hərf və
 * rəqəm yalnız ASCII dəstindəndir (`password_required_characters`). Ona görə burada da a–z və 0–9 tələb olunur: yalnız
 * "ş", "ə" ilə yazılmış parolu server rədd edərdi.
 */

export const PASSWORD_MIN_LENGTH = 10
/** bcrypt yalnız ilk 72 baytı görür; GoTrue uzununu rədd edir. */
export const PASSWORD_MAX_BYTES = 72

/** Parolda olmamalı şəxsi məlumat (hesabın özündən; heç yerə göndərilmir). */
export interface PersonalInfo { name?: string | null; email?: string | null; phone?: string | null }

/** Hər sahə: qayda ödənirsə `true`. */
export interface PasswordRules {
  length: boolean; maxBytes: boolean; letter: boolean; digit: boolean
  /** Ad, e-poçtun yerli hissəsi, telefon və brend adı yoxdur. */
  personal: boolean
  /** Ardıcıl (1234, abcd, qwer) və təkrar (aaaa, abc1abc1) simvollar yoxdur. */
  pattern: boolean
  /** Məşhur parol deyil. */
  common: boolean
}
export type PasswordStrength = 'weak' | 'fair' | 'strong'

/** UTF-8 bayt sayı (TextEncoder-siz: köhnə Hermes-də də işləsin). */
export function utf8Bytes(s: string): number {
  let n = 0
  for (const ch of s) {
    const c = ch.codePointAt(0)!
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4
  }
  return n
}

const AZ: Record<string, string> = { ə: 'e', ı: 'i', ö: 'o', ü: 'u', ş: 's', ç: 'c', ğ: 'g' }
/** Kiçik hərf və Azərbaycan hərflərinin latın qarşılığı: "ŞƏMS" = "sems". */
export function fold(s: string): string {
  return s.replace(/İ/g, 'i').toLowerCase().replace(/[əıöüşçğ]/g, (c) => AZ[c]!)
}
const LEET: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' }
/** Hərf əvəzinə yazılan rəqəm və işarələr: "p4ssw0rd" = "password". */
const unleet = (s: string) => s.replace(/[013457@$!]/g, (c) => LEET[c]!)

const BRAND = ['karyeram', 'kariyeram']

function personalWords(p: PersonalInfo): string[] {
  const words = fold(p.name ?? '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3)
  const local = fold((p.email ?? '').split('@')[0]!)
  if (local.length >= 3) words.push(local)
  words.push(...local.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4))
  return words
}

export function hasPersonal(pw: string, p: PersonalInfo = {}): boolean {
  const f = fold(pw)
  const u = unleet(f)
  if (BRAND.some((w) => f.includes(w) || u.includes(w))) return true
  if (personalWords(p).some((w) => f.includes(w) || u.includes(w))) return true
  // Son 7 rəqəm: +994 50…, 050… və ayırıcılı yazılışların hamısında eynidir.
  const phone = (p.phone ?? '').replace(/\D/g, '').slice(-7)
  return phone.length === 7 && pw.replace(/\D/g, '').includes(phone)
}

const ROWS = ['abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1qaz2wsx3edc4rfv5tgb', '1q2w3e4r5t6y7u8i9o0p']
const SEQ = ROWS.flatMap((r) => [r, [...r].reverse().join('')])
const RUN = 4
/** Tam olaraq təkrarlanan ən qısa hissə ("abcabc" → "abc"); təkrar yoxdursa özü. */
function unit(s: string): string {
  for (let n = 1; n <= s.length / 2; n++) if (s.length % n === 0 && s.slice(0, n).repeat(s.length / n) === s) return s.slice(0, n)
  return s
}

export function hasPattern(pw: string): boolean {
  const f = fold(pw)
  if (/(.)\1{3,}/u.test(f)) return true
  if (f.length > 0 && unit(f) !== f) return true
  if (f.length >= PASSWORD_MIN_LENGTH && new Set(f).size < 5) return true
  for (let i = 0; i + RUN <= f.length; i++) {
    const part = f.slice(i, i + RUN)
    if (SEQ.some((r) => r.includes(part))) return true
  }
  return false
}

/**
 * Məşhur parollar və kökləri (beynəlxalq siyahıların başı + Azərbaycanda çox yazılanlar), `fold` formasında. Rəqəm və işarə
 * əlavələri ayrıca yazılmır: "Password2026!" kökü ilə tutulur. Böyük siyahı (sızmış parollar) `passwordBreach.ts`-dədir.
 */
const COMMON: ReadonlySet<string> = new Set((
  'password passwort passw pass parol parolum sifre sifrem kod admin administrator root user guest test tester demo login welcome hello master '
  + 'letmein access secret private default changeme qwerty qwertz azerty qwe asd zxc abc abcabc iloveyou loveyou love lovely sunshine princess '
  + 'dragon monkey football baseball basketball superman batman spiderman pokemon naruto shadow killer hunter ranger soccer hockey jordan michael '
  + 'michelle jessica ashley daniel thomas charlie andrew robert jennifer joshua matthew anthony nicole samantha george summer winter spring autumn '
  + 'freedom whatever trustno computer internet google facebook instagram whatsapp telegram youtube tiktok samsung iphone android windows microsoft '
  + 'apple starwars matrix flower cookie cheese chocolate banana orange purple silver golden diamond ginger pepper buster tigger maggie bailey '
  + 'butterfly babygirl angel family forever friends blessed jesus ferrari mercedes porsche lamborghini mustang corvette harley yamaha liverpool '
  + 'chelsea arsenal barcelona realmadrid juventus manchester galatasaray fenerbahce besiktas qarabag qarabagfk neftci ronaldo messi '
  + 'azerbaycan azerbaijan baku baki gence sumqayit naxcivan susa lenkeran seki quba xankendi vetenim veten bayraq turkiye turkey istanbul ankara '
  + 'salam salamlar necesen sevgi sevgilim seni sevirem seviyorum canim canimsan heyatim heyat ailem ana ata anam atam anaata anacan atacan balam qizim oglum '
  + 'melek gunes gunesh ulduz aybeniz qartal aslan canavar pishik pisik allah allahim bismillah inshallah masallah mashallah '
  + 'telebe muellim mekteb universitet imtahan magistr magistratura dovlet qulluq dovletqullugu sual cavab azadliq qelebe zefer '
  + 'aysel leyla nigar gunel aygun sebine konul lale elcin elvin ramin rashad resad murad orxan tural emin samir elnur vusal ilqar heyder ilham '
  + 'mehmet mustafa ahmet fatih kerem '
  + 'a1b2c3d4e5 a1s2d3f4g5 p0o9i8u7y6 zaq12wsx q1w2e3r4t5 abc123def456 blink182 trustno1'
).split(' '))

export function isCommon(pw: string): boolean {
  const f = fold(pw)
  const core = f.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')
  const lead = f.replace(/[^\p{L}\p{N}]+$/u, '')
  return [f, core, lead, unleet(core), unit(core), unit(unleet(core))].some((x) => COMMON.has(x))
}

/** Qaydaların hər biri ayrıca (UI siyahısı üçün). `checkPassword` də bundan qurulur. */
export function passwordRules(pw: string, personal: PersonalInfo = {}): PasswordRules {
  return {
    length: [...pw].length >= PASSWORD_MIN_LENGTH,
    maxBytes: utf8Bytes(pw) <= PASSWORD_MAX_BYTES,
    letter: /[A-Za-z]/.test(pw),
    digit: /[0-9]/.test(pw),
    personal: !hasPersonal(pw, personal),
    pattern: !hasPattern(pw),
    common: !isCommon(pw),
  }
}

/** Uyğundursa null. */
export function checkPassword(pw: string, personal: PersonalInfo = {}): 'weak_password' | null {
  return Object.values(passwordRules(pw, personal)).every(Boolean) ? null : 'weak_password'
}

/** Güc (yalnız göstərici): qayda pozulubsa zəif; uzun və ya 3+ növ simvollu 12+ simvol güclü; qalanı orta. */
export function passwordStrength(pw: string, personal: PersonalInfo = {}): PasswordStrength {
  if (checkPassword(pw, personal)) return 'weak'
  const len = [...pw].length
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length
  return len >= 16 || (len >= 12 && kinds >= 3) ? 'strong' : 'fair'
}
