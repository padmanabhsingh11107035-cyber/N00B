// Reel friend-activity bubbles: only people you follow, max 3, like/repost badge; sleep-mode style reminder dialog.
import fs from 'node:fs';
const read = (p) => fs.readFileSync(p, 'utf8').split('\r').join('');
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log('  ok   ' + l); } else { failed++; console.log('  FAIL ' + l); } };
const sql = read('supabase/migrations/20261130000001_reel_friend_activity.sql'), b = read('src/components/Reels/ReelFriendBubbles.tsx'), rv = read('src/components/Reels/ReelsView.tsx'), tr = read('src/components/Settings/TimeReminder.tsx');
check(/join public\.follows f on f\.follower_id = auth\.uid\(\)/.test(sql) && /can_view_author/.test(sql) && /limit 3/.test(sql), 'only people you follow, only if visible, at most 3');
check(/reel_likes/.test(sql) && /public\.reposts/.test(sql), 'likes and reposts both count');
check(/data-testid="reel-friend-bubbles"/.test(b) && /rv-bubble/.test(b) && /Repeat2/.test(b) && /Heart/.test(b), 'floating bubbles with a heart or repost badge');
check(/<ReelFriendBubbles kind="post"/.test(read("src/components/Feed/PostCard.tsx")) && /post_friend_activity/.test(read("supabase/migrations/20261130000002_post_friend_activity.sql")), "the same bubbles float on Home posts");
check(/<ReelFriendBubbles/.test(rv) && /isCur &&/.test(rv.slice(rv.indexOf('<ReelFriendBubbles') - 20, rv.indexOf('<ReelFriendBubbles'))), 'shown on the reel you are watching');
check(/aria-modal="true"/.test(tr) && /You're in sleep mode/.test(tr) && /data-testid="time-reminder-ok"/.test(tr), 'time reminder is a centred frosted dialog with one big OK');
check(/swipeAway/.test(b) && /setPointerCapture/.test(b) && /Math.hypot/.test(b) && /dismissed.add/.test(b) && /<ReelFriendBubbles kind="post" swipeAway/.test(read("src/components/Feed/PostCard.tsx")), "the bubbles on Home posts can be dragged away in any direction and stay gone");
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
