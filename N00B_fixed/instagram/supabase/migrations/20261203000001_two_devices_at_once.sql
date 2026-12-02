-- Two devices at once (opt-in, per account).
-- Until now an account could be signed in on ONE device at a time: logging in on a second device showed "you are signed in on another device" and the person had to log the first one
-- out. This adds a switch (Settings > Your NOOB account > Password and security) that raises the limit to TWO devices. With it on, logging in on a second device needs only the
-- ID and password (the same login as always), does NOT log the first device out, and puts a "New login on another device" notification in the account's notification list. A third device
-- still gets the "log one out" screen. With it off (the default for every account) nothing changes.

create table if not exists public.device_prefs (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  allow_two  boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.device_prefs enable row level security;
drop policy if exists device_prefs_select on public.device_prefs;
create policy device_prefs_select on public.device_prefs for select to authenticated using (user_id = auth.uid());
revoke all on public.device_prefs from public, anon;
revoke insert, update, delete on public.device_prefs from authenticated;
grant select on public.device_prefs to authenticated;

create or replace function public.my_two_device_setting() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select dp.allow_two from public.device_prefs dp where dp.user_id = auth.uid()), false);
$$;

create or replace function public.set_two_device_setting(p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  insert into public.device_prefs (user_id, allow_two, updated_at) values (me, coalesce(p_on, false), now())
  on conflict (user_id) do update set allow_two = excluded.allow_two, updated_at = now();
  return jsonb_build_object('success', true, 'allowTwo', coalesce(p_on, false));
end;
$$;

-- the same function as before, with the limit taken from the account's switch (1 device, or 2) and a notification when a second device signs in beside a first one
create or replace function public.upsert_device_session(p_device_id text, p_device_label text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  others jsonb;
  others_n int;
  max_dev int := 1;
  was_active boolean;
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  if coalesce(btrim(p_device_id), '') = '' then raise exception 'Missing device id.'; end if;

  if coalesce((select dp.allow_two from public.device_prefs dp where dp.user_id = me), false) then max_dev := 2; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'deviceId', d.device_id, 'label', coalesce(d.device_label, 'Another device'),
    'lastSeenAt', d.last_seen_at, 'createdAt', d.created_at
  ) order by d.last_seen_at desc), '[]'::jsonb)
  into others
  from public.device_sessions d
  where d.user_id = me and d.revoked_at is null and d.device_id <> p_device_id;
  others_n := jsonb_array_length(others);

  if others_n >= max_dev then
    return jsonb_build_object('conflict', true, 'devices', others, 'max', max_dev);
  end if;

  was_active := exists (select 1 from public.device_sessions d where d.user_id = me and d.device_id = p_device_id and d.revoked_at is null);

  insert into public.device_sessions (user_id, device_id, device_label, last_seen_at, revoked_at)
    values (me, p_device_id, nullif(btrim(p_device_label), ''), now(), null)
  on conflict (user_id, device_id) do update
    set device_label = coalesce(excluded.device_label, public.device_sessions.device_label),
        last_seen_at = now(), revoked_at = null;

  -- a second device signed in beside a first one (only possible with the switch on): tell the account, once per sign-in (not at every app start)
  if others_n > 0 and not was_active then
    insert into public.notifications (target_user_id, actor_id, type, title, message)
    values (me, null, 'new_device_login', 'New login on another device',
      coalesce(nullif(btrim(p_device_label), ''), 'A new device') || ' just signed in to your account. If this was not you, change your password and log that device out.');
  end if;

  return jsonb_build_object('conflict', false);
end;
$$;

revoke execute on function public.my_two_device_setting() from public, anon;
revoke execute on function public.set_two_device_setting(boolean) from public, anon;
grant execute on function public.my_two_device_setting() to authenticated;
grant execute on function public.set_two_device_setting(boolean) to authenticated;
grant execute on function public.upsert_device_session(text, text) to authenticated;
