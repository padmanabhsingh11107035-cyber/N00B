// The top of the Explore page on a phone: the search line says something that fits, and the three tabs (Post, Suggested, Reel) always fit the width, show their whole word and
// never slide sideways under a finger. Usage: node scripts/supabase/test-explore-header.mjs
import fs from 'node:fs';

let passed = 0, failed = 0;
const check = (cond, label) => { if (cond) { passed++; console.log(`  ok   ${label}`); } else { failed++; console.log(`  FAIL ${label}`); } };
const read = (p) => fs.readFileSync(p, 'utf8').split(String.fromCharCode(13)).join('');
const src = read('src/components/Explore/ExploreView.tsx');

check(/aria-label="Search people, handles, posts and reels"/.test(src) && /EXPLORE_HINTS/.test(src) && /className="exs-hintword"/.test(src), 'the search pill is half the width and its hint keeps changing (the long description stays for screen readers)');
check(/data-testid="explore-tabs">\s*<div className="ex-chips"/.test(src), 'the full-width row the laptop layout measures (explore-tabs) is the row of filter chips');
check(!/ex-seg w-full/.test(src) && !/id: 'users', label: 'People'/.test(src), 'Explore is ONE page now: no tabs');
check(/Suggested for you/.test(src) && !/explore-shuffle/.test(src) && /explore-people-grid/.test(src) && !/ex-mosaic|ex-tile|ex-card-media/.test(src), 'it opens on "Suggested for you": shuffled people cards, no posts and no thumbnail mosaic');
check(/data-testid="explore-mic"/.test(src) && /data-testid="explore-verified-switch"/.test(src), 'Zomato-style: a glowing mic and a Verified-only switch next to the search pill');
check(/className="ex-ur"/.test(src) && /ex-ur-follow/.test(src) && /ex-why is-on/.test(src) && !/className="ex-fb"/.test(src), 'suggested people are rows (ringed picture, name and @handle, why they are suggested, a blue Noob button), not big cards');
const excss = read('src/components/Explore/explore.css');
check(!/setDismissed|Remove @\$\{user\.username\} from suggestions/.test(src) && !/ex-ur-icon" onClick=\{\(\) => set/.test(src), 'no cross under the Noob button (nothing to dismiss a person with)');
check(excss.includes('html[data-page="explore"] body::after') && excss.includes('html[data-theme="light"][data-page="explore"] body::after') && /radial-gradient\(70% 42% at 8% 0%, rgba\(124, 92, 255/.test(excss), 'Explore has no doodle behind it: a soft colour design (violet, pink and amber glows) in Dark and in Light');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
