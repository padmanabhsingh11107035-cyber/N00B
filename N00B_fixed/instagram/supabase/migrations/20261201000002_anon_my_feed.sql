-- NOOB — "My anonymous posts": the list of the anonymous posts the signed-in person wrote themselves, newest first (same shape as the public feed).
-- It only ever returns the caller's own posts. Nobody else's author is revealed, and the public feed is unchanged. Safe to run more than once.
create or replace function public.anon_my_feed(p_limit int default 20, p_before timestamptz default null, p_before_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  lim int := least(greatest(coalesce(p_limit, 20), 1), 50);
  msgs jsonb;
  total int;
begin
  if auth.uid() is null then return jsonb_build_object('messages', '[]'::jsonb, 'hasMore', false); end if;
  with page as (
    select m.id, m.body, m.created_at, m.media_key,
           coalesce(m.media_keys, case when m.media_key is not null then array[m.media_key] end) as keys,
           row_number() over (order by m.created_at desc, m.id desc) as rn
    from public.anon_messages m
    where m.author_id = auth.uid() and m.removed_at is null
      and (p_before is null or (m.created_at, m.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by m.created_at desc, m.id desc
    limit lim + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'body', body, 'createdAt', created_at, 'mediaKey', media_key, 'mediaKeys', to_jsonb(keys)) order by rn) filter (where rn <= lim), '[]'::jsonb),
         count(*)
    into msgs, total
  from page;
  return jsonb_build_object('messages', msgs, 'hasMore', total > lim);
end;
$$;
revoke execute on function public.anon_my_feed(int, timestamptz, uuid) from public, anon;
grant execute on function public.anon_my_feed(int, timestamptz, uuid) to authenticated;
