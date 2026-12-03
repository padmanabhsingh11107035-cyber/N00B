// THE GUARD: one command that checks everything that has broken before, in about a minute, for free (no database, no browser, no keys).
//   npm run guard
// It is also run by GitHub on every push (.github/workflows/guard.yml), which sends an e-mail when something is wrong, so a bug that comes back is caught within minutes of the
// change that caused it, not weeks later by a user. Each line below is a bug that happened once; the test next to it is the reason it can not come back unnoticed.
//
// To protect a new thing: write a test in scripts/supabase/ (see test-likes-guard.mjs) and add it to the list.
import { spawn } from 'node:child_process';

const CHECKS = [
  ['TypeScript (no type errors anywhere)', ['npx', 'tsc', '--noEmit', '-p', '.']],
  // the website must really BUILD (a broken stylesheet passes the type check and every test, then fails every deploy)
  ['The website builds (vite build, in memory)', ['node', 'scripts/build-check.mjs']],
  // things that were lost or looked lost
  ['Likes: never lost, on every kind of content', ['node', 'scripts/supabase/test-likes-guard.mjs']],
  // things that flashed, jumped or got cut
  ['No page flash; chat alerts only when away', ['node', 'scripts/supabase/test-no-flash-chat-quiet.mjs']],
  ['Notifications page', ['node', 'scripts/supabase/test-notifications-page.mjs']],
  ['Wallet page', ['node', 'scripts/supabase/test-wallet-page.mjs']],
  ['Pro plan cards', ['node', 'scripts/supabase/test-pro-cards.mjs']],
  ['Send to Calculator', ['node', 'scripts/supabase/test-send-to-calculator.mjs']],
  ['Keyboard never shows the page under a solid page', ['node', 'scripts/supabase/test-keyboard-cover.mjs']],
  ['Phone menu: full screen and steady', ['node', 'scripts/supabase/test-nav-badges.mjs']],
  ['Menus: one list for phone and strip', ['node', 'scripts/supabase/test-side-menu-fit.mjs']],
  ['Coming back to the menu', ['node', 'scripts/supabase/test-menu-return.mjs']],
  ['Desktop / tablet layout', ['node', 'scripts/supabase/test-desktop-layout.mjs']],
  ['Bottom bar', ['node', 'scripts/supabase/test-bottom-nav-flat.mjs']],
  ['Reels page', ['node', 'scripts/supabase/test-reels-pager.mjs']],
  ['Messages header colour (30 colours, readable text, top part only)', ['node', 'scripts/supabase/test-head-colour.mjs']],
  ['Games page look (red theme, dark and light, drawn posters)', ['node', 'scripts/supabase/test-games-page-look.mjs']],
  ['Laptop pages and Daily NOOB (doodle column, Create, chat, notifications, wallet, subscriptions)', ['node', 'scripts/supabase/test-desktop-pages.mjs']],
  ['Home mix (anonymous thoughts and polls between the posts, Feed button in the top bar)', ['node', 'scripts/supabase/test-home-mix.mjs']],
  ['Video posts (3 minutes, auto-play with sound as you scroll, Photos / Video choice, scroll hints)', ['node', 'scripts/supabase/test-video-posts.mjs']],
  ['Likes, comments and share on anonymous thoughts and polls', ['node', 'scripts/supabase/test-mix-social.mjs']],
  ['AI info label on posts (detector, creator switch, label, database rules)', ['node', '--liftoff-only', 'scripts/supabase/test-ai-label.mjs']],
  ['AI label on reels and stories (SQL on real Postgres), Reels video above the comments', ['node', '--liftoff-only', 'scripts/supabase/test-content-ai-label.mjs']],
  ['Android app file: only the offline page is packed inside', ['node', '--liftoff-only', 'scripts/supabase/test-native-dist-prune.mjs']],
  ['Android: no registering for phone notifications without Firebase', ['node', '--liftoff-only', 'scripts/supabase/test-push-guard.mjs']],
  ['Report on posts, reels, videos (SQL on real Postgres, menus, admin card)', ['node', '--liftoff-only', 'scripts/supabase/test-content-reports.mjs']],
  ['Saved collections (SQL on real Postgres, Saved screen)', ['node', '--liftoff-only', 'scripts/supabase/test-collections.mjs']],
  ['Admin password re-check, admin email approval, new-device notice (SQL on real Postgres)', ['node', '--liftoff-only', 'scripts/supabase/test-admin-security-db.mjs']],
  ['Hidden login addresses moved to our own domain (SQL on real Postgres)', ['node', '--liftoff-only', 'scripts/supabase/test-fake-login-domain-db.mjs']],
  ['NOOB AI website (pages, search tags, links, pass-through to the app)', ['node', 'scripts/supabase/test-ai-site.mjs']],
  ['Comment sheets (threads, 30-50 % bottom sheet, load errors)', ['node', '--liftoff-only', 'scripts/supabase/test-comment-threads.mjs']],
  ['Admin account type + no full-screen button on posts', ['node', 'scripts/supabase/test-account-type-and-no-fullscreen.mjs']],
  ['Mute notifications per chat', ['node', 'scripts/supabase/test-chat-mute.mjs']],
  ['Light / dark theme', ['node', 'scripts/supabase/test-mono-theme.mjs']],
  ['Top strip and install bar', ['node', 'scripts/supabase/test-peek-install-strip.mjs']],
  ['Loading page (quotes, real progress, small ring, no old burger)', ['node', 'scripts/supabase/test-loading-page.mjs']],
  ['Yellow opening screen (logo, full screen, iOS launch pictures, Android launch screen)', ['node', 'scripts/supabase/test-yellow-splash.mjs']],
  // features the administrator controls
  ['Calculator lock', ['node', 'scripts/supabase/test-calc-lock.mjs']],
  ['Birthday gifts', ['node', 'scripts/supabase/test-birthday-gifts.mjs']],
  ['Page switches (admin)', ['node', 'scripts/supabase/test-music-page-hide-ui.mjs']],
  ['Settings hub', ['node', 'scripts/supabase/test-settings-hub-ui.mjs']],
  ['Lenses', ['node', 'scripts/supabase/test-lenses.mjs']],
  ['Sign-up security check (Turnstile): off = unchanged, fail open', ['node', 'scripts/supabase/test-turnstile.mjs']],
  ['Family map', ['node', 'scripts/supabase/test-family.mjs']],
  ['Hashtags and editing a caption', ['node', '--liftoff-only', 'scripts/supabase/test-hashtags-edit.mjs']],
  ['Reposts: batching, count, feed', ['node', '--liftoff-only', 'scripts/supabase/test-repost-feed.mjs']],
  ['Tappable @mentions and timed chat mute', ['node', '--liftoff-only', 'scripts/supabase/test-mentions.mjs']],
  ['Error reports and Report a problem', ['node', '--liftoff-only', 'scripts/supabase/test-client-errors.mjs']],
  ['Smaller new uploads (photos, videos)', ['node', '--liftoff-only', 'scripts/supabase/test-upload-savings.mjs']],
  ['Home feed in pages (switch off by default; SQL, cursor, merge)', ['node', '--liftoff-only', 'scripts/supabase/test-feed-paging.mjs']],
  ['Home feed variety (weighted shuffle, recently seen rarely early)', ['node', 'scripts/supabase/test-feed-variety.mjs']],
  ['Saved Home feed shown instantly', ['node', '--liftoff-only', 'scripts/supabase/test-feed-cache.mjs']],
  ['No x-forwarded-for first-entry trust', ['node', 'scripts/supabase/test-no-xff-first-trust.mjs']],
  // the admin map of where users signed up and were last seen (approximate places only, no IP, admin only)
  ['Admin User data map: database function (admin only, no IP)', ['node', '--liftoff-only', 'scripts/supabase/test-admin-user-locations.mjs']],
  ['Admin User data map: offline gazetteer and resolver', ['node', '--liftoff-only', 'scripts/supabase/test-geo-places.mjs']],
  // the admin Content tab shows everything, in pages; a deleted account leaves nothing behind
  ['Admin page User data: scroll, slide and keys', ['node', 'scripts/supabase/test-user-data-scroll.mjs']],
  ['Home: the first post does not flash when the app opens', ['node', 'scripts/supabase/test-feed-first-order.mjs']],
  ['People who left vanish from lists and numbers at once', ['node', 'scripts/supabase/test-people-refresh.mjs']],
  ['Admin Content tab: every post / reel / video / story / instant in pages', ['node', '--liftoff-only', 'scripts/supabase/test-admin-content-paging.mjs']],
  ['Deleted accounts: no profile, follower or count left; clean-up of old leftovers', ['node', '--liftoff-only', 'scripts/supabase/test-deleted-accounts-cleanup.mjs']],
  // the public games site on its own address
  ['Public games site (hub, Worker mapping, headers)', ['node', 'scripts/supabase/test-games-site.mjs']],
  // chat privacy
  ['Locked chat pictures, videos and voice notes', ['node', 'scripts/supabase/test-e2ee-media.mjs']],
  ['Privacy hardening: profile columns closed, private follows, contact lookup limits, visit retention, login unchanged', ['node', '--liftoff-only', 'scripts/supabase/test-privacy-hardening.mjs']],
  ['Privacy gaps: following lists of private accounts', ['node', '--liftoff-only', 'scripts/supabase/test-privacy-gaps.mjs']],
  ['Privacy gap B: profile reads moved behind definer helpers (before/after PGlite harness, 17 functions + 24 entry points, row rule tested OFF/ON, rollbacks)', ['node', '--liftoff-only', 'scripts/supabase/test-privacy-gap-b.mjs']],
  // growth preparation (docs/GROWTH-PREPARATION.md): lists with a limit and Load more, a per-person storage limit (off until switched on), clean-up of old read notifications
  ['Growth: default row limits (feed 200, stories 300, notifications 150)', ['node', 'scripts/supabase/test-growth-limits.mjs']],
  ['Growth: music, post comments, reel comments and chats capped, with Load more', ['node', '--liftoff-only', 'scripts/supabase/test-capped-lists.mjs']],
  ['Growth: storage per person (measured, off until switched on, exempt accounts)', ['node', '--liftoff-only', 'scripts/supabase/test-storage-per-person.mjs']],
  ['Growth: old read notifications cleaned up (90 days, 500 per run, nothing else)', ['node', '--liftoff-only', 'scripts/supabase/test-notification-cleanup.mjs']],
  ['www.noobsocials.com redirects to the apex (Worker)', ['node', 'scripts/supabase/test-www-redirect.mjs']],
  ['Private chat media: Worker gate', ['node', 'scripts/supabase/test-chat-media-worker.mjs']],
  ['Private chat media: phone side', ['node', 'scripts/supabase/test-chat-media-client.mjs']],
  ['Private chat media: copy tool safety', ['node', 'scripts/supabase/test-chat-media-migration.mjs']],
  ['Private chat media: database access rules', ['node', '--liftoff-only', 'scripts/supabase/test-chat-media-access.mjs']],
  // the free protection of the data
  ['Supabase usage alert (80% line)', ['node', 'scripts/supabase/test-usage-alert.mjs']],
];

