// Tests migration 20261204000001_points_rescale.sql on a REAL Postgres (PGlite): an existing database full of old, huge numbers
// is converted to the new scale (1,000,000 old points = 1 new point) exactly once, with a backup, a ledger line per person,
// a clean accounting audit afterwards, and new prices / rewards in the functions.
// Usage: node scripts/supabase/test-points-rescale-db.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createTestDb, MIGRATIONS_DIR } from './pg-test-env.mjs';

let passed = 0, failed = 0;
const check = (ok, name, detail = '') => { if (ok) { passed++; console.log('  ok   ' + name); } else { failed++; console.log('  FAIL ' + name + ' ' + detail); } };
const FILE = '20261204000001_points_rescale.sql';
const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, FILE), 'utf8');

// a database as it is today: every migration before this one, with people holding old-scale points
const db = await createTestDb({ upTo: '20261203999999' });
const mk = async (name, pts) => {
  const id = (await db.query(`select gen_random_uuid() as id`)).rows[0].id;
  await db.query(`insert into auth.users (id, email, encrypted_password) values ($1, $2, 'x')`, [id, name + '@t.test']);
  if (!(await db.query(`select 1 from public.profiles where id = $1`, [id])).rows.length) await db.query(`insert into public.profiles (id, username, display_name) values ($1, $2, $2)`, [id, name]);
  if (pts) await db.query(`select public.apply_points($1, $2, 'seed')`, [id, pts]);
  return id;
};
const rich = await mk('rich', 2_345_600_000);      // 2,345.6 million -> 2,346
const mid = await mk('mid', 25_000_000);           // 25 million -> 25
const small = await mk('small', 499_999);          // below half a new point -> 0
const zero = await mk('zero', 0);
const bal = async (id) => Number((await db.query(`select noob_points from public.profiles where id = $1`, [id])).rows[0].noob_points);
const one = async (q, p = []) => (await db.query(q, p)).rows[0];

await db.exec(sql);
check(await bal(rich) === 2346 && await bal(mid) === 25 && await bal(small) === 0 && await bal(zero) === 0, 'balances are divided by 1,000,000 and rounded to the nearest point');
const line = await one(`select amount, balance_after, reason from public.noob_transactions where user_id = $1 order by seq desc limit 1`, [mid]);
check(Number(line.balance_after) === 25 && Number(line.amount) === 25 - 25_000_000 && /new scale/.test(line.reason), 'each person gets one ledger line that takes the old balance to the new one');
check(!(await db.query(`select 1 from public.noob_transactions where user_id = $1 and reason like '%new scale%'`, [zero])).rows.length, 'nobody with 0 points gets a line');
const bk = await one(`select noob_points from public.points_rescale_backup_profiles where id = $1`, [rich]);
check(Number(bk.noob_points) === 2_345_600_000, 'the old balances are kept in a backup table');
const log = await one(`select people, old_total, new_total from public.points_rescale_log where id = 1`);
check(Number(log.old_total) === 2_345_600_000 + 25_000_000 + 499_999 && Number(log.new_total) === 2346 + 25, 'the run is written down with the totals before and after');

// audit: balances match their ledger and every ledger step adds up
const aid = (await one(`select public.run_accounting_audit('manual') as a`)).a;
const errs = (await db.query(`select kind, detail from public.accounting_issues where audit_id = $1 and severity = 'error'`, [aid])).rows;
check(errs.length === 0, 'the accounting audit is clean after the conversion', JSON.stringify(errs).slice(0, 300));

// running it again changes nothing
await db.exec(sql);
check(await bal(rich) === 2346 && await bal(mid) === 25, 'running the file a second time changes nothing (it remembers it ran)');

// stored amounts
const spin = await one(`select min(spin_price) as lo, max(spin_price) as hi from public.noob_draw_packs`);
check(Number(spin.hi) <= 1000 && Number(spin.lo) >= 1, 'NOOB Draw spin prices are small numbers now', JSON.stringify(spin));
const prize = await one(`select amount, label from public.noob_draw_prizes where id = 'if_10m'`);
check(!prize || (Number(prize.amount) === 10 && prize.label === '10 Points'), 'a 10,000,000-point prize is now "10 Points"', JSON.stringify(prize));
const shop = await one(`select min(price) as lo from public.shop_items`);
check(!shop.lo || Number(shop.lo) >= 1, 'no sticker costs less than 1 point');

// prices and rewards in the functions
check(Number((await one(`select public.verify_badge_price('points_permanent') as p`)).p) === 500 && Number((await one(`select public.verify_badge_price('points_monthly') as p`)).p) === 50, 'verified tick: 500 for good, 50 a month');
check(Number((await one(`select public.pro_tier_price('starter') as p`)).p) === 5000 && Number((await one(`select public.pro_tier_price('ultimate') as p`)).p) === 15000, 'NOOB Pro: 5,000 to 15,000 a month');
check(Number((await one(`select public.invite_reward_amount() as p`)).p) === 5, 'an invite pays 5');
const src = (n) => db.query(`select prosrc from pg_proc where proname = $1`, [n]).then((r) => r.rows.map((x) => x.prosrc).join('\n'));
check(/claim_post_bonus_or_default\(me, 10,/.test(await src('create_post')) && /claim_post_bonus_or_default\(me, 10,/.test(await src('create_reel')) && /claim_post_bonus_or_default\(me, 10,/.test(await src('create_long_video')), 'a post, reel or video pays 10');
check(/amt bigint := 1;/.test(await src('award_comment_points')), 'a comment pays 1');
check(/when 'win' then 50 when 'loss' then -bal else 5/.test(await src('record_match')) && /when 'win' then 10 when 'tie' then 5/.test(await src('record_match')), 'games: win 10, tie 5; Chess vs the bot: win 50');
check(/price constant bigint := 20000/.test(await src('purchase_live_lounge')) && /amt := 20000;/.test(await src('request_friend_payment')), 'Live Lounge costs 20,000');
check(/earned constant bigint := 50/.test(await src('helix_level_complete')), 'a Helix Fall level pays 50');
const all = (await db.query(`select proname, prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  and proname in ('award_comment_points','birthday_item_json','pick_birthday_gift','finalize_room_outcome','record_match','submit_survival_score','helix_level_complete','request_post_bonus_offer','submit_song_guess','pro_tier_price','verify_badge_price','purchase_live_lounge','request_friend_payment','create_post','create_reel','create_long_video','invite_reward_amount')`)).rows;
const left = all.filter((r) => /\b[1-9]\d{6,}\b/.test(r.prosrc.replace(/281474976710656|9223372036854775807/g, ''))).map((r) => r.proname);
check(left.length === 0, 'no price or reward function still holds a number of a million or more', left.join(', '));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
