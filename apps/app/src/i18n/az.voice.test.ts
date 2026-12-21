/**
 * Tətbiqin səsi (Yayım auditi D-307, D-308, D-309): tələbəyə "sən" ilə müraciət olunur, ekranda yanlış iddia
 * və köhnə 3D məktəb sözləri, ingilis sözləri ("Chat", "host", "push") qalmır.
 * Hüquqi mətnlər (legal) və yalnız işçilərin gördüyü ekranlar (müəllim, admin, iki mərhələli qoruma) rəsmi "siz"də qalır.
 */
import { describe, expect, it } from 'vitest'
import { errors, t } from './az'

/**
 * Formatlayıcı funksiyanın mümkün nəticələri: funksiya bir neçə saxta arqument dəsti ilə ÇAĞIRILIR (mənbə mətni yox:
 * parametr adları və kod yoxlanmır, şərt qollarının hər ikisi görünür). Xəta atan çağırış atlanır.
 */
const DUMMY_ARGS: unknown[][] = [[1, 1, 1, 1], [5, 5, 5, 5], [0, 0, 0, 0], [true, true, true, true], [false, false, false, false],
  ['Aysel', 'Aysel', 'Aysel', 'Aysel'], ['Aysel', 3, 'Aysel', 'Aysel'], [null, null, null, null]]
function outputs(fn: (...a: unknown[]) => unknown): string[] {
  const out = new Set<string>()
  for (const args of DUMMY_ARGS) {
    try {
      const r = fn(...args)
      if (typeof r === 'string') out.add(r)
    } catch { /* bu arqument növü bu funksiyaya uyğun deyil */ }
  }
  return [...out]
}

/** Obyektin bütün mətnləri yolu ilə birlikdə; funksiyalar çağırılır, nəticələri yoxlanır. */
function leaves(o: unknown, path: string, out: [string, string][] = []): [string, string][] {
  if (typeof o === 'string') out.push([path, o])
  else if (typeof o === 'function') for (const s of outputs(o as (...a: unknown[]) => unknown)) out.push([`${path}()`, s])
  else if (Array.isArray(o)) o.forEach((x, i) => leaves(x, `${path}[${i}]`, out))
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) leaves(v, `${path}.${k}`, out)
  return out
}

const all = [...leaves(t, 't'), ...leaves(errors, 'errors')]

describe('yoxlamanın özü', () => {
  it('formatlayıcılar çağırılır, mənbə mətni yoxlanmır', () => {
    expect(all.filter(([p]) => p.endsWith('()')).length).toBeGreaterThan(100)
    expect(all.some(([, s]) => s.includes('=>'))).toBe(false)
    // Hər iki şərt qolu: "Cəmi N sual qalıb" (n <= 3) və "Hələ N sual var" (n > 3).
    const lead = all.filter(([p]) => p === 't.leave.lead()').map(([, s]) => s)
    expect(lead.some((s) => s.startsWith('Cəmi'))).toBe(true)
    expect(lead.some((s) => s.startsWith('Hələ'))).toBe(true)
  })
})

/**
 * "Siz" forması. Əvəzlik: siz, sizə, sizi, sizin, sizdən, sizdə, sizlə, sizinlə, sizcə, sizlər.
 * Şəkilçi: -nız/-niz/-nuz/-nüz (+hal şəkilçisi): "adınız", "edirsiniz", "oldunuz", "silsəniz" (şərt), "görməyəcəksiniz".
 */
