# Verilənlər bazası

Migrasiyalar (`supabase/migrations`), ardıcıllıqla:

| Fayl | Məzmun |
| --- | --- |
| `20261103000001_core.sql` | Profil, fənn, mövzu, sual, abunə, kod, cihaz, test sessiyası, cavab, baxış, FSRS kartı, gündəlik, audit; köməkçi funksiyalar; qorunan sual RPC-ləri; RLS |
| `20261104000001_accounts_live.sql` | Profil trigger-i, hüquqi sənədlər və razılıqlar, hesab silmə/ixrac, məkanlar, canlı sessiyalar, iştirakçılar, əllər, chat, webhook hadisələri və RPC-ləri |
| `20261104000002_realtime_client_events.sql` | `live_chat` Realtime nəşri, `report_client_event` |
| `20261104000003_finish_idempotent.sql` | `finish_session` təkrar çağırışda `already: true` |
| `20261104000004_staff.sql` | `staff_create_codes`, `staff_set_question_status` (audit ilə) |
| `20261104000005_item_analysis.sql` | `staff_item_responses` (sual analizi üçün anonim xam məlumat) |
| `20261104000007_bugfixes.sql` | İmtahan vaxtı aşımı, canlı dərs uzanması, gecikmiş webhook düzəlişləri |
| `20261104000008_questions_readonly_staff.sql` | Müəllim `questions`-ı REST ilə yalnız oxuyur |
| `20261104000009_session_rate_limit.sql` | Saatda 60 test sessiyası |
| `20261104000010_staff_more.sql` | `staff_list_codes`, `staff_revoke_code`, `staff_diary_add` |
| `20261104000011_library.sql` | Konspekt şkafı: `library_items`, `library_bodies` (klientə bağlı), `library_open`, `staff_library_add/delete`, şəxsi `library` bucket-i |
| `20261104000006_honor_board.sql` | `profiles.show_on_board`, `set_board_visibility`, `board_rows`, `_short_name` |
| `20261104000012_admin.sql` | `is_admin`, dayandırılmış müəllim `is_staff` deyil; `admin_find_users` (maskalı əlaqə), `admin_suspend/unsuspend`, `admin_set_role` (yalnız tələbə ↔ müəllim), `admin_audit` (açar-dəst səhifələmə) |
| `20261104000014_pdf_stamp.sql` | PDF limiti 15 MB (bucket), `library_open`-a tələbə üçün gündə 200 açılış limiti |
| `20261104000015_staff_mfa.sql` | `app_config.staff_mfa_required`, `_staff_aal_ok()`, sual bankında məhdudlaşdırıcı RLS siyasəti (aal2), `admin_set_config` yeni parametrlə |
| `20261120000001_security_hardening.sql` | `test_sessions.total` sütunu + sütun-səviyyəli SELECT (seed/question_ids klientə bağlı), `answers` klient oxunuşu bağlı, `private.perm_secret` ilə server variant permutasiyası, `answers.server_ms` (viewed_at-dan), MFA defolt açıq (fail-closed), dayandırma yoxlamaları (library/board/client_event), `staff_library_delete` yalnız yaradan/admin, `live_set_role` only_host_audio-ya uyğun, `srs_apply` (CAS), yol prefiksi dəqiq müqayisə, qlobal kod limiti |
| `20261208000001_onboarding_diagnostic.sql` | Dalğa 2: `questions.diagnostic` (+ qismən indeks `questions_diagnostic`), `profiles.onboarding_done_at/study_prefs/diagnostic_result/tour_done_at`, `app_config.store_enabled`; razılıq vermiş mövcud istifadəçilərə `onboarding_done_at = onboarded_at`; `public_rate_hits` (mənbə başına gündə bir sətir, yalnız heş açar) və `public_rate_days` (gündəlik yeni mənbə sayğacı); ALTER-lər `lock_timeout = 5s` ilə; RPC-lər `public_rate_take`, `diagnostic_items`, `diagnostic_check`, `complete_onboarding`, `set_tour_done`, `staff_set_question_diagnostic`; `maintenance_cleanup` limit sayğaclarını da silir. Hamısı əlavədir və təkrar tətbiq oluna bilir (DB testi 17) |
| `20261104000013_scale.sql` | Çatışmayan xarici açar indeksləri, `maintenance_cleanup` (saxlama siyasəti, pg_cron ilə gündəlik), `app_config` (minimum versiya, texniki iş), `admin_set_config` |
| `20261220000002_srs_batch.sql` | D-205: `cards_of(p_student, p_questions uuid[])` və `srs_apply_batch(p_student, p_items jsonb)` — sınaq bitəndə kartlar 2 sorğu ilə oxunur/yazılır (CAS hər sətirdə, toqquşanlar qaytarılır); yalnız `service_role` |
| `20261222000001_mixed_subjects.sql` | Çoxfənli qarışıq test: `test_sessions.subject_ids`, `mixed_candidates`; `candidates_json` (1000 sətir həddi); yeni versiyalar: `create_session`, `finish_session`, `finished_today`, `board_rows`, `export_my_data` |
| `20261222000002_voiced_lessons.sql` | Səsli dərslər: `voiced_lessons` (15 dərs), `lesson_tickets` (birdəfəlik bilet, yalnız heş, klientə bağlı), `lesson_ticket_create`, `lesson_ticket_redeem`, `_lesson_access`, `_lesson_tickets_cleanup` (pg_cron); `_user_rate_keys` + `lesson_ticket`; `qanun` və `informatika` fənləri yoxdursa yaradılır |
| `20261222000010_fourteen_holes.sql` | "14 açıq" yoxlaması: RLS köməkçiləri (`_my_*`, `_staff_aal_ok`) `private` sxeminə; `question_views.id` əsas açar; `redeem_code` (`redeemed_at` də işlənmiş sayılır); `suspension_holds` + `_identity_hash`, yeni `prepare_account_deletion` və qeydiyyat triggeri; `streak_freeze_earn` (reklam söndürülübsə vermir); `_user_rate_keys` + `pw_check` |
| `20261223000001_motivation_metrics.sql` | `motivation_today`; `app_metrics` (adsız gündəlik sayğac), `record_app_metrics`, `admin_app_metrics`, `_app_metrics_cleanup` (pg_cron `karyeram-app-metrics`) |

## Prinsiplər

- Bütün yazma əməliyyatları `security definer` RPC-lərdir, yalnız `service_role` icra edir (`revoke execute ... from public, anon, authenticated`). Edge API istifadəçi ID-sini tokendən ötürür.
- Klient yalnız RLS ilə icazə verilən cədvəlləri **oxuyur** (siyahı: [API.md](API.md)).
- Vaxt qaydaları Bakı vaxtı ilə (`_day_start()`).
- Hesab silinəndə: profil kaskadla silinir; istifadə olunmuş kodlar, sual müəllifliyi, gündəlik müəllifliyi `on delete set null` ilə qalır; audit şəxsi məlumatsız (`user_hash`).
- `NULL` müqayisələri üçün `is distinct from` / `coalesce` istifadə olunur (icazə yoxlamalarında üç dəyərli məntiq boşluğu bağlanıb).

## Əsas RPC-lər

