-- Dalğa 3, S4 "Bülleten" (docs/vault/CONTRACTS-WAVE-3.md, bölmə 1.2, 3.2, 5.3 "T7", 5.4).
-- feed_likes, feed_comments, sayğac trigger-ləri (feed_events.like_count/comment_count), bülleten, idempotent like,
-- şərhlər, blokun like/şərh təmizliyi, şərh bildirişinin önizləməsi. Fayl adı: rəy düzəlişi migrasiyası (…04) S3-dən
-- sonra gəldiyi üçün S4 = …05 (kontraktda …04; S5 → …06).
--
-- Əsas qaydalar:
-- * Hadisəni görmək (_can_see_event): gizlədilməyib (hidden_at null), geriyə doldurulmayıb (backfill false) və ya
--   sahibi baxandır, ya da sahibi baxanın dostudur, show_in_feed açıqdır və razılığı var. Blok dostluğu sildiyi üçün
--   bloklu cüt bir-birinin hadisəsini görmür. Görünməyən, olmayan və təxmin edilmiş id eyni not_found verir.
-- * Like istənilən vəziyyəti qəbul edir (toggle yox); cavabdakı say həqiqidir (trigger sayğacı, sətir kilidi altında).
-- * Sayğaclar yalnız trigger-lərlə dəyişir: paralel like/unlike və şərh əlavə/silmədə də sətir sayına bərabərdir
--   (DB testi 25, paralel sessiyalar). Gizlədilmiş şərh comment_count-a düşmür.
--
-- Canlı bazada təhlükəsizdir: iki yeni boş cədvəl; feed_events-ə trigger (yalnız yeni cədvəllərdə: feed_events-in
-- özünə trigger yoxdur) və FK yaradılarkən qısa SHARE ROW EXCLUSIVE; notifications-a FK: əvvəl NOT VALID (qısa
-- SHARE ROW EXCLUSIVE, skan yox), sonra VALIDATE (SHARE UPDATE EXCLUSIVE; eyni tranzaksiyada əvvəlki kilid commit-ə
-- qədər qalır — cədvəl yenidir, pilotda saniyənin hissəsidir). Mövcud sətir yenidən yazılmır.

set lock_timeout = '5s';

-- ============ 1. Cədvəllər ============
create table if not exists public.feed_likes (
  event_id bigint not null references public.feed_events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index if not exists feed_likes_user on public.feed_likes (user_id);

create table if not exists public.feed_comments (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.feed_events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (length(body) between 1 and 300),
  client_id uuid not null,
  created_at timestamptz not null default now(),
  hidden_at timestamptz,
  hidden_by uuid references public.profiles (id) on delete set null,
  constraint feed_comments_client unique (user_id, client_id)
);
create index if not exists feed_comments_event on public.feed_comments (event_id, id desc);
create index if not exists feed_comments_user on public.feed_comments (user_id, created_at desc);
create index if not exists feed_comments_hidden_by on public.feed_comments (hidden_by);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'notifications_comment_fk') then
    alter table public.notifications add constraint notifications_comment_fk
      foreign key (comment_id) references public.feed_comments (id) on delete cascade not valid;
  end if;
end $$;
alter table public.notifications validate constraint notifications_comment_fk;

alter table public.feed_likes enable row level security;
alter table public.feed_comments enable row level security;
-- Siyasət yoxdur: klient oxumur və yazmır; yalnız Edge → RPC (service_role).
revoke all on public.feed_likes, public.feed_comments from anon, authenticated;
grant select, insert, update, delete on public.feed_likes, public.feed_comments to service_role;

reset lock_timeout;

-- ============ 2. Sayğac trigger-ləri ============
-- feed_events sətrinin kilidi paralel dəyişiklikləri sıraya qoyur: sayğac həmişə sətir sayına bərabərdir.
-- Hadisə özü silinəndə (kaskad) yeniləmə 0 sətrə toxunur.
create or replace function public._feed_like_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.feed_events set like_count = like_count + 1 where id = new.event_id;
  else
    update public.feed_events set like_count = like_count - 1 where id = old.event_id;
  end if;
  return null;
end $$;
drop trigger if exists feed_likes_count on public.feed_likes;
create trigger feed_likes_count after insert or delete on public.feed_likes for each row execute function public._feed_like_count();

