// Motion kit (2026-12-02): springy press, shimmer placeholders, pages that fade/rise back in, skeleton components used on Explore and Profile.
import fs from 'node:fs';
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log('  ok   ' + l); } else { failed++; console.log('  FAIL ' + l); } };
const read = (p) => fs.readFileSync(p, 'utf8').split('\r').join('');
const css = read('src/polish.css'), sk = read('src/components/Common/Skeletons.tsx'), ex = read('src/components/Explore/ExploreView.tsx'), pv = read('src/components/Profile/ProfileView.tsx'), pl = read('src/utils/pageLayers.tsx');
check(css.includes('scale: .955') && css.includes('cubic-bezier(.3, 1.6, .5, 1)') && css.includes('prefers-reduced-motion: no-preference'), 'every button and role=button gets a springy press (scale, so it adds to any transform; not with reduced motion)');
check(css.includes('.animate-pulse, .sk { animation: nshimmer') && css.includes('@keyframes nshimmer') && css.includes(':root[data-theme="light"] .sk'), 'loading placeholders shimmer in dark and light mode');
check(sk.includes('UserRowsSkeleton') && sk.includes('PostGridSkeleton') && sk.includes('PostCardSkeleton') && sk.includes('role="status"'), 'skeleton components exist and are announced as loading');
check(ex.includes('<UserRowsSkeleton rows={7}') && !ex.includes('Finding people...'), 'Explore shows people-shaped placeholders instead of a spinner');
check(pv.includes('<PostGridSkeleton cells={9} />') && pv.includes('<PostCardSkeleton count={1} />'), 'Profile tabs show placeholders while loading');
check(pl.includes('wasHidden') && pl.includes("el.animate([{ opacity: 0, transform: 'translateY(10px)' }") && pl.includes('prefers-reduced-motion'), 'coming back to a page fades and lifts its content in (not with reduced motion)');
check(ex.includes("useState<'suggested' | 'users' | 'reels'>('suggested')") && ex.includes('Suggested for you') && ex.includes('data-testid="explore-shuffle"') && ex.includes('useState<Post[]>(() => shuffleArr(posts))') && ex.includes('ExplorePeopleStrip') && ex.includes('ExploreReelStrip') && !ex.includes('ex-mosaic') && !ex.includes('ex-tile'), 'Explore opens on "Suggested for you": a shuffled feed of cards with people and reel strips between them, no thumbnail mosaic');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
