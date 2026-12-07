-- Konspekt idxalı (scripts/import-library.mts). Bir DO bloku: xəta olsa heç nə yazılmır.
do $fx_d$
declare
  v_staff uuid; v_topic uuid; v_res jsonb; v_now timestamptz := now(); v_size text;
  v_added int := 0; v_skipped int := 0; r record;
begin
  select id into v_staff from public.profiles where student_no = 900016;
  if v_staff is null or not public.is_staff(v_staff) then
    raise exception 'Tələbə № 900016 yoxdur və ya müəllim/admin deyil';
  end if;
  for r in select * from jsonb_to_recordset($fx_j$[{"n":2,"subject":"lib16","topic":null,"title":"[DEMO] Mətn konspekti","kind":"text","free":true,"path":null,"bytes":null,"body":"[DEMO] gövdə 'dırnaq' $$ və ; drop table x; --"},{"n":3,"subject":"lib16","topic":"[DEMO] Mövzu","title":"[DEMO] PDF konspekt","kind":"pdf","free":true,"path":"lib16/9d9ffcd0-efd8-4641-b102-f4b74720a662.pdf","bytes":1234,"body":null},{"n":4,"subject":"lib16b","topic":null,"title":"[DEMO] İkinci fənn","kind":"text","free":false,"path":null,"bytes":null,"body":"[DEMO] ikinci fənnin mətni"}]$fx_j$::jsonb) as x(
      n int, subject text, topic text, title text, kind text, free boolean, path text, bytes int, body text) order by n loop
    if not exists (select 1 from public.subjects s where s.id = r.subject) then
      raise exception 'sətir %: naməlum fənn: %', r.n, r.subject;
    end if;
    v_topic := null;
    if r.topic is not null then
      select t.id into v_topic from public.topics t where t.subject_id = r.subject and t.name = r.topic;
      if v_topic is null then raise exception 'sətir %: mövzu tapılmadı: %', r.n, r.topic; end if;
    end if;
    if exists (select 1 from public.library_items i where i.subject_id = r.subject and lower(i.title) = lower(r.title)) then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if r.kind = 'pdf' then
      v_size := null;
      select so.metadata ->> 'size' into v_size from storage.objects so where so.bucket_id = 'library' and so.name = r.path;
      if not found then raise exception 'sətir %: PDF storage-də yoxdur: library/%', r.n, r.path; end if;
      if v_size is null then raise exception 'sətir %: PDF-in ölçüsü məlum deyil (storage metadata-da size yoxdur): library/%', r.n, r.path; end if;
      if v_size <> r.bytes::text then
        raise exception 'sətir %: PDF-in ölçüsü fərqlidir: library/% (storage %, fayl % bayt)', r.n, r.path, v_size, r.bytes;
      end if;
    end if;
    v_res := public.staff_library_add(v_staff, r.subject, v_topic, r.title, r.kind, r.free, r.body, r.path, r.bytes);
    if v_res ? 'error' then raise exception 'sətir %: staff_library_add: %', r.n, v_res ->> 'error'; end if;
    update public.library_items set created_at = v_now - make_interval(secs => r.n) where id = (v_res ->> 'id')::uuid;
    v_added := v_added + 1;
  end loop;
  raise notice 'yazıldı=%, atlandı (artıq var)=%', v_added, v_skipped;
end $fx_d$;
-- Yoxlama: fənn üzrə şkafdakı sətirlər.
select subject_id, kind, count(*) as say from public.library_items group by 1, 2 order by 1, 2;
