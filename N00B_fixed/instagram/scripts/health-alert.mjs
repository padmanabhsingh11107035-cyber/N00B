// Checks every 15 minutes (GitHub Actions, free) that NOOB's website, sign-in, database and file storage answer. If something does not answer twice in a row (a minute apart), it opens a
// GitHub issue "NOOB is not working" (GitHub e-mails the owner), comments on it at most once an hour while it stays broken, and closes it when everything answers again.
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY            (secrets, never printed)    SITE_URL (default https://noobsocials.com)
//   GITHUB_TOKEN, GITHUB_REPOSITORY                    (set by GitHub Actions)
//   node scripts/health-alert.mjs --dry                prints the answers, opens nothing
import { buildProbes, runProbe, failing, issueBody, recoveredBody, shouldRemind, ISSUE_TITLE } from './supabase/health-core.mjs';

const dry = process.argv.includes('--dry');
const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), key = process.env.SUPABASE_SERVICE_ROLE_KEY, site = (process.env.SITE_URL || 'https://noobsocials.com').replace(/\/$/, '');
if (!supabaseUrl || !key) { console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set (add them as repository secrets).'); process.exit(1); }

const checkAll = async () => { const results = []; for (const p of buildProbes({ site, supabaseUrl, key })) results.push(await runProbe(p)); return results; };
const show = (rs) => rs.forEach((r) => console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.label}: ${r.detail}`));

let results = await checkAll();
show(results);
if (failing(results).length) {
  console.log('\nSomething did not answer: checking again in 60 seconds before raising an alarm...');
  await new Promise((r) => setTimeout(r, 60000));
  results = await checkAll();
  show(results);
}
const bad = failing(results);
if (dry) { console.log(bad.length ? '\n--dry: an issue would be opened now, nothing was.' : '\nAll answer.'); process.exit(0); }

const token = process.env.GITHUB_TOKEN, repo = process.env.GITHUB_REPOSITORY;
if (!token || !repo) { console.error('GITHUB_TOKEN / GITHUB_REPOSITORY missing: cannot touch the issue.'); process.exit(bad.length ? 1 : 0); }
const gh = (p, init = {}) => fetch(`https://api.github.com/repos/${repo}${p}`, { ...init, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' } });
const list = await gh('/issues?state=open&per_page=100');
if (!list.ok) { console.error(`could not list issues: HTTP ${list.status}`); process.exit(1); }
const existing = (await list.json()).find((i) => !i.pull_request && i.title === ISSUE_TITLE);

if (bad.length === 0) {
  if (existing) {
    await gh(`/issues/${existing.number}/comments`, { method: 'POST', body: JSON.stringify({ body: recoveredBody(results) }) });
    await gh(`/issues/${existing.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) });
    console.log(`\nEverything answers again: closed issue #${existing.number}.`);
  } else console.log('\nAll answer: nothing to report.');
  process.exit(0);
}
if (existing && !shouldRemind(existing.updated_at)) { console.log(`\nStill broken; issue #${existing.number} was updated less than an hour ago, no new comment.`); process.exit(1); }
const r = existing
  ? await gh(`/issues/${existing.number}/comments`, { method: 'POST', body: JSON.stringify({ body: issueBody(results) }) })
  : await gh('/issues', { method: 'POST', body: JSON.stringify({ title: ISSUE_TITLE, body: issueBody(results) }) });
if (!r.ok) { console.error(`could not write the issue: HTTP ${r.status}`); process.exit(1); }
console.log(existing ? `\nCommented on issue #${existing.number}.` : '\nOpened a new issue.');
process.exit(1);
