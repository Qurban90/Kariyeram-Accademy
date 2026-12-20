-- D-205: sınaq bitəndə FSRS kartları toplu oxunur və toplu yazılır (əvvəl hər sual üçün ayrıca card_of + srs_apply idi:
-- 100 suallıq sınaq = 200 ardıcıl sorğu). Hesab (FSRS) Edge funksiyasında, TypeScript-də qalır; baza yalnız oxuyur/yazır.
-- Hər sətirdə eyni "köhnə dəyər" yoxlaması (CAS) saxlanır: srs_apply-ın özü çağırılır. Toqquşan suallar qaytarılır,
-- Edge onları tək-tək (card_of + srs_apply, 3 cəhd) yenidən yazır.

create or replace function public.cards_of(p_student uuid, p_questions uuid[])
returns table (question_id uuid, card jsonb) language sql stable security definer set search_path = public as $$
  select c.question_id, c.card from public.srs_cards c where c.student_id = p_student and c.question_id = any(p_questions)
$$;
revoke execute on function public.cards_of(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.cards_of(uuid, uuid[]) to service_role;

-- p_items: [{ "question": uuid, "card": jsonb, "last_correct": bool, "prev": jsonb | null }, ...] (ən çox 500).
-- Qaytarır: yazılmayan (toqquşan) sualların ID-ləri; hamısı yazılıbsa boş massiv. Hamısı bir tranzaksiyadadır.
create or replace function public.srs_apply_batch(p_student uuid, p_items jsonb)
returns uuid[] language plpgsql security definer set search_path = public as $$
declare it jsonb; v_q uuid; v_failed uuid[] := '{}';
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then
    raise exception 'bad_items' using errcode = '22023';
  end if;
  for it in select value from jsonb_array_elements(p_items) loop
    v_q := (it->>'question')::uuid;
    if not public.srs_apply(p_student, v_q, it->'card', (it->>'last_correct')::boolean,
                            case when jsonb_typeof(it->'prev') is distinct from 'object' then null else it->'prev' end) then
      v_failed := v_failed || v_q;
    end if;
  end loop;
  return v_failed;
end $$;
revoke execute on function public.srs_apply_batch(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.srs_apply_batch(uuid, jsonb) to service_role;