-- Yalnız görünən (hidden_at null) şərhlər sayılır; moderasiya gizlədəndə/bərpa edəndə sayğac dəyişir.
create or replace function public._feed_comment_count() returns trigger
language plpgsql security definer set search_path = public as $$
declare d int := 0; e bigint;
begin
  if tg_op = 'INSERT' then
    e := new.event_id; d := case when new.hidden_at is null then 1 else 0 end;
  elsif tg_op = 'DELETE' then
    e := old.event_id; d := case when old.hidden_at is null then -1 else 0 end;
  else
    e := new.event_id;
    d := (case when new.hidden_at is null then 1 else 0 end) - (case when old.hidden_at is null then 1 else 0 end);
  end if;
  if d <> 0 then update public.feed_events set comment_count = comment_count + d where id = e; end if;
  return null;
end $$;
drop trigger if exists feed_comments_count on public.feed_comments;
create trigger feed_comments_count after insert or delete or update of hidden_at on public.feed_comments
  for each row execute function public._feed_comment_count();

-- ============ 3. Köməkçilər ============
create or replace function public._can_see_event(p_viewer uuid, p_event bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.feed_events e join public.profiles p on p.id = e.user_id
     where e.id = p_event and e.hidden_at is null and not e.backfill
       and (e.user_id = p_viewer
            or (p.show_in_feed and public._friends(p_viewer, e.user_id) and public._consented(e.user_id))))
$$;

-- Comment (5.2): müəllif kartı baxana görə (_card: dostun dostu qapalıdırsa qısa ad). client_id qaytarılmır.
create or replace function public._comment_json(p_viewer uuid, p_comment bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', c.id, 'author', public._card(p_viewer, c.user_id), 'body', c.body, 'created_at', c.created_at,
                            'mine', c.user_id = p_viewer)
  from public.feed_comments c where c.id = p_comment
$$;

-- Blokun təmizliyi (S3 versiyası + S4): dostluq, bildirişlər, iki tərəfin bir-birinin hadisələrinə like və şərhləri
-- (sayğaclar trigger ilə). Bildirişlər like/şərh silinəndən sonra (comment_id kaskadı) yenə iki istiqamətdə silinir.
create or replace function public._block_cleanup(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.friendships where user_a = least(p_a, p_b) and user_b = greatest(p_a, p_b);
  delete from public.feed_likes l using public.feed_events e
   where e.id = l.event_id and ((l.user_id = p_a and e.user_id = p_b) or (l.user_id = p_b and e.user_id = p_a));
  delete from public.feed_comments c using public.feed_events e
   where e.id = c.event_id and ((c.user_id = p_a and e.user_id = p_b) or (c.user_id = p_b and e.user_id = p_a));
  delete from public.notifications where (user_id = p_a and actor_id = p_b) or (user_id = p_b and actor_id = p_a);
end $$;

-- ============ 4. Bülleten ============
-- feed/list: dostlar (show_in_feed, razılıq) ∪ özü; backfill və gizlədilmiş yox; id < before; id desc; 20-lik.
-- Hər mənbədən ən çox 21 sətir (feed_events (user_id, id desc) indeksi), sonra birləşmə. next yalnız 21-ci GÖRÜNƏN
-- hadisə varsa: gizli/başqasının hadisəsi has_more-u açmır. Açar dəstli: yeni hadisə sonrakı səhifəni dəyişmir.
create or replace function public.feed_list(p_viewer uuid, p_before bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_items jsonb; v_n int; v_last bigint;
begin
  if not exists (select 1 from public.profiles where id = p_viewer) then return jsonb_build_object('error', 'no_profile'); end if;
  if not public._consented(p_viewer) then return jsonb_build_object('error', 'consent_required'); end if;
  with src as (
    select p_viewer as uid
    union all
    select case when f.user_a = p_viewer then f.user_b else f.user_a end
      from public.friendships f
      join public.profiles p on p.id = case when f.user_a = p_viewer then f.user_b else f.user_a end
     where (f.user_a = p_viewer or f.user_b = p_viewer) and f.state = 'accepted' and p.show_in_feed and public._consented(p.id)),
  ev as (
    select e.* from src cross join lateral (
      select * from public.feed_events x
       where x.user_id = src.uid and not x.backfill and x.hidden_at is null and (p_before is null or x.id < p_before)
       order by x.id desc limit 21) e
    order by e.id desc limit 21),
  pg as (select ev.*, row_number() over (order by ev.id desc) as rn from ev)
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', pg.id, 'kind', pg.kind, 'level', pg.level, 'payload', pg.payload, 'created_at', pg.created_at,
           'actor', public._card(p_viewer, pg.user_id) || jsonb_build_object('me', pg.user_id = p_viewer),
           'like_count', pg.like_count,
           'liked_by_me', exists (select 1 from public.feed_likes l where l.event_id = pg.id and l.user_id = p_viewer),
           'comment_count', pg.comment_count) order by pg.rn) filter (where pg.rn <= 20), '[]'::jsonb),
         count(*), min(pg.id) filter (where pg.rn = 20)
    into v_items, v_n, v_last
  from pg;
  return jsonb_build_object('items', v_items, 'next', case when v_n > 20 then v_last end);
