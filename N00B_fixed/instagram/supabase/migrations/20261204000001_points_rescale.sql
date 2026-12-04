-- NOOB Points: new, small numbers. 1,000,000 old points = 1 new point (2026-12-04).
-- Every balance, every price and every reward is divided by 1,000,000 (rounded to the nearest whole point):
--   post / reel / video 10,000,000 -> 10, comment 1,000,000 -> 1, game win 10,000,000 -> 10, Chess win 50,000,000 -> 50,
--   Verified tick 500,000,000 -> 500 (monthly 50,000,000 -> 50), Pro 5,000,000,000..15,000,000,000 -> 5,000..15,000 a month,
--   Live Lounge 20,000,000,000 -> 20,000, NOOB Draw spin 100,000,000 -> 100, invite 5,000,000 -> 5.
-- A few things were already tiny (sticker prices of about 1,000, the Daily NOOB 25 / 10,000 / 5,000 / 2,500): they become 1 point
-- (the podium 3 / 2 / 1), because a price or reward can not be less than one point.
--
-- SAFE TO RUN ONLY ONCE: it remembers that it ran (table points_rescale_log) and does nothing the second time.
-- Before changing anything it copies every balance and every changed amount into points_rescale_backup_* tables.
-- The history in the ledger (noob_transactions) is kept as it was; each person gets one new line
-- "NOOB Points converted to the new scale" that takes the balance from the old number to the new one, so the weekly audit stays clean.

create table if not exists public.points_rescale_log (id int primary key, ran_at timestamptz not null default now(), people int, old_total numeric, new_total numeric);
alter table public.points_rescale_log enable row level security;
revoke all on public.points_rescale_log from public, anon, authenticated;

do $rescale$
declare k numeric := 1000000; n int; ot numeric; nt numeric;
begin
  if exists (select 1 from public.points_rescale_log where id = 1) then
    raise notice 'Points were already converted on %, nothing done.', (select ran_at from public.points_rescale_log where id = 1);
    return;
  end if;

  -- 1. backups (kept; delete them by hand later if you like)
  create table public.points_rescale_backup_profiles as select id, username, noob_points from public.profiles;
  create table public.points_rescale_backup_prizes as select * from public.noob_draw_prizes;
  create table public.points_rescale_backup_packs as select * from public.noob_draw_packs;
  create table public.points_rescale_backup_shop as select id, price from public.shop_items;
  create table public.points_rescale_backup_birthday as select 'gift' as t, id, kind, value, label from public.birthday_gifts union all select 'addon', id, kind, value, label from public.birthday_addons;
  revoke all on public.points_rescale_backup_profiles, public.points_rescale_backup_prizes, public.points_rescale_backup_packs, public.points_rescale_backup_shop, public.points_rescale_backup_birthday from public, anon, authenticated;
  alter table public.points_rescale_backup_profiles enable row level security;
  alter table public.points_rescale_backup_prizes enable row level security;
  alter table public.points_rescale_backup_packs enable row level security;
  alter table public.points_rescale_backup_shop enable row level security;
  alter table public.points_rescale_backup_birthday enable row level security;

  select count(*), coalesce(sum(noob_points), 0) into n, ot from public.profiles;

  -- 2. balances, with one ledger line each
  insert into public.noob_transactions (user_id, amount, reason, balance_after)
    select p.id, round(p.noob_points / k)::bigint - p.noob_points, 'NOOB Points converted to the new scale (1,000,000 old = 1 new)', round(p.noob_points / k)::bigint
      from public.profiles p where p.noob_points <> round(p.noob_points / k)::bigint;
  update public.profiles set noob_points = round(noob_points / k)::bigint where noob_points <> round(noob_points / k)::bigint;

  -- 3. stored amounts
  update public.noob_draw_packs set spin_price = greatest(1, round(spin_price / k))::bigint;
  alter table public.noob_draw_packs alter column spin_price set default 100;
  update public.noob_draw_prizes set amount = greatest(1, round(amount / k))::bigint where amount is not null and amount > 0;
  update public.noob_draw_prizes set fallback_points = greatest(1, round(fallback_points / k))::bigint where fallback_points > 0;
  update public.noob_draw_prizes set label = public.fmt_points(amount) || ' Points' where kind = 'points' and label ~ '^[0-9,]+ Points$';
  update public.noob_draw_spins set cost = round(cost / k)::bigint where cost > 0;
  update public.shop_items set price = greatest(1, round(price / k))::bigint;
  update public.birthday_gifts set value = greatest(1, round(value::numeric / k))::bigint::text,
         label = case when label like '%JACKPOT%' then '🎉 JACKPOT: ' else '' end || public.fmt_points(greatest(1, round(value::numeric / k))::bigint) || ' NOOB Points'
   where kind = 'points' and value ~ '^[0-9]+$';
  update public.birthday_addons set value = greatest(1, round(value::numeric / k))::bigint::text,
         label = case when label like '%JACKPOT%' then '🎉 JACKPOT: ' else '' end || public.fmt_points(greatest(1, round(value::numeric / k))::bigint) || ' NOOB Points'
   where kind = 'points' and value ~ '^[0-9]+$';
  update public.post_bonus_offers set amount = greatest(1, round(amount / k))::bigint;
  update public.payment_requests set amount = greatest(1, round(amount / k))::bigint;
  update public.payment_requests set plan_price = greatest(1, round(plan_price / k))::bigint where plan_price is not null;
  update public.content_point_awards set amount = round(amount / k)::bigint, taken_back_amount = case when taken_back_amount is null then null else round(taken_back_amount / k)::bigint end;
  update public.invite_rewards set amount = round(amount / k)::bigint;
  update public.game_scores set points_awarded = round(points_awarded / k)::bigint where points_awarded <> 0;
  update public.live_streams set total_gift_points = round(total_gift_points / k)::bigint where total_gift_points <> 0;
  update public.live_stream_gifts set amount = greatest(1, round(amount / k))::bigint;
  update public.live_stream_comments set gift_amount = greatest(1, round(gift_amount / k))::bigint where gift_amount is not null;

  select coalesce(sum(noob_points), 0) into nt from public.profiles;
  insert into public.points_rescale_log (id, people, old_total, new_total) values (1, n, ot, nt);
  raise notice 'Done: % people, total points % -> %', n, ot, nt;
