-- S1–S2 müstəqil rəyinin düzəlişləri (2026-12-08). Forward-only: S1/S2 faylları dəyişmir, funksiyalar burada
-- `create or replace` ilə yenilənir (mətn ən son versiyadan köçürülüb, dəyişən yerlər "Rəy düzəlişi" şərhi ilədir):
--   settings_profile, _username_check  ← 20261209000001_social_profile.sql
--   finish_session                     ← 20261209000002_stats_milestones.sql
--   accept_consents, _on_auth_user_created ← 20261104000001_accounts_live.sql (sonrakı migrasiyalarda dəyişməyib)
-- 1. Ad (display_name): Unicode idarə/format simvolları (Cc, Cf: sıfır enli, bidi), şəxsi istifadə və qeyri-simvollar rədd;
--    rəsmi söz yoxlaması "skelet" üzərində (kiril/yunan oxşar hərflər → latın, Azərbaycan hərfləri → əsas latın, leet,
--    durğu/boşluq ayırıcı, qısa hissələr birləşir, rn → m, təkrar hərflər); latın + kiril/yunan qarışığı rədd
--    (name_mixed_script). Saxlanan ad dəyişmir (Azərbaycan hərfləri qalır). Eyni yoxlama razılıq ekranında
--    (accept_consents) və qeydiyyatda (user_metadata klientdəndir: uyğunsuz ad saxlanmır, "Tələbə N" göstərilir).
-- 2. İstifadəçi adı: skelet yoxlaması (kariyeram, k4ryeram, adm1n, rnoderator, teacher1, muellim.ali, suppport …);
--    hər yoxlama cəhdi limitlidir (uname: dəqiqədə 10, gündə 50) — username_taken mövcudluq oracle-ı idi.
-- 3. finish_session: tests_finished yalnız ən az bir cavablanmış sualla; milestones yalnız BU sessiyanın hadisələri
--    (bu sessiyanın cavab tranzaksiyalarında və bitirmə tranzaksiyasında yaradılanlar: created_at = now() eyniliyi).
-- Kilid: yalnız `create or replace function` (cədvəl kilidi yoxdur).

-- ============ 1. Köməkçilər ============

-- Görünməz və idarə simvolları: Cc, Cf (soft hyphen, ərəb format, ZWSP/ZWNJ/ZWJ, LRM/RLM, bidi embed/override/isolate,
-- word joiner, BOM), sətir/abzas ayırıcıları, variant seçiciləri, CGJ, Hangul doldurucuları, şəxsi istifadə sahələri,
-- teq simvolları, qeyri-simvollar. "Təyin olunmamış kod nöqtələri" Postgres-də Unicode cədvəlsiz yoxlanmır (bax SECURITY.md).
create or replace function public._bad_chars(p text) returns boolean
language sql immutable as $$
  select coalesce(p ~ '[\u0001-\u001F\u007F-\u009F\u00AD\u034F\u0600-\u0605\u061C\u06DD\u070F\u115F\u1160\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\uE000-\uF8FF\uFDD0-\uFDEF\uFFFE\uFFFF\U000E0000-\U000E007F\U000F0000-\U0010FFFF]', false)
$$;

-- Rəsmi söz "skeleti": yalnız müqayisə üçün (saxlanan mətn dəyişmir). Yanlış müsbətdən qaçmaq üçün durğu/boşluqla
-- ayrılmış hissələr yalnız biri ≤ 3 hərf olanda birləşir ("Kar yeram", "k.a.r.y.e.r.a.m" tutulur, "Fərhad Minayev" yox).
-- 1 həm i, həm l kimi yoxlanır. "staff" üçün iki f tələb olunur ("Mustafa" keçsin); "rəsmi" alt sətir kimi yoxlanmır
-- (Rəsmiyyə adı), yalnız dəqiq qadağan siyahıdadır.
create or replace function public._reserved_skeleton(p text) returns boolean
language plpgsql immutable as $$
declare v text; w text; toks text[]; s text; i int;
        re constant text := 'a+d+m+i+n+|m+o+d+e+r+a+t+o+r+|s+u+p+o+r+t+|d+e+s+t+e+k+|t+e+a+c+h+e+r+|m+u+e+l+i+m+|s+t+a+f{2,}|o+f+i+c+i+a+l+|k+a+r+y+e+r+a+m+|k+a+r+i+y+e+r+a+m+|a+c+a+d+e+m+y+';
