// Tests for migration 20261203000001: allow 2 devices at once, on a REAL Postgres (PGlite) with every migration applied.
// Usage: node scripts/supabase/test-two-devices.mjs
import { createTestDb, asUser, asAnon } from './pg-test-env.mjs';

let passed = 0, failed = 0;
const check = (cond, label, detail = '') => { if (cond) { passed++; console.log(`  ok   ${label}`); } else { failed++; console.log(`  FAIL ${label} ${detail}`); } };
const expectFail = async (fn, pattern, label) => {
  try { await fn(); check(false, label, '(expected an error, but it succeeded)'); }
  catch (e) { check(pattern.test(e.message), label, `(got: ${e.message})`); }
};
const section = (t) => console.log(`\n${t}`);

const db = await createTestDb();
const mkUser = async (name) => {
  const id = (await db.query(`select gen_random_uuid() as id`)).rows[0].id;
  await db.query(`insert into auth.users (id, email, encrypted_password) values ($1, $2, 'x')`, [id, `${name}@users.nooob.xyz`]);
  const has = (await db.query(`select 1 from public.profiles where id = $1`, [id])).rows.length;
  if (!has) await db.query(`insert into public.profiles (id, username, display_name) values ($1, $2, $2)`, [id, name]);
  return id;
};
const rpc = async (uid, fn, ...args) => asUser(db, uid, async () => (await db.query(`select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args)).rows[0].r);
const notes = async (uid) => (await db.query(`select type, title, message from public.notifications where target_user_id = $1 and type = 'new_device_login'`, [uid])).rows;

const ann = await mkUser('ann_two');
const bob = await mkUser('bob_two');

section('1. Default: one device at a time (nothing changed)');
check((await rpc(ann, 'my_two_device_setting')) === false, 'the switch is off for every account');
check((await rpc(ann, 'upsert_device_session', 'phone-1', 'Ann iPhone')).conflict === false, 'the first device signs in');
const c1 = await rpc(ann, 'upsert_device_session', 'laptop-1', 'Ann laptop');
check(c1.conflict === true && c1.devices.length === 1 && c1.max === 1, 'with the switch off a second device gets the "log one out" answer');
check((await notes(ann)).length === 0, 'and no notification is made');

section('2. Switch on: two devices, no logout, a notification');
await expectFail(() => db.query(`select public.set_two_device_setting(true)`), /log in|28000/i, 'the switch can only be changed by a logged-in person');
check((await rpc(ann, 'set_two_device_setting', true)).allowTwo === true && (await rpc(ann, 'my_two_device_setting')) === true, 'it can be switched on');
const c2 = await rpc(ann, 'upsert_device_session', 'laptop-1', 'Ann laptop');
check(c2.conflict === false, 'the second device signs in with no conflict');
const active = (await db.query(`select device_id from public.device_sessions where user_id = $1 and revoked_at is null order by device_id`, [ann])).rows.map((r) => r.device_id);
check(active.join() === 'laptop-1,phone-1', 'and the first device is still signed in (nothing was revoked)');
const n1 = await notes(ann);
check(n1.length === 1 && /Ann laptop/.test(n1[0].message) && n1[0].title === 'New login on another device', 'a "New login on another device" notification names the new device');
await rpc(ann, 'upsert_device_session', 'laptop-1', 'Ann laptop');
await rpc(ann, 'upsert_device_session', 'phone-1', 'Ann iPhone');
check((await notes(ann)).length === 1, 'opening the app again on either device does not make another notification');

section('3. A third device is still stopped');
const c3 = await rpc(ann, 'upsert_device_session', 'tablet-1', 'Ann tablet');
check(c3.conflict === true && c3.devices.length === 2 && c3.max === 2, 'the third device gets the "log one out" answer with both devices listed');
await rpc(ann, 'revoke_device_session', 'phone-1');
check((await rpc(ann, 'upsert_device_session', 'tablet-1', 'Ann tablet')).conflict === false, 'after one is logged out the third device is let in');

section('4. Privacy and other accounts');
check((await rpc(bob, 'my_two_device_setting')) === false, "another account's switch stays off");
check((await rpc(bob, 'upsert_device_session', 'b-1', 'Bob')).conflict === false && (await rpc(bob, 'upsert_device_session', 'b-2', 'Bob 2')).conflict === true, "and its one-device rule is unchanged by Ann's switch");
await expectFail(() => asAnon(db, () => db.query(`select * from public.device_prefs`)), /permission denied/i, 'a visitor can not read the table');
const other = (await asUser(db, bob, async () => (await db.query(`select * from public.device_prefs`)).rows)).length;
check(other === 0, "one account can not read another account's setting");
await expectFail(() => asUser(db, bob, () => db.query(`update public.device_prefs set allow_two = true where user_id = $1`, [ann])), /permission denied/i, 'the table can not be edited directly, only through the function');

section('5. Switching off');
await rpc(ann, 'set_two_device_setting', false);
check((await rpc(ann, 'my_two_device_setting')) === false, 'it can be switched off again');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