| Qrup | Funksiyalar |
| --- | --- |
| Test | `_guard`, `claim_device`, `create_codes`, `redeem_code`, `candidates`, `candidates_json`, `mixed_candidates`, `create_session`, `next_question`, `submit_answer`, `finish_session`, `session_review`, `upsert_card`, `card_of`, `cards_of` + `srs_apply_batch` (sınaq bitəndə toplu FSRS, D-205) |
| Müəllim | `staff_create_codes`, `staff_set_question_status`, `staff_item_responses` |
| Hesab | `accept_consents`, `revoke_consent`, `export_my_data`, `prepare_account_deletion`, `report_client_event` |
| Admin | `is_admin`, `admin_find_users`, `admin_suspend`, `admin_unsuspend`, `admin_set_role`, `admin_audit`, `admin_set_config` |
| Dalğa 2 | `public_rate_take`, `diagnostic_items`, `diagnostic_check`, `complete_onboarding`, `set_tour_done`, `staff_set_question_diagnostic` |
| Dalğa 3 (S1) | `_fold`, `_actor_ok`, `_user_rate`, `_premium`, `_text_ok`, `_username_check`, `_settings_json`, `settings_get`, `settings_profile`, `settings_privacy`, `settings_notify`, `set_avatar`, `clear_avatar`, `account_security` |
| Dalğa 3 (S4) | `_feed_like_count`, `_feed_comment_count` (trigger), `_can_see_event`, `_comment_json`, `_block_cleanup` (like/şərhlə), `feed_list`, `feed_like`, `feed_comments`, `feed_comment_add`, `feed_comment_delete`, `notifications_list` (preview) |
| Dalğa 3 (S3) | `_user_by_no`, `_blocked`, `_friends`, `_relation`, `_card`, `_pair_key`, `_pair_lock`, `_friends_count`, `_friends_raw`, `_milestones_public`, `_notify`, `_block_cleanup`, `_unread_count`, `_friend_accept`, `profile_view` (yeni versiya), `profile_search`, `friend_request`, `friend_cancel`, `friend_respond`, `friend_remove`, `friends_list`, `block_set`, `blocks_list`, `notifications_list`, `notifications_read`, `social_summary` |
| Dalğa 3 (S2) | `_ms_levels`, `_baku_today`, `_milestone`, `_stats_on_answer`, `_milestones_json`, `_session_milestones`, `_stats_json`, `_card_full`, `profile_view`; yeni versiyalar: `submit_answer`, `finish_session`, `library_open` |
| Xidmət | `maintenance_cleanup` (pg_cron: `karyeram-cleanup`, hər gün 00:17 UTC) |
| Səsli dərs | `lesson_ticket_create`, `lesson_ticket_redeem`, `_lesson_access`, `_lesson_tickets_cleanup` (hər yeni biletdə ≤ 500 sətir; pg_cron: `karyeram-lesson-tickets`, hər gün 00:27 UTC) |
| Motivasiya və statistika | `motivation_today`, `record_app_metrics` (qəsdən `p_actor` yoxdur, ADR 0020), `admin_app_metrics`, `_app_metrics_cleanup`; hamısı yalnız `service_role` |
| Canlı | `live_create_session`, `live_join`, `live_leave`, `live_set_state`, `live_settings`, `live_raise_hand`, `live_lower_hand`, `live_hands_queue`, `live_set_role`, `live_ban`, `live_chat_post`, `live_webhook_event`, `live_attendance` |

### Öyrənmə dövrəsi (2026-12-01)

- `my_progress(p_student)`: mövzu üzrə saylar (dərc olunmuş, görülmüş, son cavabı düz, təkrar vaxtı çatmış) və mövzunun bu tələbəyə açıq olub-olmaması. "Vaxtı çatıb" `@karyeram/core`-dakı `isDue` ilə eynidir (kart yeni deyil və `due` keçmişdədir). Yalnız `service_role`.
- `question_reports` (sual xətası bildirişləri): bir tələbə, bir sual, bir sətir. RLS: tələbə özününkünü, müəllim/admin (MFA ilə) hamısını oxuyur; yazı yalnız `report_question` RPC ilə. `staff_question_reports` açıq bildirişləri sual üzrə qruplaşdırır, `staff_resolve_reports` bağlayır (audit).
- `app_config.free_access` (pulsuz mərhələ): açıq olanda bütün mövzular və mətn konspektləri hamıya açıqdır; PDF və canlı dərs abunəli qalır.

### Çoxfənli qarışıq test (2026-12-22, migrasiya `20261222000001_mixed_subjects.sql`)

- `test_sessions.subject_ids text[]`: `null` = tək fənn (köhnə sessiyaların hamısı); əks halda testdəki bütün fənlər, ən çox sualı olan birinci. `subject_id` NOT NULL qalır və həmişə `subject_ids[1]`-ə bərabərdir (check). Klient sütunu oxuyur; `seed`/`question_ids` bağlı qalır.
- `mixed_candidates(p_student, p_topic_ids)`: `{items}` və ya `{error}`: `bad_topicIds` (1–50-dən kənar), `not_found`, `forbidden`, `no_questions`. Giriş qaydası yalnız `candidates`-dədir, burada təkrarlanmır.
- `candidates_json(p_student, p_subject, p_topic_ids)`: `candidates`-in sətirləri bir `jsonb` massivi kimi (boşdursa `[]`). Səbəb: PostgREST cədvəl qaytaran RPC-ni `max_rows`-da (1000) səssiz kəsir, fənlərdə isə 2 181, 1 199 və 1 004 dərc olunmuş sual var. Edge namizədləri yalnız `candidates_json` və `mixed_candidates` ilə oxuyur; `candidates` SQL daxilində (`create_session`) qalır. Qayda: 1000-dən çox sətir verə bilən yeni RPC `jsonb` qaytarmalıdır.
- `create_session`: imza dəyişmir (overload yoxdur, köhnə Edge kodu işləyir). `p_subject = null` yalnız `mixed` rejimində olar (`bad_request`): fənlər sualların özündən tapılır və hər fənn öz `candidates` qaydası ilə yenidən yoxlanır (`invalid_questions`). Cavabda `subjects`.
- `finish_session`: çoxfənlidə gündəlik başlığı "Qarışıq test · Fənn1, Fənn2"; `by_topic` elementində `subject`; mövzu nailiyyətində `subject_name` mövzunun öz fənnidir.
- Fənn üzrə oxuyanlar: `finished_today` testi hər fənnində sayır; `board_rows` çoxfənli testdə hər cavabı sualın öz fənninə yazır; `export_my_data` testdə `subjects` siyahısı verir. `staff_item_responses` və `my_progress` onsuz da mövzunun fənni üzrədir (dəyişməyib; sual analizindəki ümumi faiz bütün testin faizidir).
- Sıra: migrasiya Edge funksiyasından əvvəl tətbiq olunur. Əksi olsa yalnız yeni forma xəta verir; köhnə forma `candidates`-ə qayıdıb işləyir (1000 sual həddi ilə).

### Dalğa 2: onboarding, diaqnostika hovuzu, tur (2026-12-08)

- Kilid xərci (migrasiyadakı şərhlər): sütun əlavələri yalnız metadatadır (qısa ACCESS EXCLUSIVE, cədvəl yenidən yazılmır); `questions_diagnostic` indeksi SHARE kilidi ilə bir dəfə oxuma (~2 000 sətir); backfill yalnız razılıq vermiş profillərə toxunur.
- `diagnostic_items()` / `diagnostic_check()`: girişsiz marşrutların mənbəyi; yalnız `diagnostic and status = 'published'`. Variantlar saxlanmış sırada, `correct_index = answer_index` (bax API.md).
- `complete_onboarding(p_user, p_hooks, p_diagnostic)`: profil `for update` kilidlənir; razılıq və dayandırma yoxlanır; `onboarding_done_at` varsa saxlanmış nəticə qaytarılır (idempotent); cavablar serverdə qiymətləndirilir; `test_sessions`, `answers`, `srs_cards`-a yazmır.
- `public_rate_take(p_key, p_per_minute, p_per_day, p_max_keys, p_now)`: açar 64 hex olmalıdır (xam IP rədd olunur: `bad_key`). Mənbənin gün sətri əvvəl `on conflict do nothing` ilə yaradılır; gündəlik yeni mənbə sayğacını (`public_rate_days`) yalnız sətri həqiqətən yaradan sorğu artırır, ona görə bir mənbənin N paralel ilk sorğusu sayğacı dəqiq 1 artırır. Sonra gün və dəqiqə sayğacı sətir kilidi altında artırılır (paralel sorğulardan dəqiq 10-u keçir). Gündə ən çox `p_max_keys` (20 000) yeni mənbə: aşılanda sətir silinir, `{ok:false, reason:'capacity'}`, ilk aşmada `audit_events`-ə bir `public_rate_capacity` qeydi (`student_id` boş). Hədd dolandan sonra bu gün görünməmiş mənbə heç nə yazmadan rədd olunur (sətir yaradılıb silinmir, sayğac artmır). `public_rate_days.keys`: `≤ p_max_keys` → qəbul olunmuş yeni mənbələrin sayı; `> p_max_keys` → hədd dolub (dəqiq say deyil). DB testi 18 dblink ilə real paralel sessiyalarda yoxlayır: hər paralel dəstədən əvvəl ayrıca sessiya gün sətrini kilidləyir və bütün sorğular kilid gözləməsində görünəndən sonra buraxır (yarış hər qaçışda yoxlanır); test öz commit olunmuş sətirlərini əvvəl və sonda silir. Cədvəl ≈ 3 gün × 20 000 sətirlə məhdudlanır.
- `staff_set_question_diagnostic`: fənn sətri kilidlənir ki, paralel işarələmə 20 limitini aşmasın; audit `question_diagnostic`.
- `questions` RLS dəyişməyib: tələbə və anon `diagnostic` sütununu da oxumur.

