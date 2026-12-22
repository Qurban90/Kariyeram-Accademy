# Geri qaytarma (rollback)

Yayım auditi D-405. Migrasiyalar yalnız irəli yazılır və Supabase-in izləmə cədvəli (`supabase_migrations.schema_migrations`) ilə bir dəfə tətbiq olunur. Pulsuz planda avtomatik yedək yoxdur, ona görə geri dönüş yolu belədir:

1. **Riskli migrasiyadan əvvəl əl ilə yedək.** Sxem və məlumat ayrıca, istehsal bağlantı sətri ilə (parol yalnız mühitdə, repoya yazılmır):
   ```bash
   pg_dump "$PROD_DB_URL" --schema=public --schema-only -f before-schema.sql
   pg_dump "$PROD_DB_URL" --schema=public --data-only -Fc -f before-data.dump
   ```
2. **Geri qaytarma yeni düzəldici migrasiyadır.** Tətbiq olunmuş migrasiya faylı dəyişdirilmir və silinmir. Aşağıdakı SQL bloklarından lazım olanı yeni fayla (`supabase/migrations/<yeni versiya>_revert_<ad>.sql`) köçürülür və adi `deploy-backend` ilə gedir. Təcili halda eyni SQL Supabase SQL Editor-da işlədilə bilər, sonra eyni məzmunlu migrasiya repoya əlavə olunur ki, lokal sxem istehsalla ayrılmasın.
3. Funksiyalar (Edge): əvvəlki commit-dən yenidən deploy (`docs/DEPLOYMENT.md`, "6. Geri qaytarma").

## `20261220000010_hardening_grants_searchpath.sql` (D-105, D-106, D-108, D-207)

Bu migrasiya yalnız icazə, RLS siyasəti, funksiya ayarı və indeks dəyişir; məlumat dəyişmir, cədvəl yenidən yazılmır. Hər hissə ayrıca geri qaytarıla bilir.

- **Hər blok idempotentdir və tranzaksiyadadır** (`begin; … commit;`, `set local lock_timeout`): iki dəfə işlətmək (məs. əvvəl SQL Editor-da, sonra eyni məzmun migrasiya kimi) xəta vermir, yarıda kilid gözləməsi aşılsa blok bütövlüklə geri qayıdır (heç bir cədvəl SELECT siyasətsiz qalmır).
- **Migrasiya faylına köçürəndə `begin;` və `commit;` sətirlərini yazma:** Supabase CLI faylı özü bir tranzaksiyada işlədir (migrasiyanın başlığı). SQL Editor və `psql` üçün onlar qalır.
- Bloklar lokal PostgreSQL 17-də yoxlanıb (2026-12-20): bütün migrasiyalar + dörd blok, **iki dəfə** ardıcıl, sonra `public` sxeminin siyasətləri, cədvəl/sütun/ardıcıllıq/funksiya icazələri, funksiya ayarları, funksiya siyahısı, indekslər və defolt icazələr `20261220000010`-suz tətbiq olunmuş bütün migrasiyaların vəziyyəti ilə eynidir.
- **Cədvəl siyahısı migrasiyanın tarixinə (2026-12-20) bağlıdır.** Blok 2 adları sadalayır; sonra yaranan cədvəllər ona düşmür (və düşməməlidir: yeni cədvəllərə bu icazələr heç vaxt verilməyib). Geri qaytarma gec edilirsə əvvəlcə istehsalın kataloqu ilə müqayisə et.

### Deploy qeydi