end $$;

-- feed/like: istənilən vəziyyət (liked = true/false), idempotent. Sıra: aktor → limit (dəqiqədə 60, gündə 1000; görünməyən
-- id cəhdləri də sayılır) → görünmə (not_found) → öz hadisəsi (self_target). Yeni like → sahibinə bildiriş (birləşən).
create or replace function public.feed_like(p_user uuid, p_event bigint, p_liked boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); v_owner uuid; v_n int;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if not public._user_rate(p_user, 'like', 60, 1000) then return jsonb_build_object('error', 'rate_limited'); end if;
  if not public._can_see_event(p_user, p_event) then return jsonb_build_object('error', 'not_found'); end if;
  select user_id into v_owner from public.feed_events where id = p_event;
  if v_owner = p_user then return jsonb_build_object('error', 'self_target'); end if;
  if coalesce(p_liked, false) then
    insert into public.feed_likes (event_id, user_id) values (p_event, p_user) on conflict do nothing;
    get diagnostics v_n = row_count;
    if v_n > 0 then perform public._notify(v_owner, 'like', p_user, p_event); end if;
  else
    delete from public.feed_likes where event_id = p_event and user_id = p_user;
  end if;
  return jsonb_build_object('event', p_event, 'liked', coalesce(p_liked, false),
                            'like_count', (select like_count from public.feed_events where id = p_event));
end $$;