const win = process.platform === 'win32';
const inCi = !!process.env.GITHUB_ACTIONS;
// The checks do not share anything (each uses its own temp files, none opens a port), so they run side by side: the type check first and alone (it needs the most memory),
// then the rest on JOBS workers. The result is printed in the order of the list above, exactly as before. GUARD_JOBS=1 gives the old one-after-the-other run.
const JOBS = Math.max(1, Number(process.env.GUARD_JOBS) || (inCi ? 2 : 3));
const run = (cmd) => new Promise((resolve) => {
  let out = '', err = '';
  const p = spawn(win && cmd[0] === 'npx' ? 'npx.cmd' : cmd[0], cmd.slice(1), { shell: win });
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  p.on('error', () => resolve({ status: 1, stdout: out, stderr: err + ' spawn error' }));
  p.on('close', (code) => resolve({ status: code, stdout: out, stderr: err }));
});
async function runCheck([name, cmd]) {
  const started = Date.now();
  let r = await run(cmd);
  // A check that fails is run once more: a hiccup of a busy computer must not send a false alarm, a real break fails twice. The retry is always written down.
  let retried = false;
  if (r.status !== 0) { retried = true; r = await run(cmd); }
  return { name, r, retried, secs: ((Date.now() - started) / 1000).toFixed(1) };
}
let bad = 0;
function report({ name, r, retried, secs }) {
  if (r.status === 0) {
    console.log(`  ok    ${name}  (${secs}s)${retried ? '  (passed on the second run)' : ''}`);
    if (retried && inCi) console.log(`::warning title=Guard check was flaky::${name} failed once and passed on the second run`);
    return;
  }
  bad++;
  console.log(`  FAIL  ${name}  (${secs}s)`);
  const lines = `${r.stdout || ''}\n${r.stderr || ''}`.split('\n').filter((l) => /FAIL|error|Error/.test(l)).slice(0, 8);
  for (const l of lines) console.log(`          ${l.trim()}`);
  // shown in the summary of the run on GitHub (no sign-in needed to read it)
  if (inCi) console.log(`::error title=Guard check failed::${name}: ${lines.map((l) => l.trim()).join(' | ').slice(0, 900)}`.replace(/\r?\n/g, ' '));
}
const results = new Array(CHECKS.length);
let printed = 0;
const flush = () => { while (printed < CHECKS.length && results[printed]) { report(results[printed]); printed++; } };
results[0] = await runCheck(CHECKS[0]); flush();   // the type check, alone
let next = 1;
await Promise.all(Array.from({ length: JOBS }, async () => {
  while (next < CHECKS.length) { const i = next++; results[i] = await runCheck(CHECKS[i]); flush(); }
}));
flush();
console.log(bad ? `\n${bad} of ${CHECKS.length} checks FAILED: something that used to work is broken.` : `\nAll ${CHECKS.length} checks passed.`);
process.exit(bad ? 1 : 0);
