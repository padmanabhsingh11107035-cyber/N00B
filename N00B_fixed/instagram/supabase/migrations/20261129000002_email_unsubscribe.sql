-- Unsubscribe from NOOB's OPTIONAL emails.
--
-- Optional emails: the NOOB Pro "about to end" reminders (pro_expiring), "someone answered your form" (form_response) and "a form was shared with you"
-- (form_shared). Every one of them now carries an Unsubscribe link and the mail apps' own Unsubscribe button (List-Unsubscribe).
-- Essential emails are NEVER switched off, whatever the person chose: login codes and security alerts, receipts, refunds, a plan that ended,
-- the verified tick, account recovery. They have no unsubscribe link.
--
--   * email_preferences: one row per person who switched the optional emails off (no row = they are on).
--   * email_unsubscribe(user): used by the Edge Function when someone presses the link (the link carries a signed code, so nobody can
--     unsubscribe somebody else).
--   * my_email_updates() / set_email_updates(on): the switch in Settings > Notifications (so it can be turned back on).
--   * email_claim: an optional email to someone who switched them off is skipped (status 'skipped'), never sent.
-- Safe to run more than once. The Edge Function "dynamic-handler" must be deployed again.

create table if not exists public.email_preferences (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  updates    boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.email_preferences enable row level security;
revoke all on public.email_preferences from anon, authenticated;       -- only the functions below
grant all on public.email_preferences to service_role;

create or replace function public.my_email_updates() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  return coalesce((select updates from public.email_preferences where user_id = me), true);
end;
$$;
revoke execute on function public.my_email_updates() from public, anon;
grant execute on function public.my_email_updates() to authenticated;

create or replace function public.set_email_updates(p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := public.acting_user();
begin
  insert into public.email_preferences (user_id, updates, updated_at) values (me, coalesce(p_on, true), now())
    on conflict (user_id) do update set updates = excluded.updates, updated_at = now();
  return coalesce(p_on, true);
end;
$$;
revoke execute on function public.set_email_updates(boolean) from public, anon;
grant execute on function public.set_email_updates(boolean) to authenticated;

-- The unsubscribe link (the Edge Function checks the signed code first, then calls this with its service key: nobody else may call it).
create or replace function public.email_unsubscribe(p_user uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = p_user) then return false; end if;
  insert into public.email_preferences (user_id, updates, updated_at) values (p_user, false, now())
    on conflict (user_id) do update set updates = false, updated_at = now();
  return true;
end;
$$;
revoke execute on function public.email_unsubscribe(uuid) from public, anon, authenticated;
grant execute on function public.email_unsubscribe(uuid) to service_role;

-- email_claim: the same as before, plus "an optional email to someone who unsubscribed is skipped".
create or replace function public.email_claim(p_secret text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare expected text; e public.email_outbox; addr text; v_name text; v_user text; rel_user text; rel jsonb := null; rq record;
begin
  select value into expected from public.internal_config where key = 'push_secret';
  if expected is null or p_secret is distinct from expected then raise exception 'Unauthorized'; end if;
  update public.email_outbox set status = 'sending', attempts = attempts + 1, claimed_at = now()
  where id = p_id and attempts < 5 and (status = 'pending' or (status = 'sending' and claimed_at < now() - interval '10 minutes'))
  returning * into e;
  if not found then return jsonb_build_object('claimed', false); end if;

  select lower(btrim(coalesce(pp.email, ''))) into addr from public.profile_private pp where pp.user_id = e.user_id;
  select coalesce(nullif(pr.display_name, ''), pr.username), pr.username into v_name, v_user from public.profiles pr where pr.id = e.user_id;
  if addr is null or addr = '' or position('@' in addr) = 0 or public.is_fake_login_email(addr) then
    update public.email_outbox set status = 'skipped', last_error = 'no real email address on this account' where id = e.id;
    return jsonb_build_object('claimed', false, 'skipped', true);
  end if;

  -- the optional kinds only: someone who unsubscribed is not sent them (security, receipts and refunds are never in this list)
  if e.kind in ('pro_expiring', 'form_response', 'form_shared')
     and exists (select 1 from public.email_preferences ep where ep.user_id = e.user_id and ep.updates = false) then
    update public.email_outbox set status = 'skipped', last_error = 'the person unsubscribed from optional emails' where id = e.id;
    return jsonb_build_object('claimed', false, 'skipped', true);
  end if;

  -- the other person in this email (the friend who paid, the friend that was paid for, the admin who verified): name, User ID and account ID
  rel_user := nullif(lower(btrim(coalesce(e.payload->'paidBy'->>'username', e.payload->>'friend', e.payload->'by'->>'username', ''))), '');
  if rel_user is not null then
    select jsonb_build_object('id', p.id, 'username', p.username, 'name', coalesce(nullif(p.display_name, ''), p.username))
      into rel from public.profiles p where lower(p.username) = rel_user;
    if rel is not null and e.kind = 'pro_upgraded' and e.payload->'paidBy' is not null then
      select r.id, r.created_at into rq from public.payment_requests r
      where r.requester_id = e.user_id and r.payer_id = (rel->>'id')::uuid order by r.created_at desc limit 1;
      if found then rel := rel || jsonb_build_object('requestId', rq.id, 'requestedAt', rq.created_at); end if;
    end if;
  end if;

  return jsonb_build_object('claimed', true, 'id', e.id, 'kind', e.kind, 'payload', e.payload, 'email', addr, 'name', v_name, 'username', v_user,
                            'userId', e.user_id, 'related', rel);
end;
$$;
revoke execute on function public.email_claim(text, uuid) from public, anon, authenticated;
grant execute on function public.email_claim(text, uuid) to service_role;
