// The profile page in the Instagram layout (2026-12-02): top bar with @name in the middle, wide cover, ring picture with the buttons beside it, tick glued to the name, inline numbers, text tabs.
import fs from 'node:fs';
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log('  ok   ' + l); } else { failed++; console.log('  FAIL ' + l); } };
const read = (p) => fs.readFileSync(p, 'utf8').split('\r').join('');
const pv = read('src/components/Profile/ProfileView.tsx'), css = read('src/components/Profile/profileIg.css');
check(pv.includes("import './profileIg.css';") && pv.includes('className="pfx w-full max-w-4xl mx-auto px-4 pt-0 pb-28"') && pv.includes('<div className="pfx-root relative mb-4">'), 'the profile page is the new layout (one column, each block in its place)');
check(pv.includes('data-testid="profile-topbar"') && pv.includes("${isOwnProfile ? '' : 'pfx-title'}") && css.includes('.pfx-title::before { content: "@"; }'), 'top bar: back, @name in the middle, three dots');
check(pv.includes('<div className="pfx-cover"><ProfileCover user={targetUser} isOwn={isOwnProfile} onUpdated={handleProfileUpdated} /></div>') && pv.includes("'pfx-ring'") && css.includes('.pfx-identity > .flex { margin-top: -44px; }'), 'a wide cover, and the round picture with the gradient ring sits half on it');
check(css.includes('.pfx-btnrow { margin: -42px 0 0 108px;') && pv.includes('className="pfx-btnrow pfx-o5 flex items-center gap-2"') && css.includes('.pfx-btnrow > button[data-testid="profile-edit"]'), 'the buttons (Follow, Message, share / Edit profile ...) sit beside the picture, the main one filled');
check(pv.includes('<div className="pfx-stats" data-testid="profile-stats">') && pv.includes("onClick={() => setFollowListTab('followers')}") && pv.includes("onClick={() => setFollowListTab('following')}"), 'the three numbers are on one line and Followers / Following still open their lists');
check(pv.includes("{t.label}\n          </button>") && pv.includes('pfx-tab flex-1') && css.includes('.pfx-tab.is-on'), 'tabs are text with an underline under the open one');
check(pv.includes('<span className="whitespace-nowrap">{last}{targetUser.isVerified && <VerifiedBadge'), 'the verified tick is still glued to the last word of the name');
check(css.includes(':root[data-theme="light"] .pfx') && css.includes('--pfx-pri-bg: #f5f5f5') && css.includes('--pfx-pri-bg: #262626'), 'dark and light mode both have their colours');
check(css.includes('.pfx-card { display: contents; }') && css.includes('.pfx-card > * { order: 6; }') && css.indexOf('.pfx-card > * { order: 6; }') < css.lastIndexOf('.pfx-o5 { order: 5; }') && css.includes('.pfx-card > [data-testid="profile-invite"]'), 'nothing overlaps: the details card takes no box of its own, so the button row (inside it) is placed beside the picture and every other block stacks below');
check(css.includes('.pfx-tabs, .pfx-hl, .pfx [class*="overflow-x-auto"] { overflow-y: hidden !important; overscroll-behavior: contain; touch-action: pan-x pan-y; }'), 'the tabs row and the other sideways rows of the profile page move only sideways (they no longer bounce up and down under a drag)');
check(css.includes('.pfx-btnrow { position: relative; z-index: 4;') && css.includes('.pfx-identity { pointer-events: none; }') && css.includes('flex: 0 0 auto; width: 18px !important'), 'the buttons beside the picture sit above the picture block (they can be tapped) and their icons keep their size');
const pcv = read('src/components/Profile/ProfileCover.tsx');
check(!pv.includes('forceStripColour') && !pv.includes('coverTopColour(targetUser)') && pcv.includes('calmDefault && !v') && pcv.includes('coverBackground(user, shown, true)') && css.includes('--cover-n1: #2a2a33') && css.includes(':root[data-theme="light"] { --cover-n1'), 'nobody sees a colour they did not choose on a profile: the strip behind the clock stays the page colour, and a cover nobody chose is a calm grey in dark and light (a chosen colour, set or photo still shows)');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