end
$rescale$;

-- 4. the prices and rewards inside the functions (new numbers)
-- from 20261020000001_points_views_ticks.sql
create or replace function public.award_comment_points(p_user uuid, p_comment uuid, p_kind text) returns bigint
language plpgsql security definer set search_path = public as $$
declare amt bigint := 1; why text; what text; nid uuid;
begin
  why := case p_kind when 'reel' then 'Commented on a reel' when 'video' then 'Commented on a video' else 'Posted a comment' end;
  what := case p_kind when 'reel' then 'commenting on a reel' when 'video' then 'commenting on a video' else 'commenting on a post' end;
  perform public.award_points(p_user, amt, why);
  insert into public.content_point_awards (user_id, content_type, content_id, amount, reason) values (p_user, 'comment', p_comment, amt, why)
    on conflict (content_type, content_id) do nothing;
  nid := public.notify_user(p_user, 'points_earned', public.noob_admin_id(), 'You received ' || public.fmt_points(amt) || ' NOOB Points for ' || what || '.', '🎉 NOOB Points received');
  if nid is not null then
    update public.notifications set data = jsonb_build_object('contentType', 'comment', 'contentId', p_comment, 'amount', amt, 'bonus', false) where id = nid;
  end if;
  return amt;
end;
$$;

-- from 20261105000002_birthday_gifts_admin.sql
create or replace function public.birthday_check_item(p_kind text, p_value text, p_label text, out o_value text, out o_label text)
language plpgsql stable security definer set search_path = public as $$
declare k text := lower(btrim(coalesce(p_kind, ''))); v text := nullif(btrim(coalesce(p_value, '')), ''); amt numeric; it public.shop_items;
begin
  if k not in ('points', 'shop_item', 'coupon') then raise exception 'Choose what the gift is: points, a shop item or a coupon.'; end if;
  if k = 'points' then
    begin amt := replace(v, ',', '')::numeric; exception when others then amt := null; end;
    if amt is null or amt < 1 or amt > 100000 or amt <> trunc(amt) then raise exception 'Points must be a whole number from 1 to 100,000.'; end if;
    o_value := trunc(amt)::text; o_label := coalesce(nullif(btrim(p_label), ''), public.fmt_points(trunc(amt)::bigint) || ' NOOB Points');
  elsif k = 'coupon' then
    begin amt := v::numeric; exception when others then amt := null; end;
    if amt is null or amt < 1 or amt > 100 then raise exception 'A coupon is 1 to 100 percent off.'; end if;
    o_value := trunc(amt)::text; o_label := coalesce(nullif(btrim(p_label), ''), trunc(amt)::text || '% Off NOOB Pro / Verification');
  else
    if v is not null then
      select * into it from public.shop_items where id::text = v;
      if it.id is null then raise exception 'That shop item does not exist.'; end if;
      o_value := it.id::text; o_label := coalesce(nullif(btrim(p_label), ''), it.name);
    else
      o_value := null; o_label := coalesce(nullif(btrim(p_label), ''), 'A free item from the Sticker Shop');
    end if;
  end if;
  if length(o_label) > 80 then raise exception 'The name is too long (80 letters at most).'; end if;
end;
$$;
revoke execute on function public.birthday_check_item(text, text, text) from public, anon, authenticated;