### Dalğa 3, S1: profil və ayarlar (migrasiya `20261209000001_social_profile.sql`)

- `profiles` yeni sütunlar: `username text` (kiçik hərf; `profiles_username_format` check; qismən unikal indeks `profiles_username`), `username_changed_at`, `avatar_path` (`^a/<uuid>\.jpg$`, `profiles_avatar_path_format`), `is_private boolean not null default false`, `show_in_feed boolean not null default true`, `notify jsonb not null default {likes, comments, friend_requests, streak_reminder: true, reminder_hour: 20}` (`profiles_notify_object`). Mövcud profillər dərhal açıq və bülletendə görünəndir (Q4); `show_on_board` toxunulmur. `citext` işlədilmir.
- Kilid xərci: sütunlar yalnız metadata (sabit defolt, cədvəl yenidən yazılmır); check-lər `not valid` + `validate` (SHARE UPDATE EXCLUSIVE, oxu/yazı bloklanmır); `profiles_username` indeksi SHARE kilidi ilə bir dəfə (boş qismən indeks); `lock_timeout = 5s`. Fayl təkrar tətbiq oluna bilir (test 19).
- `username_holds (username pk, user_id → profiles cascade, until)`: köhnə ad 30 gün başqasına verilmir. `moderation_terms (term pk, added_by → profiles set null, created_at)`: məzmunu repoya yazılmır, sahib SQL ilə doldurur. Hər ikisində RLS açıq, siyasət yoxdur, `anon`/`authenticated` üçün `revoke all`.
- Storage: ictimai `avatars` bucket-i (256 KB, yalnız `image/jpeg`); `storage.objects` üçün klient siyasəti yoxdur (siyahı və yazı yalnız service_role).
- `_fold(text)`: lokaldan asılı olmayan kiçik hərf (Azərbaycan və kiril böyük hərfləri əl ilə, `I`/`ı` → `i`); C lokalında `lower()` yalnız ASCII-ni dəyişir. Süzgəclər (`_text_ok`, ad üçün `name_reserved`, `_username_check`-də terminlər) onu işlədir.
- `_user_rate(user, bucket, per_min, per_day)`: açar `sha256("<user>:<bucket>")`, sətir Dalğa 2-nin `public_rate_hits` cədvəlində. **Gate 3-dən (`20261209000010`)** `_user_rate_take` ilə: qonaqların gün sayğacına (`public_rate_days`, 20 000) toxunmur və həddi yoxdur (əvvəl `public_rate_take(…, p_max_keys = 100 000 000)` idi və hər yeni istifadəçi açarı qonaq sayğacını artırırdı). Limitlər: ad dəyişməsi 3/dəq, 5/gün; avatar 2/dəq, 10/gün.
- `settings_profile`: əvvəl hər iki sahə yoxlanır, sonra bir blokda yazılır; unikal pozuntu bloku geri qaytarır (`username_taken`). `set_avatar` köhnə yolu qaytarır (Edge faylı silir); `clear_avatar` idempotent, limitsiz. `account_security` `auth.users.encrypted_password`-un boş olub-olmadığını qaytarır, heşi yox.
- S3-ə qalan köməkçilər: `_blocked`, `_friends`, `_relation`, `_card` (friendships və user_blocks cədvəlləri S3 migrasiyasında yaranır).

### Dalğa 3, S2: statistika və nailiyyətlər (migrasiya `20261209000002_stats_milestones.sql`)

- `user_stats` (bir istifadəçi, bir sətir): `answered_total`, `correct_total`, `tests_finished`, `konspekt_opened`, `active_days`, `streak_current`, `streak_longest`, `study_ms`, `last_active_day` (Bakı tarixi). `user_library_reads (user_id, item_id)`: fərqli açılmış konspektlər. `feed_events`: nailiyyət reyestri və bülleten mənbəyi, `unique (user_id, kind, scope, level)`, `backfill`, sayğaclar (S4), `hidden_*` (S5). Hamısında RLS, siyasət yox, klientə bağlı.
- Harada artır: `submit_answer` → `_stats_on_answer` (cavab sayı, düz sayı — imtahanda yox, `study_ms` = `least(server_ms, 300 000)` boş cavab daxil, aktiv gün və seriya yalnız boş olmayan cavabla, `solved`/`streak` hədləri); `finish_session` (ilk bitmədə `tests_finished`, imtahanın düz sayı, `exam` 80/90/100 monoton, `topic_done`); `library_open` (ilk açılışda `konspekt_opened`). Konspekt seriyaya sayılmır.
- Üç RPC ən son versiyalarından köçürülüb: `submit_answer` və `library_open` ← `20261120000001`, `finish_session` ← `20261104000003`; yalnız sayğac çağırışları əlavədir, mövcud SQL testləri dəyişmədən keçir. `finish_session` cavabına `milestones` əlavə olunur; `result` və gündəlik dəyişmir.
- Geriyə doldurma (migrasiyada): `user_library_reads` audit `library_open`-dan (mövcud konspektlər); `user_stats` hər profil üçün (`answers` ⋈ `test_sessions`; imtahanın düz cavabları yalnız bitmiş sessiyadan; seriya boşluq-ada üsulu); `feed_events` `backfill = true` (keçilmiş `solved`, `streak_longest`-ə qədər `streak`, fənn üzrə ən yaxşı imtahan, kartla tam görülmüş mövzular). `on conflict do nothing`: mövcud sətirlərə toxunmur, ikinci işə salma 0 dəyişiklik (test 20). Deploy anında köhnə funksiya ilə yazılan bir neçə cavab sayılmaya bilər.
- İsti yol: `_stats_on_answer` PK ilə **bir** `UPDATE` (kilid onun içində), `feed_events`-ə yazı yalnız həd keçiləndə; hesab sətri yoxdursa bir dəfə `insert`. Ölçüm `scripts/bench-answer.sh` (lokal klaster; 300 tələbə, 150 000 cavab/baxış/kart; yalnız `submit_answer`, 6 000 çağırış): p50 0.218 → 0.265 ms və 0.215 → 0.268 ms, p95 0.310 → 0.352 ms və 0.260 → 0.306 ms (iki qaçış; ≈ +0.045 ms, RPC vaxtının ≈ 15 %-i). Uçdan-uca (HTTP, `tests/load`) ölçülməyib. Migrasiya (geriyə doldurma daxil) bu məlumatda ≈ 0.3 s.
- `profile_view(p_viewer, p_no)`: S2-də yalnız özü; `_card_full` (S3-də `_card(v, t)` onun üzərində qurulacaq), `_stats_json` (`streak_shown`), `_milestones_json`.

### Dalğa 3, S4: bülleten (migrasiya `20261209000005_feed.sql`)

