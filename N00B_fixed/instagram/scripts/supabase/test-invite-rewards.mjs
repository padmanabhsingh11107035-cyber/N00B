// Invite rewards: migration 20261203000002 on a REAL Postgres (PGlite) with every migration applied, and the app side (src/utils/referral.ts).
// Usage: node scripts/supabase/test-invite-rewards.mjs
import fs from 'node:fs';
import { createTestDb, asUser, asAnon } from './pg-test-env.mjs';
import { captureReferral, pendingReferral, claimPendingReferral, clearReferral, inviteLink, REF_KEY, INVITE_REWARD_POINTS } from '../../src/utils/referral.ts';

let passed = 0, failed = 0;
const check = (c, l, d = '') => { if (c) { passed++; console.log(`  ok   ${l}`); } else { failed++; console.log(`  FAIL ${l} ${d}`); } };
const expectFail = async (fn, pattern, label) => {
  try { await fn(); check(false, label, '(expected an error, but it succeeded)'); }
  catch (e) { check(pattern.test(e.message), label, `(got: ${e.message})`); }
};
const section = (t) => console.log(`\n${t}`);
const read = (p) => fs.readFileSync(p, 'utf8').split('\r').join('');

const db = await createTestDb();
const mkUser = async (name, patch = {}) => {
  const id = (await db.query(`select gen_random_uuid() as id`)).rows[0].id;
  await db.query(`insert into auth.users (id, email, encrypted_password) values ($1, $2, 'x')`, [id, `${name}@users.nooob.xyz`]);
  const has = (await db.query(`select 1 from public.profiles where id = $1`, [id])).rows.length;
  if (!has) await db.query(`insert into public.profiles (id, username, display_name) values ($1, $2, $2)`, [id, name]);
  for (const [col, val] of Object.entries(patch)) await db.query(`update public.profiles set ${col} = $2 where id = $1`, [id, val]);
  return id;
};
const rpc = async (uid, fn, ...args) => asUser(db, uid, async () => (await db.query(`select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args)).rows[0].r);
const points = async (uid) => Number((await db.query(`select noob_points from public.profiles where id = $1`, [uid])).rows[0].noob_points);
const ledger = async (uid) => (await db.query(`select amount, reason from public.noob_transactions where user_id = $1 and reason like 'Invite reward%'`, [uid])).rows;
const notes = async (uid) => (await db.query(`select message from public.notifications where target_user_id = $1 and type = 'invite_reward'`, [uid])).rows;

const ann = await mkUser('Ann_Inv');
const ben = await mkUser('ben_new');
const cat = await mkUser('cat_new');
const old = await mkUser('old_timer'); await db.query(`update public.profiles set created_at = now() - interval '10 days' where id = $1`, [old]);
const sus = await mkUser('sus_inv', { is_suspended: true });
const bot = await mkUser('bot_inv', { is_ai: true });
const dan = await mkUser('dan_new');
const AMT = 5000000;

section('1. A new account joins through a link');
const r1 = await rpc(ben, 'claim_invite_reward', 'ann_inv');
check(r1.ok === true && r1.amount === AMT && r1.inviter === 'Ann_Inv', 'the claim works (the link is not case sensitive) and names the inviter');
check((await points(ann)) === AMT && (await points(ben)) === AMT, 'both people get 5,000,000 points');
const la = await ledger(ann), lb = await ledger(ben);
check(la.length === 1 && lb.length === 1 && Number(la[0].amount) === AMT && /ben_new/.test(la[0].reason) && /Ann_Inv/.test(lb[0].reason), 'the points ledger records both sides, naming the other person');
check((await notes(ann)).length === 1 && (await notes(ben)).length === 1 && /ben_new/.test((await notes(ann))[0].message), 'both people get a notification');
check((await rpc(ben, 'claim_invite_reward', 'ann_inv')).reason === 'already', 'the same account can not claim twice');
check((await rpc(ben, 'claim_invite_reward', 'dan_new')).reason === 'already' && (await points(dan)) === 0, 'nor claim a second inviter');

section('2. What is refused');
check((await rpc(ann, 'claim_invite_reward', 'ann_inv')).reason === 'self', 'you can not invite yourself');
check((await rpc(old, 'claim_invite_reward', 'ann_inv')).reason === 'not_new' && (await points(old)) === 0, 'an account older than 3 days gets nothing (the link is for new people)');
check((await rpc(cat, 'claim_invite_reward', 'nobody_here')).reason === 'unknown_inviter', 'an unknown name gets nothing');
check((await rpc(cat, 'claim_invite_reward', 'a b; drop table')).reason === 'bad_link' && (await rpc(cat, 'claim_invite_reward', '')).reason === 'bad_link', 'a badly written link is refused before anything is looked up');
check((await rpc(cat, 'claim_invite_reward', 'sus_inv')).reason === 'inviter_not_eligible' && (await rpc(cat, 'claim_invite_reward', 'bot_inv')).reason === 'inviter_not_eligible', 'a suspended or AI inviter earns nothing, and the newcomer gets nothing from it');
check((await points(cat)) === 0, 'and nobody was paid in any refused case');

section('3. The cap per inviter');
for (let i = 0; i < 18; i++) { const f = await mkUser('fill_' + i); await db.query(`insert into public.invite_rewards (inviter_id, invitee_id, amount) values ($1, $2, $3)`, [ann, f, AMT]); }
check((await rpc(cat, 'claim_invite_reward', 'ann_inv')).ok === true, 'the 20th rewarded friend (Ann already had 1, plus 18 more) is still paid');
check((await rpc(dan, 'claim_invite_reward', 'ann_inv')).reason === 'inviter_cap' && (await points(dan)) === 0, 'the 21st is refused (the cap is 20 friends per inviter)');
const st = await rpc(ann, 'my_invite_stats');
check(st.friends === 20 && st.cap === 20 && st.amount === AMT, 'my_invite_stats reports the count, the cap and the amount');

section('4. Privacy');
await expectFail(() => asAnon(db, () => db.query(`select public.claim_invite_reward('ann_inv')`)), /permission denied/i, 'a visitor can not claim');
await expectFail(() => db.query(`select public.claim_invite_reward('ann_inv')`), /log in|28000|permission/i, 'without a login nothing can be claimed');
const seen = (await asUser(db, dan, async () => (await db.query(`select * from public.invite_rewards`)).rows)).length;
check(seen === 0, "one account can not read other people's invite rewards");
const mine = (await asUser(db, ben, async () => (await db.query(`select * from public.invite_rewards`)).rows)).length;
check(mine === 1, 'an account can read the reward it is part of');
await expectFail(() => asUser(db, dan, () => db.query(`insert into public.invite_rewards (inviter_id, invitee_id, amount) values ($1, $2, 1)`, [dan, dan])), /permission denied/i, 'the table can not be written from the app, only through the function');

section('5. The app side: remembering a link');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }; };
const s1 = mem(); let url = '';
check(captureReferral({ search: '?ref=Ann_Inv&utm=1', pathname: '/', hash: '' }, s1, (u) => { url = u; }) === 'Ann_Inv' && url === '/?utm=1', 'a ?ref= link is remembered and removed from the address (the rest of the address stays)');
check(captureReferral({ search: '?ref=bad%20name', pathname: '/x', hash: '#h' }, mem(), (u) => { url = u; }) === null && url === '/x#h', 'a badly written ref is dropped, and also removed from the address');
check(captureReferral({ search: '', pathname: '/', hash: '' }, mem(), () => { throw new Error('should not touch the address'); }) === null, 'with no ref nothing happens');
check(pendingReferral(s1)?.ref === 'Ann_Inv', 'it is kept for the sign-up');
const old14 = mem(); old14.setItem(REF_KEY, JSON.stringify({ ref: 'Ann_Inv', at: Date.now() - 15 * 86400000, tries: 0 }));
check(pendingReferral(old14) === null && old14.getItem(REF_KEY) === null, 'after 14 days it is forgotten');
let asked = 0;
check((await claimPendingReferral(async () => { asked++; return { ok: true }; }, s1)) === 'rewarded' && pendingReferral(s1) === null && asked === 1, 'a reward clears the link after one ask');
const s2 = mem(); captureReferral({ search: '?ref=ann_inv', pathname: '/', hash: '' }, s2, () => {});
check((await claimPendingReferral(async () => ({ ok: false, reason: 'not_new' }), s2)) === 'refused' && pendingReferral(s2) === null, 'a refusal also clears it (no endless asking)');
const s3 = mem(); captureReferral({ search: '?ref=ann_inv', pathname: '/', hash: '' }, s3, () => {});
const r = []; for (let i = 0; i < 4; i++) r.push(await claimPendingReferral(async () => null, s3));
check(r.join() === 'retry,retry,retry,none', 'with no network it tries again later, three times at most');
check(inviteLink('https://noobsocials.com', 'ann_inv') === 'https://noobsocials.com/?ref=ann_inv' && inviteLink('https://noobsocials.com', 'a b') === 'https://noobsocials.com' && INVITE_REWARD_POINTS === AMT, 'the share link carries the username; the message amount matches the server');

section('6. Wiring');
const app = read('src/App.tsx'), main = read('src/main.tsx'), inv = read('src/utils/inviteFriends.ts'), sql = read('supabase/migrations/20261203000002_invite_rewards.sql');
check(main.includes('captureReferral();') && app.includes('claimPendingReferral((ref) => claimInviteReward(ref))') && inv.includes('inviteLink(siteOrigin(), username') && read('src/components/Profile/ProfileView.tsx').includes('inviteFriends(currentUser?.username)'), 'the link is captured at start, asked for once logged in, and every share carries your own username');
check(sql.includes('select 5000000') && sql.includes("interval '3 days'") && sql.includes('select 20') && read('src/types.ts').includes("'invite_reward'") && read('src/components/Modals/NotificationsModal.tsx').includes("case 'invite_reward'"), 'the amount, the 3-day window, the cap of 20 and the notification type are in place');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