-- Add a gift (no id) or change one (with its id).
create or replace function public.admin_birthday_save_gift(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare gid uuid := nullif(p->>'id', '')::uuid; k text := lower(btrim(coalesce(p->>'kind', ''))); chk record; w integer; act boolean;
begin
  if not public.is_master_admin() then raise exception 'Access denied. Administrator privileges required.' using errcode = '42501'; end if;
  select * into chk from public.birthday_check_item(k, p->>'value', p->>'label');
  w := coalesce(nullif(p->>'weight', '')::integer, 1);
  if w < 0 or w > 10000 then raise exception 'How often (weight) must be from 0 to 10000.'; end if;
  act := coalesce((p->>'active')::boolean, true);
  if gid is null then
    insert into public.birthday_gifts (kind, value, label, weight, active) values (k, chk.o_value, chk.o_label, w, act) returning id into gid;
  else
    update public.birthday_gifts set kind = k, value = chk.o_value, label = chk.o_label, weight = w, active = act, updated_at = now() where id = gid;
    if not found then raise exception 'That gift no longer exists.'; end if;
  end if;
  perform public.log_admin_action('birthday_gift_saved', null, jsonb_build_object('giftId', gid, 'kind', k, 'value', chk.o_value, 'weight', w, 'active', act));
  return public.admin_birthday_overview(1);
end;
$$;

-- from 20261105000002_birthday_gifts_admin.sql
create or replace function public.birthday_item_json(p_kind text, p_value text, p_label text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare it public.shop_items; amt bigint;
begin
  if p_kind = 'points' then
    amt := coalesce(nullif(btrim(p_value), '')::bigint, 10);
    return jsonb_build_object('type', 'points', 'value', amt, 'label', coalesce(nullif(btrim(p_label), ''), public.fmt_points(amt) || ' NOOB Points'));
  elsif p_kind = 'coupon' then
    return jsonb_build_object('type', 'coupon', 'value', coalesce(nullif(btrim(p_value), '')::numeric, 20), 'label', coalesce(nullif(btrim(p_label), ''), p_value || '% Off NOOB Pro / Verification'));
  elsif p_kind = 'shop_item' then
    if nullif(btrim(p_value), '') is not null then select * into it from public.shop_items where id::text = btrim(p_value);
    else select * into it from public.shop_items order by random() limit 1; end if;
    if it.id is not null then return jsonb_build_object('type', 'shop_item', 'value', it.id, 'label', it.name); end if;
  end if;
  return jsonb_build_object('type', 'points', 'value', 10, 'label', public.fmt_points(10) || ' NOOB Points');
exception when others then
  return jsonb_build_object('type', 'points', 'value', 10, 'label', public.fmt_points(10) || ' NOOB Points');
end;
$$;

-- from 20261105000002_birthday_gifts_admin.sql
create or replace function public.pick_birthday_gift() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare g public.birthday_gifts; total integer; r integer; acc integer := 0; res jsonb; a public.birthday_addons; adds jsonb := '[]'::jsonb;
begin
  select coalesce(sum(weight), 0) into total from public.birthday_gifts where active and weight > 0;
  if total = 0 then
    res := public.birthday_item_json('points', '10', null);
  else
    r := floor(random() * total)::integer;
    for g in select * from public.birthday_gifts where active and weight > 0 order by created_at, id loop
      acc := acc + g.weight;
      if r < acc then exit; end if;
    end loop;
    res := public.birthday_item_json(g.kind, g.value, g.label);
  end if;
  for a in select * from public.birthday_addons where active order by created_at, id loop
    if random() * 100 < a.chance_percent then adds := adds || jsonb_build_array(public.birthday_item_json(a.kind, a.value, a.label)); end if;
  end loop;
  if jsonb_array_length(adds) > 0 then res := res || jsonb_build_object('addons', adds); end if;
  return res;
end;
$$;

-- from 20260919000006_economy_games_admin.sql
create or replace function public.finalize_room_outcome(p_code text, p_outcomes jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.game_rooms; pl jsonb; uid uuid; outcome text; earned bigint; st public.user_game_state; opp text;
  pts jsonb := '{}'::jsonb; high boolean;
begin
  select * into r from public.game_rooms where code = p_code for update;
  high := r.game_id = 'chess_blitz';
  for pl in select value from jsonb_array_elements(r.players) loop
    uid := (pl->>'userId')::uuid;
    outcome := p_outcomes->>(pl->>'userId');
    select value->>'username' into opp from jsonb_array_elements(r.players) where (value->>'userId') <> (pl->>'userId') limit 1;
    opp := coalesce(opp, 'opponent');
    select * into st from public.user_game_state where user_id = uid for update;
    if high and found and st.chess_round_ready then
      update public.user_game_state set chess_round_ready = false where user_id = uid;
      earned := case outcome when 'win' then 50 when 'tie' then 5 else -(select noob_points from public.profiles where id = uid) end;
    else
      earned := case outcome when 'win' then 10 when 'tie' then 5 else 0 end;
    end if;
    pts := pts || jsonb_build_object(uid::text, earned);
    if earned > 0 then
      perform public.apply_points(uid, earned, (case when outcome = 'win' then 'Won ' else 'Tied ' end) || r.game_title || ' vs @' || opp);
    elsif earned < 0 then
      perform public.apply_points(uid, earned, 'Lost ' || r.game_title || ' vs @' || opp || ' — balance wiped');
    end if;
    update public.profiles set games_played_count = games_played_count + 1,
           games_won_count = games_won_count + (case when outcome = 'win' then 1 else 0 end) where id = uid;
    insert into public.game_scores (user_id, game_id, game_title, score, points_awarded, result, opponent)
    values (uid, r.game_id, r.game_title, earned, earned, outcome, opp);
  end loop;
  update public.game_rooms set status = 'finished', outcome = jsonb_build_object('results', p_outcomes, 'points', pts) where code = p_code;
end;
$$;

-- from 20260919000006_economy_games_admin.sql
create or replace function public.record_match(
  p_game_id text, p_title text, p_result text, p_opponent text default null, p_vs_bot boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := public.acting_user(); earned bigint; bal bigint; high boolean; st public.user_game_state; title text; total bigint;
begin
  if btrim(coalesce(p_game_id, '')) = '' then raise exception 'gameId is required.'; end if;
  if p_result is null or p_result not in ('win', 'tie', 'loss') then raise exception 'Invalid result.'; end if;
  if (select count(*) from public.game_scores where user_id = me and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Too many requests. Please slow down.';
  end if;
  title := coalesce(nullif(btrim(p_title), ''), p_game_id);
  high := p_game_id = 'chess_blitz' and coalesce(p_vs_bot, false);
  select noob_points into bal from public.profiles where id = me for update;

  if high then
    select * into st from public.user_game_state where user_id = me for update;
    if not found or not st.chess_round_ready then
      raise exception 'No active Chess Blitz round to record a result for.' using errcode = '42501';
    end if;
    update public.user_game_state set chess_round_ready = false where user_id = me;
    earned := case p_result when 'win' then 50 when 'loss' then -bal else 5 end;
  else
    earned := case p_result when 'win' then 10 when 'tie' then 5 else 0 end;
  end if;

  if earned > 0 then
    perform public.apply_points(me, earned, (case when p_result = 'win' then 'Won ' else 'Tied ' end) || title || ' match');
  elsif earned < 0 then
    perform public.apply_points(me, earned, 'Lost ' || title || ' — balance wiped');
  end if;
  update public.profiles set games_played_count = games_played_count + 1,
                             games_won_count = games_won_count + (case when p_result = 'win' then 1 else 0 end) where id = me;
  insert into public.game_scores (user_id, game_id, game_title, score, points_awarded, result, opponent)
  values (me, p_game_id, title, earned, earned, p_result, coalesce(nullif(btrim(p_opponent), ''), 'Bot'));
  select noob_points into total from public.profiles where id = me;
  return jsonb_build_object('success', true, 'earnedPoints', earned, 'totalNoobPoints', total, 'result', p_result,
                            'user', public.get_my_user());
end;
$$;

-- from 20260919000006_economy_games_admin.sql
create or replace function public.submit_survival_score(p_game_id text, p_title text, p_seconds numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := public.acting_user(); secs int; earned bigint; title text; total bigint;
begin
  if p_seconds is null or p_seconds < 1 then raise exception 'Invalid survival time.'; end if;
  if (select count(*) from public.game_scores where user_id = me and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Too many requests. Please slow down.';
  end if;
  secs := least(floor(p_seconds), 3600)::int;
  earned := secs::bigint * 1;
  title := coalesce(nullif(btrim(p_title), ''), p_game_id);
  perform public.apply_points(me, earned, title || ': survived ' || secs || 's');
  update public.profiles set games_played_count = games_played_count + 1 where id = me;
  insert into public.game_scores (user_id, game_id, game_title, score, points_awarded, result, opponent)
  values (me, p_game_id, title, earned, earned, 'win', 'Solo');
  select noob_points into total from public.profiles where id = me;
  return jsonb_build_object('success', true, 'earnedPoints', earned, 'survivalSeconds', secs, 'totalNoobPoints', total,
                            'user', public.get_my_user());
end;
$$;

-- from 20261021000001_helix_fall.sql
create or replace function public.helix_level_complete(p_level integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := public.acting_user(); st public.helix_state; earned constant bigint := 50; total bigint;
begin
  if p_level is null or p_level < 1 or p_level > 100000 then raise exception 'Invalid level.'; end if;
  if (select count(*) from public.game_scores where user_id = me and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Too many requests. Please slow down.';
  end if;
  insert into public.helix_state (user_id) values (me) on conflict do nothing;
  select * into st from public.helix_state where user_id = me for update;
  -- 90 floors cannot be fallen through in 20 seconds even by a perfect player: a payout sooner than that after the last one is refused.
  if st.last_level_at is not null and st.last_level_at > now() - interval '20 seconds' then
    raise exception 'That level was cleared too fast to count.';
  end if;
  update public.helix_state set last_level_at = now() where user_id = me;
  perform public.apply_points(me, earned, 'Helix Fall: cleared level ' || p_level);
  update public.profiles set games_won_count = games_won_count + 1 where id = me;
  insert into public.game_scores (user_id, game_id, game_title, score, points_awarded, result, opponent)
  values (me, 'helix_fall', 'Helix Fall', p_level, earned, 'win', 'Level ' || p_level);
  select noob_points into total from public.profiles where id = me;
  return jsonb_build_object('success', true, 'earnedPoints', earned, 'totalNoobPoints', total, 'level', p_level, 'user', public.get_my_user());
end;
$$;

-- from 20260929000004_live_stream_chat_likes.sql
create or replace function public.live_stream_gift(p_stream_id uuid, p_amount bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); s public.live_streams; bal bigint; sname text; hname text; tid uuid := gen_random_uuid();
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 1000 then raise exception 'Enter a valid number of points to gift.'; end if;
  select * into s from public.live_streams where id = p_stream_id for update;
  if not found or s.status <> 'live' then raise exception 'This stream has ended.'; end if;
  if s.host_id = me then raise exception 'You cannot gift your own stream.'; end if;

  select noob_points, username into bal, sname from public.profiles where id = me;
  if bal < p_amount then raise exception 'Insufficient NOOB Points. You have % points.', public.fmt_points(bal); end if;
  select username into hname from public.profiles where id = s.host_id;

  perform public.apply_points(me, -p_amount, 'Gift to @' || hname || ' (live stream)', tid);
  perform public.apply_points(s.host_id, p_amount, 'Gift from @' || sname || ' (live stream)', tid);
  update public.live_streams set total_gift_points = total_gift_points + p_amount where id = p_stream_id;
  insert into public.live_stream_gifts (stream_id, sender_id, amount) values (p_stream_id, me, p_amount);
  insert into public.live_stream_comments (stream_id, sender_id, text, gift_amount)
  values (p_stream_id, me, 'sent ' || public.fmt_points(p_amount) || ' NOOB Points 🎁', p_amount);
  perform public.notify_user(s.host_id, 'live_gift', me,
    '@' || sname || ' sent you ' || public.fmt_points(p_amount) || ' NOOB Points on your live stream!', '🎁 Live Gift');
  return jsonb_build_object('success', true, 'transferId', tid);
end;
$$;

-- from 20261006000010_bonus_offer_rate_limit.sql
create or replace function public.request_post_bonus_offer() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); existing public.post_bonus_offers; amt bigint;
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  select * into existing from public.post_bonus_offers where user_id = me;
  if found and existing.created_at > now() - interval '2 days' then
    return jsonb_build_object('available', false);
  end if;
  amt := 5 + floor(random() * 26)::bigint;
  insert into public.post_bonus_offers (user_id, amount, created_at, expires_at, claimed_at)
    values (me, amt, now(), now() + interval '30 minutes', null)
  on conflict (user_id) do update
    set amount = excluded.amount, created_at = now(), expires_at = now() + interval '30 minutes', claimed_at = null;
  return jsonb_build_object('available', true, 'amount', amt);
end;
$$;

-- from 20261007000007_guess_song_points_reward.sql
create or replace function public.submit_song_guess(p_round_number bigint, p_chosen_index integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); cur public.song_guess_round; correct boolean;
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  select * into cur from public.song_guess_round where id = 1;
  if cur.round_number <> p_round_number then raise exception 'That round has already ended.'; end if;
  if cur.phase_ends_at <= now() then raise exception 'Too late — that round just ended.'; end if;
  if p_chosen_index < 0 or p_chosen_index > 3 then raise exception 'Invalid choice.'; end if;
  if exists (select 1 from public.song_guess_responses where round_number = p_round_number and user_id = me) then
    raise exception 'You already answered this round.';
  end if;
  correct := p_chosen_index = cur.correct_index;
  insert into public.song_guess_responses (round_number, user_id, chosen_index, is_correct) values (p_round_number, me, p_chosen_index, correct);
  if correct then
    insert into public.song_guess_scores (user_id, points, updated_at) values (me, 1, now())
      on conflict (user_id) do update set points = song_guess_scores.points + 1, updated_at = now();
    perform public.award_points(me, 1, 'Guess the Song — correct guess');
  end if;
  return jsonb_build_object('success', true, 'isCorrect', correct);
end;
$$;

-- from 20260919000006_economy_games_admin.sql
create or replace function public.pro_tier_price(p_tier text) returns bigint
language sql immutable set search_path = public as $$
  select case p_tier when 'starter' then 5000::bigint when 'plus' then 7500::bigint
                     when 'pro' then 10000::bigint when 'elite' then 12500::bigint
                     when 'ultimate' then 15000::bigint else null end;
$$;

-- from 20261014000012_verified_price_linked_accounts.sql
create or replace function public.verify_badge_price(p_method text) returns bigint
language sql immutable as $$
  select case p_method when 'points_permanent' then 500::bigint when 'points_monthly' then 50::bigint else null end;
$$;

-- from 20260929000005_live_lounge.sql
create or replace function public.purchase_live_lounge(p_password text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare me uuid := auth.uid(); enc text; bal bigint; price constant bigint := 20000;
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  if public.has_live_lounge_access(me) then raise exception 'You already have NOOB Live Lounge.'; end if;

  select encrypted_password into enc from auth.users where id = me;
  if coalesce(p_password, '') = '' or enc is null or crypt(p_password, enc) <> enc then
    raise exception 'Incorrect password. Please re-enter your password to confirm this purchase.' using errcode = '28P01';
  end if;

  select noob_points into bal from public.profiles where id = me;
  if bal < price then
    raise exception 'Insufficient NOOB Points. You have % points; NOOB Live Lounge costs % points.', public.fmt_points(bal), public.fmt_points(price);
  end if;

  perform public.apply_points(me, -price, 'NOOB Live Lounge — one-time purchase');
  insert into public.live_lounge_access (user_id, source) values (me, 'purchase') on conflict (user_id) do nothing;
  return jsonb_build_object('success', true, 'user', public.get_my_user());
end;
$$;

-- from 20260929000007_live_fixes.sql
create or replace function public.request_friend_payment(p_payer uuid, p_purchase_type text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); amt bigint; rname text; req_id uuid; v_expires timestamptz := now() + interval '7 minutes';
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  if p_payer is null or p_payer = me then raise exception 'Choose a friend to ask.'; end if;
  if not exists (select 1 from public.profiles where id = p_payer) then raise exception 'That account was not found.'; end if;

  if p_purchase_type = 'live_lounge' then
    if public.has_live_lounge_access(me) then raise exception 'You already have NOOB Live Lounge.'; end if;
    amt := 20000;
  else
    raise exception 'Payment requests for that are coming soon.';
  end if;

  -- Sweep any of MY OWN stale requests for this same purchase first, so an old one that quietly
  -- expired never blocks me from asking again.
  update public.payment_requests set status = 'expired', resolved_at = now()
  where requester_id = me and purchase_type = p_purchase_type and status = 'pending' and expires_at <= now();

  if exists (select 1 from public.payment_requests where requester_id = me and purchase_type = p_purchase_type and status = 'pending') then
    raise exception 'You already have a pending request for this.';
  end if;

  insert into public.payment_requests (requester_id, payer_id, purchase_type, amount, expires_at)
  values (me, p_payer, p_purchase_type, amt, v_expires)
  returning id into req_id;
  select username into rname from public.profiles where id = me;
  perform public.notify_user(p_payer, 'payment_request', me,
    '@' || rname || ' asked you to pay ' || public.fmt_points(amt) || ' NOOB Points for NOOB Live Lounge — you have 7 minutes to approve it.', '🙏 Payment request');
  return jsonb_build_object('success', true, 'requestId', req_id, 'expiresAt', v_expires);
end;
$$;

-- from 20261020000001_points_views_ticks.sql
create or replace function public.create_post(
  p_slides jsonb, p_caption text default '', p_category text default 'tech',
  p_hashtags text[] default '{}', p_audio jsonb default null, p_web_link text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  prof public.profiles;
  last_post timestamptz;
  new_id uuid := gen_random_uuid();
  s jsonb;
  i integer := 0;
  media text;
begin
  if me is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into prof from public.profiles where id = me;
  if not found or prof.is_suspended then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_slides is null or jsonb_typeof(p_slides) <> 'array' or jsonb_array_length(p_slides) = 0 then
    raise exception 'A post needs at least one picture or video.';
  end if;

  if prof.pro_tier is null then
    last_post := nullif(prof.extra->>'lastContentPostAt', '')::timestamptz;
    if last_post is not null and now() - last_post < interval '24 hours' then
      raise exception 'Free accounts can publish one post or reel per day. Upgrade to NOOB Pro for unlimited posting.'
        using errcode = 'P0001', detail = to_char((last_post + interval '24 hours') at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
    end if;
  end if;

  insert into public.posts (id, user_id, caption, category, hashtags, audio_track, web_link)
  values (new_id, me, coalesce(p_caption, ''), coalesce(nullif(p_category, ''), 'tech'), coalesce(p_hashtags, '{}'), p_audio, nullif(p_web_link, ''));

  for s in select * from jsonb_array_elements(p_slides) loop
    media := coalesce(nullif(s->>'objectKey', ''), nullif(s->>'mediaUrl', ''));
    if media is null then raise exception 'Every picture or video needs a file.'; end if;
    insert into public.post_slides (id, post_id, position, media_url, media_type, caption, filter, tagged_users, product_tags, stickers)
    values (
      case when s->>'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (s->>'id')::uuid else gen_random_uuid() end,
      new_id, i, media,
      case when s->>'mediaType' in ('image', 'video', 'code') then s->>'mediaType' else 'image' end,
      nullif(s->>'caption', ''), nullif(s->>'filter', ''),
      coalesce(s->'taggedUsers', '[]'::jsonb), coalesce(s->'productTags', '[]'::jsonb), coalesce(s->'stickers', '[]'::jsonb)
    );
    i := i + 1;
  end loop;

  update public.profiles set extra = jsonb_set(extra, '{lastContentPostAt}', to_jsonb(to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))) where id = me;
  perform public.claim_post_bonus_or_default(me, 10, 'Published a post', 'post', new_id);
  return (select public.post_json(p) from public.posts p where p.id = new_id);
end;
$$;

-- from 20261020000001_points_views_ticks.sql
create or replace function public.create_reel(
  p_video_url text, p_thumbnail_url text default '', p_caption text default '', p_audio jsonb default null,
  p_hashtags text[] default '{}', p_category text default 'others'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); prof public.profiles; last_post timestamptz; rid uuid := gen_random_uuid();
begin
  if me is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into prof from public.profiles where id = me;
  if not found or prof.is_suspended then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if coalesce(btrim(p_video_url), '') = '' then raise exception 'A reel needs a video.'; end if;

  if prof.pro_tier is null then
    last_post := nullif(prof.extra->>'lastContentPostAt', '')::timestamptz;
    if last_post is not null and now() - last_post < interval '24 hours' then
      raise exception 'Free accounts can publish one post or reel per day. Upgrade to NOOB Pro for unlimited posting.'
        using errcode = 'P0001', detail = to_char((last_post + interval '24 hours') at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
    end if;
  end if;

  insert into public.reels (id, user_id, video_url, thumbnail_url, caption, audio_title, audio_artist, audio_cover_url, audio_url, hashtags, category, views_count, duration_seconds)
  values (rid, me, p_video_url, nullif(p_thumbnail_url, ''), coalesce(p_caption, ''),
          coalesce(nullif(p_audio->>'title', ''), 'Original Sound'), coalesce(nullif(p_audio->>'artist', ''), prof.username),
          nullif(p_audio->>'coverUrl', ''), nullif(p_audio->>'audioUrl', ''),
          coalesce(p_hashtags, '{}'), coalesce(nullif(p_category, ''), 'others'), 0, 15);

  update public.profiles set extra = jsonb_set(extra, '{lastContentPostAt}', to_jsonb(to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))) where id = me;
  perform public.claim_post_bonus_or_default(me, 10, 'Published a reel', 'reel', rid);
  return (select public.reel_json(r) from public.reels r where r.id = rid);
end;
$$;

-- from 20261020000001_points_views_ticks.sql
create or replace function public.create_long_video(
  p_video_url text, p_thumbnail_url text default null, p_title text default '',
  p_description text default '', p_duration_seconds integer default 0
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); vid uuid;
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  if (select is_suspended from public.profiles where id = me) is not false then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if coalesce(btrim(p_video_url), '') = '' then raise exception 'A video is required.'; end if;
  if coalesce(p_duration_seconds, 0) <= 0 or p_duration_seconds > 18000 then
    raise exception 'Videos must be longer than 0 seconds and no more than 5 hours.';
  end if;
  insert into public.long_videos (user_id, video_url, thumbnail_url, title, description, duration_seconds)
    values (me, btrim(p_video_url), nullif(btrim(coalesce(p_thumbnail_url, '')), ''), left(btrim(coalesce(p_title, '')), 150),
            left(btrim(coalesce(p_description, '')), 2000), p_duration_seconds)
    returning id into vid;
  perform public.claim_post_bonus_or_default(me, 10, 'Uploaded a video', 'video', vid);
  return jsonb_build_object('success', true, 'video', (select public.long_video_json(v) from public.long_videos v where v.id = vid));
end;
$$;

-- from 20261203000002_invite_rewards.sql
create or replace function public.invite_reward_amount() returns bigint language sql immutable as $$ select 5::bigint $$;

-- from 20261016000005_storage_cleanup_daily_admin.sql
create or replace function public.settle_past_daily_challenges() returns text[]
language plpgsql security definer set search_path = public as $$
declare d record; top record; rank integer; purged text[] := '{}'; day_keys text[];
        w1 uuid; v1 integer; w2 uuid; v2 integer; w3 uuid; v3 integer;
begin
  if not pg_try_advisory_xact_lock(hashtext('noob-settle-daily-challenges')) then return '{}'; end if;
  for d in
    select dc.challenge_date from public.daily_challenges dc
    where dc.challenge_date < current_date
      and not exists (select 1 from public.daily_challenge_settlements s where s.challenge_date = dc.challenge_date)
  loop
    rank := 0; w1 := null; v1 := null; w2 := null; v2 := null; w3 := null; v3 := null;
    for top in
      select e.id, e.user_id, e.votes_count from public.daily_challenge_entries e
      where e.challenge_date = d.challenge_date and e.votes_count > 0
      order by e.votes_count desc, e.created_at asc
      limit 3
    loop
      rank := rank + 1;
      perform public.award_points(top.user_id, case rank when 1 then 3 when 2 then 2 else 1 end,
        'Daily NOOB — #' || rank || ' place (' || d.challenge_date || ')');
      if rank = 1 then w1 := top.user_id; v1 := top.votes_count;
      elsif rank = 2 then w2 := top.user_id; v2 := top.votes_count;
      else w3 := top.user_id; v3 := top.votes_count; end if;
    end loop;
    insert into public.daily_challenge_settlements (challenge_date, winner_id, winner_votes, second_id, second_votes, third_id, third_votes)
      values (d.challenge_date, w1, v1, w2, v2, w3, v3)
    on conflict (challenge_date) do nothing;
  end loop;

  select coalesce(array_agg(media_url), '{}') into day_keys from public.daily_challenge_entries where challenge_date < current_date;
  purged := purged || day_keys;
  delete from public.daily_challenge_entries where challenge_date < current_date;
  delete from public.daily_challenge_votes where challenge_date < current_date;
  return purged;
end;
$$;

-- from 20261011000002_feed_pins_daily_podium.sql
create or replace function public.admin_assign_daily_challenge_winners(p_date date, p_first uuid, p_second uuid default null, p_third uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare first_votes integer; second_votes integer; third_votes integer; purged text[];
begin
  if not public.is_admin() then raise exception 'Admin only.' using errcode = '42501'; end if;
  if p_first is null then raise exception 'Pick at least a 1st place.'; end if;
  if p_second is not null and p_second = p_first then raise exception 'The same person cannot take two places.'; end if;
  if p_third is not null and (p_third = p_first or p_third = p_second) then raise exception 'The same person cannot take two places.'; end if;
  if exists (select 1 from public.daily_challenge_settlements where challenge_date = p_date) then
    raise exception 'That day has already been settled.';
  end if;
  if not exists (select 1 from public.daily_challenge_entries where challenge_date = p_date and user_id = p_first) then
    raise exception 'That user didn''t enter that day''s challenge.';
  end if;
  if p_second is not null and not exists (select 1 from public.daily_challenge_entries where challenge_date = p_date and user_id = p_second) then
    raise exception 'That user didn''t enter that day''s challenge.';
  end if;
  if p_third is not null and not exists (select 1 from public.daily_challenge_entries where challenge_date = p_date and user_id = p_third) then
    raise exception 'That user didn''t enter that day''s challenge.';
  end if;

  select votes_count into first_votes from public.daily_challenge_entries where challenge_date = p_date and user_id = p_first;
  select votes_count into second_votes from public.daily_challenge_entries where challenge_date = p_date and user_id = p_second;
  select votes_count into third_votes from public.daily_challenge_entries where challenge_date = p_date and user_id = p_third;
  perform public.award_points(p_first, 3, 'Daily NOOB — #1 place (' || p_date || ', admin-assigned)');
  if p_second is not null then
    perform public.award_points(p_second, 2, 'Daily NOOB — #2 place (' || p_date || ', admin-assigned)');
  end if;
  if p_third is not null then
    perform public.award_points(p_third, 1, 'Daily NOOB — #3 place (' || p_date || ', admin-assigned)');
  end if;

  insert into public.daily_challenge_settlements (challenge_date, winner_id, winner_votes, second_id, second_votes, third_id, third_votes)
    values (p_date, p_first, coalesce(first_votes, 0), p_second, case when p_second is null then null else coalesce(second_votes, 0) end,
            p_third, case when p_third is null then null else coalesce(third_votes, 0) end);

  select coalesce(array_agg(media_url), '{}') into purged from public.daily_challenge_entries where challenge_date = p_date;
  delete from public.daily_challenge_entries where challenge_date = p_date;
  return jsonb_build_object('success', true, 'purgedMediaKeys', coalesce(to_jsonb(purged), '[]'::jsonb));
end;
$$;

-- from 20261007000003_daily_noob_points_and_manual_winners.sql
create or replace function public.submit_daily_challenge_entry(p_media_url text, p_media_type text, p_caption text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); today date := current_date; eid uuid;
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  if (select is_suspended from public.profiles where id = me) is not false then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if coalesce(btrim(p_media_url), '') = '' then raise exception 'An entry needs a photo or video.'; end if;
  if p_media_type not in ('image', 'video') then raise exception 'Unsupported entry type.'; end if;
  perform public.ensure_daily_challenge(today);
  if exists (select 1 from public.daily_challenge_entries where challenge_date = today and user_id = me) then
    raise exception 'You already entered today''s NOOB challenge — come back tomorrow for a new one.';
  end if;
  insert into public.daily_challenge_entries (challenge_date, user_id, media_url, media_type, caption)
    values (today, me, p_media_url, p_media_type, left(btrim(coalesce(p_caption, '')), 200))
    returning id into eid;
  perform public.award_points(me, 1, 'Entered Daily NOOB');
  return jsonb_build_object('success', true, 'entryId', eid);
end;
$$;
