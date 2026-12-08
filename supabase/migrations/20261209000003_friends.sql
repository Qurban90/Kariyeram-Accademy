-- Dalğa 3, S3 "Dostluq və bildiriş" (docs/vault/CONTRACTS-WAVE-3.md, bölmə 1.2, 2.2, 2.3, 5.3 "T8", 5.4, 9.1).
-- friendships (iki tərəfli dostluq, sorğu ilə: S2 qərarı), user_blocks, notifications; başqasının profili (profile_view
-- yeni versiyası), dəqiq axtarış, dostluq RPC-ləri, bloklama, bildirişlər, tab nişanı.
--
-- Əsas qaydalar:
-- * Başqa istifadəçiyə istinad yalnız student_no ilə (p_no); heç bir cavabda daxili UUID yoxdur (DB testi 21 yoxlayır).
-- * Bir cüt = bir sətir (user_a < user_b). Cütə aid bütün yazılar (sorğu, ləğv, cavab, silmə, blok) cütün məsləhətçi
--   kilidi (_pair_lock) altında ardıcıl gedir: qarşılıqlı eyni anda sorğu bir dostluq verir, qəbul + ləğv yarışında
--   nəticə ardıcıl icralardan biridir (DB testi 22, paralel sessiyalarla).
-- * Görünməyən hədəf (yoxdur, məni bloklayıb, razılıq verməyib) hər yerdə eyni cavabı verir: not_found / {result:null}.
-- * Bildirişi yalnız bu fayldakı RPC-lər yaradır (_notify); aktor həmişə tokendən gələn istifadəçidir, alanın
--   ayarı (profiles.notify, S1) və blok yoxlanır.
--
-- Canlı bazada təhlükəsizdir: yalnız əlavə. Üç yeni cədvəl boş yaranır; mövcud cədvəllərə yalnız FK yaradılarkən qısa
-- SHARE ROW EXCLUSIVE (profiles, feed_events) düşür, sətir oxunmur və yazılmır. `create or replace function` cədvəl
-- kilidi tutmur; profile_view S2 versiyasını əvəz edir (imza eyni).

set lock_timeout = '5s';

-- ============ 1. Cədvəllər ============
create table if not exists public.friendships (
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  requested_by uuid not null,
  state text not null check (state in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  primary key (user_a, user_b),
  constraint friendships_pair_order check (user_a < user_b),
  constraint friendships_requested_by check (requested_by in (user_a, user_b))
);
-- user_a üçün PK, user_b üçün bu indeks (ADR-0007: istifadəçiyə istinad edən hər FK indeksli).
create index if not exists friendships_b on public.friendships (user_b, user_a);

create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked on public.user_blocks (blocked_id);

-- Tətbiqdaxili bildirişlər (Q6: gələcək uzaq push-un mənbəyi, pushed_at). comment_id-nin xarici açarı S4-də
-- (feed_comments orada yaranır) əlavə olunur.
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('friend_request', 'friend_accept', 'like', 'comment')),
  actor_id uuid not null references public.profiles (id) on delete cascade,
  event_id bigint references public.feed_events (id) on delete cascade,
  comment_id bigint,
  count int not null default 1 check (count >= 1),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  pushed_at timestamptz
);
create index if not exists notifications_user on public.notifications (user_id, id desc);
create index if not exists notifications_actor on public.notifications (actor_id);
create index if not exists notifications_event on public.notifications (event_id);
create index if not exists notifications_comment on public.notifications (comment_id);
-- Like bildirişləri birləşir: hadisə üçün bir oxunmamış sətir (count artır).
create unique index if not exists notifications_like_open on public.notifications (user_id, event_id) where kind = 'like' and read_at is null;
-- Tab nişanı (oxunmamış say) ucuz olsun.
create index if not exists notifications_unread on public.notifications (user_id, actor_id) where read_at is null;

alter table public.friendships enable row level security;
alter table public.user_blocks enable row level security;
alter table public.notifications enable row level security;
-- Siyasət yoxdur: klient oxumur və yazmır (bildiriş saxtası mümkün deyil); yalnız Edge → RPC (service_role).
revoke all on public.friendships, public.user_blocks, public.notifications from anon, authenticated;
grant select, insert, update, delete on public.friendships, public.user_blocks, public.notifications to service_role;

