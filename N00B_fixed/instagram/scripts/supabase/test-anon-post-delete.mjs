// Anonymous posts: the author can delete the whole post or one picture; several pictures swipe sideways one at a time (the strip CSS exists).
import fs from 'node:fs';
const read = (p) => fs.readFileSync(p, 'utf8').split('\r').join('');
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log('  ok   ' + l); } else { failed++; console.log('  FAIL ' + l); } };
const sql = read('supabase/migrations/20261201000001_anon_post_delete.sql'), hm = read('src/components/Feed/HomeMix.tsx'), css = read('src/components/Feed/home.css');
check(/author_id = auth\.uid\(\)/.test(sql) && /anon_post_delete/.test(sql) && /anon_post_remove_media/.test(sql) && /queue_media_trash/.test(sql), 'only the author can delete; the files go to the deletion queue');
check(/revoke execute on function public\.anon_post_delete\(uuid\) from public, anon/.test(sql) && /revoke execute on function public\.anon_my_posts\(uuid\[\]\) from public, anon/.test(sql) && /revoke execute on function public\.anon_post_remove_media\(uuid, text\) from public, anon/.test(sql), 'visitors cannot call any of the three');
check(!/'author/i.test(sql) && !/author_id'/.test(sql), 'no function returns an author');
check(/data-testid="anon-delete-post"/.test(hm) && /hm-pic-del/.test(hm) && /removeMyAnonPicture/.test(hm) && /deleteMyAnonPost/.test(hm), 'the author sees Delete post and a bin on each picture');
check(/\.hm-pics \{[^}]*display: flex;[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto;[^}]*scroll-snap-type: x mandatory/.test(css) && /\.hm-slide \{[^}]*flex: 0 0 100%/.test(css), 'several pictures sit side by side in a snapping strip and are swiped one at a time');
const my = read('src/components/Fun/MyAnonymousPage.tsx'), rt = read('src/utils/funRoutes.ts'), fc = read('src/components/Profile/ProfileFunCards.tsx'), sql2 = read('supabase/migrations/20261201000002_anon_my_feed.sql');
check(sql2.includes('m.author_id = auth.uid()') && sql2.includes('revoke execute on function public.anon_my_feed(int, timestamptz, uuid) from public, anon'), 'the list of my anonymous posts only returns the caller own posts, and visitors cannot call it');
check(/'my-anonymous'/.test(rt) && /MyAnonymousPage/.test(read('src/components/Fun/FunHub.tsx')) && /data-testid="my-anonymous-page"/.test(my), 'the page has its own address /my-anonymous and opens through the Fun hub');
check(/data-testid="profile-anon-card"/.test(fc) && /<ProfileAnonCard isOwnProfile/.test(read('src/components/Profile/ProfileView.tsx')) && fc.includes('if (!isOwnProfile'), 'my own profile has the row, nobody else sees it');
check(/data-testid="anon-you"/.test(read('src/components/Feed/HomeMix.tsx')) && read('src/components/Feed/HomeMix.tsx').includes('mine && user ?'), 'the writer sees their own name on the post, only when it is theirs');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
