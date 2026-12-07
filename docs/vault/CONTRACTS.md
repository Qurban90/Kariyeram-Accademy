---
status: draft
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

## Dalğa 2 `draft` (Gate 1-dən sonra dondurulur; Paket ekranı [[DECISIONS#A1]] cavabını gözləyir)

Sahibin qərarlarına əsaslanır: [[DECISIONS#Q2]], [[DECISIONS#Q3]], [[DECISIONS#S1]].

### T4 · Hook sualları və sinxronizasiya

Lokal açarlar (`secureStorage`):

| Açar | Dəyər |
| --- | --- |
| `karyeram.hooks` | `{ goal: 'dq' \| 'magistr' \| 'both', dailyMinutes: 10 \| 20 \| 40, level: 'new' \| 'some' \| 'strong', at: ISO }` |
| `karyeram.welcome.seen` | `'1'` (hook ekranı bir dəfə göstərilir) |

Axın: `/welcome` (girişsiz açıq, hook sualları, "Keç" var) → `/sign-in` (OTP) → `/onboarding` (razılıqlar, `account/consent`) → `onboarding/complete` (hook cavabları hesaba yazılır, lokal açar silinir) → mini səviyyə testi (`diagnostic/start`, [[DECISIONS#A3]]) → nəticə → Paket ekranı → Əsas.

Yeni marşrutlar (hər ikisi giriş və razılıq tələb edir):

| Marşrut | Gövdə | Cavab | Qayda |
| --- | --- | --- | --- |
| `onboarding/complete` | `hooks: { goal, dailyMinutes, level } \| null` | `{ onboarding_done_at }` | Bir tranzaksiya, idempotent: təkrar çağırış ilk yazılmış dəyəri saxlayır və eyni cavabı qaytarır |
| `diagnostic/start` | `device` | `{ session_id, total, subjects: string[] }` | Dərc olunmuş sualı olan hər fəndən 1 sual; sessiya rejimi `diagnostic`; mövcud `question/next`, `answer`, `session/finish` ilə davam edir |

Sxem (əlavə): `profiles.onboarding_done_at timestamptz null`, `profiles.study_prefs jsonb null` (`goal`, `dailyMinutes`, `level`); `test_sessions.mode`-a `diagnostic` dəyəri.

Qaydalar:
- Mövcud istifadəçi: migrasiya `onboarded_at` dolu olan hər profilə `onboarding_done_at = onboarded_at` yazır; onlar `/welcome`, mini test və Paket ekranına düşmür.
- Hook cavabı olmayan (atlamış) istifadəçi üçün `hooks: null` göndərilir; `onboarding_done_at` yenə yazılır.
- Şəbəkə xətası: lokal açar silinmir, növbəti açılışda təkrar göndərilir (itki yoxdur).

### T4 · Paket ekranı (mağaza ödənişi) `#blocked` ([[DECISIONS#A1]])

Kontur: mağaza alışı klientdə (`react-native-purchases` və ya `expo-iap`, Worker A rəsmi sənədlə seçir), alışın təsdiqi serverdə (mağaza bildirişi → Edge funksiya → `enrollments`, `source = 'store'`). Klient heç vaxt özü abunə yazmır. `code/redeem` marşrutu serverdə qalır, tətbiqdəki kod ekranı çıxarılır. Paket nişanı üçün `profile` cavablarında `premium: boolean` (aktiv `enrollments` sətrindən hesablanır).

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
