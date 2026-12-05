// The health alert (scripts/health-alert.mjs, scripts/supabase/health-core.mjs): what is checked, how answers are judged, what the issue says. No network: the answers are faked.
// Usage: node scripts/supabase/test-health-alert.mjs
import fs from 'node:fs';
import { buildProbes, runProbe, failing, issueBody, recoveredBody, shouldRemind, ISSUE_TITLE, REMIND_MS } from './health-core.mjs';

let passed = 0, failed = 0;
const check = (c, l, d = '') => { if (c) { passed++; console.log('  ok   ' + l); } else { failed++; console.log('  FAIL ' + l + ' ' + d); } };
const read = (p) => fs.readFileSync(p, 'utf8').split('\r').join('');

const probes = buildProbes({ site: 'https://noobsocials.com', supabaseUrl: 'https://x.supabase.co', key: 'KEY' });
check(probes.map((p) => p.id).join() === 'website,signin,database,storage', 'it checks the website, sign-in, database and file storage');
check(probes.every((p) => /^https:\/\//.test(p.url)), 'every check is an https address');

const answer = (status, body = '', hdrs = {}) => async () => ({ ok: status >= 200 && status < 300, status, headers: new Headers(hdrs), text: async () => body });
const byId = Object.fromEntries(probes.map((p) => [p.id, p]));
check((await runProbe(byId.website, answer(200, '{"latestBuild":305}'))).ok === true, 'the website counts as working when it answers with its version file');
check((await runProbe(byId.website, answer(200, '<html>an error page</html>'))).ok === false, 'a page that is not the version file is NOT counted as working');
check((await runProbe(byId.website, answer(403, '<html>Just a moment...</html>', { 'cf-mitigated': 'challenge', server: 'cloudflare' }))).ok === true, 'Cloudflare asking a GitHub machine to prove it is human means the site is up');
check((await runProbe(byId.website, answer(403, 'Forbidden', { server: 'nginx' }))).ok === false, 'any other 403 still counts as broken');
check((await runProbe(byId.website, answer(500, 'oops', { server: 'cloudflare' }))).ok === false, 'a real error from the site still counts as broken');
check((await runProbe(byId.signin, answer(200, '{}'))).ok === true && (await runProbe(byId.signin, answer(503))).ok === false, 'sign-in: 200 works, 503 does not');
check((await runProbe(byId.database, answer(200, '{"db_bytes":1234}'))).ok === true, 'the database counts as working when it answers its size');
check((await runProbe(byId.database, answer(200, '"nonsense"'))).ok === false, 'an unexpected database answer is not counted as working');
check((await runProbe(byId.storage, answer(200, '[{"name":"avatars"}]'))).ok === true && (await runProbe(byId.storage, answer(500))).ok === false, 'file storage: a list of buckets works, an error does not');
const lim = await runProbe(byId.storage, answer(402, '{"message":"Service restricted: quota exceeded"}'));
check(lim.ok === false && /usage limit/.test(lim.detail), 'a usage-limit refusal is named as one (the 402 of a restricted Supabase project)');
const down = await runProbe(byId.signin, async () => { throw new Error('ECONNREFUSED'); });
check(down.ok === false && /could not connect/.test(down.detail), 'a connection that fails is reported, never thrown');
const slow = await runProbe(byId.signin, (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' })))), 30);
check(slow.ok === false && /no answer/.test(slow.detail), 'a check that never answers is cut off and reported');

const bad = [{ id: 'a', label: 'Database', ok: false, detail: 'HTTP 500' }, { id: 'b', label: 'Website', ok: true, detail: 'ok' }];
check(failing(bad).length === 1 && /1 of 2 parts are not answering/.test(issueBody(bad)) && /NOT WORKING\*\* Database/.test(issueBody(bad)), 'the issue names what is not working');
check(/Everything answers again/.test(recoveredBody(bad)) && ISSUE_TITLE === 'NOOB is not working', 'the all-clear text and the issue title exist');
check(shouldRemind(null) === true && shouldRemind(new Date(Date.now() - 10 * 60000).toISOString()) === false && shouldRemind(new Date(Date.now() - REMIND_MS - 1000).toISOString()) === true, 'while broken it comments at most once an hour, not every 15 minutes');

const wf = read('../../.github/workflows/health-alert.yml'), run = read('scripts/health-alert.mjs');
check(wf.includes("cron: '*/15 * * * *'") && wf.includes('issues: write') && wf.includes('contents: read') && wf.includes('node scripts/health-alert.mjs') && wf.includes('secrets.SUPABASE_SERVICE_ROLE_KEY'), 'the workflow runs every 15 minutes with the least permissions it needs');
check(run.includes("setTimeout(r, 60000)") && run.includes("state: 'closed'") && !/console\.log\([^)]*\bkey\b/.test(run), 'a failure is checked again after a minute, the issue closes on recovery, and the key is never printed');

const bk = read('../../.github/workflows/backup-supabase.yml');
check(bk.includes('scripts/restore-test.mjs "$BACKUP_DIR"') && bk.includes('continue-on-error: true') && bk.includes("steps.restore.outcome == 'failure'") && bk.indexOf('restore-test.mjs') < bk.indexOf('Pack and encrypt') && bk.indexOf('Report a failed restore test') > bk.indexOf('upload-artifact'), 'the weekly backup also proves it restores, without ever blocking the backup from being kept (a failure is reported AFTER the upload)');
check(read('scripts/restore-test.mjs').includes('overriding system value') && read('scripts/restore-test.mjs').includes('createTestDb') && !/console\.log\([^)]*rows\[0\]/.test(read('scripts/restore-test.mjs')), 'the restore test loads into a throwaway database and prints counts only');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
