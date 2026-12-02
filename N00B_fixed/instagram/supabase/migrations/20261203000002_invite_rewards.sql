-- Invite rewards: invite a friend, and when they make their account through your link, you BOTH get NOOB Points.
-- The invite link is https://noobsocials.com/?ref=<your username>. The new person's app remembers it and, once the account exists, asks claim_invite_reward() once.
-- Rules (all checked here, on the server, never in the app):
--   * only a NEW account can claim (made in the last 3 days), and only once ever (invite_rewards.invitee_id is unique);
--   * you can not invite yourself, a suspended account or an AI account earns nothing, and one inviter can be rewarded for at most 20 friends;
--   * points go through award_points(), so the points ledger (noob_transactions) records both sides and stays consistent;
--   * both people get a notification. Amounts: 5,000,000 points each (change it in invite_reward_amount()).

create or replace function public.invite_reward_amount() returns bigint language sql immutable as $$ select 5000000::bigint $$;
create or replace function public.invite_reward_cap() returns int language sql immutable as $$ select 20 $$;

create table if not exists public.invite_rewards (
  id         uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  invitee_id uuid not null unique references public.profiles (id) on delete cascade,
  amount     bigint not null,
  created_at timestamptz not null default now()
);
create index if not exists invite_rewards_inviter_idx on public.invite_rewards (inviter_id, created_at desc);
alter table public.invite_rewards enable row level security;
drop policy if exists invite_rewards_select on public.invite_rewards;
create policy invite_rewards_select on public.invite_rewards for select to authenticated using (inviter_id = auth.uid() or invitee_id = auth.uid());
revoke all on public.invite_rewards from public, anon;
revoke insert, update, delete on public.invite_rewards from authenticated;
grant select on public.invite_rewards to authenticated;

create or replace function public.claim_invite_reward(p_ref text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  clean text := lower(btrim(coalesce(p_ref, '')));
  inv public.profiles;
  mine public.profiles;
  amt bigint := public.invite_reward_amount();
  done int;
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  if clean !~ '^[a-z0-9._]{1,30}$' then return jsonb_build_object('ok', false, 'reason', 'bad_link'); end if;

  select * into mine from public.profiles where id = me;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_profile'); end if;
  if mine.created_at < now() - interval '3 days' then return jsonb_build_object('ok', false, 'reason', 'not_new'); end if;
  if exists (select 1 from public.invite_rewards r where r.invitee_id = me) then return jsonb_build_object('ok', false, 'reason', 'already'); end if;

  select * into inv from public.profiles where lower(username) = clean;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_inviter'); end if;
  if inv.id = me then return jsonb_build_object('ok', false, 'reason', 'self'); end if;
  if inv.is_suspended or inv.is_ai then return jsonb_build_object('ok', false, 'reason', 'inviter_not_eligible'); end if;
  select count(*)::int into done from public.invite_rewards r where r.inviter_id = inv.id;
  if done >= public.invite_reward_cap() then return jsonb_build_object('ok', false, 'reason', 'inviter_cap'); end if;

  insert into public.invite_rewards (inviter_id, invitee_id, amount) values (inv.id, me, amt);
  perform public.award_points(inv.id, amt, 'Invite reward: @' || mine.username || ' joined with your link');
  perform public.award_points(me, amt, 'Invite reward: joined with the link of @' || inv.username);
  perform public.notify_user(inv.id, 'invite_reward', me, '@' || mine.username || ' joined NOOB with your link. You both got ' || to_char(amt, 'FM999,999,999') || ' points.', 'Invite reward');
  perform public.notify_user(me, 'invite_reward', inv.id, 'You got ' || to_char(amt, 'FM999,999,999') || ' points for joining with the link of @' || inv.username || '.', 'Invite reward');
  return jsonb_build_object('ok', true, 'amount', amt, 'inviter', inv.username);
end;
$$;

create or replace function public.my_invite_stats() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'friends', coalesce((select count(*) from public.invite_rewards r where r.inviter_id = auth.uid()), 0),
    'points', coalesce((select sum(r.amount) from public.invite_rewards r where r.inviter_id = auth.uid()), 0),
    'cap', public.invite_reward_cap(),
    'amount', public.invite_reward_amount());
$$;

revoke execute on function public.claim_invite_reward(text) from public, anon;
revoke execute on function public.my_invite_stats() from public, anon;
grant execute on function public.claim_invite_reward(text) to authenticated;
grant execute on function public.my_invite_stats() to authenticated;
