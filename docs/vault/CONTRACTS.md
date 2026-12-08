---
status: frozen-w2
phase: 1
owner: orchestrator
updated: 2026-12-07
---

# Kontraktlar

Qayda: paralel UI və backend işi yalnız dondurulmuş (`frozen`) bölmə üzərində gedir. Dondurulmuş bölmə dəyişmək üçün orkestratora qayıdılır; işçi özü dəyişmir. Bütün dəyişikliklər əlavədir: mövcud sütun silinmir və ya adı dəyişmir.

Əlaqəli: [[DECISIONS]], [[AGENT_STATE]], [[PLAN-WAVE-1]].

## Dəyişməyən əsaslar (mövcud koddan)

- Marşrut: `POST {SUPABASE_URL}/functions/v1/api/<marşrut>`; başlıqlar `Authorization: Bearer <JWT>`, `apikey`, `x-app-version`. İstifadəçi ID-si gövdədən götürülmür.
- Xəta: `{ "error": "<kod>", "requestId": "<id>" }`; kodların mətni `apps/app/src/i18n/az.ts`.
- Yazı yalnız `security definer` RPC ilə, yalnız `service_role` icra edir. Klient RLS ilə yalnız oxuyur.
- Migrasiya adı `YYYYMMDDNNNNNN_ad.sql`, yalnız irəli. SQL testi `supabase/tests/NN_ad.test.sql` (`begin … tests.ok(...) … rollback`).
- Yeni marşrutun klient funksiyası `apps/app/src/lib/api.ts`-də, tipləri ilə birlikdə (sahibi Worker A). UI yalnız bu funksiyaları çağırır.

## Dalğa 1 `frozen`

Yeni marşrut və sxem dəyişikliyi yoxdur.

- **T1, T2:** yalnız klient.
- **T3:** mövcud kontrakt dəyişmir. `library_items(subject_id, title, kind text|pdf, free, topic_id)`, oxuma `useLibrary(subject)`, yazı `staff/library/add` (`subject, title, kind, free, body?, path?, bytes?`). Əlavə olunan yalnız toplu yükləmə skriptidir (`scripts/import-library.mts`, sual idxalı ilə eyni üslub: `--dry-run`, `--sql <fayl>`); repoya məzmun yazılmır.
- **UI ↔ data razılaşması (T3):** "Öyrən" boşdursa `Empty testID="learn-empty"`; "Özünü yoxla"da mövzu yoxdursa `Empty testID="check-empty"`. Mövcud `testID`-lər dəyişmir.

## Dalğa 2 `frozen` (2026-12-08; alış hissəsi mağaza hesablarını gözləyir)