const PRONOUN = /(?<!\p{L})siz(ə|i|in|dən|də|lə|inlə|cə|lər|ləri|lərə)?(?!\p{L})/giu
const SUFFIX = /\p{L}+(nız|niz|nuz|nüz)(ın|in|un|ün|a|ə|ı|i|u|ü|da|də|dan|dən|la|lə|dır|dir|dur|dür)?(?!\p{L})/giu
/** Cəm əmr forması (şəkilçi ilə tutmaq olmur: "-ın/-in" yiyəlik halı ilə eynidir): tanınmış fellər və inkar "-mayın/-məyin". */
const IMPERATIVE = /(?<!\p{L})(edin|olun|yazın|seçin|keçin|basın|bildirin|başlayın|başladın|qayıdın|yeniləyin|yoxlayın|gözləyin|saxlayın|baxın|göndərin|verin|bağlayın|açın|silin|söndürün|kopyalayın|sıxışdırın|bölün|toxunun|qoşun|qoşulun|\p{L}+(?:mayın|məyin))(?!\p{L})/giu
/** "Siz" formasına bənzəyən, amma olmayan söz kökləri (bilinən yanlış tutmalar): "yalnız", "dəniz(i, də…)". */
const NOT_PLURAL = ['yalnız', 'dəniz']

/** Yalnız müəllim və admin ekranlarının bölmələri ("siz" qalır). */
const STAFF_SECTIONS = ['t.teacher', 't.admin', 't.mfa']
/** Qarışıq bölmələrdə yalnız işçilərin gördüyü açarlar ("siz" qalır): şkafa konspekt əlavə etmə, canlı dərsi aparan, bildiriş növbəsi. */
const STAFF_KEYS = [
  't.library.add', 't.library.title', 't.library.body', 't.library.freeToggle', 't.library.pickPdf', 't.library.picked',
  't.library.tooBig', 't.library.uploaded', 't.library.remove', 't.library.removeTitle', 't.library.removeLead',
  't.library.needSubject', 't.library.needTitle', 't.library.needBody', 't.library.needFile',
  't.live.create', 't.live.form', 't.live.durationBad', 't.live.venueNoSubject', 't.live.onlyHostNote',
  't.report.staffTitle', 't.report.staffNone', 't.report.staffCount', 't.report.fixed', 't.report.rejected',
  'errors.diagnostic_pool_full', 'errors.live_partial_failure',
]
/** Hüquqi mətnlər: rəsmi "siz"də qalır (sahibin qərarı). */
const LEGAL = ['t.legal.docs']
/**
 * İki tərəfə birlikdə müraciət (dostluq, blok): burada "siz" = "sən və o", tək şəxsə hörmət forması deyil.
 * Yeni açar bura yalnız məna həqiqətən iki tərəfli olanda əlavə olunur.
 */
const DUAL_PLURAL = new Set([
  't.friends.badgeFriend', 't.friends.since()', 't.friends.nowFriends', 't.friends.acceptedA11y()', 't.friends.removeBody',
  't.profile.blockedSub', 't.abuse.blockBody',
])

const under = (p: string, prefixes: string[]) =>
  prefixes.some((s) => p === s || p === `${s}()` || p.startsWith(`${s}.`) || p.startsWith(`${s}[`))

/** Mətndəki "siz" formaları (bilinən yanlış tutmalar çıxılmış). */
function pluralForms(s: string): string[] {
  const hits = [...s.matchAll(PRONOUN), ...s.matchAll(SUFFIX), ...s.matchAll(IMPERATIVE)].map((m) => m[0])
  return hits.filter((w) => !NOT_PLURAL.some((root) => w.toLocaleLowerCase('az').startsWith(root)))
}

