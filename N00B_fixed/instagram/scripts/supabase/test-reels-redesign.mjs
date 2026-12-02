// Reels full-screen redesign (2026-12-02): title in the middle, one slim rail, floating text (no card), Interested chips, time, blurred strips on iPhone only.
import fs from 'node:fs';
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log('  ok   ' + l); } else { failed++; console.log('  FAIL ' + l); } };
const read = (p) => fs.readFileSync(p, 'utf8').split('\r').join('');
const v = read('src/components/Reels/ReelsView.tsx'), css = read('src/components/Reels/reels.css');
check(v.includes('rv-glass rv-title leading-none text-white">Reels<') && css.includes('.rv-glass.rv-title { position: absolute; left: 50%'), 'the "Reels" title is in the middle of the top bar, no pill');
check(!v.includes('rv-glass rv-info') && css.includes('.rv-scrim') && css.includes('.rv-info {') && css.includes('background: none !important'), 'the bottom text floats straight on the video over a soft dark fade (no card)');
check(v.includes('data-testid="reel-chip-interested"') && v.includes('data-testid="reel-chip-not-interested"') && v.includes('data-testid="reel-pinned-chip"'), 'Interested / Not interested / Pinned chips');
check(v.includes('<ReelFriendBubbles') && !/rv-glass[^"]*"[^>]*>\s*\{isCur && <ReelFriendBubbles/.test(v), 'the friend bubbles float (no box around them)');
check(v.includes('ref={isCur ? timeRef : undefined}') && v.includes('timeRef.current.textContent'), 'the time (0:12 / 0:45) is shown and moves with the video');
check(!v.includes('pb-[var(--nav-h)]" ') || v.split('pb-[var(--nav-h)]').length - 1 === 1, 'the video fills the whole screen, also behind the comment bar');
check(v.includes('isIos(currentPushEnv())') && css.includes('.rv-root[data-ios="1"] .rv-safe-top') && css.includes('.rv-root[data-ios="1"] .rv-cbar-wrap') && !/(?<!\] )\.rv-cbar-wrap \{[^}]*backdrop-filter/.test(css), 'iPhone: blurred strips behind the clock and the home bar; Android: none');
check(v.includes('data-testid="reel-sound-button"') && v.includes('data-testid="reel-like-button"') && v.includes('data-testid="reels-comment-bar"') && v.includes('data-testid="reel-actions"'), 'like, comment, sound and the rail are all still there');
check(v.includes('const chipsWanted = (id: string): boolean') && v.includes('h % 4 === 0') && v.includes('isCur && !own && chipsWanted(reel.id)') && v.includes("setInterest('reel', reel.id, 'yes'); answerChips(reel.id);") && v.includes('answerChips(currentReel.id); setAskingReel(false);'), 'Interested / Not interested buttons: only on some reels (about one in four), never on an answered reel, and they disappear when the person answers (the thank-you message shows)');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
