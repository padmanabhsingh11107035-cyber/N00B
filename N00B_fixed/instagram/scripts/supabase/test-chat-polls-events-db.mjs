// Tests migration 20261205000001_chat_polls_events.sql on a real Postgres (PGlite): chat members can vote on a poll / answer an event,
// change or take back their answer, see everyone's answers; people outside the chat can do neither; deleting the message deletes its
// answers; a chat alert never shows the card details after the invisible separator.
// Usage: node scripts/supabase/test-chat-polls-events-db.mjs
import { createTestDb, asUser } from './pg-test-env.mjs';

let passed = 0, failed = 0;
const check = (ok, name, detail = '') => { if (ok) { passed++; console.log('  ok   ' + name); } else { failed++; console.log('  FAIL ' + name + ' ' + detail); } };

const db = await createTestDb();
const mk = async (name) => {
  const id = (await db.query('select gen_random_uuid() as id')).rows[0].id;
  await db.query(`insert into auth.users (id, email, encrypted_password) values ($1, $2, 'x')`, [id, name + '@t.test']);
  if (!(await db.query('select 1 from public.profiles where id = $1', [id])).rows.length) await db.query(`insert into public.profiles (id, username, display_name) values ($1, $2, $2)`, [id, name]);
  return id;
};
const A = await mk('ann'), B = await mk('bob'), C = await mk('cat');
const chat = (await db.query(`insert into public.chats (name, is_group, creator_id) values ('g', true, $1) returning id`, [A])).rows[0].id;
await db.query(`insert into public.chat_members (chat_id, user_id) values ($1, $2), ($1, $3)`, [chat, A, B]);
const poll = (await db.query(`insert into public.messages (chat_id, sender_id, text) values ($1, $2, $3) returning id`, [chat, A, '📊 Poll: Pizza?\n⁣{"k":"poll","q":"Pizza?","o":["Yes","No"]}'])).rows[0].id;

const as = (u, q, p) => asUser(db, u, () => db.query(q, p));
const get = async (u) => (await as(u, `select public.chat_answers_for($1, array[$2]::uuid[]) as a`, [chat, poll])).rows[0].a;

await as(A, `select public.chat_answer_set($1, '{1}')`, [poll]);
await as(B, `select public.chat_answer_set($1, '{0,0,1}')`, [poll]);
let a = await get(A);
check(a[poll]?.length === 2, 'two members voted, both votes are returned', JSON.stringify(a));
check(JSON.stringify(a[poll].find((x) => x.u === B).c) === '[0,1]', 'repeated choices are stored once, in order');
await as(A, `select public.chat_answer_set($1, '{0}')`, [poll]);
a = await get(B);
check(JSON.stringify(a[poll].find((x) => x.u === A).c) === '[0]', 'changing a vote replaces it (one row per person)');
await as(B, `select public.chat_answer_set($1, '{}')`, [poll]);
a = await get(A);
check(a[poll].length === 1, 'an empty choice takes the vote back');
const outsiderVote = await as(C, `select public.chat_answer_set($1, '{0}')`, [poll]).then(() => true, () => false);
check(!outsiderVote, 'someone outside the chat can not vote');
check(JSON.stringify(await get(C)) === '{}', 'someone outside the chat sees no votes');
const direct = await as(B, `select * from public.chat_answers`).then(() => true, () => false);
check(!direct, 'the table can not be read directly');
await as(A, `select public.chat_answer_set($1, '{99}')`, [poll]);
a = await get(A);
check(!a[poll], 'an out-of-range choice counts as taking the vote back', JSON.stringify(a));
await as(A, `select public.chat_answer_set($1, '{1}')`, [poll]);
await db.query(`delete from public.messages where id = $1`, [poll]);
check(Number((await db.query(`select count(*) n from public.chat_answers`)).rows[0].n) === 0, 'deleting the message deletes its votes');

await db.query(`insert into public.notifications (target_user_id, actor_id, type, title, message) values ($1, $2, 'new_message', 'x', $3)`, [B, A, '@ann: 📅 Event: Party\n⁣{"k":"event","t":"Party","at":"2026-12-24T18:00:00Z"}']);
const msg = (await db.query(`select message from public.notifications where target_user_id = $1 order by created_at desc limit 1`, [B])).rows[0].message;
check(msg === '@ann: 📅 Event: Party', 'a chat alert shows only the readable first line', JSON.stringify(msg));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
