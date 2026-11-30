-- NOOB — "Friend activity" bubbles on reels (like Instagram): up to 3 people YOU FOLLOW who liked or reposted this reel.
-- Only people you follow, and only if you are allowed to see them (blocks / private rules via can_view_author). Read-only, changes no data.
create or replace function public.reel_friend_activity(p_reel uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with acts as (
    select user_id, 'like'::text as kind, created_at from public.reel_likes where reel_id = p_reel
    union all
    select user_id, 'repost'::text, created_at from public.reposts where kind = 'reel' and content_id = p_reel
  ), mine as (
    select distinct on (a.user_id) a.user_id, a.kind, a.created_at
    from acts a
    join public.follows f on f.follower_id = auth.uid() and f.followee_id = a.user_id
    where auth.uid() is not null and a.user_id <> auth.uid() and public.can_view_author(a.user_id)
    order by a.user_id, (a.kind = 'repost') desc, a.created_at desc
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'avatar', p.avatar, 'kind', m.kind) order by m.created_at desc), '[]'::jsonb)
  from (select * from mine order by created_at desc limit 3) m
  join public.profiles p on p.id = m.user_id;
$$;
grant execute on function public.reel_friend_activity(uuid) to authenticated;