reset lock_timeout;

-- ============ 2. Köməkçilər (kontrakt 2.2) ============

create or replace function public._user_by_no(p_no bigint) returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.profiles where student_no = p_no
$$;

-- Blok hər iki istiqamətdə.
create or replace function public._blocked(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_blocks
                  where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a))
$$;

create or replace function public._friends(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.friendships
                  where user_a = least(p_a, p_b) and user_b = greatest(p_a, p_b) and state = 'accepted')
$$;

-- Baxanın (v) hədəfə (t) münasibəti. 'hidden' = hədəf yoxdur, baxanı bloklayıb və ya razılıq verməyib: hər yerdə
-- "yoxdur" kimi göstərilir (blok statusu sızmır). 'declined' sətri 'none' sayılır.
create or replace function public._relation(p_v uuid, p_t uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare f public.friendships;
begin
  if p_t is null or not exists (select 1 from public.profiles where id = p_t) then return 'hidden'; end if;
  if p_v = p_t then return 'self'; end if;
  if exists (select 1 from public.user_blocks where blocker_id = p_t and blocked_id = p_v) then return 'hidden'; end if;
  if not public._consented(p_t) then return 'hidden'; end if;
  if exists (select 1 from public.user_blocks where blocker_id = p_v and blocked_id = p_t) then return 'blocked_by_me'; end if;
  select * into f from public.friendships where user_a = least(p_v, p_t) and user_b = greatest(p_v, p_t);
  if not found or f.state = 'declined' then return 'none'; end if;
  if f.state = 'accepted' then return 'friend'; end if;
  return case when f.requested_by = p_v then 'outgoing' else 'incoming' end;
end $$;

-- UserCard (5.2). Tam ad: özü; və ya bloklamamışamsa və (açıq profil, dost, ya da onun mənə gözləyən sorğusu).
-- Əks halda qısa ad (_short_name: "Aysel M."). avatar_path Edge-də avatar_url olur. role yalnız teacher/admin.
create or replace function public._card(p_v uuid, p_t uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when p.id = p_v
      or (not exists (select 1 from public.user_blocks where blocker_id = p_v and blocked_id = p.id)
          and (not p.is_private
               or exists (select 1 from public.friendships f where f.user_a = least(p_v, p.id) and f.user_b = greatest(p_v, p.id)
                           and (f.state = 'accepted' or (f.state = 'pending' and f.requested_by = p.id)))))
    then public._card_full(p.id)
    else public._card_full(p.id) || jsonb_build_object('name', public._short_name(p.display_name, p.student_no))
  end
  from public.profiles p where p.id = p_t
$$;

-- Cütün məsləhətçi kilidi (tranzaksiya sonuna qədər): eyni cüt üzrə bütün yazılar ardıcıl. Açar toqquşması yalnız
-- artıq gözləmə verir, düzgünlüyə təsir etmir.
create or replace function public._pair_key(p_a uuid, p_b uuid) returns bigint
language sql immutable as $$
  select hashtextextended(least(p_a, p_b)::text || ':' || greatest(p_a, p_b)::text, 3)
$$;
create or replace function public._pair_lock(p_a uuid, p_b uuid) returns void
language sql volatile security definer set search_path = public as $$
  select pg_advisory_xact_lock(public._pair_key(p_a, p_b))
$$;

-- Dost sayı (görünən dostlar: razılığı olan). Limitlər üçün xam say ayrıca (_friends_raw).
create or replace function public._friends_count(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.friendships f
  where (f.user_a = p_user or f.user_b = p_user) and f.state = 'accepted'
    and public._consented(case when f.user_a = p_user then f.user_b else f.user_a end)
$$;
create or replace function public._friends_raw(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.friendships where (user_a = p_user or user_b = p_user) and state = 'accepted'
$$;

-- Başqasına göstərilən nailiyyətlər: moderasiya ilə gizlədilənlər çıxır (özünə _milestones_json hamısını verir).
create or replace function public._milestones_public(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'scope', e.scope, 'level', e.level,
                                               'payload', e.payload, 'at', e.created_at) order by e.created_at desc, e.id desc), '[]'::jsonb)
  from public.feed_events e where e.user_id = p_user and e.hidden_at is null
$$;

-- Bildiriş yaratmağın YEGANƏ yolu. Yazılmır: özünə, blok olan cütə (iki istiqamət), alanın ayarı söndürülübsə
-- (friend_request/friend_accept → notify.friend_requests, like → likes, comment → comments; açar yoxdursa açıq).
-- Like: oxunmamış sətir varsa birləşir (count + 1, son aktor). Dostluq sorğusu: eyni aktorun köhnə sorğu bildirişi
-- əvəz olunur (cütə ən çox bir). Yeni/yenilənmiş sətrin id-si, yazılmayıbsa null.
create or replace function public._notify(p_to uuid, p_kind text, p_actor uuid, p_event bigint default null, p_comment bigint default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
        v_pref text := case p_kind when 'like' then 'likes' when 'comment' then 'comments' else 'friend_requests' end;
begin
  if p_to is null or p_actor is null or p_to = p_actor then return null; end if;
  if public._blocked(p_to, p_actor) then return null; end if;
  if not coalesce((select coalesce((notify->>v_pref)::boolean, true) from public.profiles where id = p_to), false) then return null; end if;
  if p_kind = 'like' then
    insert into public.notifications as n (user_id, kind, actor_id, event_id) values (p_to, 'like', p_actor, p_event)
    on conflict (user_id, event_id) where kind = 'like' and read_at is null
    do update set count = n.count + 1, actor_id = excluded.actor_id, created_at = now()
    returning id into v_id;
    return v_id;
  end if;
  if p_kind = 'friend_request' then
    delete from public.notifications where user_id = p_to and actor_id = p_actor and kind = 'friend_request';
  end if;
  insert into public.notifications (user_id, kind, actor_id, event_id, comment_id) values (p_to, p_kind, p_actor, p_event, p_comment)
  returning id into v_id;
  return v_id;
end $$;

-- Blokun təmizliyi (bir tranzaksiyada): dostluq/sorğu sətri və iki tərəf arasındakı bildirişlər. S4 bunu
-- like və şərhlərlə genişləndirir (create or replace).
create or replace function public._block_cleanup(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.friendships where user_a = least(p_a, p_b) and user_b = greatest(p_a, p_b);
  delete from public.notifications where (user_id = p_a and actor_id = p_b) or (user_id = p_b and actor_id = p_a);
end $$;

-- Oxunmamış bildiriş sayı (görünən aktorlar). _consented aktor başına bir dəfə (qruplaşdırma).
create or replace function public._unread_count(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(x.c), 0)::int from (
    select actor_id, count(*) as c from public.notifications where user_id = p_user and read_at is null group by actor_id) x
  where public._consented(x.actor_id)
$$;

-- ============ 3. Profil və axtarış ============

-- profile/get (5.4 matrisi). p_no null və ya öz nömrəsi: özü (limitsiz, razılıq tələb olunmur: S2 ilə eyni).
-- Başqası: baxanın razılığı, limit (dəqiqədə 20, gündə 500; olmayan nömrə də sayılır), görünməyən → not_found.
create or replace function public.profile_view(p_viewer uuid, p_no bigint default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_no bigint; t uuid; rel text; v_full boolean; v_private boolean;
begin
  select student_no into v_no from public.profiles where id = p_viewer;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if p_no is null or p_no = v_no then
    return jsonb_build_object('relation', 'self', 'card', public._card_full(p_viewer), 'full', true,
      'stats', public._stats_json(p_viewer, true), 'milestones', public._milestones_json(p_viewer),
      'friends_count', public._friends_count(p_viewer), 'friends_since', null);
  end if;
  if not public._consented(p_viewer) then return jsonb_build_object('error', 'consent_required'); end if;
  if not public._user_rate(p_viewer, 'profile', 20, 500) then return jsonb_build_object('error', 'rate_limited'); end if;
  t := public._user_by_no(p_no);
  rel := public._relation(p_viewer, t);
  if rel = 'hidden' then return jsonb_build_object('error', 'not_found'); end if;
  select is_private into v_private from public.profiles where id = t;
  -- Statistika: dosta; dost olmayana yalnız açıq profildə; bloklayana heç vaxt.
  v_full := rel = 'friend' or (rel in ('none', 'incoming', 'outgoing') and not v_private);
  return jsonb_build_object('relation', rel, 'card', public._card(p_viewer, t), 'full', v_full,
    'stats', case when v_full then public._stats_json(t, false) end,
    'milestones', case when v_full then public._milestones_public(t) end,
    'friends_count', case when v_full then public._friends_count(t) end,
    'friends_since', case when rel = 'friend' then
      (select coalesce(responded_at, created_at) from public.friendships where user_a = least(p_viewer, t) and user_b = greatest(p_viewer, t)) end);
end $$;

-- Dəqiq axtarış (anti-enumerasiya, 5.3): trim, öndəki # və ya @ atılır, kiçik hərf. Nömrə və ya istifadəçi adı
-- formatı; qalanı bad_q (limitə sayılmır). Prefiks, ad parçası, siyahı yoxdur: 0 və ya 1 kart.
-- Görünməyən (yoxdur, məni bloklayıb, razılıqsız) → {result: null}. Limit: dəqiqədə 10, gündə 200.
create or replace function public.profile_search(p_viewer uuid, p_q text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v text := lower(btrim(coalesce(p_q, ''))); t uuid; rel text;
begin
  if not exists (select 1 from public.profiles where id = p_viewer) then return jsonb_build_object('error', 'no_profile'); end if;
  if not public._consented(p_viewer) then return jsonb_build_object('error', 'consent_required'); end if;
  if left(v, 1) in ('#', '@') then v := substr(v, 2); end if;
  if v ~ '^[1-9][0-9]{0,9}$' then
    if not public._user_rate(p_viewer, 'search', 10, 200) then return jsonb_build_object('error', 'rate_limited'); end if;
    t := public._user_by_no(v::bigint);
  elsif v ~ '^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$' and v ~ '[a-z]' and v !~ '[._]{2}' then
    if not public._user_rate(p_viewer, 'search', 10, 200) then return jsonb_build_object('error', 'rate_limited'); end if;
    select id into t from public.profiles where username = v;
  else
    return jsonb_build_object('error', 'bad_q');
  end if;
  rel := public._relation(p_viewer, t);
  if rel = 'hidden' then return jsonb_build_object('result', null); end if;
  return jsonb_build_object('result', public._card(p_viewer, t) || jsonb_build_object('relation', rel));
end $$;

-- ============ 4. Dostluq ============

-- Qəbul (gələn sorğu): hər iki tərəfin dost həddi 1000. Göndərənə friend_accept.
create or replace function public._friend_accept(p_user uuid, p_from uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public._friends_raw(p_user) >= 1000 or public._friends_raw(p_from) >= 1000 then
    return jsonb_build_object('error', 'friend_limit');
  end if;
  update public.friendships set state = 'accepted', responded_at = now()
   where user_a = least(p_user, p_from) and user_b = greatest(p_user, p_from) and state = 'pending' and requested_by = p_from;
  perform public._notify(p_from, 'friend_accept', p_user);
  return jsonb_build_object('relation', 'friend');
end $$;

-- friend/request. Idempotent: mövcud vəziyyət qaytarılır; qarşı tərəfin gözləyən sorğusu varsa qəbul edir.
-- Sıra: aktor → özünə → hədəf həlli limiti (profil: dəqiqədə 20 / gündə 500, nömrə oracle-ı) → cüt kilidi → münasibət.
-- Yeni sorğu: rədddən 30 gün (göndərən üçün) → request_cooldown; dost ≤ 1000; cavabsız göndərilən ≤ 100;
-- yeni sorğu limiti dəqiqədə 10, gündə 50 (yalnız həqiqətən yeni sorğu sayılır).
create or replace function public.friend_request(p_user uuid, p_no bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); t uuid; rel text; f public.friendships;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  t := public._user_by_no(p_no);
  if t = p_user then return jsonb_build_object('error', 'self_target'); end if;
  if not public._user_rate(p_user, 'profile', 20, 500) then return jsonb_build_object('error', 'rate_limited'); end if;
  if t is null then return jsonb_build_object('error', 'not_found'); end if;
  perform public._pair_lock(p_user, t);
  rel := public._relation(p_user, t);
  if rel = 'hidden' then return jsonb_build_object('error', 'not_found'); end if;
  if rel = 'blocked_by_me' then return jsonb_build_object('error', 'unblock_first'); end if;
  if rel in ('friend', 'outgoing') then return jsonb_build_object('relation', rel); end if;
  if rel = 'incoming' then return public._friend_accept(p_user, t); end if;
  select * into f from public.friendships where user_a = least(p_user, t) and user_b = greatest(p_user, t);
  if found and f.state = 'declined' and f.requested_by = p_user and f.responded_at > now() - interval '30 days' then
    return jsonb_build_object('error', 'request_cooldown');
  end if;
  if public._friends_raw(p_user) >= 1000 then return jsonb_build_object('error', 'friend_limit'); end if;
  if (select count(*) from public.friendships
       where (user_a = p_user or user_b = p_user) and state = 'pending' and requested_by = p_user) >= 100 then
    return jsonb_build_object('error', 'pending_limit');
  end if;
  if not public._user_rate(p_user, 'friend_request', 10, 50) then return jsonb_build_object('error', 'rate_limited'); end if;
  insert into public.friendships (user_a, user_b, requested_by, state, created_at, responded_at)
  values (least(p_user, t), greatest(p_user, t), p_user, 'pending', now(), null)
  on conflict (user_a, user_b) do update set requested_by = excluded.requested_by, state = 'pending', created_at = now(), responded_at = null;
  perform public._notify(t, 'friend_request', p_user);
  return jsonb_build_object('relation', 'outgoing');
end $$;

-- friend/cancel: öz gözləyən sorğumu geri götürürəm; alanın bildirişi silinir. Idempotent. Cavab həqiqi münasibətdir
-- (adətən 'none'; qarşı tərəf ondan əvvəl qəbul edibsə 'friend').
create or replace function public.friend_cancel(p_user uuid, p_no bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); t uuid; rel text; v_n int;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  t := public._user_by_no(p_no);
  if t = p_user then return jsonb_build_object('error', 'self_target'); end if;
  if not public._user_rate(p_user, 'profile', 20, 500) then return jsonb_build_object('error', 'rate_limited'); end if;
  if t is null then return jsonb_build_object('error', 'not_found'); end if;
  perform public._pair_lock(p_user, t);
  delete from public.friendships
   where user_a = least(p_user, t) and user_b = greatest(p_user, t) and state = 'pending' and requested_by = p_user;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    delete from public.notifications where user_id = t and actor_id = p_user and kind = 'friend_request';
  end if;
  rel := public._relation(p_user, t);
  if rel = 'hidden' then
    if v_n = 0 then return jsonb_build_object('error', 'not_found'); end if;
    rel := 'none';
  end if;
  return jsonb_build_object('relation', rel);
end $$;

-- friend/respond: yalnız mənə gələn gözləyən sorğu. Yoxdursa (ləğv olunub, rədd olunub, öz sorğum) → not_found.
-- Rədd: declined (göndərən 30 gün təkrar göndərə bilmir).
create or replace function public.friend_respond(p_user uuid, p_no bigint, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); t uuid;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  t := public._user_by_no(p_no);
  if t = p_user then return jsonb_build_object('error', 'self_target'); end if;
  if t is null then return jsonb_build_object('error', 'not_found'); end if;
  perform public._pair_lock(p_user, t);
  if public._relation(p_user, t) <> 'incoming' then return jsonb_build_object('error', 'not_found'); end if;
  if coalesce(p_accept, false) then return public._friend_accept(p_user, t); end if;
  update public.friendships set state = 'declined', responded_at = now()
   where user_a = least(p_user, t) and user_b = greatest(p_user, t) and state = 'pending' and requested_by = t;
  return jsonb_build_object('relation', 'none');
end $$;

-- friend/remove: dostluğu silmək. Idempotent. Cavab həqiqi münasibətdir (dost deyildisə dəyişmir).
create or replace function public.friend_remove(p_user uuid, p_no bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); t uuid; rel text; v_n int;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  t := public._user_by_no(p_no);
  if t = p_user then return jsonb_build_object('error', 'self_target'); end if;
  if not public._user_rate(p_user, 'profile', 20, 500) then return jsonb_build_object('error', 'rate_limited'); end if;
  if t is null then return jsonb_build_object('error', 'not_found'); end if;
  perform public._pair_lock(p_user, t);
  delete from public.friendships where user_a = least(p_user, t) and user_b = greatest(p_user, t) and state = 'accepted';
  get diagnostics v_n = row_count;
  rel := public._relation(p_user, t);
  if rel = 'hidden' then
    if v_n = 0 then return jsonb_build_object('error', 'not_found'); end if;
    rel := 'none';
  end if;
  return jsonb_build_object('relation', rel);
end $$;

-- friends/list: yalnız öz siyahım. 50-lik səhifə, since desc, no desc (since: dostda qəbul, sorğuda göndərilmə vaxtı).
-- Kursor "<since mikrosaniyə>_<no>" (açar dəstli: səhifələr arasında yeni sətir sonrakı səhifəni dəyişmir).
-- Razılığı olmayan qarşı tərəf göstərilmir və sayılmır.
create or replace function public.friends_list(p_user uuid, p_kind text, p_cursor text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c_us bigint; c_no bigint; r jsonb;
begin
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('error', 'no_profile'); end if;
  if p_kind is null or p_kind not in ('friends', 'incoming', 'outgoing') then return jsonb_build_object('error', 'bad_kind'); end if;
  if p_cursor is not null then
    if p_cursor !~ '^[0-9]{1,17}_[1-9][0-9]{0,9}$' then return jsonb_build_object('error', 'bad_cursor'); end if;
    c_us := split_part(p_cursor, '_', 1)::bigint;
    c_no := split_part(p_cursor, '_', 2)::bigint;
  end if;
  with o as (
    select case when f.user_a = p_user then f.user_b else f.user_a end as other,
           case when p_kind = 'friends' then coalesce(f.responded_at, f.created_at) else f.created_at end as since
      from public.friendships f
     where (f.user_a = p_user or f.user_b = p_user)
       and case p_kind when 'friends' then f.state = 'accepted'
                       when 'incoming' then f.state = 'pending' and f.requested_by <> p_user
                       else f.state = 'pending' and f.requested_by = p_user end),
  v as (
    select o.other, p.student_no as no, o.since, (extract(epoch from o.since) * 1000000)::bigint as us
      from o join public.profiles p on p.id = o.other
     where public._consented(o.other)),
  pg as (
    select v.*, row_number() over (order by us desc, no desc) as rn
      from v where c_us is null or (us, no) < (c_us, c_no) order by us desc, no desc limit 51)
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('card', public._card(p_user, pg.other), 'since', pg.since) order by pg.rn)
                         from pg where pg.rn <= 50), '[]'::jsonb),
    'next', (select pg.us || '_' || pg.no from pg where pg.rn = 50 and exists (select 1 from pg p2 where p2.rn = 51)),
    'total', (select count(*) from v))
    into r;
  return r;
end $$;

-- ============ 5. Bloklama ============

-- block: p_blocked = true → blok + təmizlik (dostluq, sorğu, bildirişlər); false → blokdan çıxmaq (dostluq bərpa
-- olunmur). Limit dəqiqədə 10, gündə 50 (hər çağırış). Məni bloklayan və ya razılıqsız hədəf → not_found
-- (blok statusu sızmır). Idempotent.
create or replace function public.block_set(p_user uuid, p_no bigint, p_blocked boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); t uuid; v_n int;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  t := public._user_by_no(p_no);
  if t = p_user then return jsonb_build_object('error', 'self_target'); end if;
  if not public._user_rate(p_user, 'block', 10, 50) then return jsonb_build_object('error', 'rate_limited'); end if;
  if t is null then return jsonb_build_object('error', 'not_found'); end if;
  perform public._pair_lock(p_user, t);
  if coalesce(p_blocked, false) then
    if public._relation(p_user, t) = 'hidden' then return jsonb_build_object('error', 'not_found'); end if;
    insert into public.user_blocks (blocker_id, blocked_id) values (p_user, t) on conflict do nothing;
    perform public._block_cleanup(p_user, t);
    return jsonb_build_object('blocked', true);
  end if;
  delete from public.user_blocks where blocker_id = p_user and blocked_id = t;
  get diagnostics v_n = row_count;
  if v_n = 0 and public._relation(p_user, t) = 'hidden' then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('blocked', false);
end $$;

-- blocks/list: öz bloklarım, ən yenidən, ən çox 500, qısa kartla.
create or replace function public.blocks_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('items', coalesce(jsonb_agg(public._card(p_user, x.blocked_id) order by x.created_at desc, x.blocked_id), '[]'::jsonb))
  from (select blocked_id, created_at from public.user_blocks where blocker_id = p_user order by created_at desc, blocked_id limit 500) x
$$;

-- ============ 6. Bildirişlər və tab nişanı ============

-- notifications/list: yalnız öz sətirlərim, 30-luq səhifə, id desc. Razılığı olmayan aktorun bildirişi göstərilmir.
-- preview yalnız 'comment' üçün (S4 doldurur).
create or replace function public.notifications_list(p_user uuid, p_before bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_items jsonb; v_n int; v_last bigint;
begin
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('error', 'no_profile'); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', n.id, 'kind', n.kind, 'actor', public._card(p_user, n.actor_id), 'count', n.count,
           'event', (select jsonb_build_object('id', e.id, 'kind', e.kind, 'level', e.level) from public.feed_events e where e.id = n.event_id),
           'preview', null, 'created_at', n.created_at, 'read', n.read_at is not null) order by n.id desc), '[]'::jsonb),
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

-- notifications/read: upTo null → hamısı; əks halda id ≤ upTo. Cavab: qalan oxunmamış say (hamısında 0).
create or replace function public.notifications_read(p_user uuid, p_up_to bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('error', 'no_profile'); end if;
  update public.notifications set read_at = now()
   where user_id = p_user and read_at is null and (p_up_to is null or id <= p_up_to);
  return jsonb_build_object('unread', public._unread_count(p_user));
end $$;

-- social/summary: tab nişanı (ucuz: iki indeksli say).
create or replace function public.social_summary(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('error', 'no_profile'); end if;
  return jsonb_build_object('unread', public._unread_count(p_user),
    'incoming', (select count(*)::int from public.friendships f
                  where (f.user_a = p_user or f.user_b = p_user) and f.state = 'pending' and f.requested_by <> p_user
                    and public._consented(f.requested_by)));
end $$;

-- ============ 7. İcazələr: hamısı yalnız service_role ============
do $$
declare f text;
begin
  foreach f in array array[
    'public._user_by_no(bigint)', 'public._blocked(uuid,uuid)', 'public._friends(uuid,uuid)', 'public._relation(uuid,uuid)',
    'public._card(uuid,uuid)', 'public._pair_key(uuid,uuid)', 'public._pair_lock(uuid,uuid)', 'public._friends_count(uuid)',
    'public._friends_raw(uuid)', 'public._milestones_public(uuid)', 'public._notify(uuid,text,uuid,bigint,bigint)',
    'public._block_cleanup(uuid,uuid)', 'public._unread_count(uuid)', 'public.profile_view(uuid,bigint)',
    'public.profile_search(uuid,text)', 'public._friend_accept(uuid,uuid)', 'public.friend_request(uuid,bigint)',
    'public.friend_cancel(uuid,bigint)', 'public.friend_respond(uuid,bigint,boolean)', 'public.friend_remove(uuid,bigint)',
    'public.friends_list(uuid,text,text)', 'public.block_set(uuid,bigint,boolean)', 'public.blocks_list(uuid)',
    'public.notifications_list(uuid,bigint)', 'public.notifications_read(uuid,bigint)', 'public.social_summary(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
