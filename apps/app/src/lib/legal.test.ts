/**
 * Hüquqi mətnlərin versiyası (Yayım auditi D-902): tətbiqdə göstərilən versiya bazadakı cari `legal_documents`
 * versiyası ilə eyni olmalıdır, mətnin surəti `docs/legal/`-da saxlanmalıdır. Reklam qaydasının rəqəmləri `ads.ts` ilə
 * eyni olmalıdır (D-901), yaş qaydası hər yerdə 18+ (D-904).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LEGAL_EMAIL, LEGAL_VERSION, t } from '../i18n/az'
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
  it('məlumat gedən hər xidmət məxfilik mətnində adla yazılıb (ADR 0018, 0020, 0021)', () => {
    const p = allText('privacy')
    for (const name of ['Supabase', 'Cloudflare', 'GitHub', 'Resend', 'Gmail', 'Sentry', 'Have I Been Pwned', 'LiveKit', 'Google AdMob']) expect(p, name).toContain(name)
    // Səsli dərs saytına ad və tələbə nömrəsi gedir (su nişanı): `public/lesson/redeem`.
    expect(p).toMatch(/adınız və tələbə nömrəniz dərsin üzərində su nişanı/)
  })
  it('adsız sayların müddəti təmizləmə funksiyası ilə eynidir (ADR 0020)', () => {
    const sql = readFileSync(join(migrations, '20261223000001_motivation_metrics.sql'), 'utf8')
    const days = /delete from public\.app_metrics where day < [^;]*- (\d+);/.exec(sql)?.[1]
    expect(allText('privacy')).toContain(`Adsız gündəlik saylar ${days} gün`)
  })
  it('operator və e-poçt hər iki sənəddə var', () => {
    for (const doc of ['terms', 'privacy'] as const) {
      expect(allText(doc)).toContain('Qurban Huseynzada')
      expect(allText(doc)).toContain(LEGAL_EMAIL)
    }
  })
  it('yaş qaydası yalnız 18+: valideyn razılığı yoxdur', () => {
    const all = `${allText('terms')} ${allText('privacy')} ${t.onboarding.minorNote}`
    expect(all).toContain('18 yaşı tamam olanlar üçündür')
    expect(all).not.toMatch(/valideyn/i)
  })
})