-- feed/comments: 30-luq, ən yenidən. Gizlədilmiş, razılıqsız müəllifin və baxanla arasında blok olan müəllifin
-- şərhləri süzülür. Görünməyən hadisə → not_found. Oxumaq üçün baxanın razılığı.
create or replace function public.feed_comments(p_viewer uuid, p_event bigint, p_before bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_items jsonb; v_n int; v_last bigint;
begin
  if not exists (select 1 from public.profiles where id = p_viewer) then return jsonb_build_object('error', 'no_profile'); end if;
  if not public._consented(p_viewer) then return jsonb_build_object('error', 'consent_required'); end if;
  if not public._can_see_event(p_viewer, p_event) then return jsonb_build_object('error', 'not_found'); end if;
  with pg as (
    select c.id, row_number() over (order by c.id desc) as rn from (
      select x.id from public.feed_comments x
       where x.event_id = p_event and x.hidden_at is null and (p_before is null or x.id < p_before)
         and (x.user_id = p_viewer or (not public._blocked(p_viewer, x.user_id) and public._consented(x.user_id)))
       order by x.id desc limit 31) c)
  select coalesce(jsonb_agg(public._comment_json(p_viewer, pg.id) order by pg.rn) filter (where pg.rn <= 30), '[]'::jsonb),
         count(*), min(pg.id) filter (where pg.rn = 30)
    into v_items, v_n, v_last
  from pg;
  return jsonb_build_object('items', v_items, 'next', case when v_n > 30 then v_last end);
end $$;

-- feed/comment: eyni clientId → eyni şərh (limit, görünmə və mətn yenidən yoxlanmır). Sıra: aktor → təkrar →
-- mətn (1..300, keçid, termin) → limit (dəqiqədə 5, gündə 200; görünməyən id cəhdləri də sayılır) → görünmə.
-- Sahibinə bildiriş (öz hadisəsinə yox).
create or replace function public.feed_comment_add(p_user uuid, p_event bigint, p_body text, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); v_body text := btrim(coalesce(p_body, '')); v_id bigint; v_owner uuid;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if p_client_id is null then return jsonb_build_object('error', 'bad_clientId'); end if;
  select id into v_id from public.feed_comments where user_id = p_user and client_id = p_client_id;
  if found then return public._comment_json(p_user, v_id); end if;
  if length(v_body) not between 1 and 300 then return jsonb_build_object('error', 'bad_body'); end if;
  v_err := public._text_ok(v_body);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if not public._user_rate(p_user, 'comment', 5, 200) then return jsonb_build_object('error', 'rate_limited'); end if;
  if not public._can_see_event(p_user, p_event) then return jsonb_build_object('error', 'not_found'); end if;
  insert into public.feed_comments (event_id, user_id, body, client_id) values (p_event, p_user, v_body, p_client_id)
  on conflict (user_id, client_id) do nothing returning id into v_id;
  if v_id is null then
    -- Eyni clientId ilə paralel göndəriş: birincinin şərhi qaytarılır.
    select id into v_id from public.feed_comments where user_id = p_user and client_id = p_client_id;
    return public._comment_json(p_user, v_id);
  end if;
  select user_id into v_owner from public.feed_events where id = p_event;
  perform public._notify(v_owner, 'comment', p_user, p_event, v_id);
  return public._comment_json(p_user, v_id);
end $$;

-- feed/comment/delete: yalnız müəllif (başqasınınkı → forbidden, hadisənin sahibi də). Olmayan → {deleted: true}.
-- Sərt silmə (mətn bazada qalmır); bildirişi kaskadla silinir. Öz məzmununu silmək dayandırılmış hesaba da açıqdır.
create or replace function public.feed_comment_delete(p_user uuid, p_comment bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_author uuid;
begin
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('error', 'no_profile'); end if;
  select user_id into v_author from public.feed_comments where id = p_comment for update;
  if not found then return jsonb_build_object('deleted', true); end if;
  if v_author <> p_user then return jsonb_build_object('error', 'forbidden'); end if;
  delete from public.feed_comments where id = p_comment;
  return jsonb_build_object('deleted', true);
end $$;

-- ============ 5. Bildiriş siyahısı: şərh önizləməsi (S3 versiyası + preview) ============
create or replace function public.notifications_list(p_user uuid, p_before bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_items jsonb; v_n int; v_last bigint;
begin
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('error', 'no_profile'); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', n.id, 'kind', n.kind, 'actor', public._card(p_user, n.actor_id), 'count', n.count,
           'event', (select jsonb_build_object('id', e.id, 'kind', e.kind, 'level', e.level) from public.feed_events e where e.id = n.event_id),
           'preview', case when n.kind = 'comment' then (select left(c.body, 80) from public.feed_comments c where c.id = n.comment_id) end, 'created_at', n.created_at, 'read', n.read_at is not null) order by n.id desc), '[]'::jsonb),
         count(*), min(n.id)
    into v_items, v_n, v_last
  from (select * from public.notifications x
         where x.user_id = p_user and (p_before is null or x.id < p_before) and public._consented(x.actor_id)
         order by x.id desc limit 30) n;
  return jsonb_build_object('items', v_items,
    'next', case when v_n = 30 and exists (select 1 from public.notifications x where x.user_id = p_user and x.id < v_last
                                                 and public._consented(x.actor_id)) then v_last end,
    'unread', public._unread_count(p_user));
end $$;


-- ============ 6. İcazələr ============
do $$
declare f text;
begin
  foreach f in array array[
    'public._feed_like_count()', 'public._feed_comment_count()', 'public._can_see_event(uuid,bigint)', 'public._comment_json(uuid,bigint)',
    'public._block_cleanup(uuid,uuid)', 'public.feed_list(uuid,bigint)', 'public.feed_like(uuid,bigint,boolean)',
    'public.feed_comments(uuid,bigint,bigint)', 'public.feed_comment_add(uuid,bigint,text,uuid)', 'public.feed_comment_delete(uuid,bigint)',
    'public.notifications_list(uuid,bigint)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
