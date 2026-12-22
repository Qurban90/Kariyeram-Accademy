---
status: frozen
phase: 3
owner: orchestrator
updated: 2026-12-08
---

# Dalğa 3 kontraktı: T7 Bülleten, T8 Profil, T9 Ayarlar

Əlaqəli: [[CONTRACTS]], [[DECISIONS]], [[AGENT_STATE]].

Bu sənəd [[CONTRACTS#Dalğa 3]] konturunu əvəz edir. Hər şey [[CONTRACTS#Dəyişməyən əsaslar]] üzərində qurulur: marşrut `POST /functions/v1/api/<marşrut>`, istifadəçi tokendən, xəta `{error, requestId}`, yazı yalnız `security definer` RPC ilə (`service_role`), migrasiya yalnız irəli. Dondurulmuş bölmə yalnız orkestrator vasitəsilə dəyişir. Əsas qərarlar: Q4 (defolt açıq), Q5/H4 (ixtiyari parol), Q6 (push sonra), S1, S2 (iki tərəfli dostluq), A1, D-07, D-08, H6, H7.

## 0. Ən vacib qərarlar (qısa)

1. **Başqa istifadəçiyə istinad yalnız `student_no` ilə** (`no`). Daxili UUID heç bir sosial cavabda klientə getmir; marşrutlar `no` qəbul edir (IDOR və UUID sızması bağlanır).
2. **Bir nailiyyət cədvəli:** `feed_events` həm nailiyyət reyestri (profil nişanları), həm bülleten mənbəyidir. Unikal açar `(user_id, kind, scope, level)` təkrarı DB səviyyəsində bağlayır. `show_in_feed = false` olanda hadisə **yazılır, oxunuşda gizlənir**.
3. **Statistika serverdə, artımla:** `user_stats` `submit_answer`, `finish_session`, `library_open` içində bir sətirlik yeniləmə ilə saxlanır. Telefonun `progress.ts` hesablaması əvəz olunur.
4. **İmtahan sızması bağlanır:** imtahan rejimində `correct_total` cavab anında yox, `finish_session`-da artır (yoxsa profil sayğacından cavabın düzlüyü test ortasında bilinərdi).
5. **Avatar: ictimai bucket, server yükləyir.** Klient şəkli kəsib JPEG-ə çevirir, base64 ilə `settings/avatar`-a göndərir; server formatı və ölçünü yoxlayır, EXIF-i silir, təsadüfi adla yazır. Ünvan təxmin olunmur, siyahı bağlıdır.
6. **`citext` yoxdur:** `username` kiçik hərflə saxlanır, `check` regex və qismən unikal indeks. Lokal test klasterinə əlavə genişlənmə lazım deyil.
7. **Like idempotentdir:** `feed/like` `liked: boolean` (istənilən vəziyyət) qəbul edir və həqiqi `{liked, like_count}` qaytarır. Toggle deyil.
8. **Limitlər Dalğa 2-nin sayğacı ilə:** `public_rate_take` (`20261208000001_onboarding_diagnostic.sql`) istifadəçi açarı ilə təkrar istifadə olunur; yeni limit cədvəli yoxdur.

## 1. Məlumat modeli

Migrasiyalar (bölmə 12-dəki dilimlər): `20261209000001_social_profile.sql`, `…02_stats_milestones.sql`, `…03_friends.sql`, `…04_feed.sql`, `…05_moderation_lifecycle.sql`. Hamısı əlavədir: `add column if not exists`, `create table if not exists`, `create or replace function`. `drop`, `rename`, `alter type`, mövcud sütunun dəyişməsi yoxdur. Genişlənmə: yalnız mövcud `pgcrypto` (`extensions.digest`, `gen_random_uuid`). `citext` Supabase-də var, amma işlədilmir (səbəb 0.6).

### 1.1 `profiles`-ə əlavələr

| Sütun | Tip, defolt | Qayda |
| --- | --- | --- |
| `username` | `text null` | `check (username ~ '^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$' and username ~ '[a-z]' and username !~ '[._]{2}')`; `create unique index profiles_username on profiles (username) where username is not null` |
| `username_changed_at` | `timestamptz null` | dəyişmə limiti üçün |
| `avatar_path` | `text null` | `check (avatar_path ~ '^a/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$')` |
| `is_private` | `boolean not null default false` | qapalı profil |
| `show_in_feed` | `boolean not null default true` | nailiyyətlər dostların bülletenində görünür |
| `notify` | `jsonb not null default '{"likes":true,"comments":true,"friend_requests":true,"streak_reminder":true,"reminder_hour":20}'` | `check (jsonb_typeof(notify) = 'object')`; açarlar RPC-də yoxlanır |

Mövcud istifadəçilər: `add column … not null default <sabit>` sətirləri yenidən yazmır (Postgres 11+ sürətli defolt) və hər mövcud profilə `is_private = false`, `show_in_feed = true` verir. Yəni pilot hesabları Q4-ə uyğun **dərhal görünəndir**. `show_on_board` (şərəf lövhəsi, defolt `false`) toxunulmur: ayrıca razılıqdır.

### 1.2 Yeni cədvəllər

Hamısında `enable row level security`, klient siyasəti yoxdur, `revoke all … from anon, authenticated` (bölmə 2). İstifadəçiyə istinad edən hər xarici açarın indeksi var (ADR-0007).

**`user_stats`** (S2): bir istifadəçi, bir sətir.

| Sütun | Tip | Qayda |
| --- | --- | --- |
| `user_id` | `uuid pk` | `references profiles (id) on delete cascade` |
| `answered_total`, `correct_total`, `tests_finished`, `konspekt_opened`, `active_days`, `streak_current`, `streak_longest` | `int not null default 0` | `check (>= 0)` |
| `study_ms` | `bigint not null default 0` | `check (>= 0)` |
| `last_active_day` | `date null` | Bakı tarixi |
| `updated_at` | `timestamptz not null default now()` | |

**`user_library_reads`** (S2): açılmış konspektlər (fərqli say üçün). `user_id uuid` (FK cascade), `item_id uuid` (`references library_items on delete cascade`), `first_at timestamptz default now()`, `pk (user_id, item_id)`, indeks `(item_id)`.

**`feed_events`** (S2): nailiyyət reyestri və bülleten.

| Sütun | Tip | Qayda |
| --- | --- | --- |
| `id` | `bigint generated always as identity pk` | səhifələmə kursoru |
| `user_id` | `uuid not null` | FK cascade; indeks `(user_id, id desc)` |
| `kind` | `text not null` | `check (kind in ('solved','streak','exam','topic_done'))` |
| `scope` | `text not null default ''` | `exam`: fənn ID-si, `topic_done`: mövzu UUID-i, qalanı `''`; `length ≤ 64` |
| `level` | `int not null` | `check (level > 0)` |
| `payload` | `jsonb not null default '{}'` | obyekt, `octet_length(payload::text) ≤ 1000` |
| `backfill` | `boolean not null default false` | geriyə doldurulan: bülletendə yox, profildə var |
| `like_count`, `comment_count` | `int not null default 0` | `check (>= 0)`; trigger saxlayır |
| `hidden_at` | `timestamptz null` | moderasiya |
| `hidden_by` | `uuid null` | `on delete set null`, indeks |
| `created_at` | `timestamptz not null default now()` | |
| | | `unique (user_id, kind, scope, level)` |

**`friendships`** (S3): cütə bir sətir.

| Sütun | Tip | Qayda |
| --- | --- | --- |
| `user_a`, `user_b` | `uuid not null` | FK cascade; `check (user_a < user_b)`; `pk (user_a, user_b)`; indeks `(user_b, user_a)` |
| `requested_by` | `uuid not null` | `check (requested_by in (user_a, user_b))` |
| `state` | `text not null` | `check (state in ('pending','accepted','declined'))` |
| `created_at` | `timestamptz not null default now()` | |
| `responded_at` | `timestamptz null` | qəbul və ya rədd vaxtı |

**`user_blocks`** (S3): `blocker_id`, `blocked_id` (FK cascade, `check (blocker_id <> blocked_id)`), `created_at`, `pk (blocker_id, blocked_id)`, indeks `(blocked_id)`.

**`username_holds`** (S1): köhnə ad 30 gün başqasına verilmir (təqlidin qarşısı). `username text pk`, `user_id uuid not null` (FK cascade), `until timestamptz not null`, indeks `(user_id)`, `(until)`.

**`moderation_terms`** (S1): şərh, ad və istifadəçi adı süzgəci. `term text pk check (term = lower(term) and length(term) between 2 and 40)`, `added_by uuid null` (`on delete set null`), `created_at`. Siyahının məzmunu repoya yazılmır, sahib SQL ilə doldurur (bölmə 13).

**`feed_likes`** (S4): `event_id bigint` (`references feed_events on delete cascade`), `user_id uuid` (FK cascade), `created_at`, `pk (event_id, user_id)`, indeks `(user_id)`.

**`feed_comments`** (S4):

| Sütun | Tip | Qayda |
| --- | --- | --- |
| `id` | `bigint identity pk` | |
| `event_id` | `bigint not null` | FK cascade; indeks `(event_id, id desc)` |
| `user_id` | `uuid not null` | FK cascade; indeks `(user_id, created_at desc)` |
| `body` | `text not null` | `check (length(body) between 1 and 300)` |
| `client_id` | `uuid not null` | `unique (user_id, client_id)`: təkrar göndəriş eyni sətri qaytarır |
| `created_at` | `timestamptz not null default now()` | |
| `hidden_at`, `hidden_by` | moderasiya | `hidden_by on delete set null`, indeks |

Silmə **sərtdir** (`delete`), `deleted_at` yoxdur: müəllif sildisə mətn bazada qalmır.

**`notifications`** (S3, S4): tətbiqdaxili; gələcək uzaq push-un mənbəyi (Q6).

| Sütun | Tip | Qayda |
| --- | --- | --- |
| `id` | `bigint identity pk` | |
| `user_id` | `uuid not null` | alan; FK cascade; indeks `(user_id, id desc)` |
| `kind` | `text not null` | `check (kind in ('friend_request','friend_accept','like','comment'))` |
| `actor_id` | `uuid not null` | FK cascade; indeks |
| `event_id` | `bigint null` | `references feed_events on delete cascade`; indeks |
| `comment_id` | `bigint null` | `references feed_comments on delete cascade`; indeks |
| `count` | `int not null default 1` | like-ların birləşməsi |
| `created_at`, `read_at`, `pushed_at` | `timestamptz` | `pushed_at` push gələnə qədər `null` qalır |
| | | `create unique index notifications_like_open on notifications (user_id, event_id) where kind = 'like' and read_at is null` |

**`content_reports`** (S5):

| Sütun | Tip | Qayda |
| --- | --- | --- |
| `id` | `bigint identity pk` | |
| `reporter_id` | `uuid null` | `on delete set null` (hesab silinəndə şikayət anonim qalır); indeks |
| `target_kind` | `text not null` | `check in ('comment','event','profile')` |
| `target_user` | `uuid not null` | FK **cascade**; indeks |
| `comment_id`, `event_id` | `bigint null` | `on delete set null`; indeks |
| `reason` | `text not null` | `check in ('spam','harassment','hate','sexual','impersonation','other')` |
| `note` | `text null` | `≤ 300` |
| `snapshot` | `text null` | şikayət anındakı mətn (şərh, ad, istifadəçi adı), `≤ 600` |
| `status` | `text not null default 'open'` | `check in ('open','actioned','dismissed')`; indeks `(id desc) where status = 'open'` |
| `action`, `resolved_by` (`set null`), `resolved_at`, `created_at` | | |
| | | `create unique index content_reports_once on content_reports (reporter_id, target_kind, target_user, coalesce(comment_id, event_id, 0)) where status = 'open'` |

### 1.3 Storage: `avatars` bucket (S1)

`insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('avatars','avatars', true, 262144, array['image/jpeg']) on conflict do nothing` (`library` bucket-i kimi `storage` sxemi yoxlaması ilə). `storage.objects` üçün klient siyasəti **yoxdur**: siyahı və yazı yalnız `service_role`. Yol `a/<uuid v4>.jpg` (istifadəçi ID-si yoxdur). Ünvan: `{SUPABASE_URL}/storage/v1/object/public/avatars/<yol>`.

Seçimin səbəbi (ictimai bucket, imzalı URL yox): (1) avatar Q4 üzrə ictimai kartın hissəsidir, qapalı profildə də görünür; (2) bülleten 20 kartı bir səhifədə göstərir: imzalı URL hər sətirdə Storage çağırışı və vaxtı keçən, keşlənməyən ünvan deməkdir; (3) pulsuz planda şəkil transformasiyası yoxdur (`config.toml`: Pro), ona görə ölçü klientdə kiçildilir. Risk: ünvanı bilən onu dəyişənə qədər aça bilər; avatar dəyişəndə və hesab silinəndə köhnə fayl silinir.

## 2. Avtorizasiya modeli

### 2.1 RLS

| Cədvəl | Klient birbaşa nə oxuyur |
| --- | --- |
| `profiles` (yeni sütunlar) | mövcud `profiles_read` qalır: yalnız öz sətri (və müəllim/admin). **Genişləndirilmir**: başqasının profili yalnız RPC ilə (sətirdə `suspension_reason` var) |
| `user_stats`, `user_library_reads`, `feed_events`, `feed_likes`, `feed_comments`, `friendships`, `user_blocks`, `notifications`, `content_reports`, `moderation_terms`, `username_holds` | **heç nə**. RLS açıq, siyasət yoxdur, `revoke all from anon, authenticated`. Oxu yalnız Edge API → RPC |
| `storage.objects` (`avatars`) | siyahı və yazı yoxdur; fayl ictimai URL ilə |

Realtime bu dalğada yoxdur: siyasətsiz cədvəl Realtime-a verilmir, sayğaclar sorğu ilə yenilənir.

### 2.2 Ortaq köməkçilər (hamısı `security definer`, `service_role`)

| Funksiya | Nə edir |
| --- | --- |
| `_actor_ok(p_user) → text` | `no_profile` / `suspended` (`suspended_until > now()`) / `consent_required` (`_consented`) / `null`. Bütün sosial **yazılarda**. Cihaz yoxlaması (`_guard`) burada yoxdur: tək cihaz qaydası bankı qoruyur, sosialı yox |
| `_user_rate(p_user, p_bucket text, p_per_min int, p_per_day int) → boolean` | `public_rate_take(encode(extensions.digest(p_user::text \|\| ':' \|\| p_bucket, 'sha256'), 'hex'), …)->>'ok'`. Sayğaclar Dalğa 2-nin `maintenance_cleanup`-ı ilə 2 gündən sonra silinir |
| `_premium(p_user) → boolean` | `exists (enrollments where student_id = p_user and access_until > now())`. `free_access` nişan vermir ([[CONTRACTS#Dalğa 2]]) |
| `_blocked(a, b) → boolean` | hər iki istiqamətdə `user_blocks` |
| `_friends(a, b) → boolean` | `friendships` sətri `state = 'accepted'` (`least/greatest` ilə açar) |
| `_relation(v, t) → text` | `self`, `friend`, `incoming`, `outgoing`, `none`, `blocked_by_me`, `hidden` (`t` `v`-ni bloklayıb və ya razılıq verməyib, yəni yoxdur) |
| `_card(v, t) → jsonb` | `{no, name, username, avatar_path, premium, role, private}`. `name`: `v = t`, dost, açıq profil və ya `t`-nin `v`-yə gözləyən sorğusu varsa tam ad (`display_name`, boşdursa `'Tələbə ' \|\| no`); əks halda `_short_name(display_name, student_no)`. `role`: `teacher`/`admin`, tələbə üçün `null` (rəsmi nişan; təqlidə qarşı) |
| `_text_ok(p_text) → text` | `null` / `link_not_allowed` (`~* '(https?://\|www\.\|t\.me/\|\.(com\|az\|ru\|net\|org)\y)'`; Postgres-də söz sərhədi `\y`-dir, `\b` deyil) / `content_blocked` (`lower(p_text)` `moderation_terms`-dən birini ehtiva edir) |
| `_username_check(p) → text` | format (1.1), qadağan siyahı (`admin, administrator, karyeram, accademy, academy, support, destek, moderator, staff, muellim, teacher, official, resmi, help, system, root, api, www, info, me, settings, profile, feed, null, undefined`), alt sətir `karyeram`, `admin`, `moderator`, `support`, `moderation_terms`, `username_holds` (`until > now()`, başqa istifadəçi) |

Edge `avatar_path` açarını cavabdan çıxarmazdan əvvəl `avatar_url`-a çevirir (`_shared/social.ts` `withAvatarUrls`): klient yolu görmür.

### 2.3 RPC-lər: kim çağırır, nə yoxlanır

Hamısı `revoke execute … from public, anon, authenticated; grant execute … to service_role` (20261104000012-dəki `do $$ foreach` nümunəsi). Edge `p_user`-i tokendən verir.

| RPC | Yoxlamalar |
| --- | --- |
| `settings_get(p_user)` | profil var |
| `settings_profile(p_user, p_display_name, p_set_username bool, p_username)` | `_actor_ok`; ad `2..80`, `_text_ok`, tələbə üçün adda `karyeram/admin/moderator` → `name_reserved`; `_user_rate('name', 3, 5)`; istifadəçi adı `_username_check`, `username_changed_at` 14 gün (ilk təyin limitsiz), köhnə ad `username_holds`-a 30 gün; unikal pozuntu → `username_taken` |
| `settings_privacy(p_user, p_is_private, p_show_in_feed)` | `_actor_ok`; `null` = dəyişmə |
| `settings_notify(p_user, p_notify jsonb)` | yalnız məlum açarlar, tiplər (`reminder_hour` `0..23`), birləşdirmə (`notify \|\| süzülmüş`) |
| `set_avatar(p_user, p_path)` / `clear_avatar(p_user)` | `_actor_ok`; yol formatı; `_user_rate('avatar', 2, 10)`; köhnə yolu qaytarır (Edge faylı silir) |
| `account_security(p_user)` | `auth.users.encrypted_password` boş deyilsə `has_password`; e-poçt və telefon `_mask_email` / `_mask_phone` ilə |
| `profile_view(p_viewer, p_no bigint null)` | `p_no null` = özü; `_relation = 'hidden'` → `not_found`; başqası üçün `_user_rate('profile', 20, 500)` |
| `profile_search(p_viewer, p_q)` | `_user_rate('search', 10, 200)`; yalnız dəqiq uyğunluq (bölmə 5) |
| `friend_request / friend_cancel / friend_respond / friend_remove(p_user, p_no …)` | `_actor_ok`; hədəf `hidden` → `not_found`; `blocked_by_me` → `unblock_first`; limitlər (bölmə 5) |
| `friends_list(p_user, p_kind, p_cursor)` | yalnız özünün siyahısı |
| `block_set(p_user, p_no, p_blocked)`, `blocks_list(p_user)` | `_actor_ok`; `_user_rate('block', 10, 50)` |
| `feed_list(p_viewer, p_before)` | razılıq; görünmə qaydası 5.4 |
| `feed_like(p_user, p_event, p_liked)` | `_actor_ok`; `_can_see_event`; öz hadisəsi → `self_target`; `_user_rate('like', 60, 1000)` |
| `feed_comments(p_viewer, p_event, p_before)` | `_can_see_event`; bloklananların şərhləri süzülür |
| `feed_comment_add(p_user, p_event, p_body, p_client_id)` | `_actor_ok`; `_can_see_event`; `_text_ok`; `_user_rate('comment', 5, 200)` |
| `feed_comment_delete(p_user, p_comment)` | yalnız müəllif (`user_id = p_user`), başqasınınkı → `forbidden` |
| `notifications_list / notifications_read / social_summary(p_user …)` | yalnız öz `user_id` sətirləri |
| `content_report(p_user, p_kind, p_target, p_reason, p_note)` | `_actor_ok`; hədəfi görə bilir; `_user_rate('report', 5, 20)` |
| `admin_moderation_list / admin_moderation_act(p_admin …)` | `is_admin`; Edge `admin/*` üçün həmişə `aal2` (`mfa.ts` `mfaGate`); hər əməl `audit_events` (`kind = 'moderation'`, `detail.by`) |

Dayandırılmış hesab: GoTrue qadağası olanda Edge `suspendedGate` bütün sosial marşrutları bağlayır (yalnız `account/export`, `account/delete` qalır). DB dayandırması (məs. `pace`, 1 saat) yazıları `_actor_ok` ilə bağlayır, oxuya bilir.

## 3. Nailiyyət mühərriki

### 3.1 Növlər

Hədlər bir funksiyadadır: `_ms_levels(kind) → int[]` (dəyişmək = yeni migrasiyada `create or replace`).

| `kind` | `level` (həd) | `scope` | `payload` | Harada yazılır |
| --- | --- | --- | --- | --- |
| `solved` | 50, 200, 500, 1000, 2500, 5000 (cavablanmış, boş olmayan sual) | `''` | `{ "total": 200 }` | `submit_answer` → `_stats_on_answer`: köhnə say `< həd ≤` yeni say |
| `streak` | 7, 30, 100 gün | `''` | `{ "days": 30 }` | `_stats_on_answer`: günün ilk cavabında seriya artanda |
| `exam` | 80, 90, 100 (%) | fənn ID-si | `{ "subject": "qanun", "subject_name": "Qanunvericilik", "percent": 86.0, "total": 50 }` | `finish_session`, `mode = 'exam'`, `total ≥ 20`, `percent ≥ 80`; səviyyə 80/90/100 aralığıdır; eyni fənndə bərabər və ya yüksək səviyyə varsa yazılmır (aşağı səviyyə sonradan çıxmır) |
| `topic_done` | 1 | mövzu UUID-i | `{ "topic_name": "…", "subject_name": "…", "total": 120 }` | `finish_session`: sessiyadakı hər mövzu üçün dərc olunmuş sual `≥ 10` və hamısı görülüb (`srs_cards` ∪ bu sessiyanın `answers`-ı). Tərif `my_progress`-in `seen = total` ilə eynidir |

D-07-dən fərq: 100 günlük seriya və 2500/5000 həddi köhnə medalları (`packages/core/src/badges.ts`: 100 gün, 5000 düz) itirməmək üçün əlavə olunub. "İpucu" növü yoxdur.

### 3.2 Təkrar və görünmə

- `_milestone(p_user, p_kind, p_scope, p_level, p_payload)`: `insert … on conflict (user_id, kind, scope, level) do nothing`. Təkrar çağırış, şəbəkə təkrarı və paralel sessiya ikinci sətir yaratmır. Seriya qırılıb yenidən 7-yə çatanda yeni hadisə yoxdur (nailiyyət "ilk dəfə" deməkdir).
- `show_in_feed = false`: hadisə **yazılır**, `feed_list` oxuyanda gizlədir (`actor.show_in_feed or actor = viewer`). Səbəb: (1) nailiyyət istifadəçinin özünə (profil nişanları) aiddir və itməməlidir; (2) ayarı söndürmək keçmiş hadisələri də dərhal gizlədir; (3) yazı yolunda məxfilik məntiqi yoxdur. Ayar yenidən açılanda gizli dövrün hadisələri öz tarixində (geridə) görünür, lentin başına çıxmır.
- Moderasiya: `hidden_at is not null` hadisə heç kimə (sahibindən başqa profildə də) bülletendə göstərilmir.

### 3.3 Geriyə doldurma (S2 migrasiyasında, bir dəfə)

1. `user_stats` hər profil üçün mövcud məlumatdan: `answers` ⋈ `test_sessions` (`chosen is not null` → `answered_total`; `correct_total` yalnız bitmiş və ya imtahan olmayan sessiyalardan; `study_ms = sum(least(coalesce(server_ms, ms), 300000))`); `tests_finished` (`state = 'finished'`); aktiv günlər `answered_at`-ın Bakı tarixi; `streak_longest` və `streak_current` boşluq-ada üsulu ilə; `konspekt_opened` və `user_library_reads` `audit_events` `library_open` sətirlərindən (400 gün saxlanır, mövcud material).
2. `feed_events` `backfill = true` ilə: keçilmiş `solved` hədləri, `streak_longest`-ə qədər `streak` hədləri, bitmiş imtahanlardan fənn üzrə ən yaxşı səviyyə, tam görülmüş mövzular.
3. Səbəb: geriyə doldurma olmasa, mövcud istifadəçi növbəti cavabda köhnə hədləri yenidən keçməz, amma 50 sualı çoxdan keçmiş tələbə profildə nişansız qalardı; `backfill = false` olsaydı, migrasiya günü bülleten köhnə nailiyyətlərlə dolardı. `backfill` sətirləri bülletendə heç vaxt görünmür, nişan kimi profildə görünür və təkrarı unikal açarla bloklayır.
4. Pilot bazası kiçikdir (onlarla istifadəçi); sorğu saniyələrdir. Təkrar işə salmada `on conflict do nothing` və `insert … where not exists` ilə 0 dəyişiklik.

### 3.4 İsti yolun dəyəri (`answer`)

`submit_answer`-ə (son versiya `20261120000001_security_hardening.sql`, olduğu kimi köçürülür) cavab yazıldıqdan sonra bir çağırış əlavə olunur: `perform _stats_on_answer(p_student, v_server_ms, p_chosen is not null, case when s.mode = 'exam' then null else v_ok end)`. İçində: `user_stats` sətrini PK ilə `select … for update` (yoxdursa `insert`), bir `update`, iki tam ədəd müqayisəsi; `feed_events`-ə yazı yalnız həd keçiləndə (nadir). Sıx indeks taraması, `count(*)`, fan-out yoxdur: hadisə dostlara kopyalanmır, bülleten oxunuşda yığılır. Eyni istifadəçinin yalnız bir aktiv sessiyası olduğu üçün sətir kilidində yarış yoxdur. Təkrar göndəriş `out_of_order` ilə daha əvvəl qayıdır, sayğac iki dəfə artmır. Qəbul meyarı: `tests/load` ilə `answer` p95 dəyişikliyi ≤ 5 % (bölmə 11).

## 4. Statistika və seriya

| Göstərici | Tərif | Harada artır |
| --- | --- | --- |
| `answered_total` ("həll olunmuş sual") | serverin qəbul etdiyi, boş olmayan cavab sətirləri (təkrar həll də sayılır) | `submit_answer` |
| `correct_total` | düz cavablar; imtahanda **yalnız bitəndə** | adi rejim: `submit_answer`; imtahan: `finish_session` (`v_correct`) |
| `study_ms` ("oxuma vaxtı") | `sum(least(server_ms, 300000))`: sualın verilmə anından (`question_views.viewed_at`) cavaba qədər server vaxtı, sual başına ən çox 5 dəqiqə. Klientin `ms`-inə etibar edilmir. Boş cavab da daxildir | `submit_answer` |
| `tests_finished` | bitmiş test sessiyaları | `finish_session` (ilk bitmə, `already` yox) |
| `konspekt_opened` | açılmış fərqli konspektlər (mətn və PDF) | `library_open` (son versiya `20261120000001`): `user_library_reads`-ə yeni sətir düşəndə |
| `active_days`, `streak_current`, `streak_longest`, `last_active_day` | aktiv gün = Bakı günü (`(_day_start() at time zone 'Asia/Baku')::date`) ərzində ən az bir boş olmayan cavab. Eyni gün: dəyişmir; dünən: `+1`; köhnə: `1` | `_stats_on_answer` |

Oxunuşda: `streak_shown = case when last_active_day >= bakı_bu_gün - 1 then streak_current else 0 end` (yenilənməyən sətir köhnə seriyanı göstərmir). Konspekti oxuma **vaxtı** ölçülmür: klientin "nə qədər oxudum" siqnalı yoxlanıla bilmir; yalnız açılış sayı. Konspekt açmaq seriyaya **sayılmır** (bir toxunuşla seriya saxlamaq olmasın).

Telefon hesablamasının əvəzi: `apps/app/src/lib/progress.ts` (`progressFrom`, son 100 gündəlik sətri) `(tabs)/index.tsx` və `diary.tsx`-də `useMyProfile().stats` və `milestones` ilə əvəz olunur; S2 birləşəndən sonra B onu silir, `packages/core/src/badges.ts` UI-da işlədilmir (testləri ilə qalır, sonra orkestrator silir). Rəqəmlər pilot istifadəçilərdə dəyişə bilər (köhnə: test bitən günlər; yeni: cavab verilən günlər); mənbə serverdir, uzlaşdırma yoxdur.

`session/finish` cavabına əlavə (geriyə uyğun): `milestones: Milestone[]` = bu sessiya ərzində (`created_at ≥ started_at`, `backfill = false`) qazanılan nailiyyətlər. Gündəlik `payload`-una yazılmır. UI nəticə ekranında təbrik göstərir.

## 5. API

### 5.1 Qaydalar

- Bütün marşrutlar JWT tələb edir, `x-app-version` və texniki iş qapıları mövcuddur. Gövdə limiti 64 KB; istisna `settings/avatar`: 400 KB (`http.ts` `MAX_BODY_AVATAR`, `index.ts`-də `staff/library/add` kimi).
- `no`: `int 1..9_999_999_999`. `event`, `comment`, `before`: `int 1..Number.MAX_SAFE_INTEGER`. Kursorlar şəffaf deyil (rəqəm və ya `friends/list` üçün sətir).
- Validasiya `validate.ts` (`int`, `str`, `bool`, `oneOf`, `uuid`); xəta kodu `bad_<sahə>` (400).
- Yeni fayllar: `supabase/functions/_shared/social.ts`, `settings.ts`; `router.ts`-də qeydiyyat; `errors.ts` `statusFor`-a yeni kodlar (bölmə 7).

### 5.2 Ortaq tiplər

```ts
type UserCard = { no: number; name: string; username: string | null; avatar_url: string | null; premium: boolean; role: 'teacher' | 'admin' | null; private: boolean }
type Relation = 'self' | 'friend' | 'incoming' | 'outgoing' | 'none' | 'blocked_by_me'
type Stats = { answered_total: number; correct_total: number | null; study_minutes: number; konspekt_opened: number; tests_finished: number; active_days: number; streak_current: number; streak_longest: number; last_active_day: string | null }
type Milestone = { id: number; kind: 'solved' | 'streak' | 'exam' | 'topic_done'; scope: string; level: number; payload: Record<string, unknown>; at: string }
type ProfileView = { relation: Relation; card: UserCard; full: boolean; stats: Stats | null; milestones: Milestone[] | null; friends_count: number | null; friends_since: string | null }
type FeedItem = { id: number; kind: Milestone['kind']; level: number; payload: Record<string, unknown>; created_at: string; actor: UserCard & { me: boolean }; like_count: number; liked_by_me: boolean; comment_count: number }
type Comment = { id: number; author: UserCard; body: string; created_at: string; mine: boolean }
type Notification = { id: number; kind: 'friend_request' | 'friend_accept' | 'like' | 'comment'; actor: UserCard; count: number; event: { id: number; kind: string; level: number } | null; preview: string | null; created_at: string; read: boolean }
type Settings = { no: number; display_name: string; username: string | null; username_next_change_at: string | null; avatar_url: string | null; is_private: boolean; show_in_feed: boolean; show_on_board: boolean; notify: NotifyPrefs; premium: boolean; role: 'student' | 'teacher' | 'admin' }
type NotifyPrefs = { likes: boolean; comments: boolean; friend_requests: boolean; streak_reminder: boolean; reminder_hour: number }
type ContentReportReason = 'spam' | 'harassment' | 'hate' | 'sexual' | 'impersonation' | 'other'
type FriendPage = { items: { card: UserCard; since: string }[]; next: string | null; total: number }
type FeedPage = { items: FeedItem[]; next: number | null }
type CommentPage = { items: Comment[]; next: number | null }
type NotificationPage = { items: Notification[]; next: number | null; unread: number }
```

`Comment` və `Notification` adları DOM tipləri ilə toqquşmasın deyə `social.ts`-də `FeedComment` və `SocialNotification` kimi export olunur.

`study_minutes = floor(study_ms / 60000)`. `correct_total` yalnız `relation = 'self'` olanda rəqəmdir. `preview`: şərhin ilk 80 simvolu (yalnız `comment`).

### 5.3 Marşrutlar

**T8 · Profil, axtarış, dostluq, bloklama**

| Marşrut | Gövdə | Cavab | Xəta | Limit, idempotentlik |
| --- | --- | --- | --- | --- |
| `profile/get` | `no?` (yoxdursa özü) | `ProfileView` | `404 not_found` | başqası: dəqiqədə 20, gündə 500; oxuma |
| `profile/search` | `q: str 1..32` | `{ result: (UserCard & { relation: Relation }) \| null }` | `400 bad_q`, `429 rate_limited` | dəqiqədə 10, gündə 200 |
| `friend/request` | `no` | `{ relation }` | `400 self_target`, `404 not_found`, `409 unblock_first`, `409 friend_limit`, `429 pending_limit`, `429 request_cooldown`, `429 rate_limited` | gündə 50 sorğu, ən çox 100 cavabsız göndərilən, 1000 dost; idempotent: mövcud vəziyyəti qaytarır; qarşı tərəfin gözləyən sorğusu varsa **qəbul edir** (`friend`) |
| `friend/cancel` | `no` | `{ relation: 'none' }` | `404 not_found` (istifadəçi yoxdur) | idempotent; alanın `friend_request` bildirişi silinir |
| `friend/respond` | `no, accept: boolean` | `{ relation }` | `404 not_found` (sorğu yoxdur) | qəbul → `friend_accept` bildirişi; rədd → `declined`, sorğu göndərən 30 gün ərzində təkrar göndərə bilmir (`request_cooldown`) |
| `friend/remove` | `no` | `{ relation: 'none' }` | — | idempotent |
| `friends/list` | `kind: friends\|incoming\|outgoing`, `cursor?: str ≤ 40` | `{ items: { card: UserCard; since: string }[]; next: string \| null; total: number }` | `400 bad_cursor` | 50-lik səhifə, `since desc, no desc`; yalnız öz siyahısı |
| `block` | `no, blocked: boolean` | `{ blocked: boolean }` | `400 self_target`, `404 not_found` | dəqiqədə 10, gündə 50; idempotent |
| `blocks/list` | — | `{ items: UserCard[] }` | — | ən çox 500 |

Axtarış qaydası (anti-enumerasiya): `q` trim olunur, öndəki `#` və ya `@` atılır, kiçik hərfə çevrilir. `^[1-9]\d{0,9}$` → dəqiq `student_no`; istifadəçi adı formatı → dəqiq `username`; qalan → `400 bad_q`. Prefiks, ad parçası, siyahı **yoxdur**; nəticə 0 və ya 1 kartdır. Bloklayan, razılıq verməmiş və ya olmayan hədəf eyni cavabı verir: `{ result: null }`. Qapalı profil tapılır, amma kartında qısa ad var.

Bloklamanın təsiri (bir tranzaksiya): dostluq və sorğu sətri silinir; iki tərəf arasındakı bildirişlər silinir; bloklananın bloklayanın hadisələrinə yazdığı like və şərhlər və əksinə silinir (sayğaclar trigger ilə); qarşılıqlı görünmə hər yerdə bağlanır. Blokdan çıxmaq dostluğu bərpa etmir.

**T9 · Ayarlar**

| Marşrut | Gövdə | Cavab | Xəta | Limit |
| --- | --- | --- | --- | --- |
| `settings/get` | — | `Settings` | — | oxuma |
| `settings/profile` | `displayName?: str 2..80`, `username?: str 3..20 \| null` (`null` = sil) | `Settings` | `400 bad_displayName`, `400 name_reserved`, `400 content_blocked`, `400 bad_username`, `400 username_reserved`, `409 username_taken`, `429 username_cooldown`, `429 rate_limited` | ad: dəqiqədə 3, gündə 5; istifadəçi adı: 14 gündə bir dəyişmə (ilk təyin və silmə limitsiz); eyni dəyər → dəyişiklik yoxdur |
| `settings/privacy` | `isPrivate?: boolean`, `showInFeed?: boolean` | `Settings` | — | idempotent |
| `settings/notify` | `likes?`, `comments?`, `friendRequests?`, `streakReminder?: boolean`, `reminderHour?: int 0..23` | `Settings` | `400 bad_*` | idempotent |
| `settings/avatar` | `image: str` (JPEG base64, deşifrədən sonra ≤ 256 KB) | `{ avatar_url: string }` | `400 bad_image`, `413 too_large`, `429 rate_limited` | dəqiqədə 2, gündə 10 |
| `settings/avatar/remove` | — | `{ avatar_url: null }` | — | idempotent |
| `account/security` | — | `{ has_password: boolean; email: string \| null; phone: string \| null }` (maskalı) | — | oxuma |
| `account/board` | mövcud | mövcud | | lövhə razılığı ayrıca qalır |
| `account/tour` | mövcud (Dalğa 2) | `{ tour_done_at }` | | "Turu təkrar izlə": `done: false` |
| `account/export`, `account/delete` | mövcud | mövcud | | bölmə 9.3 |

Avatar emalı (Edge, `settings.ts`): base64 deşifrə → `sanitizeJpeg(bytes)` (`packages/core/src/jpeg.ts`, saf funksiya): `FF D8 FF` ilə başlayır və `FF D9` ilə bitir; SOF0/SOF2 başlığından ölçü `128..1024`, tərəflərin nisbəti ≤ 1.1; APP1–APP15 (EXIF, GPS, XMP) və COM seqmentləri **atılır**; pozuq struktur → `bad_image`. Sonra `avatars/a/<crypto.randomUUID()>.jpg` (`content-type: image/jpeg`, `x-upsert: false`) → `set_avatar` → köhnə fayl silinir (uğursuzluq yalnız log). Klient şəkli əvvəlcədən 512×512, `compress: 0.8` edir (bölmə 10). Avtomatik məzmun yoxlaması yoxdur: sonradan moderasiya (şikayət → admin `clear_avatar`).

Parol (H4): Edge marşrutu **yoxdur**, Supabase Auth-un öz çağırışları:

| Addım | Çağırış | Qeyd |
| --- | --- | --- |
| Təyin et / dəyiş | `supabase.auth.reauthenticate()` → istifadəçi e-poçt (və ya SMS) kodunu daxil edir → `supabase.auth.updateUser({ password, nonce })` | yeni kod tələbi oğurlanmış sessiya ilə parol qoymağı bağlayır |
| Parolla giriş | `supabase.auth.signInWithPassword({ email, password })` və ya `{ phone, password }` | girişdən sonra axın OTP ilə eynidir (`device/claim`, razılıq) |
| Unudulub | OTP ilə daxil ol, Ayarlardan yenisini qoy | ayrıca sıfırlama məktubu yoxdur |
| Konfiqurasiya | `.github/scripts/auth-config.mjs`: `password_min_length: 10` (ADR 0018), hərf və rəqəm tələbi, `security_update_password_require_reauthentication: true`; `config.toml`: `minimum_password_length = 10`, `password_requirements = "letters_digits"`, `[auth.email] secure_password_change = true` | Management API açar adları **yoxlanmayıb** (bölmə 13) |

Parol OTP-ni əvəz etmir; qeydiyyat yalnız OTP ilədir (klient `signUp` çağırmır). Parolla giriş `aal1` verir: müəllim və admin üçün `staff/*`, `admin/*` yenə TOTP (`aal2`) tələb edir (`mfaGate`, `_staff_aal_ok` dəyişmir). Parolu silmək Supabase-də istifadəçi API-si ilə yoxdur: təklif olunmur. Sızmış parol yoxlaması (HIBP) Pro plandadır: yoxdur. Biometrik giriş sonraya (H4). ADR 0012 "İxtiyari parol" orkestrator tərəfindən yazılır.

**T7 · Bülleten, like, şərh, şikayət, bildiriş**

| Marşrut | Gövdə | Cavab | Xəta | Limit, idempotentlik |
| --- | --- | --- | --- | --- |
| `feed/list` | `before?` | `{ items: FeedItem[]; next: number \| null }` | — | 20-lik səhifə, `id desc`; `next` = son elementin `id`-si |
| `feed/like` | `event, liked: boolean` | `{ event: number; liked: boolean; like_count: number }` | `400 self_target`, `404 not_found`, `429 rate_limited` | **idempotent**: istənilən vəziyyət; cavab həqiqi saydır. Yeni like → bildiriş (eyni hadisə üçün oxunmamış bir sətir, `count` artır) |
| `feed/comments` | `event, before?` | `{ items: Comment[]; next: number \| null }` | `404 not_found` | 30-luq səhifə, ən yenidən |
| `feed/comment` | `event, body: str 1..300, clientId: uuid` | `Comment` | `400 bad_body`, `400 link_not_allowed`, `400 content_blocked`, `404 not_found`, `429 rate_limited` | dəqiqədə 5, gündə 200; eyni `clientId` → eyni şərh (200) |
| `feed/comment/delete` | `comment` | `{ deleted: true }` | `403 forbidden` (başqasının şərhi) | idempotent: olmayan şərh də `{ deleted: true }` |
| `report` | `kind: comment\|event\|profile`, `target: int` (şərh/hadisə ID-si və ya `no`), `reason: spam\|harassment\|hate\|sexual\|impersonation\|other`, `note?: str 0..300` | `{ ok: true }` | `400 self_target`, `404 not_found`, `429 rate_limited` | dəqiqədə 5, gündə 20; eyni açıq şikayət təkrar yaranmır |
| `notifications/list` | `before?` | `{ items: Notification[]; next: number \| null; unread: number }` | — | 30-luq səhifə |
| `notifications/read` | `upTo?` (yoxdursa hamısı) | `{ unread: 0 }` | — | idempotent |
| `social/summary` | — | `{ unread: number; incoming: number }` | — | tab nişanı üçün; ucuz |

Avtomatik gizlətmə: şərh və ya hadisə üç fərqli istifadəçidən açıq şikayət alanda `hidden_at = now()` (admin bərpa edə bilər). Şikayətçi hədəfi dərhal öz görünüşündə də görmür (şərh süzülür); UI şikayətdən sonra bloklamağı təklif edir.

**Admin · moderasiya** (App Store 1.2: hesabatlara reaksiya; UI bu dalğada yoxdur)

| Marşrut | Gövdə | Cavab |
| --- | --- | --- |
| `admin/moderation/list` | `status?: open\|closed` (defolt `open`), `before?` | `{ reports: { id, created_at, kind, reason, note, snapshot, status, action, target: { user_id, no, name, username, avatar_url }, comment_id, event_id, reporter_no, open_count }[] }` (50-lik) |
| `admin/moderation/act` | `report, action: hide\|unhide\|dismiss\|clear_avatar\|reset_username\|reset_name` | `{ resolved: number }`: eyni hədəfin bütün açıq şikayətləri bağlanır; audit. Dayandırma mövcud `admin/users/suspend` ilə (`user_id` buna görə verilir) |

### 5.4 Görünmə matrisi

| Baxan → hədəf | Kart (`name`) | `stats`, `milestones`, `friends_count` | Hadisələr (bülleten) | Dost siyahısı |
| --- | --- | --- | --- | --- |
| özü | tam | hamısı (`correct_total` daxil) | öz hadisələri (gizli ayarda da) | bəli |
| dost | tam | bəli (`correct_total = null`) | `show_in_feed = true` olanda | yox (yalnız say) |
| dost deyil, açıq profil | tam | bəli | yox (bülleten yalnız dostlar üçün) | yox |
| dost deyil, qapalı profil | qısa (`Aysel M.`), `private: true`; gözləyən sorğusu sənə gəlibsə tam | `null` (`full: false`) | yox | yox |
| sən onu bloklamısan | qısa, `relation: blocked_by_me` | `null` | yox | yox |
| o səni bloklayıb / razılıq verməyib / yoxdur | `404 not_found` | | | |

Bülleten sorğusu: dostlar (`friendships.state = 'accepted'`) ∪ özü; `backfill = false`; `hidden_at is null`; `actor = viewer or actor.show_in_feed`; `id < before`; `order by id desc limit 20`. Bloklama dostluğu sildiyi üçün bloklananlar avtomatik düşür. Şərhlər: `hidden_at is null` və müəllif ilə baxan arasında blok yoxdur; müəllif kartı `_card(viewer, author)` (dostun dostu qapalıdırsa qısa ad). Dost sayı 1000 ilə məhdud, hər istifadəçinin hadisəsi azdır (nailiyyət nadirdir): sorğu `feed_events (user_id, id desc)` indeksi ilə ən çox bir neçə min sətir oxuyur.

## 6. Klient məlumat qatı (A yazır, B yalnız çağırır)

**`apps/app/src/lib/social.ts`** (yeni): 5.2-dəki tiplər `export` olunur, hamısı `call()` (`api.ts`) üzərindən.

| Funksiya | İmza |
| --- | --- |
| `social.profile` | `(no?: number) => Promise<ProfileView>` |
| `social.search` | `(q: string) => Promise<{ result: (UserCard & { relation: Relation }) \| null }>` |
| `social.request` / `cancel` / `remove` | `(no: number) => Promise<{ relation: Relation }>` |
| `social.respond` | `(no: number, accept: boolean) => Promise<{ relation: Relation }>` |
| `social.friends` | `(kind: 'friends' \| 'incoming' \| 'outgoing', cursor?: string) => Promise<FriendPage>` |
| `social.block` | `(no: number, blocked: boolean) => Promise<{ blocked: boolean }>` |
| `social.blocks` | `() => Promise<{ items: UserCard[] }>` |
| `social.feed` | `(before?: number) => Promise<FeedPage>` |
| `social.like` | `(event: number, liked: boolean) => Promise<{ event: number; liked: boolean; like_count: number }>` |
| `social.comments` | `(event: number, before?: number) => Promise<CommentPage>` |
| `social.comment` | `(event: number, body: string, clientId: string) => Promise<Comment>` (`clientId` = `expo-crypto` `randomUUID()`, təkrarda eyni) |
| `social.deleteComment` | `(comment: number) => Promise<{ deleted: true }>` |
| `social.report` | `(r: { kind: 'comment' \| 'event' \| 'profile'; target: number; reason: ContentReportReason; note?: string }) => Promise<{ ok: true }>` |
| `social.notifications` | `(before?: number) => Promise<NotificationPage>` |
| `social.readNotifications` | `(upTo?: number) => Promise<{ unread: 0 }>` |
| `social.summary` | `() => Promise<{ unread: number; incoming: number }>` |
| Hook-lar | `useProfile(no?)`, `useMyProfile()` (= `useProfile()`), `useFeed()` (`useInfiniteQuery`, `getNextPageParam: p => p.next ?? undefined`), `useComments(event)` (sonsuz), `useFriends(kind)` (sonsuz), `useBlocks()`, `useNotifications()` (sonsuz), `useSocialSummary()` (`refetchOnWindowFocus`, 60 s `refetchInterval` yalnız ön planda) |

**`apps/app/src/lib/settings.ts`** (yeni):

| Funksiya | İmza |
| --- | --- |
| `settingsApi.get` / `profile` / `privacy` / `notify` | `() => Promise<Settings>`; `(b: { displayName?: string; username?: string \| null })`; `(b: { isPrivate?: boolean; showInFeed?: boolean })`; `(b: Partial<{ likes; comments; friendRequests; streakReminder: boolean; reminderHour: number }>)` → `Promise<Settings>` |
| `settingsApi.avatar` / `removeAvatar` | `(jpegBase64: string) => Promise<{ avatar_url: string }>`; `() => Promise<{ avatar_url: null }>` |
| `settingsApi.security` | `() => Promise<{ has_password: boolean; email: string \| null; phone: string \| null }>` |
| `pickAvatar` | `() => Promise<string \| null>`: `expo-image-picker` (`allowsEditing`, `aspect [1,1]`, `exif: false`) + `expo-image-manipulator` (512 px, JPEG 0.8, `base64`), çağırış anında `require` (H6); ləğv → `null` |
| `requestReauth` / `setPassword` | `() => Promise<void>`; `(password: string, nonce: string) => Promise<void>` (Auth xətası `ApiFailure(code, 400)`-ə çevrilir) |
| `passwordSignIn` | `(id: { email: string } \| { phone: string }, password: string) => Promise<void>` |
| `scheduleStreakReminders` / `cancelReminders` | `(prefs: NotifyPrefs, stats: Stats) => Promise<void>`; `() => Promise<void>` (bölmə 10) |
| `signOutEverywhere` | `(scope: 'local' \| 'global') => Promise<void>`: `cancelReminders()`, `queryClient.clear()`, `secureStorage`-dan `karyeram.hooks`, `karyeram.diag` silinir, `supabase.auth.signOut({ scope })`. Cihaz ID-si və `karyeram.welcome.seen` qalır |
| `useSettings()` | `useQuery(['settings'])` |
| `avatarUrl` | `(path: string \| null) => string \| null` (`supabase.storage.from('avatars').getPublicUrl`; yalnız `auth.tsx` profili üçün) |

**`api.ts`**: `SessionResult.milestones?: Milestone[]`; `api.adminReports(f)`, `api.adminModerate(report, action)`. `IDEMPOTENT` dəstinə `profile/get`, `profile/search`, `friends/list`, `blocks/list`, `feed/list`, `feed/comments`, `feed/like`, `notifications/list`, `notifications/read`, `social/summary`, `settings/get`, `settings/privacy`, `settings/notify`, `account/security`, `feed/comment` (`clientId` ilə), `friend/cancel`, `friend/remove`, `block` əlavə olunur. `auth.tsx` `Profile`: `username`, `avatar_path`, `is_private`, `show_in_feed` sahələri və select siyahısı.

Keş açarları və invalidasiya:

| Mutasiya | Optimist | Uğurdan sonra invalidasiya |
| --- | --- | --- |
| `like` | `['feed']` səhifəsində `liked_by_me`, `like_count` dəyişir; xətada geri qaytarılır; cavabdakı sayı yazılır | yoxdur |
| `comment`, `deleteComment` | yox | `['comments', event]`, `['feed']` |
| `request/cancel/respond/remove` | yox | `['profile', no]`, `['friends']`, `['social-summary']`, `['feed']` (qəbul/silmədə) |
| `block` | yox | `['profile', no]`, `['friends']`, `['blocks']`, `['feed']`, `['notifications']` |
| `settingsApi.*` | yox | `['settings']`, `['profile', 'me']`, `refreshProfile()` (`auth.tsx`) |
| `readNotifications` | `unread = 0` | `['social-summary']` |
| `session/finish` (mövcud) | | `['profile', 'me']` əlavə olunur |
| çıxış / silmə | | `queryClient.clear()` |

## 7. Yeni xəta kodları

| Kod | HTTP | Mətn (`az.ts`, B əlavə edir) |
| --- | --- | --- |
| `bad_username` | 400 | İstifadəçi adı 3–20 simvoldur: kiçik latın hərfi, rəqəm, nöqtə və alt xətt; ən azı bir hərf olmalıdır. |
| `username_reserved` | 400 | Bu ad tutula bilməz. Başqa ad seç. |
| `username_taken` | 409 | Bu istifadəçi adı artıq başqasınındır. |
| `username_cooldown` | 429 | İstifadəçi adını 14 gündə bir dəfə dəyişmək olar. |
| `name_reserved` | 400 | Ad rəsmi hesabı xatırladan söz ehtiva edir. |
| `content_blocked` | 400 | Mətndə qaydalara uyğun olmayan ifadə var. |
| `link_not_allowed` | 400 | Şərhdə keçid (link) paylaşmaq olmaz. |
| `bad_image` | 400 | Şəkil açılmadı. Başqa şəkil seç (JPEG, ən çox 256 KB). |
| `self_target` | 400 | Bunu özünə etmək olmaz. |
| `bad_q` | 400 | Tələbə nömrəsini (#104829) və ya istifadəçi adını (@ad) tam yaz. |
| `bad_cursor` | 400 | Siyahı yenilənib. Yenidən aç. |
| `unblock_first` | 409 | Bu istifadəçini bloklamısan. Əvvəlcə blokdan çıxar. |
| `friend_limit` | 409 | Dost sayı həddə çatıb (1000). |
| `pending_limit` | 429 | Cavabsız sorğuların çoxdur. Bir qismini ləğv et və ya cavab gözlə. |
| `request_cooldown` | 429 | Bu istifadəçiyə hələlik yenidən sorğu göndərmək olmaz. |
| `bad_qr` (yalnız klient) | — | Bu QR kod Karyeram Accademy profilinə aid deyil. |
| `weak_password` (Auth) | 422 | Parol qaydalara uyğun deyil: ən azı 10 simvol, hərf və rəqəm; adın, nömrən və asan ardıcıllıq olmasın. |
| `same_password` (Auth) | 422 | Yeni parol köhnəsi ilə eyni olmamalıdır. |
| `reauthentication_not_valid` (Auth) | 400 | Təsdiq kodu yanlışdır və ya vaxtı keçib. |
| `invalid_credentials` (Auth) | 400 | E-poçt, telefon və ya parol yanlışdır. |

Mövcud kodlar yenidən işlədilir: `not_found`, `forbidden`, `rate_limited`, `too_large`, `bad_body`, `suspended`, `consent_required`. `statusFor`-a: 409 → `username_taken`, `unblock_first`, `friend_limit`; 429 → `username_cooldown`, `pending_limit`, `request_cooldown`. Auth kodlarının adları GoTrue xəta siyahısına görədir, real Auth ilə inteqrasiya testində təsdiqlənməlidir.

## 8. QR

| Sahə | Qayda |
| --- | --- |
| Məzmun | `karyeram://u/<student_no>` (`app.json` `scheme: "karyeram"`); nümunə `karyeram://u/104829` |
| Regex (`packages/core/src/qr.ts` `parseProfileQr`) | `^karyeram://u/([1-9][0-9]{0,9})$`; böyük hərf, boşluq, sorğu sətri, `#`, əlavə yol qəbul edilmir |
| Uzunluq | ən çox 23 simvol; skaner 64 simvoldan uzun mətni yoxlamadan atır |
| Generasiya | profil ekranı (öz `no`-su), səhv düzəltmə səviyyəsi `M`; mərkəzə loqo qoyulmur |
| Deep link | `apps/app/app/u/[no].tsx` eyni regex ilə yoxlayır və `/profile/[no]` açır (telefon kamerası ilə skan) |

| Uğursuzluq | Skaner nə edir |
| --- | --- |
| Kod oxunmur, kadrda QR yoxdur | səssiz, skan davam edir |
| QR-dır, amma regex uyğun deyil (URL, mətn, başqa tətbiq) | `bad_qr` mətni, **heç bir ünvan açılmır**, 2 s sonra skan davam edir |
| Uyğundur, öz nömrəsi | öz profili açılır |
| Uyğundur, `profile/get` → `404 not_found` | "Profil tapılmadı" (blok və olmayan istifadəçi eyni görünür) |
| `429 rate_limited` | ümumi limit mətni |
| Kamera icazəsi rədd | izah + "Ayarları aç" (`Linking.openSettings()`) + əl ilə ID yazma sahəsi (`profile/search`) |
| Kamera yoxdur (veb, emulyator) | birbaşa əl ilə yazma sahəsi |

Eyni kod 2 s ərzində ikinci dəfə emal olunmur; ilk uğurlu uyğunluqda skaner dayanır. Skan nəticəsi profil açır, dostluq sorğusu oradan göndərilir (avtomatik sorğu yoxdur).

## 9. Təhlükəsizlik və məxfilik

### 9.1 STRIDE

| Təhdid | Ssenari | Nəzarət | Qalan risk |
| --- | --- | --- | --- |
| I · enumerasiya | ardıcıl `student_no` ilə bütün kartları yığmaq | dəqiq axtarış, `profile/get` dəqiqədə 20 / gündə 500, axtarış 10 / 200; blok və yoxluq eyni cavab | pulsuz hesabla gündə 500 kart; yeni risk **R-15** (Orta). Kart Q4 üzrə ictimaidir |
| I · qapalı profil | sayğac, dost siyahısı, hadisə ilə sızma | qapalıda `stats/milestones/friends_count = null`; bülleten yalnız dostlar; dost siyahısı yalnız özünə; şərh müəllifi kartı `_card` ilə | qapalı istifadəçinin dostun hadisəsinə yazdığı şərh görünür (qısa adla) |
| I · imtahan | test ortasında `correct_total` artımından cavabı bilmək | imtahanda `correct_total` yalnız `finish_session`-da | — |
| I · avatar | EXIF/GPS sızması, faylların siyahısı | server APPn seqmentlərini atır; təsadüfi ad; siyahı siyasəti yoxdur | URL-i bilən dəyişənə qədər açır |
| S · təqlid | "admin", "karyeram" adı, köhnə adı tutmaq | qadağan siyahı və alt sətirlər, `name_reserved`, 30 günlük `username_holds`, server `role` nişanı | ad bənzərliyi (`karyeram_` kimi alt sətir bağlıdır, `kariyeram` deyil) |
| S · bildiriş saxtası | klient başqasına bildiriş yazır | `notifications` yalnız RPC-dən, mətni server qurur, `actor` tokendən | — |
| T · IDOR | başqasının şərhini silmək, başqası adına like | `user_id = p_user` şərti RPC-də; istifadəçi gövdədən yox; hədəf `no` ilə, `_can_see_event` | — |
| E · gizli hadisəyə yazmaq | dost olmayan hadisə ID-si ilə like/şərh | `_can_see_event` hər yazıda; görünməyən → `404` | — |
| D · spam | şərh, sorğu, like, şikayət seli | `_user_rate` (bölmə 5.3), keçid qadağası, termin süzgəci, cavabsız sorğu ≤ 100 | IP limiti yoxdur (R-06) |
| D · təcavüz | rədd ediləndən sonra təkrar sorğu, şərhlə təhqir | 30 günlük `request_cooldown`, bloklama hər şeyi təmizləyir, 3 şikayətlə avtomatik gizlətmə, admin `hide` | moderasiya insan tərəfindən: reaksiya müddəti sahibdən asılıdır |
| I · avatar məzmunu | uyğunsuz şəkil | şikayət → `clear_avatar`, avtomatik yoxlama yoxdur | yeni risk **R-16** (Orta) |
| R · moderasiya | admin əməlinin inkarı | `audit_events` `moderation`, `detail.by` | — |
| E · parol | oğurlanmış sessiya ilə parol qoyub hesabı tutmaq | parol yalnız təzə OTP `nonce` ilə; staff üçün `aal2` dəyişmir | Auth ayarının adı yoxlanmayıb (13) |
| S · parol brute-force | parolu təxmin etmək | GoTrue `sign_in_sign_ups` (5 dəq-də 30/IP), min 10, hərf+rəqəm, sızmış parol yoxlaması (ADR 0018) | hesab üzrə server kilidi yoxdur |
| T · sayğac yarışı | paralel like ilə sayı pozmaq | sayğaclar `feed_likes`/`feed_comments` trigger-ləri ilə tranzaksiyada; cavab həqiqi say | — |

### 9.2 Saxlama (`maintenance_cleanup` v3, Dalğa 2 versiyası əsasında)

| Məlumat | Müddət |
| --- | --- |
| `friendships` `declined` | 30 gün, sonra silinir |
| `friendships` `pending` | 90 gün cavabsız → silinir |
| `notifications` | oxunmuş 90 gün, oxunmamış 180 gün |
| `content_reports` | bağlanmış 180 gün (snapshot ilə birlikdə); açıq: bağlanana qədər |
| `username_holds` | `until` keçəndən sonra |
| `feed_events`, `feed_likes`, `feed_comments`, `user_stats`, `user_library_reads`, `user_blocks` | hesab silinənə qədər (tələbənin öz tarixçəsi); gizlədilmiş şərh 180 gün sonra silinir |
| limit sayğacları (`public_rate_hits`) | 2 gün (Dalğa 2) |

### 9.3 İxrac və silmə

`export_my_data` v2 (əvvəlki sahələr qalır; `profile` artıq yeni sütunları da daxil edir) əlavə edir: `stats`, `milestones` (öz `feed_events`), `friends` (`no`, vəziyyət, tarixlər), `blocks` (`no`), `likes` (`event_id`, `at`), `comments` (öz mətnləri, `event_id`, `at`), `reports_made` (`kind`, `reason`, `note`, `status`, `at`; `snapshot` yox: başqasının mətnidir), `notifications` (son 90 gün), `konspekt_reads`. Başqalarının mənim hadisələrimə yazdığı şərhlər daxil deyil (onların məlumatıdır).

`account/delete` (mövcud, `confirm: "SİL"`): `prepare_account_deletion` v2 `avatar_path`-ı da qaytarır → Edge avatar faylını silir (uğursuzluq log, silmə davam edir) → `deleteAuthUser` → `auth.users` kaskadı `profiles`-i, o da bütün yeni cədvəlləri silir.

| Cədvəl | Silinən istifadəçinin sətirləri |
| --- | --- |
| `friendships`, `user_blocks` (iki istiqamət), `user_stats`, `user_library_reads`, `username_holds` | silinir |
| `feed_events` (onun), onlara like və şərhlər | silinir (kaskad) |
| `feed_likes`, `feed_comments` (onun başqalarının hadisələrində) | silinir; sayğaclar trigger ilə azalır |
| `notifications` (alan və ya `actor` odur) | silinir |
| `content_reports` | şikayətçi olduğu: `reporter_id = null` (anonim qalır); hədəf olduğu: silinir |
| avatar faylı | Edge silir |
| `audit_events` | mövcud qayda: `student_id = null`, hash |

Sessiyalar: auth istifadəçisi silinəndə refresh tokenlər də silinir; Edge `getUser` dərhal `401` qaytarır; PostgREST köhnə tokenlə ≤ 1 saat boş nəticə alır (profil yoxdur, R-14). Klient: `cancelReminders()`, `queryClient.clear()`, `signOut({ scope: 'local' })`, `/sign-in`.

Google Play veb tələbi: `apps/app/app/account-delete.tsx` (girişsiz açılan ekran, B): tətbiq və tərtibatçı adı, addımlar, nə silinir və nə qalır (bu cədvəl: anonim audit 400 gün, anonim şikayət 180 gün), əlaqə e-poçtu, "Daxil ol və sil" düyməsi → OTP → təsdiq → mövcud `account/delete`. Ünvan: `<veb ünvanı>/account-delete`. `deploy-web.yml` hazırda yalnız `404.html` nüsxəsi yaradır, yəni birbaşa açılış HTTP 404 statusu ilə gəlir: orkestrator `dist/account-delete/index.html` nüsxəsini əlavə etməlidir (200 status). Apple 5.1.1(v): tətbiqdaxili silmə artıq var (`profile.tsx`, Ayarlara köçür).

## 10. Native modullar (Expo SDK 58)

Expo sənəd səhifələri 2026-12-08-də oxundu (`docs.expo.dev/versions/latest`, "v58.0.0"). Hamısı çağırış anında və qorunaraq yüklənir (`src/lib/haptics.ts` nümunəsi, H6); modul yoxdursa funksiya yoxa çıxır, tətbiq dayanmır. Yeni native modullar **bir** yeni APK-da toplanır; telefonda yoxlanmadan "işləyir" deyilmir.

| Ehtiyac | Paket (versiya) | Yoxlanıb | Yeni native build | Qeyd və server kontraktı |
| --- | --- | --- | --- | --- |
| QR skan | `expo-camera` (`~58.0.14`), `CameraView` `barcodeScannerSettings: { barcodeTypes: ['qr'] }`, `onBarcodeScanned`, `useCameraPermissions` | bəli | bəli | vebdə də dəstəklənir; Android `CAMERA` icazəsi artıq `app.json`-dadır; iOS mətni mövcud (canlı dərs üçün yazılıb, QR üçün genişləndirilməlidir); → `profile/get` |
| QR generasiya | `qrcode` (npm, saf JS, `QRCode.create(text).modules`) + mövcud `react-native-svg` | Expo-da QR generasiya paketi yoxdur; `qrcode` versiyası yoxlanmayıb | yox | Expo xaricindən yeganə asılılıq (qaçılmaz); native kod yoxdur, vebdə işləyir |
| ID-ni kopyalama | `expo-clipboard` (`~58.0.4`), `setStringAsync('#104829')` | bəli | bəli (binarda yoxdur) | veb: brauzer Clipboard API; server kontraktı yoxdur |
| Şəkil seçimi | `expo-image-picker` (`~58.0.10`), `launchImageLibraryAsync({ mediaTypes: 'images', allowsEditing: true, aspect: [1,1], exif: false })` | bəli | bəli | iOS `photosPermission` plagin mətni; `cameraPermission: false` **qoyulmur** (`expo-camera`-nın `CAMERA` icazəsini sildirər) |
| Kiçiltmə | `expo-image-manipulator` (`~58.0.16`), `manipulate(uri).resize({ width: 512 }).renderAsync()` → `saveAsync({ format: JPEG, compress: 0.8, base64: true })` | bəli | bəli | EXIF-in qalıb-qalmadığı sənəddə yoxdur: server onsuz da silir; → `settings/avatar` |
| Lokal xatırlatma | `expo-notifications` (`~58.1.11`), `scheduleNotificationAsync` (`DATE` trigger), `cancelAllScheduledNotificationsAsync` | bəli (vebdə yoxdur) | bəli | push hesabı lazım deyil; Android 13+ icazə soruşulur; vebdə ayar gizlənir. Növbəti 7 gün üçün `reminder_hour`-da planlanır, bu gün `last_active_day = bu gün` isə bu günkü atlanır; hər açılışda və testdən sonra yenidən; mətn rəqəmsiz ("Bu gün də bir neçə sual həll et") → `settings/get`, `profile/get` |
| Profil paylaşma | RN nüvəsi `Share.share({ message })` (`#104829`, `@ad`, `karyeram://u/…`) | nüvə | yox | QR şəkli: `react-native-svg` `toDataURL` → `expo-file-system` → `expo-sharing` (ikisi də quraşdırılıb); qalereyaya yazma (`expo-media-library`) bu dalğada yoxdur |
| Biometrik | `expo-local-authentication` | yoxlanmayıb | bəli | H4: sonraya |

## 11. Test planı

SQL (`supabase/tests`, `begin … tests.ok … rollback`; `00_supabase_stub.sql`-ə `auth.users.encrypted_password text` əlavə olunur):

| Fayl | Nəyi sübut edir |
| --- | --- |
| `18_social_profile.test.sql` | mövcud profil defoltla açıq və bülletendə görünəndir; istifadəçi adı formatı, qadağan sözlər, unikallıq (`Ali` → `ali`), 14 gün, 30 günlük saxlama; ad süzgəci; avatar yolu formatı; `notify` naməlum açarı atır; `account_security`; yeni cədvəllər `authenticated` üçün `select` vermir; RPC-lər yalnız `service_role` |
| `19_stats_milestones.test.sql` | `answered_total`, `study_ms` (5 dəq tavanı), boş cavab sayılmır; imtahan ortasında `correct_total` dəyişmir, bitəndə artır; seriya: eyni gün / dünən / boşluq; həd keçidində bir `feed_events`, təkrar `submit_answer` (`out_of_order`) ikinci yaratmır; `exam` 80/90/100 monoton; `topic_done` imtahan cavabları ilə; `library_open` fərqli say; geriyə doldurma `backfill = true`, ikinci işə salmada 0 dəyişiklik; `session/finish` `milestones` |
| `20_friends_blocks.test.sql` | cüt qaydası `user_a < user_b`; qarşılıqlı sorğu avtomatik qəbul; idempotent sorğu; 30 günlük cooldown; limitlər; blok: dostluq, bildiriş, like/şərh silinir, sayğaclar düzdür, hər iki tərəf `404`/`result: null`; görünmə matrisi (5.4) hər sətir; qapalı profildə `stats = null` və qısa ad; axtarış prefiksi rədd |
| `21_feed.test.sql` | bülleten yalnız dostlar + özü; `show_in_feed = false` gizlədir, açanda geri gəlir; `backfill` görünmür; kursor; `feed/like` idempotent və həqiqi say; öz hadisəsinə like `self_target`; görünməyən hadisəyə like/şərh `not_found`; `clientId` idempotentliyi; keçid və termin süzgəci; başqasının şərhini silmə `forbidden`; like bildirişi birləşir; `notify.likes = false` bildiriş yaratmır |
| `22_moderation_lifecycle.test.sql` | şikayət idempotentliyi; 3 şikayətlə avtomatik gizlətmə; admin `hide/dismiss/clear_avatar/reset_username`, müəllim `forbidden`; audit; `export_my_data` yeni bölmələr, `snapshot` yox; silmədən sonra bütün sosial sətirlər yox, şikayət anonim, başqalarının sayğacları düz; `maintenance_cleanup` müddətləri |

Vahid testlər (Vitest): `packages/core/src/jpeg.test.ts` (EXIF/GPS atılır, ölçü, pozuq fayl, PNG rədd), `qr.test.ts` (regex sərhədləri: `0`, 11 rəqəm, böyük hərf, sorğu sətri), `username.test.ts` (SQL regex ilə eyni nümunələr), `_shared/social.test.ts` (validasiya, `withAvatarUrls`, `statusFor`), `_shared/settings.test.ts` (avatar axını saxta storage ilə, köhnə faylın silinməsi), `router.test.ts` (yeni marşrutlar), `apps/app/src/lib/social.test.ts` (optimist like geri qaytarma, `getNextPageParam`).

İnteqrasiya (`tests/integration/api.int.test.ts`, Docker tələb edir): iki istifadəçi sorğu → qəbul → bülletendə nailiyyət → like/şərh → bildiriş; avatar yükləmə və ictimai URL-in açılması, siyahının bağlı olması; parol: `reauthenticate` + `updateUser`, `signInWithPassword`, OTP girişi işləyir, parolu olan müəllim `staff/*`-da yenə `mfa_required`; hesab silmə avatar faylını və sosial sətirləri təmizləyir. Yük: `tests/load` `answer` p95 S2-dən əvvəl və sonra.

Qəbul sübutu (sahibin tələbləri):

| Tələb | Sübut |
| --- | --- |
| T7 · nailiyyətlər real məlumatdan avtomatik | 19 (hədlər, təkrarsızlıq, geriyə doldurma) |
| T7 · dostların bülleteni, ən yenidən, sonsuz sürüşmə | 21 (kursor), `social.test.ts`, E2E iki hesabla |
| T7 · "Təbrik et" canlı sayğac, geri qaytarma | 21 (idempotentlik), `social.test.ts` (optimist rollback) |
| T7 · şərh yaz/oxu/yalnız özününkünü sil | 21 (`forbidden`) |
| T7 · şikayət, blok, reaksiya (1.2) | 20, 22, admin marşrutları; əlaqə e-poçtu (13) |
| T8 · ID, bir toxunuşla kopyalama, axtarış | 18, 20, `qr.test.ts`; telefonda kopyalama (sahib) |
| T8 · dostluq sorğuları, dost sayı və siyahısı | 20 |
| T8 · QR göstər və skan et | `qr.test.ts`; telefonda skan (sahib) |
| T8 · statistika, seriya, paket nişanı, məxfilik | 19, 20 (matris), `_premium` |
| T9 · ad, istifadəçi adı, avatar | 18, `jpeg.test.ts`, inteqrasiya |
| T9 · bildiriş ayarları serverdə, lokal xatırlatma | 18, 21; telefonda bildiriş (sahib) |
| T9 · məxfilik həqiqətən tətbiq olunur | 20, 21 |
| T9 · parol, çıxış, hesab silmə, veb silmə ünvanı | inteqrasiya, 22, veb `/account-delete` 200 statusu |

## 12. Backend icra sırası (müstəqil yoxlanan dilimlər)

| Dilim | Migrasiya | RPC və marşrutlar | Testlər | Açdığı UI işi |
| --- | --- | --- | --- | --- |
| S0 Klient kontraktı | — | `social.ts`, `settings.ts` tipləri və funksiyaları, `api.ts` əlavələri, `qr.ts`, `username.ts` (server olmadan da tip yoxlamasından keçir) | typecheck, `qr`/`username` vahid | hamısı (B saxta məlumatla başlayır) |
| S1 Profil və ayarlar | `20261209000001_social_profile.sql`: profil sütunları, `username_holds`, `moderation_terms`, `avatars`, köməkçilər 2.2 | `settings/*`, `account/security`; `jpeg.ts`; `http.ts`/`index.ts` 400 KB; `auth-config.mjs`, `config.toml` parol | 18, `jpeg`, `settings.test` | Ayarlar ekranı, ad/istifadəçi adı/avatar, məxfilik, bildiriş ayarları, parol axını, çıxış |
| S2 Statistika və nailiyyət | `…02_stats_milestones.sql`: `user_stats`, `user_library_reads`, `feed_events`, `submit_answer`/`finish_session`/`library_open` yeni versiyaları, geriyə doldurma | `profile/get` (yalnız özü), `session/finish` `milestones` | 19, yük ölçümü | Əsas və Gündəlikdə seriya, profil statistikası, nəticə ekranında təbrik; `progress.ts`-in silinməsi |
| S3 Dostluq və bildiriş | `…03_friends.sql`: `friendships`, `user_blocks`, `notifications`, `profile_view`, axtarış | `profile/get` (hamısı), `profile/search`, `friend/*`, `friends/list`, `block`, `blocks/list`, `notifications/*`, `social/summary` | 20 | başqasının profili, axtarış, QR skan nəticəsi, sorğular, bloklama, bildiriş siyahısı |
| S4 Bülleten | `…04_feed.sql`: `feed_likes`, `feed_comments`, sayğac trigger-ləri | `feed/*` | 21 | Bülleten tabı (beşinci tab, H3), like, şərhlər |
| S5 Moderasiya və həyat dövrü | `…05_moderation_lifecycle.sql`: `content_reports`, avtomatik gizlətmə, `maintenance_cleanup` v3, `export_my_data` v2, `prepare_account_deletion` v2 | `report`, `admin/moderation/*`, `account.ts` avatar silmə | 22, inteqrasiya | şikayət menyusu, `/account-delete` veb ekranı. **Buraxılışdan əvvəl məcburidir** (1.2) |

Hər dilim: əvvəl SQL testi (TDD), sonra RPC, sonra marşrut və vahid test, sonra `docs/API.md`, `docs/DATABASE.md`, `docs/SECURITY.md` (R-15, R-16, STRIDE sətirləri), `docs/REQUIREMENTS.md` (FR-090… sosial, FR-095… ayarlar). Yeni xəta kodlarının siyahısı B-yə hesabatla verilir. `submit_answer`, `finish_session`, `library_open`, `maintenance_cleanup`, `export_my_data`, `prepare_account_deletion` **ən son versiyasından** köçürülür (yuxarıda göstərilən fayllar; `maintenance_cleanup` üçün Dalğa 2 faylı).

## 13. Açıq qalanlar (sahib; tövsiyə ilə, iş gözləmir)

| # | Sual | Tövsiyə (qəbul olunmuş sayılır, sahib dəyişə bilər) |
| --- | --- | --- |
| 1 | Qapalı profil dost olmayana adı necə göstərsin? | Qısa ad ("Aysel M."), şəkil və `#nömrə` görünür |
| 2 | Avatarın avtomatik yoxlanması | Yoxdur; şikayət + admin silməsi. Pullu yoxlama xidməti sonra |
| 3 | Qadağan sözlər siyahısı | Sahib 30–100 sözlük Azərbaycan və rus dilində siyahı verir, SQL ilə istehsala yazılır (repoya yox). O vaxta qədər yalnız keçid süzgəci |
| 4 | Dəstək e-poçtu (1.2 "əlaqə məlumatı", Play silmə səhifəsi) | Ayrıca ünvan (məs. dəstək üçün yeni qutu); Ayarlarda və `/account-delete`-də göstərilir |
| 5 | Şikayətlərə kim və nə tezlikdə baxır | Sahib (admin, TOTP ilə), gündə bir dəfə; admin UI növbəti dalğada |
| 6 | Seriya nəyi sayır | Gündə ən az bir cavablanmış sual; konspekt açmaq saymır |
| 7 | Parol qaydası | Ən az 10 simvol (ADR 0018), hərf + rəqəm, dəyişmə təzə kodla. Management API açar adları (`password_min_length`, `password_required_characters`, `security_update_password_require_reauthentication`) deploy-dan əvvəl rəsmi sənəddə yoxlanmalıdır; `secure_password_change`-in telefon istifadəçilərini əhatə edib-etmədiyi yoxlanmayıb (klient axını hər halda `nonce` tələb edir) |
| 8 | Silmə səhifəsinin ünvanı | Cari veb ünvanı + `/account-delete` (orkestrator `deploy-web.yml`-ə 200 statuslu nüsxə əlavə edir); öz domen sonra |

## Konturdan fərqlər

- `username citext` → `text` (kiçik hərf, `check`, qismən unikal indeks): genişlənmə və lokal test asılılığı yoxdur.
- Bütün sosial marşrutlar UUID yox, `no` (`student_no`) qəbul edir və qaytarır.
- `feed/like` toggle → `liked: boolean` (idempotent, optimist UI üçün həqiqi vəziyyət).
- `stats` marşrutu ləğv: `profile/get` içindədir. `profile/update`, `settings/update` → `settings/profile`, `settings/privacy`, `settings/notify`. `profile/avatar-url` (imzalı URL) → ictimai bucket + `settings/avatar` (server yükləyir, EXIF silir).
- `friend/cancel` və `friend/respond` ayrıdır; `friendships.state`-ə `declined` (30 gün) əlavə olundu; `friends/list` kursorlu.
- `feed_events`-ə `scope`, `level`, `backfill`, sayğaclar, `hidden_*` və unikal açar; `user_stats`-ə `correct_total`, `tests_finished`, `konspekt_opened`, `active_days`; `study_seconds` → `study_ms` (server vaxtı, sual başına 5 dəq tavan).
- `feed_comments.body` ≤ 300 (500 yox), `deleted_at` yox (sərt silmə), `client_id` idempotentliyi.
- Yeni cədvəllər: `user_blocks`-dan başqa `username_holds`, `moderation_terms`, `user_library_reads`. `notifications`-a `actor_id`, `count`, `pushed_at`; like bildirişləri birləşir.
- Şikayətə reaksiya `staff/*` yox, `admin/moderation/*` (həmişə `aal2`, yalnız admin).
- Hesab silmədə şikayətlər silinmir, şikayətçi anonimləşir; avatar faylı da silinir.
- QR regex `\d{1,9}` → `[1-9][0-9]{0,9}` (`student_no` `bigint`-dir, öndə sıfır yoxdur).
- Limitlər Dalğa 2-nin `public_rate_take` sayğacı ilə (yeni limit cədvəli və ya audit sətri yox).