- Fayl nömrəsi: kontraktda `…04`; rəy düzəlişi migrasiyası (`…04`) S3-dən sonra yazıldığı üçün S4 = `…05`, S5 `…06` olmalıdır.
- `feed_likes (event_id, user_id)` pk, indeks `(user_id)`. `feed_comments`: `body` 1..300, `client_id` (`unique (user_id, client_id)`: təkrar göndəriş eyni sətir), `hidden_at/hidden_by` (S5), indekslər `(event_id, id desc)`, `(user_id, created_at desc)`, `(hidden_by)`. Silmə sərtdir. `notifications.comment_id` → `feed_comments` FK (`on delete cascade`, `not valid` + `validate`). RLS, siyasət yox.
- Sayğaclar yalnız trigger-lərlə: `feed_likes` insert/delete → `like_count ± 1`; `feed_comments` insert/delete/`hidden_at` dəyişməsi → yalnız görünən şərhlər `comment_count`-da. Yeniləmə `feed_events` sətrinin kilidi altındadır: paralel like/unlike və şərh əlavə/silmədə sayğac sətir sayına bərabər qalır, `feed_like` cavabındakı say həqiqidir (DB testi 25: 8 paralel like → cavablar 1..8, sayğac 8).
- `_can_see_event(v, e)`: `hidden_at is null`, `not backfill`, və sahib `v` və ya (`show_in_feed`, `_friends`, `_consented`). Blok dostluğu sildiyi üçün bloklu cüt avtomatik düşür.
- `feed_list`: mənbələr = özü + dostlar (show_in_feed, razılıq); hər mənbədən `feed_events (user_id, id desc)` indeksi ilə ən çox 21 sətir (`lateral`), birləşmə, `id desc limit 21`; `next` = 20-ci id, yalnız 21-ci görünən varsa. Dost ≤ 1000: ən çox 21 000 indeks sətri oxunur (adətən hadisə azdır).
- Limitlər: `like` 60/1000, `comment` 5/200 (`_user_rate`); hər ikisi görünmə yoxlamasından əvvəl (görünməyən id ilə yoxlama da sayılır).

### Dalğa 3: S1–S2 rəyinin düzəlişləri (migrasiya `20261209000004_review_s1s2.sql`)

- Yeni: `_bad_chars` (Cc, Cf, bidi, ZW*, BOM, sətir ayırıcıları, variant seçiciləri, şəxsi istifadə, teq, qeyri-simvollar), `_reserved_skeleton` (oxşar hərf + Azərbaycan hərfləri → latın, leet, ayırıcılar, `rn` → `m`, rol sözləri regex-i), `_display_name_check` (`bad_displayName` / `name_reserved` (yalnız tələbə) / `name_mixed_script` / `content_blocked`), `_finish_milestones`.
- Yeni versiyalar: `_username_check` (+ skelet), `settings_profile` (ad yoxlaması; istifadəçi adı cəhdi əvvəl `_user_rate('uname', 10, 50)`), `accept_consents` (eyni ad yoxlaması; uzunluq/simvol xətası köhnə `bad_name`), `_on_auth_user_created` (uyğunsuz `user_metadata` adı saxlanmır, boş qalır), `finish_session` (`tests_finished` yalnız ən az bir cavabla; `milestones` = bu sessiyanın cavab tranzaksiyalarında (`answered_at`) və bitirmə tranzaksiyasında (`finished_at`) yaradılan hadisələr — `created_at = now()` eyniliyi, vaxt aralığı yox; `_session_milestones` artıq işlədilmir).
- S1 kilid qeydi: `20261209000001` bir tranzaksiyadır; `add column`-un ACCESS EXCLUSIVE kilidi commit-ə qədər qalır, ona görə orada `validate` "bloklamır" deyil (DEPLOYMENT.md).
- **S5-də edildi (`avatar_orphans`, aşağıda):** yetim avatar fayllarını süpürmək lazımdır: `storage.objects` (`bucket_id = 'avatars'`) içində heç bir `profiles.avatar_path`-ə uyğun gəlməyən və 1 gündən köhnə obyektlər (Edge faylı silə bilməyəndə və ya Storage konfiqurasiyası olmayanda `clear_avatar`/`set_avatar`-dan sonra qala bilir; jurnalda `avatar_remove_failed` / `avatar_orphan`). Silmə Storage API ilə olmalıdır (cədvəldən birbaşa `delete` faylı silmir).

### Dalğa 3, S3: dostluq, blok, bildiriş (migrasiya `20261209000003_friends.sql`)

- `friendships (user_a, user_b)`: cütə bir sətir (`check user_a < user_b`), `requested_by` cütdən biri, `state` `pending`/`accepted`/`declined`, `created_at`, `responded_at`; indeks `(user_b, user_a)`. `user_blocks (blocker_id, blocked_id)`, indeks `(blocked_id)`. `notifications`: `user_id` (alan), `kind`, `actor_id`, `event_id` (FK `feed_events` cascade), `comment_id` (FK S4-də), `count`, `created_at`, `read_at`, `pushed_at`; indekslər `(user_id, id desc)`, `actor_id`, `event_id`, `comment_id`, qismən unikal `(user_id, event_id) where kind = 'like' and read_at is null` (like birləşməsi), qismən `(user_id, actor_id) where read_at is null` (oxunmamış say). Hamısında RLS, siyasət yox, `anon`/`authenticated` üçün heç bir hüquq.
- Yarış: cütə aid hər yazı (`friend_*`, `block_set`) əvvəlcə `_pair_lock(a, b)` = `pg_advisory_xact_lock(hashtextextended(least||':'||greatest))` alır; sonra münasibəti oxuyur. Beləcə qarşılıqlı eyni anda sorğu bir dostluq verir, qəbul + ləğv və blok + sorğu ardıcıl icralardan birinə bərabərdir (DB testi 22: real paralel sessiyalar, hamısının kilid gözlədiyi yoxlanır). Kilid tranzaksiya ilə bitir.
- `_relation(v, t)`: `self`, `friend`, `incoming`, `outgoing`, `none` (`declined` da), `blocked_by_me`, `hidden` (yoxdur / `t` `v`-ni bloklayıb / `t` razılıqsız). `_card(v, t)` = `_card_full(t)`, ad qısa (`_short_name`) olur, əgər `v ≠ t` və (`v` `t`-ni bloklayıb və ya `t` qapalıdır və nə dost, nə də `t`-nin `v`-yə gözləyən sorğusu var).
- Limitlər (`_user_rate`, Dalğa 2 sayğacı): `profile` 20/dəq, 500/gün — başqasının profili və nömrə ilə hədəf həll edən `friend_request/cancel/remove` (ortaq: nömrə oracle-ı bir büdcədədir); `friend_request` 10/dəq, 50/gün — yalnız həqiqətən yeni sorğu; `search` 10/200 (formatı yanlış sorğu sayılmır); `block` 10/50 (hər çağırış).
- Bildiriş: yalnız `_notify` yazır (aktor tokendən gələn istifadəçi, özünə yox, blok olan cütə yox, alanın `notify` ayarı). `friends_list` kursoru `<since mikrosaniyə>_<no>`; `notifications_list` kursoru `id`. Sayğaclar (`_friends_count`, `_unread_count`, `incoming`) razılığı olan qarşı tərəfləri sayır (`_consented` aktor başına bir dəfə).
- Saxlama (`declined` 30 gün, `pending` 90 gün, bildirişlər 90/180 gün) S5-in `maintenance_cleanup` v3-ündədir; S3-də təmizlik yoxdur.

### Dalğa 3, S5: moderasiya və həyat dövrü (migrasiya `20261209000006_moderation_lifecycle.sql`)