- **Sıra:** tətbiqin yeni yığımından asılı deyil; istehsaldakı (köhnə) tətbiq və vebdə işləyir. Klient heç bir cədvələ birbaşa yazmır və heç bir RPC-ni birbaşa çağırmır (`apps/app`-də `.insert/.update/.upsert/.delete/.rpc` yoxdur, git tarixçəsində də olmayıb); birbaşa oxumalar (SELECT + RLS) və Realtime (`live_chat`) eyni sətirləri görür. Edge API `service_role` ilə işləyir: onun icazələri dəyişmir.
- Versiya `20261220000010` digər budaqların `20261220000001` migrasiyalarından sonradır: onlar ondan əvvəl tətbiq olunmalıdır (əks halda `supabase db push` köhnə versiyanı "aradan" saydığı üçün `--include-all` istəyir).
- **Sakit saatda deploy et.** Migrasiya bir tranzaksiyada 12 cədvəldə 16 siyasəti yenidən yaradır (hər cədvələ qısa ACCESS EXCLUSIVE kilid, tranzaksiyanın sonuna qədər saxlanır) və 10 indeks qurur (SHARE kilidi; cədvəllər kiçikdir), `lock_timeout = 5s`. Canlı trafik altında kilid gözləməsi 5 saniyəni aşa və ya tranzaksiya deadlock qurbanı seçilə bilər: o halda hər şey təmiz geri qayıdır (heç nə yarımçıq qalmır, migrasiya qeyd olunmur) və deploy sadəcə yenidən işlədilir. Bu müddətdə həmin cədvəllərdən oxuyan sorğular bir neçə saniyə gözləyə bilər.
- Deploydan sonra yoxlama: Supabase Advisor-da "Function Search Path Mutable" boş; "Signed-In Users Can Execute SECURITY DEFINER Function" siyahısı boşdur (`20261222000010`-dan sonra köməkçilər `private` sxemindədir; ondan əvvəl yalnız `_my_*` və `_staff_aal_ok` qalırdı); "Auth RLS Initialization Plan", "Multiple Permissive Policies", "Unindexed foreign keys" boş. Tətbiqdə profil, gündəlik, Fənlər, Sınaq tarixçəsi, müəllim otağı (TOTP ilə) açılır.

### 1. D-105 + D-207 siyasətləri (köhnə köməkçilər və köhnə siyasət mətnləri)

```sql
begin;
set local lock_timeout = '5s';
grant execute on function public.is_staff(uuid) to authenticated;
grant execute on function public._live_is_host(uuid, uuid) to authenticated;
grant execute on function public._live_is_host_own(uuid, uuid) to authenticated;
grant execute on function public._live_is_participant(uuid, uuid) to authenticated;
grant execute on function public._live_can_access(uuid, public.live_sessions) to authenticated;
grant execute on function public._live_can_access_own(uuid, public.live_sessions) to authenticated;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff(auth.uid()));
drop policy if exists diary_read on public.diary_entries;
create policy diary_read on public.diary_entries for select to authenticated using (student_id = auth.uid() or public.is_staff(auth.uid()));
drop policy if exists questions_staff_read on public.questions;
create policy questions_staff_read on public.questions for select to authenticated using (public.is_staff(auth.uid()));
drop policy if exists question_reports_read on public.question_reports;
drop policy if exists question_reports_self on public.question_reports;
drop policy if exists question_reports_staff on public.question_reports;
create policy question_reports_self on public.question_reports for select to authenticated using (student_id = auth.uid());
create policy question_reports_staff on public.question_reports for select to authenticated using (public.is_staff(auth.uid()) and public._staff_aal_ok());
drop policy if exists enrollments_self on public.enrollments;
create policy enrollments_self on public.enrollments for select to authenticated using (student_id = auth.uid());
drop policy if exists sessions_self on public.test_sessions;
create policy sessions_self on public.test_sessions for select to authenticated using (student_id = auth.uid());
drop policy if exists cards_self on public.srs_cards;
create policy cards_self on public.srs_cards for select to authenticated using (student_id = auth.uid());
drop policy if exists consents_self on public.consents;
create policy consents_self on public.consents for select to authenticated using (user_id = auth.uid());
drop policy if exists live_sessions_read on public.live_sessions;
create policy live_sessions_read on public.live_sessions for select to authenticated using (public._live_can_access(auth.uid(), live_sessions));
drop policy if exists live_participants_read on public.live_participants;
create policy live_participants_read on public.live_participants for select to authenticated
  using (public._live_is_participant(auth.uid(), session_id) or public._live_is_host(auth.uid(), session_id));
drop policy if exists live_chat_read on public.live_chat;
create policy live_chat_read on public.live_chat for select to authenticated
  using (deleted_at is null and (public._live_is_participant(auth.uid(), session_id) or public._live_is_host(auth.uid(), session_id)));
drop policy if exists live_hands_read on public.live_hands;
create policy live_hands_read on public.live_hands for select to authenticated using (user_id = auth.uid() or public._live_is_host(auth.uid(), session_id));
drop policy if exists live_sessions_staff_mfa on public.live_sessions;
create policy live_sessions_staff_mfa on public.live_sessions as restrictive for select to authenticated
  using (public._live_can_access_own((select auth.uid()), live_sessions) or (select public._staff_aal_ok()));
drop policy if exists live_participants_staff_mfa on public.live_participants;
create policy live_participants_staff_mfa on public.live_participants as restrictive for select to authenticated
  using (public._live_is_participant((select auth.uid()), session_id) or public._live_is_host_own((select auth.uid()), session_id) or (select public._staff_aal_ok()));
drop policy if exists live_chat_staff_mfa on public.live_chat;
create policy live_chat_staff_mfa on public.live_chat as restrictive for select to authenticated
  using (public._live_is_participant((select auth.uid()), session_id) or public._live_is_host_own((select auth.uid()), session_id) or (select public._staff_aal_ok()));
drop policy if exists live_hands_staff_mfa on public.live_hands;
create policy live_hands_staff_mfa on public.live_hands as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or public._live_is_host_own((select auth.uid()), session_id) or (select public._staff_aal_ok()));

drop function if exists public._my_is_staff();
drop function if exists public._my_live_is_host(uuid);
drop function if exists public._my_live_is_host_own(uuid);
drop function if exists public._my_live_is_participant(uuid);
drop function if exists public._my_live_can_access(public.live_sessions);
drop function if exists public._my_live_can_access_own(public.live_sessions);
commit;
```