begin
  if p is null then return false; end if;
  v := translate(p, 'аеорсхукмнтвіјѕԁАВЕКМНОРСТХІЈЅαορνΑΒΕΖΗΙΚΜΝΟΡΤΥΧ', 'aeopcxykmhtbijsdabekmhopctxijsaopvabezhikmnoptyx');
  v := lower(translate(v, 'ƏəİıÖöÜüĞğŞşÇç', 'eeiioouuggsscc'));
  v := translate(v, '0345', 'oeas');
  foreach w in array array[translate(v, '1', 'i'), translate(v, '1', 'l')] loop
    toks := regexp_split_to_array(btrim(regexp_replace(w, '[^a-z0-9]+', ' ', 'g')), ' ');
    s := coalesce(toks[1], '');
    for i in 2..coalesce(array_length(toks, 1), 1) loop
      s := s || case when length(toks[i - 1]) <= 3 or length(toks[i]) <= 3 then '' else ' ' end || toks[i];
    end loop;
    if replace(s, 'rn', 'm') ~ re then return true; end if;
  end loop;
  return false;
end $$;

-- Adın yoxlanması (settings_profile, accept_consents, qeydiyyat). Kod və ya null.
--   bad_displayName: uzunluq 2..80 və ya görünməz/idarə simvolu; name_reserved: rəsmi söz (yalnız tələbə; müəllim və
--   admin istisnadır, server role nişanı ilə); name_mixed_script: latın + kiril/yunan qarışığı (təmiz kiril ad olar);
--   content_blocked: moderation_terms və ya keçid.
create or replace function public._display_name_check(p_user uuid, p_name text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_scripts int;
begin
  if p_name is null or length(p_name) not between 2 and 80 or public._bad_chars(p_name) then return 'bad_displayName'; end if;
  if not coalesce(public.is_staff(p_user), false)
     and (public._fold(p_name) ~ '(karyeram|admin|moderator)' or public._reserved_skeleton(p_name)) then
    return 'name_reserved';
  end if;
  v_scripts := (p_name ~ '[A-Za-z\u00C0-\u024F]')::int + (p_name ~ '[\u0400-\u04FF]')::int + (p_name ~ '[\u0370-\u03FF]')::int;
  if v_scripts > 1 then return 'name_mixed_script'; end if;
  if public._text_ok(p_name) is not null then return 'content_blocked'; end if;
  return null;
end $$;

-- Bu sessiyanın nailiyyətləri: bu sessiyanın cavab tranzaksiyalarında (answers.answered_at = feed_events.created_at,
-- ikisi də həmin tranzaksiyanın now()-u) və bitirmə tranzaksiyasında (finished_at) yaradılanlar. Vaxt aralığı yox:
-- başqa sessiyanın (eyni vaxtda açıq olan) hadisəsi düşmür.
create or replace function public._finish_milestones(p_user uuid, p_session uuid, p_finished_at timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'scope', e.scope, 'level', e.level,
                                               'payload', e.payload, 'at', e.created_at) order by e.id), '[]'::jsonb)
  from public.feed_events e
  where e.user_id = p_user and not e.backfill
    and (e.created_at = p_finished_at
         or e.created_at in (select a.answered_at from public.answers a where a.session_id = p_session))
$$;

-- ============ 2. İstifadəçi adı (20261209000001 + skelet) ============
create or replace function public._username_check(p text, p_user uuid default null) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if p is null or p !~ '^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$' or p !~ '[a-z]' or p ~ '[._]{2}' then return 'bad_username'; end if;
  if p = any (array['admin', 'administrator', 'karyeram', 'accademy', 'academy', 'support', 'destek', 'moderator', 'staff',
                    'muellim', 'teacher', 'official', 'resmi', 'help', 'system', 'root', 'api', 'www', 'info', 'me', 'settings',
                    'profile', 'feed', 'null', 'undefined'])
     or p ~ '(karyeram|admin|moderator|support)' or public._reserved_skeleton(p) then
    return 'username_reserved';
  end if;
  if exists (select 1 from public.moderation_terms t where position(public._fold(t.term) in p) > 0) then return 'username_reserved'; end if;
  if exists (select 1 from public.username_holds h where h.username = p and h.until > now() and h.user_id is distinct from p_user) then
    return 'username_reserved';
  end if;
  return null;
end $$;