- Fayl nömrəsi `…06` (kontraktda `…05`; səbəb yuxarıda, S4). `lock_timeout 5s`. Yeni cədvəllər boşdur; `profiles`-ə qismən indeks (`avatar_path`, SHARE kilidi qurulana qədər, ms) və "before delete" trigger-i (qısa SHARE ROW EXCLUSIVE); `app_config.support_email` (nullable, metadata; check `not valid` + `validate`, tək sətir); saxlama sorğuları üçün `friendships`, `notifications`, `feed_comments`-ə qismən indekslər (Dalğa 3 cədvəlləri, pilotda kiçik). Mövcud sətir yenidən yazılmır.
- `content_reports`: kontraktın sütunları + **`target_id bigint not null`** (şərh/hadisə id-si, profil üçün `0`). Səbəb: kontraktın unikal açarı `coalesce(comment_id, event_id, 0)` idi, amma `comment_id/event_id` `on delete set null`-dur: eyni şikayətçinin eyni müəllifin iki şərhinə açıq şikayəti varkən şərhlər (və ya müəllifin hesabı) silinəndə iki sətir eyni açara düşür və silmə unikal pozuntu ilə qırılır (DB testi 26 §9). `content_reports_once (reporter_id, target_kind, target_user, target_id) where status = 'open'`. İndekslər: `(reporter_id, target_kind, target_id)` (dedup, şikayətçinin öz görünüşü, FK), `(target_user, target_kind, target_id, status)` (hədd, admin qərarı, açıq say, FK), `comment_id`, `event_id`, `resolved_by`, `(id desc) where open`, `(resolved_at) where status <> 'open'`. `check ((status = 'open') = (resolved_at is null))`. RLS açıq, siyasət yox.
- `username_released (name_hash pk, until)`: silinmiş hesabın adı və aktiv köhnə adları 30 gün (və ya saxlamanın qalan müddəti) hash ilə (…06-da sha256; **…08-dən HMAC-SHA256(ad, `private.perm_secret`)**, `_name_hash`), yalnız təqlidin qarşısını almaq üçün, müddət bitəndə silinir; `_username_check` yoxlayır. Səbəb: kontraktda `username_holds` kaskadla silinir və ad dərhal boşalırdı (silinmiş istifadəçinin dostlarına onun adı ilə sorğu göndərmək mümkün idi).
- `content_report`: aktor → sahələr → limit (5/20) → öz təkrarım (istənilən statusda `{ok}`) → hədəf sətrinin `FOR NO KEY UPDATE` kilidi (eyni hədəfə şikayətlər ardıcıl; FK yoxlamalarını bloklamır) → görünmə (`not_found`) → `self_target` → `insert … on conflict do nothing` → `_auto_hide`. `_auto_hide` və `_report_counts` qaydaları API.md-dədir (3 şikayətçi, 72 saat, rədd tarixçəsi, admin qərarı, 24 saatda 3).
- `admin_moderation_list/act`: `is_admin`; əməl hədəfə tətbiq olunur və eyni `(target_kind, target_user, target_id)` açıq şikayətləri bağlanır; audit `moderation` (`student_id` = hədəf, `detail.by`, `action`, `report`, `target_kind`, `target_id`, `resolved`); avtomatik gizlətmə də `moderation` (`by: null`, `action: auto_hide`).
- Görünüş: `feed_list`, `feed_comments` şikayətçinin özünə şikayət etdiyi hadisə/şərhi göstərmir; `notifications_list` gizlədilmiş və ya baxanın şikayət etdiyi şərhin `preview`-unu `null` edir. `feed_like`, `feed_comment_add`: silinmə yarışında FK xətası → `not_found` (alt tranzaksiya).
- `prepare_account_deletion` v2, `_delete_social`, `_profile_before_delete`, `export_my_data` v2, `avatar_orphans`, `maintenance_cleanup` v3: aşağıda (silmə matrisi, saxlama).

### Hesab silmə matrisi (S5; kontrakt 9.3)

Yol: `account/delete` → `prepare_account_deletion` (öz tranzaksiyası: gizlətmə + sosial izlər) → avatar faylı (Edge) → `DELETE /auth/v1/admin/users/{id}` (GoTrue) → `auth.users` kaskadı → `profiles` "before delete" trigger-i (profil hansı yolla silinirsə silinsin: Edge, idarə paneli). Sübut: DB testi 27 (tam doldurulmuş istifadəçi, cədvəl-cədvəl), 28 (paralel), 32 (son rəy: silmədən sonra bütün mətn/jsonb/uuid sütunlarının `information_schema` üzrə skanı), 33 (iki adminin paralel silməsi). Silmədən sonra qalanların dəqiq siyahısı (forma, müddət, səbəb): `docs/SECURITY.md` 4a.

| Cədvəl / obyekt | Silinən istifadəçinin sətirləri | Mexanizm | Test |
| --- | --- | --- | --- |
| `profiles` | silinir | `auth.users` → cascade | 27 §3 |
| `consents` | prepare-də geri çəkilir (hesab dərhal gizlənir), sonra silinir | `_delete_social` öncəsi `update`; cascade | 27 §2–3 |
| `enrollments`, `devices`, `test_sessions` (→ `answers`), `question_views`, `srs_cards`, `diary_entries` (tələbə), `question_reports` (göndərən), `live_participants`, `live_hands`, `live_invites` | silinir | cascade (Dalğa 1) | 27 §3, 02 |
| `live_chat` (yazdığı mesajlar) | **silinir** (FK `set null` mətni 90 gün saxlayardı) | `_delete_social` + trigger | 27 §3 |
| `live_events` (webhook jurnalı, 30 gün) | `payload.identity` silinir; silinmədən sonra gələn webhook UUID yazmır (yalnız mövcud profil) | `_scrub_identity` (prepare və trigger), `live_webhook_event` v3 | 32 |
| `access_codes.created_by/redeemed_by`, `questions.author_id`, `library_items.created_by`, `venues.owner_id`, `live_sessions.host_id`, `diary_entries.created_by`, `app_config.updated_by`, `question_reports.resolved_by` | anonimləşir (müəssisənin məzmunu qalır) | FK `set null` | 02, 27 §4 |
| `audit_events` | istifadəçi haqqında sətirlər: sərbəst mətn sahələri (`reason`, `context`, `note`, `device`, `text`, `body`, `name`, `title`, `email`, `phone`, `username`) `[silinib]`, sonra `student_id = null`; başqa sətirlərdə `detail.by` = silinən → `null`; `account_deleted` sətri `user_hash` = sha256(uuid) ilə (gündə bir) | `_scrub_identity` (prepare və trigger; indekslər `audit_student_kind`, `audit_events_by`); FK `set null` | 27 §2–3, 32 |
| `user_stats`, `user_library_reads` | silinir | `_delete_social` + cascade | 27 §3 |
| `lesson_tickets` | silinir | `profiles` → cascade | 48 §5 |
| `feed_events` (onun) və onlara like/şərh/bildiriş | silinir | `_delete_social` + cascade | 27 §3, 28 |
| `feed_likes`, `feed_comments` (onun başqalarının hadisələrində) | silinir; başqalarının `like_count`/`comment_count` trigger ilə azalır | `_delete_social` + cascade | 27 §3 (sayğac = sətir sayı) |
| `notifications` (alan və ya aktor odur; onun hadisəsi/şərhi ilə bağlı) | silinir; birləşmiş oxunmamış like bildirişində aktor o idisə başqa bəyənənə keçir, say − 1 | `_delete_social` + cascade (`actor_id`, `event_id`, `comment_id`) | 27 §2–3 |
| `friendships` (dost, gözləyən iki istiqamətdə, rədd) | silinir; başqalarının dost sayı canlı hesablanır (düzəlir) | `_delete_social` + cascade | 27 §3 |
| `user_blocks` (iki istiqamət) | silinir | `_delete_social` + cascade | 27 §3 |
| `content_reports` | hədəf olduğu: silinir; şikayətçi olduğu: `reporter_id = null`, **`note = null`** (…08; telefon/ad ola bilər), qalanı bağlanandan 180 gün sonra silinir | `_scrub_identity` + `_delete_social` + FK cascade / `set null` | 27 §3, 32 |
| `content_reports.resolved_by`, `feed_events/feed_comments.hidden_by`, `moderation_terms.added_by` (admin) | `null`; gizlətmə və qərar qalır | FK `set null` | 27 §4 |
| `username_holds` | silinir | `_delete_social` + cascade | 27 §3 |
| İstifadəçi adı (cari və aktiv köhnə adlar) | `username_released`-ə **HMAC-SHA256(ad, server sirri)** (30 gün / qalan müddət) — ad hash şəklində yalnız təqlidin qarşısı üçün saxlanır, sonra silinir | `_username_release` (prepare və trigger) | 27 §3, 32 |
| Avatar faylı (`avatars` bucket) | silinir: əvvəl `profiles.avatar_path = null` (sətir), sonra Storage (Edge); xəta olsa silmə davam edir, fayl yetimdir → `avatar_orphans` + `sweepAvatarOrphans` (account/delete sonunda, `admin/maintenance/avatars`) | Edge | vitest, 27 §3 (yetim tapılır) |
| `public_rate_hits` (istifadəçi limit açarları) | silinir (yoxsa 2 gün) | `_user_rate_keys` (prepare və trigger) | 27 §3 |
| Auth: `auth.users`, identities, sessions, refresh tokens, MFA faktorları | silinir | **GoTrue-nun zəmanəti** (kodumuz yoxlamır; köhnə access token Edge-də dərhal 401, PostgREST-də ≤ 1 saat boş nəticə, R-14) | inteqrasiya (işə salınmayıb) |
| LiveKit otağındakı iştirak | otaqdan çıxarılır, `left_at` yazılır | prepare `rooms` → Edge | vitest |

