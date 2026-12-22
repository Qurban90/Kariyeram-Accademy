/**
 * Mock E2E üçün demo məzmun. Repo açıqdır: burada real sual, konspekt və ya sir YOXDUR.
 * Hər mətn `[DEMO]` ilə başlayır; suallar mənasız nümunədir, heç bir imtahan bankından götürülməyib.
 */

/** Sabit UUID (server mövzu ID-lərini UUID kimi yoxlayır; klient də UUID gözləyə bilər). */
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const SUBJECTS = [
  { id: 'informatika', name: '[DEMO] İnformatika', sort: 1 },
  { id: 'qanun', name: '[DEMO] Qanunvericilik', sort: 2 },
]

export const TOPICS = [
  { id: uid(101), subject_id: 'informatika', name: '[DEMO] Mövzu A', sort: 1, free: true },
  { id: uid(102), subject_id: 'informatika', name: '[DEMO] Mövzu B', sort: 2, free: true },
  { id: uid(201), subject_id: 'qanun', name: '[DEMO] Mövzu C', sort: 1, free: true },
  { id: uid(202), subject_id: 'qanun', name: '[DEMO] Mövzu D', sort: 2, free: true },
]

/** Hər mövzuya 3 sual. `answer`: düzgün variantın bankdakı indeksi (klientə yalnız cavabdan sonra gedir). */
export const QUESTIONS = TOPICS.flatMap((tp, ti) =>
  [1, 2, 3].map((k) => {
    const n = ti * 3 + k
    return {
      id: uid(1000 + n),
      topic_id: tp.id,
      subject_id: tp.subject_id,
      stem: `[DEMO] Nümunə sual ${n}: hansı variant "${k}" nömrəli işarəni göstərir?`,
      options: [`[DEMO] Variant ${n}-1`, `[DEMO] Variant ${n}-2`, `[DEMO] Variant ${n}-3`, `[DEMO] Variant ${n}-4`],
      answer: (n + 1) % 4,
      level: ((n % 3) + 1),
      trap: n % 5 === 0,
      explanation: `[DEMO] İzah ${n}: düzgün cavab nümunə üçün seçilib.`,
      option_explanations: [0, 1, 2, 3].map((i) => `[DEMO] Variant ${n}-${i + 1} haqqında qısa qeyd.`),
      law_ref: tp.subject_id === 'qanun' ? `[DEMO] Maddə ${n}` : null,
    }
  }),
)

/**
 * Parollu demo hesab (parolla giriş yolu üçün). Ünvan `.invalid` domenindədir (RFC 2606: heç vaxt real olmur),
 * parol yalnız saxta backend-in yaddaşındadır. Parol qəsdən aşağı entropiyalıdır ki, gitleaks (`generic-api-key`, entropiya
 * həddi 3.5) onu sir saymasın.
 */
export const DEMO_PASSWORD_USER = { email: 'demo.parol@karyeram-e2e.invalid', password: 'demo-demo-2026', name: '[DEMO] Parol Tələbə' }
/** Parolu olmayan, parol addımından əvvəl açılmış demo hesab (`created_at` = `since`): könüllü təklif və köhnə sessiya yolu. */
export const DEMO_OLD_USER = { email: 'demo.kohne@karyeram-e2e.invalid', password: null, name: '[DEMO] Köhnə Tələbə', since: '2026-11-20T10:00:00.000Z' }
/** Yeni qoyulan demo parollar (qaydalara uyğun, aşağı entropiyalı). `pwned` saxta "sızmış" siyahıdadır. */
export const DEMO_PASSWORDS = { fresh: 'mavi gemi 27', next: 'mavi gemi 83', pwned: 'sari gemi 27' }
