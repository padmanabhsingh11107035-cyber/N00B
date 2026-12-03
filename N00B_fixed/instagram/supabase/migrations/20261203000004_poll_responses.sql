-- Who voted for what: only the person who published the poll and the admin account can see it. Nobody else (not even a helper with "moderate content").
create or replace function public.poll_responses(p_poll uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p public.polls;
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  select * into p from public.polls where id = p_poll and removed_at is null;
  if not found then raise exception 'That poll is no longer there.'; end if;
  if p.creator_id is distinct from me and not public.is_admin() then raise exception 'Only the person who made the poll and the admin can see the responses.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'total', (select count(*) from public.poll_votes v where v.poll_id = p.id),
    'options', coalesce((
      select jsonb_agg(jsonb_build_object(
        'optionId', o.id, 'label', o.label,
        'voters', coalesce((
          select jsonb_agg(jsonb_build_object('userId', u.id, 'username', u.username, 'displayName', coalesce(nullif(u.display_name, ''), u.username), 'avatar', u.avatar, 'votedAt', v.created_at) order by v.created_at desc)
          from public.poll_votes v join public.profiles u on u.id = v.user_id
          where v.poll_id = p.id and v.option_id = o.id), '[]'::jsonb)
      ) order by o.position)
      from public.poll_options o where o.poll_id = p.id), '[]'::jsonb));
end;
$$;
revoke execute on function public.poll_responses(uuid) from public, anon;
grant execute on function public.poll_responses(uuid) to authenticated;