-- ============ 3. settings_profile (20261209000001 + ad yoxlaması + istifadəçi adı cəhd limiti) ============
create or replace function public.settings_profile(p_user uuid, p_display_name text, p_set_username boolean, p_username text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pr public.profiles; v_err text; v_name text; v_u text; v_name_change boolean := false; v_u_change boolean := false;
begin
  v_err := public._actor_ok(p_user);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into pr from public.profiles where id = p_user for update;

  if p_display_name is not null then
    v_name := trim(p_display_name);
    if length(v_name) not between 2 and 80 then return jsonb_build_object('error', 'bad_displayName'); end if;
    v_name_change := v_name is distinct from pr.display_name;
    if v_name_change then
      -- Rəy düzəlişi: görünməz/idarə simvolu, oxşar hərflə rəsmi söz (yalnız tələbə), qarışıq əlifba, termin/keçid.
      v_err := public._display_name_check(p_user, v_name);
      if v_err is not null then return jsonb_build_object('error', v_err); end if;
    end if;
  end if;

  if coalesce(p_set_username, false) then
    v_u := nullif(lower(trim(coalesce(p_username, ''))), '');
    v_u_change := v_u is distinct from pr.username;
    if v_u_change and v_u is not null then
      -- Rəy düzəlişi: hər yoxlama cəhdi limitlidir (dəqiqədə 10, gündə 50), yoxsa username_taken mövcudluq oracle-ıdır.
      if not public._user_rate(p_user, 'uname', 10, 50) then return jsonb_build_object('error', 'rate_limited'); end if;
      v_err := public._username_check(v_u, p_user);
      if v_err is not null then return jsonb_build_object('error', v_err); end if;
      if pr.username_changed_at is not null and pr.username_changed_at > now() - interval '14 days' then
        return jsonb_build_object('error', 'username_cooldown');
      end if;
      if exists (select 1 from public.profiles where username = v_u and id <> p_user) then
        return jsonb_build_object('error', 'username_taken');
      end if;
    end if;
  end if;

  -- Ad dəyişməsi limiti: dəqiqədə 3, gündə 5 (yalnız həqiqi dəyişmə; validasiya rəddi sayılmır).
  if v_name_change and not public._user_rate(p_user, 'name', 3, 5) then return jsonb_build_object('error', 'rate_limited'); end if;

  begin
    if v_u_change then
      if pr.username is not null then
        insert into public.username_holds (username, user_id, until) values (pr.username, p_user, now() + interval '30 days')
        on conflict (username) do update set user_id = excluded.user_id, until = excluded.until;
      end if;
      if v_u is not null then delete from public.username_holds where username = v_u and user_id = p_user; end if;
      update public.profiles set username = v_u, username_changed_at = now() where id = p_user;
    end if;
    if v_name_change then update public.profiles set display_name = v_name where id = p_user; end if;
  exception when unique_violation then
    return jsonb_build_object('error', 'username_taken');
  end;
  return public._settings_json(p_user);
end $$;


-- ============ 4. Razılıq ekranı və qeydiyyat (20261104000001 + ad yoxlaması) ============
create or replace function public.accept_consents(p_user uuid, p_docs text[], p_display_name text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d text; v_err text;
begin
  if p_display_name is not null then
    -- Rəy düzəlişi: ayarlardakı ad yoxlaması (uzunluq və simvol xətası köhnə kodla: bad_name).
    v_err := public._display_name_check(p_user, trim(p_display_name));
    if v_err = 'bad_displayName' then return jsonb_build_object('error', 'bad_name'); end if;
    if v_err is not null then return jsonb_build_object('error', v_err); end if;
    update public.profiles set display_name = trim(p_display_name) where id = p_user;
  end if;
  foreach d in array p_docs loop
    if public._current_version(d) is null then return jsonb_build_object('error', 'unknown_doc'); end if;
    insert into public.consents (user_id, doc, version) values (p_user, d, public._current_version(d))
    on conflict (user_id, doc, version) do update set revoked_at = null, accepted_at = now();
  end loop;
  if public._consented(p_user) then
    update public.profiles set onboarded_at = coalesce(onboarded_at, now()) where id = p_user;
  end if;
  return jsonb_build_object('onboarded', public._consented(p_user));
end $$;

-- Qeydiyyat: user_metadata.display_name klientdən gəlir. Yoxlamadan keçməyən ad saxlanmır (boş: "Tələbə N" göstərilir);
-- qeydiyyatın özü dayanmır.
create or replace function public._on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text := left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), ''), 80);
begin
  if v <> '' and public._display_name_check(null, v) is not null then v := ''; end if;
  insert into public.profiles (id, display_name)
  values (new.id, v)
  on conflict (id) do nothing;
  return new;
end $$;