- Kim: tələbə, müəllim, admin (yeganə admin → `last_admin`; adminin silməsi `_admin_lock` məsləhətçi kilidi ilə ardıcıldır və silinən admin `prepare`-də dərhal `student` olur: iki admin eyni anda silsə biri `last_admin` alır, DB testi 33), dayandırılmış hesab (məlumat hüququ; `suspendedGate` `account/delete`-i buraxır). TOTP qoşmuş hesab üçün `aal2`.
- Təkrar: prepare idempotentdir (audit gündə bir, avatar artıq `null`); GoTrue xətası → klient təkrar edir; GoTrue uğurlu olub cavab itibsə təkrar sorğu `401`.
- Paralel yazılar: prepare razılığı geri çəkdiyi üçün commit-dən sonra yeni like/şərh/sorğu `not_found`; prepare-dən əvvəl başlayanlar ya prepare-in hadisə silməsini gözləyir (sonra kaskadla silinir), ya FK xətası → `not_found` (DB testi 28, iki sıra). Prepare profil sətrini `FOR UPDATE` kilidləmir (başqasının bildiriş FK yoxlaması KEY SHARE alır: kilid dövrü yoxdur).

### Dalğa 3: S3–S4 rəyinin düzəlişləri (migrasiya `20261209000007_review_s3s4.sql`)

- `_block_cleanup`: `declined` sətri qalır (30 günlük cooldown blok/blokdan çıxma ilə sıfırlanmır); saxlama 30 gündən sonra silir.
- Ad: `_name_allowed` (NFKC-dən sonra icazə siyahısı), `_reserved_joined` (uzun rəsmi sözlər ayırıcısız), `_display_name_check` v3; `settings_profile`, `accept_consents`, qeydiyyat trigger-i adı NFKC formasında saxlayır; `name_try` limiti (10/dəq, 50/gün) hər yoxlama cəhdinə.
- Şərh: `_comment_bad_chars` (`bad_chars`), `_text_skeleton` (NFKC, görünməzlər atılır, kiril/yunan oxşar hərf → latın, `_fold`), `_text_ok` keçid və termini skeletdə yoxlayır (Azərbaycan hərfləri çevrilmir: "göt" ≠ "got"). `feed_comment_add`: `bad_clientId` başqa hadisə üçün; `feed_like`/`feed_comment_add` hadisə sahibi ilə `_pair_lock` (blokla eyni kilid).
- `profile_search`/`friend_request`: dayandırılmış hədəf (özü/dost istisna) tapılmır, yeni sorğu almır.
- `_consented_ids(uuid[])`: tələb olunan sənəd versiyaları bir dəfə, `consents` pk ilə dəstlə birləşmə; `_friends_count`, `feed_list`, `friends_list` onu işlədir. Ölçüm (`scripts/bench-consent.sql`, lokal PG17, 1000 razılıqlı dost, 25 təkrar, p50/p95 ms): `feed_list` 54.1/57.7 → 5.6/6.2; `friends_list` 55.2/58.9 → 6.1/6.5; `profile_view` (öz dost sayı) 50.0/52.5 → 1.3/1.5.

### Dalğa 3: son təhlükəsizlik rəyinin düzəlişləri (migrasiya `20261209000008_final_review.sql`)

- Ad: `_name_translit` (fonetik kiril → latın: р → r, в → v, ж → j, ч → c, ь/ъ atılır; Azərbaycan kirili ә ғ ҝ ө ү һ ҹ ј), `_reserved_tokens` (rol sözləri skeletin söz sərhədlərində: söz onunla başlayır və ya ≥ 2 simvoldan sonra onunla bitir; root/system/sistem/rəsmi/resmi/official/staff tam söz), `_reserved_joined` v2 (+ kareram/karieram, administrator, podderjka, prepodavatel, ofisial; ayırıcısız), `_reserved_name` (oxşar hərf və fonetik formalar + kiril rol sözləri), `_display_name_check` v4. `_username_check` v4: + kareram/podderjk/ucitel/prepodavatel/sistem, HMAC.
- Silmə: `_name_hash`, `_username_release` v2 (HMAC), `_scrub_identity`, `_profile_before_delete` v2, `_admin_lock`, `prepare_account_deletion` v3, `live_webhook_event` v3. İndekslər: `audit_events_by ((detail->>'by')) where detail ? 'by'`, `live_events_identity ((payload->>'identity'))`.
- `export_my_data` v3: + `srs_cards` (`question_id`, `card`, `last_correct`, `last_seen`), `question_reports` (`question_id`, `reason`, `note`, `status`, tarixlər; `resolved_by` yox), `live_chat` (öz mesajları), `username_holds`; sual mətni, variant və cavab açarı heç bir bölmədə yoxdur. Hər massiv bölmə ən çox 2000 sətir, ən yenidən köhnəyə; kəsilən bölmələr `truncated` massivində (boşdursa `[]`).
- Süzgəc: `_text_nfkd` (NFKD, birləşən işarələr atılır), `_text_compact` (ayırıcılar atılır, ≤ 3 simvollu hissə qonşusu ilə birləşir), `_link_form` (nöqtə variantları, `[.]`, "dot/nöqtə" + TLD, " . "), `_text_ok` v3: keçid strukturdur (`host.tld`, istənilən 2–24 hərfli TLD; qısaldıcılar), termin üç skeletdə (köhnə, NFKD + oxşar hərf + ayırıcısız, NFKD + fonetik + ayırıcısız). Diqqət: NFKD müqayisəsi "göt" terminini "got" yazılışında da tutur (bilərəkdən; yalançı müsbət riski R-30).

### Buraxılış qapısı (Gate 3) düzəlişləri (migrasiyalar `20261209000009`–`20261209000012`)

- `…09_staff_aal_rls`: məhdudlaşdırıcı SELECT siyasətləri `profiles_staff_mfa`, `diary_staff_mfa` (`öz sətri OR _staff_aal_ok()`), `live_sessions_staff_mfa`, `live_participants_staff_mfa`, `live_chat_staff_mfa`, `live_hands_staff_mfa` (admin qolu olmayan yol OR `_staff_aal_ok()`); köməkçilər `_live_is_host_own` (host/köməkçi host, admin qolu yox), `_live_can_access_own` (host/ictimai/dəvətli/abunəçi, admin qolu yox), `authenticated`-ə açıq (RLS). Müəllim/admin aal1 ilə yalnız öz sətrini görür, aal2 ilə əvvəlki kimi. Dəyişməyən cədvəllər və səbəbi: SECURITY.md (STRIDE, Gate 3). DB testi 34.
- `…10_user_rate_scope`: `_user_rate_take(key, per_min, per_day, now)` — tək `insert … on conflict do update`, `public_rate_days`-ə toxunmur, həddi yoxdur; `_user_rate` onu çağırır. Qonaq yolu (`public_rate_take`, 20 000 həddi, `capacity` audit-i) dəyişməyib. Sətirlər eyni `public_rate_hits`-dədir (silmə və 2 günlük təmizlik eyni). DB testi 35 (paralel).
- `…11_name_link_filters`: `_name_allowed` (+ Azərbaycan kiril hərfləri), `_reserved_tokens`/`_reserved_joined` (rol sözlərində i → [il], sapport, helpdesk, help, offishl; skeletdə һ ү ә ө ҝ), `_reserved_name` (ҝ → к ilə ikinci transliterasiya), `_display_name_check` (Azərbaycan kirili kiril sayılır), `_username_check` (rəqəm/leet şəkilçili rəsmi sözlər), `_link_pre` (hərf qeydiyyatı saxlanan ilkin keçid forması) və `_text_ok` (struktur qayda `_link_form(_link_pre(...))` üzərində). DB testi 36.
- `…12_app_config_columns`: `app_config` cədvəl icazəsi anon/authenticated-dən götürülüb; sütun icazəsi: hər ikisinə `min_version, maintenance, message, free_access, support_email, store_enabled`, yalnız authenticated-ə `staff_mfa_required`. `id, updated_at, updated_by` klientə bağlı; yeni sütun üçün ayrıca `grant select (sütun)` lazımdır. DB testi 37.

