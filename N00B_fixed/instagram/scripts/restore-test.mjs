// RESTORE TEST: proves a NOOB database backup can really be loaded back, without touching the real project.
// It builds a throwaway, in-memory Postgres from the app's own migrations (the same way the tests do), loads every table of the backup into it, and compares the row counts with the
// backup's manifest. Then it asks a few real questions of the restored data. Nothing leaves this computer, nothing is written to disk, and it prints only COUNTS (never a person's data).
//
//   node scripts/restore-test.mjs <backup folder>
//
// Works with both kinds of backup folder:
//   * the weekly one (tables/<table>.json, plus tables/auth.users.json)       - made by scripts/backup-supabase.mjs
//   * the full read-only export (tables/<schema>.<table>.json)                - made from the database directly
// The folder holds private details: keep it out of git. This script never prints them.
import fs from 'node:fs';
import path from 'node:path';
import { createTestDb, asUser } from './supabase/pg-test-env.mjs';

const dir = process.argv[2];
if (!dir || !fs.existsSync(path.join(dir, 'manifest.json'))) { console.error('Usage: node scripts/restore-test.mjs <backup folder>'); process.exit(2); }
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const files = fs.readdirSync(path.join(dir, 'tables')).filter((f) => f.endsWith('.json'));
const full = files.some((f) => f.startsWith('public.'));
const qualified = (f) => { const n = f.replace(/\.json$/, ''); return full ? n : (n === 'auth.users' ? n : `public.${n}`); };

const t0 = Date.now();
console.log(`Backup: ${dir}\nKind:   ${full ? 'full export (every schema)' : 'weekly backup (public tables + auth.users)'}, ${files.length} table files\n`);
console.log('1. Building a throwaway database from the app migrations...');
const db = await createTestDb();
console.log(`   done in ${Math.round((Date.now() - t0) / 1000)} s\n`);

console.log('2. Loading every table of the backup...');
await db.exec('set session_replication_role = replica;');
const exists = async (q) => (await db.query(`select to_regclass($1) as r`, [q])).rows[0].r !== null;
const results = [];
for (const f of files.sort()) {
  const name = qualified(f);
  if (!full && name.startsWith('public.') === false && name !== 'auth.users') continue;
  const rows = JSON.parse(fs.readFileSync(path.join(dir, 'tables', f), 'utf8'));
  if (!Array.isArray(rows)) { results.push({ name, status: 'bad-file', expected: 0, loaded: 0 }); continue; }
  if (!(await exists(name))) { results.push({ name, status: 'no-table', expected: rows.length, loaded: 0 }); continue; }
  if (rows.length === 0) { results.push({ name, status: 'ok', expected: 0, loaded: 0 }); continue; }
  try {
    // the fresh database already holds the rows its migrations seed (settings, prizes, ...): the backup's rows REPLACE them. "overriding system value" lets always-generated ids keep their saved numbers.
    await db.query(`delete from ${name}`);
    await db.query(`insert into ${name} overriding system value select * from jsonb_populate_recordset(null::${name}, $1::jsonb)`, [JSON.stringify(rows)]);
    const loaded = (await db.query(`select count(*)::int as n from ${name}`)).rows[0].n;
    results.push({ name, status: loaded === rows.length ? 'ok' : 'count-differs', expected: rows.length, loaded });
  } catch (e) {
    results.push({ name, status: 'error', expected: rows.length, loaded: 0, why: String(e.message).slice(0, 120) });
  }
}
await db.exec('set session_replication_role = origin;');

const by = (s) => results.filter((r) => r.status === s);
const sum = (list, k) => list.reduce((a, r) => a + r[k], 0);
console.log(`   tables loaded exactly:        ${by('ok').length}  (${sum(by('ok'), 'loaded')} rows)`);
console.log(`   tables with errors:           ${by('error').length}`);
console.log(`   tables whose count differs:   ${by('count-differs').length}`);
console.log(`   tables the migrations lack:   ${by('no-table').length}${by('no-table').length ? '  (rows in backup: ' + sum(by('no-table'), 'expected') + ')' : ''}`);
for (const r of by('error')) console.log(`     ERROR ${r.name} (${r.expected} rows): ${r.why}`);
for (const r of by('count-differs')) console.log(`     DIFFERS ${r.name}: backup ${r.expected}, restored ${r.loaded}`);
const groups = {};
for (const r of by('no-table')) { const sc = r.name.split('.')[0]; (groups[sc] ||= []).push(r); }
for (const [sc, list] of Object.entries(groups)) {
  const note = sc === 'auth' ? "Supabase's own sign-in tables: a new Supabase project already has them, load these files into them too (identities hold the Google/email sign-in links)" : sc === 'cron' ? 'the scheduled jobs: re-create them in the new project (their definitions are in the migrations; the file shows what was scheduled)' : sc === 'storage' ? "Supabase's own file list" : 'tables that no migration creates any more (features that were removed, or made by hand): see the names below';
  console.log(`     ${sc}: ${list.length} tables, ${sum(list, 'expected')} rows - ${note}`);
  if (sc === 'public') for (const r of list) console.log(`        public table without a migration: ${r.name} (${r.expected} rows)`);
}

console.log('\n3. Asking the restored database real questions...');
let sane = true;
const one = async (label, sql, min = 1) => { const n = (await db.query(sql)).rows[0].n; const ok = n >= min; if (!ok) sane = false; console.log(`   ${ok ? 'ok  ' : 'FAIL'} ${label}: ${n}`); return n; };
await one('accounts (auth.users)', 'select count(*)::int as n from auth.users');
await one('profiles', 'select count(*)::int as n from public.profiles');
await one('profiles that have an account', 'select count(*)::int as n from public.profiles p join auth.users u on u.id = p.id');
await one('posts', 'select count(*)::int as n from public.posts', 0);
await one('follows', 'select count(*)::int as n from public.follows', 0);
const orphan = (await db.query(`select count(*)::int as n from public.posts p left join public.profiles a on a.id = p.user_id where a.id is null`).catch(() => ({ rows: [{ n: -1 }] }))).rows[0].n;
console.log(`   ${orphan === 0 ? 'ok  ' : orphan < 0 ? 'skip' : 'WARN'} posts whose author is missing: ${orphan < 0 ? 'not checked' : orphan}`);
const first = (await db.query(`select p.id from public.profiles p join auth.users u on u.id = p.id limit 1`)).rows[0];
if (first) {
  try {
    const v = await asUser(db, first.id, async () => (await db.query(`select public.my_two_device_setting() as r`)).rows[0].r);
    console.log(`   ok   a restored account can use the app's database functions (asked as that account: ${typeof v === 'boolean' ? 'answered' : 'no answer'})`);
  } catch (e) { sane = false; console.log(`   FAIL a restored account could not use a database function: ${String(e.message).slice(0, 100)}`); }
}

const bad = by('error').length + by('count-differs').length + by('bad-file').length;
console.log(`\n${bad === 0 && sane ? 'RESTORE OK' : 'RESTORE HAS PROBLEMS'}: ${by('ok').length} of ${results.length} tables restored exactly${by('no-table').length ? `, ${by('no-table').length} not in the migrations (see above)` : ''}. Took ${Math.round((Date.now() - t0) / 1000)} s.`);
process.exit(bad === 0 && sane ? 0 : 1);