-- ============ 5. finish_session (20261209000002 + boş sessiya sayılmır + bu sessiyanın nailiyyətləri) ============
create or replace function public.finish_session(p_student uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.test_sessions; v_total int; v_correct int; v_wrong int; v_by jsonb; v_res jsonb; v_subject text;
        v_pct numeric; v_lvl int; r record;
begin
  select * into s from public.test_sessions where id = p_session for update;
  if not found or s.student_id <> p_student then return jsonb_build_object('error', 'not_found'); end if;
  if s.state = 'finished' then
    return s.result || jsonb_build_object('already', true)
                    || jsonb_build_object('milestones', public._finish_milestones(p_student, p_session, s.finished_at));
  end if;
  v_total := cardinality(s.question_ids);
  select count(*) filter (where a.correct), count(*) filter (where a.chosen is not null and not a.correct)
    into v_correct, v_wrong
  from public.answers a where a.session_id = p_session;
  select coalesce(jsonb_object_agg(x.topic_id, jsonb_build_object(
           'name', x.name, 'total', x.total, 'correct', x.correct, 'wrong', x.wrong, 'blank', x.total - x.correct - x.wrong)), '{}'::jsonb)
    into v_by
  from (
    select t.id::text as topic_id, t.name, count(*) as total,
           count(*) filter (where a.correct) as correct,
           count(*) filter (where a.chosen is not null and not a.correct) as wrong
    from unnest(s.question_ids) as u (qid)
    join public.questions q on q.id = u.qid
    join public.topics t on t.id = q.topic_id
    left join public.answers a on a.session_id = p_session and a.question_id = u.qid
    group by t.id, t.name
  ) x;
  v_res := jsonb_build_object(
    'total', v_total, 'correct', v_correct, 'wrong', v_wrong, 'blank', v_total - v_correct - v_wrong,
    'percent', round(100.0 * v_correct / v_total, 1), 'by_topic', v_by, 'mode', s.mode);
  update public.test_sessions set state = 'finished', finished_at = now(), result = v_res where id = p_session;
  select name into v_subject from public.subjects where id = s.subject_id;
  insert into public.diary_entries (student_id, kind, title, payload)
  values (p_student, 'test',
          v_subject || ' · ' || case s.mode when 'exam' then 'Sınaq' when 'mistakes' then 'Səhvlərim' when 'mixed' then 'Qarışıq test' else 'Mövzu testi' end,
          v_res || jsonb_build_object('session_id', p_session));

  -- Dalğa 3: bitmiş test sayı (rəy düzəlişi: yalnız ən az bir cavablanmış sual varsa; boş/atılmış sessiya sayılmır);
  -- imtahanın düz cavabları yalnız indi (cavab anında yox).
  insert into public.user_stats (user_id, tests_finished, correct_total)
  values (p_student, case when v_correct + v_wrong > 0 then 1 else 0 end, case when s.mode = 'exam' then v_correct else 0 end)
  on conflict (user_id) do update set tests_finished = public.user_stats.tests_finished + excluded.tests_finished,
    correct_total = public.user_stats.correct_total + excluded.correct_total, updated_at = now();
  -- Dalğa 3: imtahan nailiyyəti (≥ 20 sual, ≥ 80 %); eyni fənndə bərabər və ya yüksək səviyyə varsa yazılmır.
  if s.mode = 'exam' and v_total >= 20 then
    v_pct := round(100.0 * v_correct / v_total, 1);
    v_lvl := case when v_pct >= 100 then 100 when v_pct >= 90 then 90 when v_pct >= 80 then 80 end;
    if v_lvl is not null and not exists (select 1 from public.feed_events
         where user_id = p_student and kind = 'exam' and scope = s.subject_id and level >= v_lvl) then
      perform public._milestone(p_student, 'exam', s.subject_id, v_lvl,
        jsonb_build_object('subject', s.subject_id, 'subject_name', v_subject, 'percent', v_pct, 'total', v_total));
    end if;
  end if;
  -- Dalğa 3: mövzu bitdi — sessiyadakı hər mövzu üçün dərc olunmuş sual ≥ 10 və hamısı görülüb
  -- (srs_cards ∪ bu sessiyanın cavabları; my_progress-in "seen = total" tərifi + hələ kartı yazılmamış imtahan cavabları).
  for r in
    select t.id, t.name, count(*) as total
    from public.topics t
    join public.questions q on q.topic_id = t.id and q.status = 'published'
    where t.id in (select q2.topic_id from unnest(s.question_ids) as u (qid) join public.questions q2 on q2.id = u.qid)
    group by t.id, t.name
    having count(*) >= 10
       and count(*) = count(*) filter (where
             exists (select 1 from public.srs_cards c where c.student_id = p_student and c.question_id = q.id)
             or exists (select 1 from public.answers a where a.session_id = p_session and a.question_id = q.id))
  loop
    perform public._milestone(p_student, 'topic_done', r.id::text, 1,
      jsonb_build_object('topic_name', r.name, 'subject_name', v_subject, 'total', r.total));
  end loop;
  return v_res || jsonb_build_object('milestones', public._finish_milestones(p_student, p_session, now()));
end $$;


-- ============ 6. İcazələr ============
do $$
declare f text;
begin
  foreach f in array array[
    'public._bad_chars(text)', 'public._reserved_skeleton(text)', 'public._display_name_check(uuid,text)',
    'public._finish_milestones(uuid,uuid,timestamptz)', 'public._username_check(text,uuid)',
    'public.settings_profile(uuid,text,boolean,text)', 'public.finish_session(uuid,uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