### Səsli dərslər (migrasiya `20261222000002_voiced_lessons.sql`)

- `voiced_lessons (id, subject_id, title, sub, mark, color, sort, free, published)`: siyahı saytın `LESSONS` massivi ilə eynidir (yeni dərs hər iki yerə yazılır). Girişli istifadəçi yalnız dərc olunmuşları oxuyur; anon oxumur, klient yazmır.
- Giriş (`_lesson_access`): dərc olunub və (`free`, `app_config.free_access`, müəllim/admin və ya fənnə aktiv abunə).
- `lesson_ticket_create(p_user, p_lesson, p_hash)`: `_actor_ok` → limit → dərs → giriş → sətir (120 s) və audit `lesson_ticket`. Bileti Edge yaradır, bazaya yalnız heşi gəlir. Eyni parametrlərlə təkrar (Edge-in şəbəkə təkrarı) idempotentdir.
- `lesson_ticket_redeem(p_hash)`: tək `update … where used_at is null and expires_at > now() returning` (paralel istifadədə biri keçir, DB testi 49), sonra `_actor_ok` və giriş yenidən yoxlanır; uğursuz olsa bilet yanır. Audit `lesson_open`.

### "14 açıq" yoxlaması (migrasiya `20261222000010_fourteen_holes.sql`)

- **`private` sxemi.** RLS siyasətlərinin işlətdiyi 7 köməkçi (`_my_is_staff`, `_my_live_is_host`, `_my_live_is_host_own`, `_my_live_is_participant`, `_my_live_can_access`, `_my_live_can_access_own`, `_staff_aal_ok`) `alter function … set schema private` ilə köçürülüb. OID dəyişmir, ona görə siyasətlərin ifadəsi eynidir (test 45 köhnə ifadə ilə müqayisə edir). Qayda: `public` sxemində `anon` və `authenticated` HEÇ BİR funksiyanı çağıra bilmir (test 45, 50 kataloqdan yoxlayır); yeni RPC yazanda `revoke execute … from public, anon, authenticated` unudulsa CI düşür. Geri qaytarma: `alter function private.<ad>(…) set schema public`.
- **`question_views.id`** (`bigint`, identity, əsas açar). Cədvəlin təbii açarı yoxdur (eyni suala təkrar baxış ayrıca sətirdir). Sorğular sütunları adla göstərir, heç biri dəyişməyib.
- **`redeem_code`**: kod `redeemed_by is not null or redeemed_at is not null` olanda işlənmiş sayılır (`redeemed_by` sahib silinəndə null olur).
- **`suspension_holds (identity_hash, until, reason)`**: `prepare_account_deletion` dayandırma hələ qüvvədədirsə e-poçtun (kiçik hərflə) və telefonun (yalnız rəqəmlər) HMAC-SHA256 heşini yazır; `_on_auth_user_created` eyni heşli yeni hesabı həmin vaxta qədər dayandırır (`audit_events.kind = 'suspension_carried'`). Klientə tam bağlıdır.
- **`streak_freeze_earn`**: `app_config.ads_enabled = false` → `ads_disabled`; dayandırılmış və ya mövcud olmayan hesab → `forbidden`.
- **`_user_rate_keys`**: 13 bucket (`pw_check` əlavə olundu); yeni `_user_rate` bucket-i yazanda bu siyahıya da əlavə et, yoxsa sayğac hesab silinəndən sonra gün bitənə qədər qalar.

## Saxlama siyasəti

| Məlumat | Müddət | Səbəb |
| --- | --- | --- |
| `question_views` | 35 gün | Gündəlik limit və sürət yoxlaması yalnız son günlərə baxır |
| Yarımçıq test (`active`) | 7 gündən sonra `abandoned` | Nəticəyə təsir etmir; köhnə kursorlar yığılmasın |
| `live_events` (webhook təkrar qoruması) | 30 gün | Təkrar hadisə pəncərəsi dəqiqələrdir |
| `live_chat` | Dərs bitəndən 90 gün sonra | Mübahisə halları üçün kifayətdir |
| `audit_events` | Klient siqnalları 180 gün, qalanı 400 gün | Bir illik təhlükəsizlik araşdırması |
| `public_rate_hits`, `public_rate_days` (girişsiz marşrutların IP limiti, yalnız heş) | 2 UTC günü | Gündəlik pəncərə üçün kifayətdir; açar gündə dəyişir. Dəqiqə sayğacı ayrıca sətir deyil (gün sətrində yerində yenilənir), ona görə ayrıca qısa saxlama lazım deyil |
| `lesson_tickets` (səsli dərs bileti, yalnız SHA-256 heşi) | 120 saniyə etibarlıdır; köhnəsi növbəti biletdə və ya gecə silinir | Birdəfəlik giriş; açılış tarixçəsi `audit_events`-dədir (`lesson_ticket`, `lesson_open`) |
| `app_metrics` (adsız sayğaclar) | 90 gün, gündə ≤ 2000 sətir | Şəxsi məlumat yoxdur; hesab silinəndə silinəcək sətir də yoxdur |
| Cavablar, gündəlik, FSRS kartları | Hesab silinənə qədər | Tələbənin öz tarixçəsi |
| `friendships` `declined` (Dalğa 3) | `responded_at`-dan 30 gün | `request_cooldown` ilə eyni müddət |
| `friendships` `pending` | `created_at`-dan 90 gün (alanın həmin sorğu bildirişi ilə) | Cavabsız sorğu yığılmasın |
| `notifications` | oxunmuş: `read_at`-dan 90 gün; oxunmamış: `created_at`-dan 180 gün | Tətbiqdaxili tarixçə |
| `content_reports` | bağlanmış: `resolved_at`-dan 180 gün (snapshot və `note` ilə; şikayətçi hesabını silibsə `note` silmə anında null olur); açıq: bağlanana qədər | Moderasiya sübutu |
| `feed_comments` (moderasiya ilə gizlədilmiş) | `hidden_at`-dan 180 gün | Admin bərpası üçün pəncərə |
| `suspension_holds` (dayandırılmış halda silinən hesabın e-poçt/telefon heşi) | dayandırma bitənə qədər; vaxtı keçən sətir növbəti `prepare_account_deletion`-da silinir | Dayandırmadan hesabı silib yenidən yaratmaqla çıxmaq olmasın |
| `username_holds`, `username_released` (HMAC) | `until`-dən sonra (30 gün) | Təqlidin qarşısı |
| `feed_events`, `feed_likes`, `feed_comments` (görünən), `user_stats`, `user_library_reads`, `user_blocks`, `friendships` `accepted` | Hesab silinənə qədər | Tələbənin öz tarixçəsi |
| Yetim avatar faylları | 1 gündən sonra Edge süpürgəsi (`account/delete` sonunda ən çox 10, `admin/maintenance/avatars` ən çox 200); `maintenance_cleanup` yalnız sayır (`avatar_orphans`) | Cədvəldən birbaşa silmə Storage faylını silmir (Supabase) |

Silmə 20 000 sətirlik hissələrlə gedir (uzun kilid yoxdur). Əl ilə: `select public.maintenance_cleanup();` (v3, `20261209000006`: Dalğa 3 cədvəlləri də; cavabda hər cədvəl üzrə say və `avatar_orphans`).

## Miqyas qeydləri

- Hər xarici açarın indeksi var (hesab silinməsi və admin dayandırması böyük cədvəlləri skan etmir). Yoxlama sorğusu: `docs/PERFORMANCE.md`.
- Ən sürətli böyüyən cədvəllər: `answers`, `question_views`, `audit_events`. `answers` 50 milyon sətirə çatanda aylıq bölmələrə (partition) keçid planlaşdırılır (ADR-0007).
- `question_views`-in əsas açarı (`id`) cədvəl boş ikən əlavə olunub (`20261222000010`); əsas açarsız cədvəl qalmayıb (test 50).
- Bütün siyahı RPC-ləri limitlidir (20–500 sətir); audit açar-dəst səhifələmə ilə.