Diqqət: bu blok D-105 boşluğunu (başqasının ID-si ilə soruşmaq) geri açır. DB testi 45 bu blokdan sonra düşür; test 34 və 19-un dəyişən sətirləri (`git log -p supabase/tests/34_staff_aal_rls.test.sql`) də geri alınmalıdır.

### 2. D-106 yazma icazələri

Geri qaytarmaq tövsiyə olunmur. RLS yalnız sətir əməliyyatlarını (SELECT, INSERT, UPDATE, DELETE) süzür; **TRUNCATE, REFERENCES, TRIGGER və MAINTAIN-ə RLS tətbiq olunmur**, onları yalnız cədvəl icazəsi saxlayır. Bu blok həmin icazələri `anon`/`authenticated`-ə geri verir: sonra onları işlətməyə mane olan yeganə şey PostgREST-in bu əmrləri açmaması və klientin Postgres-ə birbaşa qoşulmamasıdır (məsələn, `anon` kimi işləyən hər hansı SECURITY INVOKER funksiya və ya gələcəkdə açılan birbaşa bağlantı bütün cədvəli TRUNCATE edə bilər). INSERT/UPDATE/DELETE üçün RLS siyasəti yoxdursa yazma yenə bağlıdır.

`grant maintain` yalnız **PostgreSQL 17+**-də var (köhnə versiyada açar söz sintaksis xətasıdır), ona görə o hissə versiya yoxlaması ilə `do` blokundadır. Lazım olsa, əvvəlki vəziyyət belə idi:

```sql
begin;
set local lock_timeout = '5s';
grant insert, update, delete, truncate, references, trigger on
  public.access_codes, public.answers, public.audit_events, public.consents, public.devices, public.diary_entries,
  public.enrollments, public.legal_documents, public.library_bodies, public.library_items, public.live_chat,
  public.live_events, public.live_hands, public.live_invites, public.live_participants, public.live_sessions,
  public.profiles, public.question_views, public.srs_cards, public.subjects, public.test_sessions, public.topics, public.venues
  to anon, authenticated;
grant truncate, references, trigger on public.questions, public.question_reports to anon, authenticated;
grant usage, select, update on all sequences in schema public to anon, authenticated;
alter default privileges in schema public grant insert, update, delete, truncate, references, trigger on tables to anon, authenticated;
alter default privileges in schema public grant usage, select, update on sequences to anon, authenticated;
-- PostgreSQL 17+ (MAINTAIN): əvvəl yuxarıdakı 25 cədvəldə və defoltda var idi. PG 16-da bu hissə atlanır.
do $$
begin
  if current_setting('server_version_num')::int >= 170000 then
    execute 'grant maintain on
      public.access_codes, public.answers, public.audit_events, public.consents, public.devices, public.diary_entries,
      public.enrollments, public.legal_documents, public.library_bodies, public.library_items, public.live_chat,
      public.live_events, public.live_hands, public.live_invites, public.live_participants, public.live_sessions,
      public.profiles, public.question_views, public.srs_cards, public.subjects, public.test_sessions, public.topics, public.venues,
      public.questions, public.question_reports
      to anon, authenticated';
    execute 'alter default privileges in schema public grant maintain on tables to anon, authenticated';
  end if;
end $$;
commit;
```

Siyahı migrasiyadan əvvəlki lokal kataloqdan götürülüb (`has_table_privilege`) və 2026-12-20 tarixinə bağlıdır (yuxarıya bax). İstehsalda deploydan ƏVVƏL eyni sorğu ilə saxlanmalıdır (bax: orkestrator yoxlamaları, `aclexplode(relacl)`), çünki dalğa 3 cədvəllərində (`feed_*`, `friendships`, `notifications`, `user_stats`, `public_rate_*`, `content_reports` və s.) bu icazələr heç vaxt olmayıb.

### 3. D-108 search_path və maskalama köməkçiləri

```sql
begin;
alter function public._bad_chars(text) reset search_path;
alter function public._baku_today() reset search_path;
alter function public._comment_bad_chars(text) reset search_path;
alter function public._current_version(text) reset search_path;
alter function public._day_start() reset search_path;
alter function public._fold(text) reset search_path;
alter function public._link_form(text) reset search_path;
alter function public._link_pre(text) reset search_path;
alter function public._mask_email(text) reset search_path;
alter function public._mask_phone(text) reset search_path;
alter function public._ms_levels(text) reset search_path;
alter function public._name_allowed(text) reset search_path;
alter function public._name_translit(text) reset search_path;
alter function public._pair_key(uuid, uuid) reset search_path;
alter function public._questions_touch() reset search_path;
alter function public._reorder(jsonb, integer[]) reset search_path;
alter function public._reserved_joined(text) reset search_path;
alter function public._reserved_name(text) reset search_path;
alter function public._reserved_skeleton(text) reset search_path;
alter function public._reserved_tokens(text) reset search_path;
alter function public._short_name(text, bigint) reset search_path;
alter function public._test_sessions_total() reset search_path;
alter function public._text_compact(text) reset search_path;
alter function public._text_nfkd(text) reset search_path;
alter function public._text_skeleton(text) reset search_path;
grant execute on function public._mask_email(text) to public, anon, authenticated;
grant execute on function public._mask_phone(text) to public, anon, authenticated;
commit;
```

### 4. D-207 indekslər

Zərərsizdir, saxlamaq olar. Silmək lazım olsa:

```sql
begin;
set local lock_timeout = '5s';
drop index if exists public.test_sessions_subject_fk, public.enrollments_subject_fk, public.live_sessions_subject_fk,
  public.live_sessions_venue_fk, public.venues_owner_fk, public.venues_subject_fk, public.access_codes_subject_fk,
  public.consents_doc_version_fk, public.question_reports_resolved_by_fk, public.app_config_updated_by_fk;
commit;
```
