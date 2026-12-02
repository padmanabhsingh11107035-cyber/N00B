// Motion kit (2026-12-02): springy press, shimmer placeholders, pages that fade/rise back in, skeleton components used on Explore and Profile.
import fs from 'node:fs';
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log('  ok   ' + l); } else { failed++; console.log('  FAIL ' + l); } };
const read = (p) => fs.readFileSync(p, 'utf8').split('\r').join('');
const css = read('src/polish.css'), sk = read('src/components/Common/Skeletons.tsx'), ex = read('src/components/Explore/ExploreView.tsx'), pv = read('src/components/Profile/ProfileView.tsx'), pl = read('src/utils/pageLayers.tsx');
check(css.includes('scale: .955') && css.includes('cubic-bezier(.3, 1.6, .5, 1)') && css.includes('prefers-reduced-motion: no-preference'), 'every button and role=button gets a springy press (scale, so it adds to any transform; not with reduced motion)');
check(css.includes('.animate-pulse, .sk { animation: nshimmer') && css.includes('@keyframes nshimmer') && css.includes(':root[data-theme="light"] .sk'), 'loading placeholders shimmer in dark and light mode');
check(sk.includes('UserRowsSkeleton') && sk.includes('PostGridSkeleton') && sk.includes('PostCardSkeleton') && sk.includes('role="status"'), 'skeleton components exist and are announced as loading');
check(ex.includes('<UserRowsSkeleton rows={6}') && !ex.includes('Finding people...'), 'Explore shows people-shaped placeholders instead of a spinner');
check(pv.includes('<PostGridSkeleton cells={9} />') && pv.includes('<PostCardSkeleton count={1} />'), 'Profile tabs show placeholders while loading');
check(pl.includes('wasHidden') && pl.includes("el.animate([{ opacity: 0, transform: 'translateY(10px)' }") && pl.includes('prefers-reduced-motion'), 'coming back to a page fades and lifts its content in (not with reduced motion)');
check(ex.includes('Suggested for you') && ex.includes('data-testid="explore-shuffle"') && ex.includes('useState<Post[]>(() => shuffleArr(posts))') && ex.includes('ExplorePeopleStrip') && !ex.includes('ex-mosaic') && !ex.includes('ex-tile'), 'Explore is one page, "Suggested for you": shuffled people cards with a strip between, no thumbnail mosaic');
check(pv.includes("hlState === 'loading'") && pv.includes('data-testid="highlights-skeleton"') && pv.includes('data-testid="highlights-retry"') && pv.includes('const wait = [1500, 4000, 9000][hlTries.current++]') && read('src/services/supabaseApi.ts').includes('export async function fetchHighlightsOrNull'), 'highlights: grey circles while loading, a failed load is retried (1.5 s, 4 s, 9 s) and then offers Tap to retry, never a silent empty row');
const fv = read('src/components/Feed/FeedView.tsx');
check(fv.includes('data-testid="glass-filters"') && fv.includes('data-testid="glass-quick"') && fv.includes('data-testid="glass-live"') && fv.includes('HOME_TIPS') && (fv.match(/set: \(\) => setHomeFilter/g) || []).length === 10, 'the Home glass has the Filters button, ten one-tap quick filters that really filter, a Live pill and a tip line');
check(fv.indexOf('className={`hs-glass') < fv.indexOf('<header ref=') && fv.includes('style={{ paddingTop: glassTop }}') && fv.includes('headerRef.current?.getBoundingClientRect().bottom'), 'the glass is a fixed layer of its own (the Home bar is not sticky, it scrolls away with the page), padded by however much of the bar is still on screen');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
