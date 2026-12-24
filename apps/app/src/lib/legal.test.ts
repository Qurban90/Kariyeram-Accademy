/**
 * Hüquqi mətnlərin versiyası (Yayım auditi D-902): tətbiqdə göstərilən versiya bazadakı cari `legal_documents`
 * versiyası ilə eyni olmalıdır, mətnin surəti `docs/legal/`-da saxlanmalıdır. Reklam qaydasının rəqəmləri `ads.ts` ilə
 * eyni olmalıdır (D-901), yaş qaydası hər yerdə 18+ (D-904).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LEGAL_EMAIL, LEGAL_VERSION, NOT_GOVERNMENT, t } from '../i18n/az'
import { LEGAL_EN, NOT_GOVERNMENT_EN } from '../i18n/legal.en'
import { COOLDOWN_MS, EVERY } from './ads'

const root = join(__dirname, '..', '..', '..', '..')
const migrations = join(root, 'supabase', 'migrations')

/** Miqrasiyalarda `legal_documents`-ə yazılan versiyalar (sənəd → versiyalar). */
function versionsInMigrations(): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(migrations, f), 'utf8')
    for (const m of sql.matchAll(/insert into public\.legal_documents[^;]*;/g)) {
      for (const r of m[0].matchAll(/\('(\w+)',\s*'([\d-]+)'/g)) out.set(r[1]!, [...(out.get(r[1]!) ?? []), r[2]!])
    }
  }
  return out
}

const allText = (doc: 'terms' | 'privacy') => t.legal.docs[doc]!.sections.map(([h, b]) => `${h} ${b}`).join(' ')

describe('hüquqi mətnin versiyası (D-902)', () => {
  it('ekrandakı versiya LEGAL_VERSION-dur', () => {
    expect(t.legal.versionId).toBe(LEGAL_VERSION)
    expect(t.legal.version).toContain(LEGAL_VERSION)
  })
  it('terms və privacy üçün bazada ən son versiya LEGAL_VERSION-dur', () => {
    const v = versionsInMigrations()
    for (const doc of ['terms', 'privacy']) {
      const list = [...(v.get(doc) ?? [])].sort()
      expect(list.at(-1)).toBe(LEGAL_VERSION)
    }
  })
  it('mətnin surəti docs/legal-dadır', () => {
    for (const doc of ['terms', 'privacy'] as const) {
      const p = join(root, 'docs', 'legal', `${doc}-${LEGAL_VERSION}.md`)
      expect(existsSync(p)).toBe(true)
      const md = readFileSync(p, 'utf8')
      for (const [h, b] of t.legal.docs[doc]!.sections) {
        expect(md).toContain(`## ${h}`)
        expect(md).toContain(b)
      }
    }
  })
})

