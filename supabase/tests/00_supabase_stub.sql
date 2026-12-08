-- Yalnız lokal test üçün: Supabase-in auth sxemini və rollarını təqlid edir.
-- Real Supabase layihəsində bunlar artıq mövcuddur, bu fayl ora tətbiq olunmur.
create schema if not exists auth;
create schema if not exists extensions;
create table if not exists auth.users (id uuid primary key, email text, phone text, raw_user_meta_data jsonb not null default '{}'::jsonb);
-- Dalğa 3 (account_security): parolun olub-olmadığı. Supabase-də sütun var; OTP istifadəçisində boş və ya NULL-dur.
alter table auth.users add column if not exists encrypted_password text;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
grant usage on schema public, auth, extensions to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- Supabase standart olaraq cədvəllərə geniş icazə verir; qoruma RLS-dədir. Testlər bunu yoxlayır.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
-- Storage: yalnız konspekt idxalının istifadə etdiyi sütunlar (bucket-lər, obyektin adı və metadata.size).
-- Bu sxem mövcud olanda library migrasiyaları "library" bucket-ini yaradır (real Supabase-dəki kimi).
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, metadata jsonb,
  unique (bucket_id, name));
-- Dalğa 3, S5 (avatar_orphans): Supabase-də storage.objects.created_at var (defolt now()).
alter table storage.objects add column if not exists created_at timestamptz not null default now();
create schema if not exists tests;
grant usage on schema tests to public;
create or replace function tests.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
grant execute on function tests.ok(boolean, text) to public;
