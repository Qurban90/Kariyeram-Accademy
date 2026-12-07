---
status: active
phase: 1
owner: orchestrator
updated: 2026-12-07
---

# İşçi vəziyyəti

Əlaqəli: [[00-INDEX]], [[CONTRACTS]], [[DECISIONS]], [[PLAN-WAVE-1]], [[BUGS-ROOT-CAUSE]].

## Rollar

| Rol | Model | Nə edir |
| --- | --- | --- |
| Orkestrator | Fable 5.2 | Plan, kontrakt, brief, review, qapılar, birləşdirmə, `docs/vault/`, `docs/adr/`. Məhsul kodu yazmır |
| Worker A | Opus 5.5 (high) | Server, məlumat qatı, domen məntiqi, təhlükəsizlik, server testləri |
| Worker B | Antigravity Gemini 4 Neon (xhigh) | Ekranlar, komponentlər, dizayn sistemi, mətnlər, UI testləri. Yalnız öz worktree-sində yazır (`agy --mode accept-edits`); commit və yoxlamanı orkestrator edir ([[DECISIONS#Q1]]) |

## Fayl sahibliyi

Paralel işçilər eyni fayla toxunmur. Siyahıda olmayan fayl üçün işçi orkestratordan soruşur.

| Sahə | Sahib |
| --- | --- |
| `supabase/**` (migrasiya, funksiya, SQL testi, `config.toml`, `prod/`, `seed.sql`) | A |
| `packages/core/**` | A |
| `scripts/**`, `tests/integration/**`, `tests/load/**`, `tests/util/**` | A |
| `apps/app/src/lib/api.ts`, `queries.ts`, `auth.tsx`, `storage*.ts`, `supabase.ts`, yeni məlumat modulları (`guest.ts`, `social.ts`, `settings.ts`) | A |
| `docs/API.md`, `docs/DATABASE.md`, `docs/SECURITY.md`, `docs/REQUIREMENTS.md` | A |
| `apps/app/app/**` (bütün ekranlar və layoutlar) | B |
| `apps/app/src/components/**`, `src/room/**`, `src/theme.ts`, `src/i18n/az.ts` | B |
| `apps/app/src/lib/learning.ts`, `nav.ts`, `haptics.ts`, yeni UI məntiqi (`tour.ts`, `onboardingFlow.ts`) | B |
| `apps/app/app.json`, `apps/app/package.json`, `package-lock.json` | B (A yeni asılılığı orkestrator vasitəsilə istəyir) |
| `tests/e2e/**` | B |
| `docs/vault/**`, `docs/adr/**`, `CLAUDE.md`, `docs/AI_HANDOFF.md` | Orkestrator |

Kəsişmə qaydaları:
- A yeni xəta kodu əlavə edəndə mətnini özü yazmır: kodların siyahısını hesabatda verir, `az.ts`-ə B əlavə edir.
- Hər dalğada A əvvəlcə "kontrakt commit"-i verir (`api.ts`-də tipli funksiya imzaları, hələ server olmadan da tip yoxlamasından keçir). Bu commit hər iki worktree-yə birləşdirildikdən sonra paralel iş başlayır.
- Toxunulmayan sahələr (hər iki işçi üçün): `apps/app/src/school3d/**`, `app/live/**`, `app/teacher.tsx`, `app/admin.tsx`, `supabase/functions/_shared/live.ts`, `.github/**`.

## Worktree və budaqlar ([[DECISIONS#D-09]])

| Budaq | Worktree | Kim |
| --- | --- | --- |
| `karyeram/roadmap-9` (inteqrasiya; cari iş budağının ucundan) | `repo-review/` | Orkestrator |
| `karyeram/roadmap-9-backend` | `../kariyeram-wt/backend` | A |
| `karyeram/roadmap-9-ui` | `../kariyeram-wt/ui` | B |

2026-12-07-də yaradılıb. Hər qapıdan sonra işçi budaqları inteqrasiya budağına birləşdirilir və yenidən ondan başlayır.

## Yoxlama əmrləri (hər qapıda təzə çıxış)

| Əmr | Nəyi sübut edir | Bu kompüterdə |
| --- | --- | --- |
| `npm run typecheck` | Üç layihədə tip xətası yoxdur | işləyir (2026-12-07: keçdi) |
| `npm test` | Vahid testlər | işləyir (2026-12-07: 151/151) |
| `npm run db:test` | SQL testləri (RLS, RPC) | PostgreSQL 17 PATH-a əlavə olunmaqla; hələ işə salınmayıb |
| `npm run test:int`, `npm run test:e2e` | İnteqrasiya, veb E2E | Docker yoxdur: işə salınmır ([[DECISIONS#Q8]]) |
| `npm run export:web -w apps/app` + daxili brauzer 390×844 | Veb yığımı açılır | işləyir; girişdən sonrakı ekranlar real OTP tələb edir |
| Sahibin telefonu | Klaviatura, kamera, bildiriş, native çökmə | yalnız sahib |

Lint əmri repoda yoxdur (`package.json`): qapılarda "lint" əvəzinə tip yoxlaması sayılır.

## Tapşırıqlar

| ID | Tapşırıq | Sahib | Status |
| --- | --- | --- | --- |
| T1 | Qeydiyyatda klaviatura inputları örtür | B | `#p0` planlaşdırılıb |
| T2 | Aktiv testdə su nişanı gizlənir | B (+ A: `SECURITY.md`) | `#p0` planlaşdırılıb |
| T3 | İnformatika dərsləri | A (yükləmə aləti) + B (boş vəziyyət) + orkestrator (real konspektlərin yüklənməsi, Q7) | `#p0` səbəb tapılıb; video hissəsi `#blocked` (A2) |
| T4 | Hook sualları → giriş → mini test → Paket | A + B | `#p1` kontrakt qaralaması; Paket ekranı `#blocked` (A1), mini testin yeri (A3) |
| T5 | Sadələşdirmə + 3 addımlı tur | B + A | `#p1` kontrakt qaralaması |
| T6 | Ümumi sual sayının çıxarılması | B | `#p1` planlaşdırılıb (D-03) |
| T7 | Sosial bülleten (dostların nailiyyətləri, like, yorum, şikayət, bloklama) | A + B | `#p2` kontur |
| T8 | Profil (yuxarı sol künc), dostluq sorğusu, QR, paket nişanı | A + B | `#p2` kontur |
| T9 | Ayarlar | A + B | `#p2` kontur; giriş üsulları Q5 qiymətləndirməsini gözləyir |

## Qapılar

| Qapı | Şərt | Status |
| --- | --- | --- |
| Gate 0 | Sahib planı və Q1–Q8-i təsdiqləyir | keçdi (2026-12-07; açıq qalan: A1, A2, A3) |
| Gate 1 | Kod review, sadələşdirmə, təzə yoxlama çıxışı, T1 üçün telefon yoxlaması siyahısı | — |
| Gate 2 | Dizayn tənqidi, əlçatanlıq, kod review, yoxlama | — |
| Gate 3 | Təhlükəsizlik auditi, əlçatanlıq, QA, tam yoxlama, budaqların birləşdirilməsi | — |

## Jurnal

- 2026-12-07 · Faza 0 kəşfi: backend (Opus 5.5), mobil UI (Gemini 4 Neon XHigh, `agy --mode plan`), SDK sənədləri (Expo SDK 58 səhifələri). T3-ün səbəbi istehsal bazasından təsdiqləndi. Vault yaradıldı. Kod dəyişikliyi yoxdur.
- 2026-12-07 · Gate 0: sahib cavab verdi ([[DECISIONS]]). Mağaza ödənişi, hook-dan sonra giriş, iki tərəfli dostluq, profil yuxarı sol küncdə, sosial defolt açıq. Dalğa 1 başladı.