describe('mətn kodla uyğundur (D-901, D-903, D-904)', () => {
  it('reklam rəqəmləri ads.ts ilə eynidir', () => {
    const terms = allText('terms')
    expect(terms).toContain(`ən azı ${EVERY} test`)
    expect(terms).toContain(`ən azı ${COOLDOWN_MS / 60_000} dəqiqə`)
    expect(allText('privacy')).toContain('Google AdMob')
  })
  it('reklam mətni şərtlidir: reklamsız mağaza yığımı üçün də doğrudur (Play, 2026-12-24)', () => {
    for (const doc of ['terms', 'privacy'] as const) {
      const ad = t.legal.docs[doc]!.sections.find(([h]) => h.startsWith('Reklam'))![1]
      expect(ad, doc).toContain('reklam açıq olan versiya')
    }
  })
  it('dövlət qurumu olmadığı və rəsmi mənbələr şərtlərdə yazılıb (Play tələbi)', () => {
    const terms = allText('terms')
    expect(terms).toContain(NOT_GOVERNMENT)
    for (const url of ['https://e-qanun.az', 'https://www.dim.gov.az']) expect(terms).toContain(url)
    expect(LEGAL_EN.docs.terms.sections.map(([, b]) => b).join(' ')).toContain(NOT_GOVERNMENT_EN)
  })
  it('məlumat gedən hər xidmət məxfilik mətnində adla yazılıb (ADR 0018, 0020, 0021)', () => {
    const p = allText('privacy')
    for (const name of ['Supabase', 'Cloudflare', 'GitHub', 'Resend', 'Gmail', 'Sentry', 'Have I Been Pwned', 'LiveKit', 'jsDelivr', 'Google AdMob', 'Google ML Kit']) expect(p, name).toContain(name)
    // Səsli dərs saytına ad və tələbə nömrəsi gedir (su nişanı): `public/lesson/redeem`.
    expect(p).toMatch(/adınız və tələbə nömrəniz dərsin üzərində su nişanı/)
  })
  it('adsız sayların müddəti təmizləmə funksiyası ilə eynidir (ADR 0020)', () => {
    const sql = readFileSync(join(migrations, '20261223000001_motivation_metrics.sql'), 'utf8')
    const days = /delete from public\.app_metrics where day < [^;]*- (\d+);/.exec(sql)?.[1]
    expect(allText('privacy')).toContain(`Adsız gündəlik saylar ${days} gün`)
  })
  it('telefon icazələri app.json ilə uyğundur: məkan və kontakt istənmir', () => {
    const app = JSON.parse(readFileSync(join(root, 'apps', 'app', 'app.json'), 'utf8')) as { expo: { android: { permissions: string[] } } }
    expect(app.expo.android.permissions.join(' ')).not.toMatch(/LOCATION|CONTACTS/)
    expect(allText('privacy')).toContain('məkan və kontakt icazələrini istəmir')
  })
  it('məxfilik mətni tətbiqin və Play-dəki tərtibatçının adını deyir, hesab silmə səhifəsi də (Play tələbi)', () => {
    for (const s of [allText('privacy'), LEGAL_EN.docs.privacy.sections[0]![1], t.delPage.lead, t.delPage.en]) {
      expect(s).toContain('Karyeram Accademy')
      expect(s).toContain('Qurban Huseynzada')
    }
    // Səhifədəki addımların düymə adları Hesab ekranındakı ilə eynidir.
    for (const s of [t.delPage.steps.join(' '), t.delPage.en]) { expect(s).toContain(t.profile.deleteBtn); expect(s).toContain('SİL') }
  })
  it('operator və e-poçt hər iki sənəddə var', () => {
    for (const doc of ['terms', 'privacy'] as const) {
      expect(allText(doc)).toMatch(/Qurban (Hüseynzadə|Huseynzade)/)
      expect(allText(doc)).toContain(LEGAL_EMAIL)
    }
  })
  it('yaş qaydası yalnız 18+: valideyn razılığı yoxdur', () => {
    const all = `${allText('terms')} ${allText('privacy')} ${t.onboarding.minorNote}`
    expect(all).toContain('18 yaşı tamam olanlar üçündür')
    expect(all).not.toMatch(/valideyn/i)
  })
})

describe('ingiliscə tərcümə azərbaycanca mətnlə uyğundur', () => {
  const nums = (s: string) => (s.match(/\d+/g) ?? []).sort()
  const urls = (s: string) => (s.match(/https:\/\/[^\s,]+|\/account-delete|[\w.]+@[\w.]+\w/g) ?? []).map((u) => u.replace(/\.$/, '')).sort()
  const NAMES = ['Supabase', 'Cloudflare', 'GitHub', 'Resend', 'Gmail', 'SMS', 'Sentry', 'Have I Been Pwned', 'LiveKit', 'jsDelivr', 'AdMob', 'ML Kit', 'SDK', 'IMEI', 'QR', 'PG', 'Google Play', 'App Store', 'Karyeram Accademy']
  for (const doc of ['terms', 'privacy'] as const) {
    it(`${doc}: bölmələr, rəqəmlər, ünvanlar və xidmət adları eynidir`, () => {
      const az = t.legal.docs[doc]!.sections, en = LEGAL_EN.docs[doc].sections
      expect(en.length).toBe(az.length)
      az.forEach(([h, a], i) => {
        const [title, e] = en[i]!
        expect(nums(e), `${h} / ${title}: rəqəmlər`).toEqual(nums(a))
        expect(urls(e), `${h} / ${title}: ünvanlar`).toEqual(urls(a))
        for (const n of NAMES) expect(e.includes(n), `${h} / ${title}: ${n}`).toBe(a.includes(n))
      })
    })
    it(`${doc}: ingiliscə surət docs/legal-dadır`, () => {
      const md = readFileSync(join(root, 'docs', 'legal', `${doc}-${LEGAL_VERSION}.en.md`), 'utf8')
      expect(md).toContain(LEGAL_EN.note)
      for (const [h, b] of LEGAL_EN.docs[doc].sections) { expect(md).toContain(`## ${h}`); expect(md).toContain(b) }
    })
  }
  it('versiya eynidir, uyğunsuzluqda azərbaycanca mətn əsasdır', () => {
    expect(LEGAL_EN.version).toContain(LEGAL_VERSION)
    expect(LEGAL_EN.note).toContain('Azerbaijani version shall prevail')
  })
})