## Məzmun

Real sual bankı repoya yazılmır (`/content/`, `supabase/seed.private.sql` gitignore-dadır). `supabase/seed.sql` yalnız `[DEMO]` etiketli nümunə suallar və məkanlardır.

Sual formatı: `options` (2–6 sətir massivi), `answer_index`, `option_explanations` (hər variant üçün izah), `explanation`, `level` (1–3), `trap`, `law_ref`, `status` (`draft → review → published → retired`).

## Sual idxalı (CSV)

Şablon: [templates/suallar-sablon.csv](templates/suallar-sablon.csv) (Excel-də açın, doldurun, "CSV UTF-8" kimi saxlayın; ayırıcı `;` və ya `,` ola bilər).

| Sütun | Məcburi | Qayda |
| --- | --- | --- |
| Fənn | bəli | Mövcud fənn kodu (`informatika`, `az-dili`, `qanun`) |
| Mövzu | bəli | Yoxdursa yaradılır (pulsuz deyil) |
| Sual | bəli | ≤ 4000 simvol |
| A … F | A, B məcburi | Ardıcıl, boşluqsuz, təkrarsız |
| Düzgün | bəli | Mövcud variantın hərfi |
| İzah, İzah A … İzah F | xeyr | Boşdursa xəbərdarlıq verilir |
| Çətinlik | xeyr | 1/2/3 və ya asan/orta/çətin (defolt orta) |
| Tələ | xeyr | bəli/xeyr |
| İstinad | xeyr | Qanun maddəsi və s. |

```bash
npm run import:questions -- suallar.csv --dry-run
```

```bash
npm run import:questions -- suallar.csv --db "$DATABASE_URL"
```

Hər hansı sətirdə xəta varsa heç nə yazılmır (sətir nömrəsi ilə siyahı çıxır). Eyni mövzuda eyni mətnli sual təkrar yazılmır, ona görə yenidən işə salmaq təhlükəsizdir. Defolt status `review` (tələbə görmür); pilot üçün `--status published`. Dərc etmə: tətbiqdə Kabinet → Müəllim otağı.

## Konspekt idxalı

Konspekt şkafını (`library_items`, mətn üçün `library_bodies`) müəllim otağı olmadan toplu doldurmaq üçün: `scripts/import-library.mts` (validasiya `packages/core/src/importLibrary.ts`). Manifest CSV-dir (UTF-8, BOM ola bilər, ayırıcı `;` və ya `,`), fayl yolları manifestə nisbətəndir. Manifest və fayllar repoya yazılmır.

| Sütun | Məcburi | Qayda |
| --- | --- | --- |
| Fənn | bəli | Mövcud fənn kodu (`supabase/prod/base.sql`; `--subjects` ilə dəyişmək olar) |
| Mövzu | xeyr | Mövcud mövzunun adı (yaradılmır; bazada yoxdursa SQL dayanır) |
| Başlıq | bəli | 1–140 simvol; eyni fənndə təkrar olmaz (böyük-kiçik hərf fərq etmir) |
| Növ | bəli | `pdf` və ya `text`/`mətn` |
| Pulsuz | xeyr | bəli/xeyr, defolt bəli. Pulsuz mərhələdə PDF yalnız `bəli` ilə açılır (`_library_access`: mətnə `free_access` kifayətdir, PDF-ə yox) |
| Fayl | bəli | `pdf`: `.pdf`, ≤ 15 MB (bucket limiti); `text`: `.txt`/`.md`, ≤ 200 000 simvol |

```bash
npm run import:library -- manifest.csv --dry-run
```

```bash
npm run import:library -- manifest.csv --sql ../idxal/konspekt.sql --ref <project-ref>
```

Hər hansı sətirdə xəta varsa heç bir fayl yazılmır (çıxış kodu 1). `--sql` üçün `--ref` məcburidir. Repodan kənarda üç fayl yazılır və **bu sıra ilə** işə salınır (repo qovluğunda, Git Bash; əmr sonda bu sıranı çap edir):

1. **Yükləmə** `konspekt.upload.sh` (istənilən qovluqdan işə salmaq olar): skript əvvəl repo qovluğuna keçir, bütün mənbə fayllarının mövcudluğunu yoxlayır, sonra hər PDF üçün `npx supabase storage cp <repo-ya nisbi yol> ss:///library/<fənn>/<uuid>.pdf --remote=<ref>`. Fayl artıq varsa (`Error status 400` + `Duplicate`/`already exists`) "artıq var" yazılır və bu xəta sayılmır; hər digər (və ya tanınmayan) xəta uğursuzdur: siyahı sona qədər gedir, uğursuzlar sadalanır, çıxış kodu 1. PDF-lər repo ilə eyni diskdə olmalıdır.
2. **Sınaq** `konspekt.sinaq.sql`: əsl SQL ilə eynidir, amma sonda `SINAQ` istisnası ilə hər şeyi geri qaytarır (yazılacaq/atlanacaq sayı mesajdadır). PDF storage-də yoxdursa ilk belə PDF-də dayanır, ona görə sınaq yalnız yükləmədən **sonra** tam işləyir.
3. **Əsl işə salma** `konspekt.sql`: bir `DO` bloku (hamısı və ya heç biri). Hər sətir `staff_library_add` ilə yazılır, yəni müəllim otağının yazdığı sətirdən fərqlənmir (`created_by` = `--staff` nömrəli müəllim/admin, defolt 1; audit `library_add`). Eyni fənn + başlıq artıq varsa atlanır. PDF `storage.objects`-də yoxdursa, metadata-da ölçüsü yoxdursa və ya ölçü fayldan fərqlidirsə heç nə yazılmır. Siyahı manifest sırası ilə görünsün deyə `created_at` sətir nömrəsi qədər saniyə geri çəkilir.

```bash
npx supabase db query --remote=<ref> --yes -f konspekt.sinaq.sql
```

```bash
npx supabase db query --remote=<ref> --yes -f konspekt.sql
```

PDF yolu yalnız fənn + başlıqdan alınır (təkrar qaydası ilə eyni: böyük-kiçik hərf fərq etmir), faylın məzmunundan yox. Təkrar işə salmada fayl eyni yola düşür, yetim fayl yaranmır. **Məhdudiyyət:** eyni başlıqla yeni məzmun yükləmək konspekti əvəz etmir: `cp` mövcud faylın üzərinə yazmır ("artıq var"), SQL sətri atlayır. Əvəz etmək üçün əvvəl köhnəsini müəllim otağından sil (`staff/library/delete` faylı da silir), sonra yenidən idxal et. Token və ya açar lazım deyil: Supabase CLI-nin öz girişi işlədilir.

İstehsalda yoxlanmış faktlar (2026-12-07, Supabase CLI 3.0.0, Windows + Git Bash, 16 İnformatika PDF-i):

- `storage cp` mütləq `C:/...` mənbəni qəbul etmir (`StorageUnsupportedOperationError`: `C:` sxem kimi oxunur); nisbi mənbə işləyir. Buna görə skript repo qovluğuna keçir və nisbi yol verir.
- `storage cp` mövcud obyektin üzərinə yazmır: təkrar yükləmə `StorageGatewayStatusError` "Error status 400" (dublikat) qaytarır.
- `storage cp` `storage.objects.metadata`-da `size` (fayl ölçüsü ilə eyni) və `mimetype: application/pdf` yazır, yəni SQL-in ölçü yoxlaması işləyir.
- `db query --remote` `staff_library_add`-i işlədə və `storage.objects`-i oxuya bilir. `raise notice` mesajları göstərilmir: görünən nəticə sonda fənn üzrə say sorğusudur (sınaqda isə `SINAQ ...` xəta mesajı).
- "Artıq var" tanınması xətanın gövdəsindəki `Duplicate`/`already exists` sözünə əsaslanır (storage API-nin standart dublikat cavabı); söz tapılmasa xəta uğursuz sayılır (təhlükəsiz tərəf).