describe('D-307: tələbəyə "sən" ilə müraciət', () => {
  // Hamısı yoxlanır (opt-out): yalnız işçi bölmələri/açarları, hüquqi mətnlər və iki tərəfli açarlar çıxılır.
  const student = all.filter(([p]) => !under(p, STAFF_SECTIONS) && !under(p, STAFF_KEYS) && !under(p, LEGAL) && !DUAL_PLURAL.has(p))

  it('tələbə mətnlərində "siz" forması yoxdur', () => {
    const bad = student.flatMap(([p, s]) => {
      const words = pluralForms(s)
      return words.length ? [`${p}: ${words.join(', ')}`] : []
    })
    expect(bad).toEqual([])
  })

  it('nümunə üzərində: tutması lazım olanı tutur, yanlış tutmur', () => {
    for (const s of ['Sizə kod göndərdik.', 'Sizinlə əlaqə saxlayacağıq.', 'Adınız görünmür.', 'Səhifəni yeniləyin.', 'Kodu heç kimə göstərməyin.',
      'Hesabı silsəniz, geri qaytarılmır.', 'Sizdə yeni bildiriş var.', 'Söz vermək üçün bunu söndürün.']) {
      expect(pluralForms(s), s).not.toEqual([])
    }
    for (const s of ['Yalnız Azərbaycan nömrələri.', 'Kaspi dənizi', 'Sualın izahı', 'Testin nəticəsi', 'Hesabını sil.', 'Bunu söndür.']) {
      expect(pluralForms(s), s).toEqual([])
    }
  })

  it('istisna siyahıları köhnəlmir: hər açar mövcuddur', () => {
    const paths = [...new Set(all.map(([p]) => p))]
    for (const k of DUAL_PLURAL) expect(paths.includes(k), k).toBe(true)
    for (const k of [...STAFF_KEYS, ...STAFF_SECTIONS, ...LEGAL]) expect(paths.some((p) => under(p, [k])), k).toBe(true)
  })

  it('canlı dərsdə tələbəyə gedən bildirişlər "sən" formasındadır', () => {
    expect(t.live.youCanSpeak).toBe('Sənə söz verildi: mikrofonu aça bilərsən.')
    expect(t.live.removed).toBe('Dərsdən çıxarıldın.')
    expect(t.live.you).toBe('Sən')
  })
})

describe('D-308: ekranda yanlış iddia yoxdur', () => {
  it('giriş ekranındakı cümlədə sabit rəqəm və "konspekt" vədi yoxdur', () => {
    expect(t.auth.value).not.toMatch(/\d/)
    expect(t.auth.value).not.toMatch(/konspekt/i)
  })
  it('server xətası "xəbərdarıq" demir (xəta izləmə yoxdur)', () => {
    expect(errors.internal).not.toMatch(/xəbərdar/i)
    expect(errors.internal).toMatch(/yenidən cəhd et\./)
  })
})

describe('D-309: köhnə məktəb sözləri və ingilis sözləri', () => {
  it('"Chat", "host", "push" sözləri ekranda yoxdur', () => {
    // Şəkilçili formalar da ("chatda", "hostun", "pushlar"); "hostinq" ayrı sözdür və tutulmur.
    const EN = /(?<!\p{L})(chat|host|push)(a|ə|ı|i|u|ü|da|də|dan|dən|ın|in|un|ün|la|lə|lar|lər|dır|dir)?(?!\p{L})/iu
    expect(EN.test('Chatda yaz')).toBe(true)
    expect(EN.test('hostun səsi')).toBe(true)
    expect(EN.test('hostinq xidməti')).toBe(false)
    const bad = all.filter(([, s]) => EN.test(s)).map(([p]) => p)
    expect(bad).toEqual([])
  })
  it('işlənən ekranlarda 3D məktəbin sözləri yoxdur', () => {
    // Funksiyaların nəticələri də daxil (JSON.stringify funksiyaları atır).
    const text = all.filter(([p]) => under(p, ['t.system', 't.auth', 't.onboarding', 'errors.maintenance'])).map(([, s]) => s).join('\n')
    expect(text.length).toBeGreaterThan(500)
    for (const w of ['Məktəbə qayıt', 'Məktəbə daxil', 'məktəbə qayıd', 'Sinif jurnal', 'məktəb rəhbərliyi', 'Məktəbdə', 'Məktəb qısa', 'otaq tapılmadı', 'otaq bağlanıb']) {
      expect(text).not.toContain(w)
    }
  })
})
