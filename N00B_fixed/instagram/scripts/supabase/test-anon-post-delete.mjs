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
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