Sahibin qərarlarına əsaslanır: [[DECISIONS#Q2]], [[DECISIONS#Q3]], [[DECISIONS#S1]].

### T4 · Hook sualları, girişsiz səviyyə testi və sinxronizasiya

Lokal açarlar (`secureStorage`):

| Açar | Dəyər |
| --- | --- |
| `karyeram.hooks` | `{ goal: 'dq' \| 'magistr' \| 'both', dailyMinutes: 10 \| 20 \| 40, level: 'new' \| 'some' \| 'strong', at: ISO }` |
| `karyeram.diag` | `{ items: { question: uuid, chosen: 0..5 \| null, ms: number }[], at: ISO }` |
| `karyeram.welcome.seen` | `'1'` (qarşılama axını bir dəfə göstərilir) |

Axın: `/welcome` (girişsiz açıq; hook sualları, "Keç" var) → girişsiz mini səviyyə testi (hər fəndən 1 sual) → nəticə ekranı → `/sign-in` (OTP) → `/onboarding` (razılıqlar, `account/consent`) → `onboarding/complete` (hook cavabları və test cavabları bir çağırışla hesaba yazılır, lokal açarlar silinir) → Paket ekranı (yalnız `store_enabled` açıqdırsa) → Əsas.

Girişsiz marşrutlar (istifadəçi JWT-si tələb olunmur; klient `apikey` və `Authorization: Bearer <anon açar>` göndərir, çünki funksiyada `verify_jwt = true` qalır; IP üzrə limit: dəqiqədə 10, gündə 100; yalnız IP-nin duzlu heşi saxlanır):

| Marşrut | Gövdə | Cavab | Qayda |
| --- | --- | --- | --- |
| `public/diagnostic` | yoxdur | `{ items: { question: uuid, subject: string, subject_name: string, stem: string, options: string[] }[] }` | Dərc olunmuş və `diagnostic = true` işarəli sualı olan hər fəndən təsadüfi 1 sual. Düzgün cavab və izah **yoxdur** |
| `public/diagnostic/answer` | `question: uuid, chosen: 0..5 \| null` | `{ correct: boolean, correct_index: number, explanation: string \| null }` | Yalnız `diagnostic = true` suallar üçün; başqa sual `404 not_found` |

Girişli marşrut (razılıqdan sonra):

| Marşrut | Gövdə | Cavab | Qayda |
| --- | --- | --- | --- |
| `onboarding/complete` | `hooks: { goal, dailyMinutes, level } \| null`, `diagnostic: { question: uuid, chosen: 0..5 \| null, ms: number }[] \| null` | `{ onboarding_done_at, diagnostic: { total: number, correct: number, bySubject: { subject: string, correct: boolean }[] } \| null }` | Bir tranzaksiya, idempotent (təkrar çağırış ilk yazılanı saxlayır və eyni cavabı qaytarır). Server cavabları özü yoxlayır; `diagnostic` olmayan sual, təkrarlanan sual və 10-dan çox element `400 bad_diagnostic` |

Müəllim marşrutu (rəydən sonra kontrakta əlavə olundu, 2026-12-08): `staff/question/diagnostic` `{ question: uuid, on: boolean }` → `{ id, diagnostic }`; yalnız müəllim/admin (MFA qaydası digər `staff/*` marşrutları ilə eyni), audit; yalnız dərc olunmuş sual (`409 not_published`), fənn başına ən çox 20 (`409 diagnostic_pool_full`). Əlavə xəta kodları: `400 bad_hooks`, `400 bad_chosen`, `400 bad_diagnostic`.

Sxem (əlavə): `questions.diagnostic boolean not null default false` (+ qismən indeks), `profiles.onboarding_done_at timestamptz null`, `profiles.study_prefs jsonb null`, `profiles.diagnostic_result jsonb null`, `app_config.store_enabled boolean not null default false`.

Qaydalar:
- Mövcud istifadəçi: migrasiya `onboarded_at` dolu olan hər profilə `onboarding_done_at = onboarded_at` yazır; onlar `/welcome`-ə və Paket ekranına düşmür.
- Mövcud hesabın e-poçtu ilə girən qonaq: `onboarding_done_at` artıq doludur, lokal qonaq məlumatı atılır, onboarding təkrarlanmır.
- Atlamış istifadəçi üçün `hooks: null`, `diagnostic: null`; `onboarding_done_at` yenə yazılır.
- Şəbəkə xətası: lokal açarlar silinmir, növbəti açılışda təkrar göndərilir (itki yoxdur).
- Girişsiz marşrutlar `questions` RLS-ini dəyişmir: oxu `service_role` ilə Edge funksiyada, yalnız `diagnostic` sualları ([[DECISIONS#A3]], ADR 0011).

### T4 · Paket tabı və profil nişanı ([[DECISIONS]] H2, S1)

Dalğa 2-də: `(tabs)/pack` cari vəziyyəti göstərir (pulsuz mərhələ və ya aktiv paket: `enrollments` + `app_config.free_access`) və pulsuz/paket müqayisəsini; kod sahəsi və alış düyməsi yoxdur. Yuxarı sol küncdəki profil şəkli `testID="avatar-button"` ilə `/profile`-ə aparır; aktiv paketi olan istifadəçidə nişan (`testID="premium-badge"`) görünür. `premium` klientdə mövcud `useEnrollments()` nəticəsindən hesablanır (aktiv `access_until` > indi), `free_access` nişan vermir.

### T4 · Mağaza ödənişi `#blocked` ([[DECISIONS#A1]])

Kontur: mağaza alışı klientdə (`react-native-purchases` və ya `expo-iap`, Worker A rəsmi sənədlə seçir), alışın təsdiqi serverdə (mağaza bildirişi → Edge funksiya → `enrollments`, `source = 'store'`). Klient heç vaxt özü abunə yazmır. Mağaza hesabları açılana qədər alış düyməsi yazılmır və `store_enabled = false` ikən ekran axında göstərilmir. `code/redeem` marşrutu serverdə qalır, tətbiqdəki kod ekranı çıxarılır. Paket nişanı üçün profil cavablarında `premium: boolean` (aktiv `enrollments` sətrindən serverdə hesablanır).

### T5 · Tur statusu

| Marşrut | Gövdə | Cavab |
| --- | --- | --- |
| `account/tour` | `done: boolean` | `{ tour_done_at: ISO \| null }` |

Sxem: `profiles.tour_done_at timestamptz null`. Lokal açar `karyeram.tour.done` (`'1'`). Tur yalnız ikisi də boşdursa avtomatik açılır; "Təkrar izlə" `done: false` göndərir və lokal açarı silir. Tur hədəfləri `testID` ilə: `tab-subjects` (dərslər və testlər), `tab-feed` (Dalğa 3-ə qədər Əsasdakı `next-step`), `avatar-button` (yuxarı sol küncdəki profil şəkli).

### T6 · Mətnlər

Server dəyişmir. `az.ts` açarları `home.readinessSub`, `home.subjectSub`, `subjects.answered` bankın ümumi sayını göstərmir ([[DECISIONS#D-03]]). `progress` marşrutunun cavabı dəyişmir.

## Dalğa 3 `outline` (missiyaya görə Dalğa 3-ün əvvəlində Worker A dondurur)

Kontur [[DECISIONS]] Q4–Q6, S1, S2, D-07, D-08-ə əsaslanır.

Cədvəllər (yeni): `friendships(user_a, user_b, state pending|accepted, requested_by, created_at, accepted_at)` (cütə bir sətir), `feed_events(id, user_id, kind, payload jsonb, created_at)`, `feed_likes(event_id, user_id, created_at)`, `feed_comments(id, event_id, user_id, body ≤ 500, created_at, deleted_at)`, `user_blocks(blocker_id, blocked_id)`, `content_reports(id, reporter_id, target_kind, target_id, reason)`, `user_stats(user_id, solved, study_seconds, streak_current, streak_longest, last_active_day)`, `notifications(id, user_id, kind, payload, read_at, created_at)` (tətbiqdaxili; sonradan uzaq push üçün mənbə).

`profiles`-ə əlavə (hamısı `null` ola bilən və ya defoltlu): `username citext unique`, `avatar_path`, `is_private boolean default false`, `show_in_feed boolean default true`, `notify jsonb`.

Marşrutlar (ad və gövdə Worker A tərəfindən dəqiqləşdirilir): `profile/get`, `profile/search`, `profile/update`, `profile/avatar-url`, `friend/request`, `friend/respond` (`accept | decline`), `friend/remove`, `friends/list` (`friends | incoming | outgoing`), `feed/list` (açar-dəst səhifələmə: `before`), `feed/like` (toggle, `{ liked, count }`), `feed/comments`, `feed/comment`, `feed/comment/delete` (yalnız müəllif; əks halda `403 forbidden`), `report`, `block`, `settings/update`, `stats`, `notifications/list`, `notifications/read`.

Sərt qaydalar:
- Başqasının profili yalnız sütunu məhdud RPC ilə oxunur; `profiles` RLS-i genişləndirilmir (sətirdə `suspension_reason` var).
- Məxfilik serverdə tətbiq olunur: qapalı profilin statistikası və hadisələri dost olmayana qayıtmır; bloklanan tərəf sorğu göndərə, like və yorum yaza bilmir.
- Paket nişanı: cavablarda `premium: boolean`, serverdə hesablanır.
- QR məzmunu: `karyeram://u/<student_no>`; skaner yalnız `^karyeram://u/\d{1,9}$` qəbul edir, qalan hər şey "yanlış QR". Skan profil açır, oradan dostluq sorğusu göndərilir.
- Giriş üsulları (parol, biometrik): [[DECISIONS#Q5]] qiymətləndirməsindən sonra.
- Hesab silmə: mövcud `account/delete` (real silmə) yeni cədvəlləri kaskadla əhatə edir; yorumlar silinir.
