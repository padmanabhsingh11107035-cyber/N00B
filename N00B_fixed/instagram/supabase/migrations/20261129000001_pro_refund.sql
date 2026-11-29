-- NOOB Pro REFUND (asked for in NOOB Support: the "Refund" option).
--
-- A person who paid for NOOB Pro with their own NOOB Points can cancel it at any time and get the days they did NOT use back, at once:
--   refund = paid x (days not used) / (days of the plan)        e.g. 30 points for 30 days, used 2 days  ->  28 points back
--   * a started day counts as a used day (so at least 1 day is always charged);
--   * the plan ends at once, the refund goes straight into the Wallet (written in the Wallet history as "NOOB Pro refund ..."),
--     and a receipt email ("pro_refunded") is queued;
--   * only a plan the person PAID FOR THEMSELVES is refundable. A plan won in NOOB Draw, given by the administrator, or paid (fully or in
--     part) by a friend has no payment of the person's own to give back, so it is not refundable here;
--   * only the current period is refunded (the latest payment of the plan); each refund ends the plan, so the same plan can never be refunded twice
--     (the profile row is locked while the refund is made).
-- Safe to run more than once. The Edge Function "dynamic-handler" must be deployed again for the email.

create table if not exists public.pro_refunds (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  tier        text not null,
  billing     text not null,
  paid        bigint not null,
  period_days integer not null,
  days_used   integer not null,
  charge      bigint not null,
  refund      bigint not null,
  paid_at     timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists pro_refunds_user_idx on public.pro_refunds (user_id, created_at desc);
alter table public.pro_refunds enable row level security;
revoke all on public.pro_refunds from anon, authenticated;     -- written only by refund_pro()
grant all on public.pro_refunds to service_role;

-- What a refund would be right now for this person (the one place the sum is made).
create or replace function public.pro_refund_quote_for(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.profiles; bill text; period_days integer; plan_start timestamptz; paid_at timestamptz; paid bigint;
        used integer; remaining integer; v_refund bigint;
begin
  select * into p from public.profiles where id = p_user;
  if not found or p.pro_tier is null or p.pro_renews_at is null or p.pro_renews_at <= now() then
    return jsonb_build_object('eligible', false, 'reason', 'You do not have an active NOOB Pro plan, so there is nothing to refund.');
  end if;
  bill := case when p.pro_billing = 'yearly' then 'yearly' else 'monthly' end;
  period_days := case when bill = 'yearly' then 365 else 30 end;
  plan_start := p.pro_renews_at - make_interval(days => period_days);

  -- the person's own latest payment for this plan (not "Paid for @friend", not "your part, with @friend")
  select t.created_at, (-t.amount) into paid_at, paid
    from public.noob_transactions t
   where t.user_id = p_user and t.amount < 0 and t.reason like 'NOOB Pro%'
     and t.reason not like '%your part%' and t.reason not like 'Paid for @%'
     and t.created_at >= plan_start - interval '1 day' and t.created_at <= now()
   order by t.created_at desc limit 1;
  if paid is null or paid <= 0 then
    return jsonb_build_object('eligible', false, 'tier', p.pro_tier, 'billing', bill,
      'reason', 'We could not find a payment of your own for this plan (it may have been won, given to you or paid by a friend), so it cannot be refunded here.');
  end if;

  used := least(period_days, greatest(1, ceil(extract(epoch from (now() - paid_at)) / 86400)::integer));
  remaining := period_days - used;
  v_refund := floor(paid::numeric * remaining / period_days)::bigint;
  if v_refund <= 0 then
    return jsonb_build_object('eligible', false, 'tier', p.pro_tier, 'billing', bill, 'paid', paid, 'periodDays', period_days, 'daysUsed', used,
      'reason', 'The plan has been used for (almost) its whole period, so there is nothing left to refund.');
  end if;
  return jsonb_build_object('eligible', true, 'tier', p.pro_tier, 'planName', initcap(p.pro_tier), 'billing', bill, 'paid', paid, 'periodDays', period_days,
    'daysUsed', used, 'daysLeft', remaining, 'charge', paid - v_refund, 'refund', v_refund, 'paidAt', paid_at, 'endsAt', p.pro_renews_at);
end;
$$;
revoke execute on function public.pro_refund_quote_for(uuid) from public, anon, authenticated;

-- What the Refund screen shows before the person decides.
create or replace function public.my_pro_refund_quote() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  return public.pro_refund_quote_for(me);
end;
$$;
revoke execute on function public.my_pro_refund_quote() from public, anon;
grant execute on function public.my_pro_refund_quote() to authenticated;

-- The refund itself: the plan ends, the unused days come back to the Wallet at once, a receipt email is queued.
create or replace function public.refund_pro() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := public.acting_user(); q jsonb; v_refund bigint; after_bal bigint; plan_name text;
begin
  perform 1 from public.profiles where id = me for update;      -- two quick taps can never refund twice
  q := public.pro_refund_quote_for(me);
  if not coalesce((q->>'eligible')::boolean, false) then raise exception '%', coalesce(q->>'reason', 'This plan cannot be refunded.'); end if;
  v_refund := (q->>'refund')::bigint;
  plan_name := q->>'planName';

  perform public.apply_points(me, v_refund,
    format('NOOB Pro refund (%s, %s): %s of %s days used', q->>'tier', q->>'billing', q->>'daysUsed', q->>'periodDays'));
  update public.profiles set pro_tier = null, pro_billing = null, pro_renews_at = null, pro_auto_renew = false where id = me;
  select noob_points into after_bal from public.profiles where id = me;

  insert into public.pro_refunds (user_id, tier, billing, paid, period_days, days_used, charge, refund, paid_at)
  values (me, q->>'tier', q->>'billing', (q->>'paid')::bigint, (q->>'periodDays')::integer, (q->>'daysUsed')::integer,
          (q->>'charge')::bigint, v_refund, (q->>'paidAt')::timestamptz);

  perform public.queue_email(me, 'pro_refunded', jsonb_build_object(
    'tier', q->>'tier', 'planName', plan_name, 'billing', q->>'billing',
    'paid', public.fmt_points((q->>'paid')::bigint), 'periodDays', (q->>'periodDays')::integer, 'daysUsed', (q->>'daysUsed')::integer,
    'daysLeft', (q->>'daysLeft')::integer, 'charge', public.fmt_points((q->>'charge')::bigint), 'refund', public.fmt_points(v_refund),
    'walletAfter', public.fmt_points(after_bal), 'refundedAt', now(), 'paidAt', q->>'paidAt'));

  return jsonb_build_object('success', true, 'refund', v_refund, 'quote', q, 'user', public.get_my_user());
end;
$$;
revoke execute on function public.refund_pro() from public, anon;
grant execute on function public.refund_pro() to authenticated;
