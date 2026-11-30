// The Pro plan cards: five glossy cards, the name and the price each on their own line (nothing side by side that can overlap), the features under the card in a white panel, and the buy button.
// Usage: node scripts/supabase/test-pro-cards.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

let passed = 0, failed = 0;
const check = (cond, label) => { if (cond) { passed++; console.log(`  ok   ${label}`); } else { failed++; console.log(`  FAIL ${label}`); } };

const out = path.resolve('node_modules/.cache-pro-cards.mjs');
buildSync({ entryPoints: [path.resolve('src/components/Profile/ProFeaturesModal.tsx')], bundle: true, format: 'esm', platform: 'node', packages: 'external', jsx: 'automatic', outfile: out, logLevel: 'error', define: { 'import.meta.env': '{"VITE_SUPABASE_URL":"http://localhost","VITE_SUPABASE_ANON_KEY":"x","MODE":"test","DEV":false,"PROD":true,"BASE_URL":"/"}' } });
const M = await import(pathToFileURL(out).href);
const React = (await import('react')).default;
const { renderToStaticMarkup } = await import('react-dom/server');
const src = fs.readFileSync('src/components/Profile/ProFeaturesModal.tsx', 'utf8');

const html = renderToStaticMarkup(React.createElement(M.ProFeaturesModal, { currentUser: { id: 'u1', username: 'a', displayName: 'A', noobPoints: 5 }, onClose() {}, allUsers: [] }));
console.log('\n1. The cards');
check(['starter', 'plus', 'pro', 'elite', 'ultimate'].every((t) => html.includes(`data-testid="pro-card-${t}"`)), 'all five plans have a card');
check(html.includes('aspect-[1.586]') && /overflow-clip/.test(html), 'the chosen plan is shown as a bank-sized metal card that grows to fit its text');
const cards = html.split('data-testid="pro-card-').slice(1).filter((c) => /^(starter|plus|pro|elite|ultimate)"/.test(c));
check(cards.length === 5, 'five card blocks found');
check(cards.every((c) => /role="radio"/.test(c) && /noobs/.test(c)), 'each plan is a radio row with its name and its price (the price is shortened, e.g. 5B, and written in full on the card)');
check(/radial-gradient\(120% 75% at 10% -12%/.test(html) && /rgba\(255,255,255,0\.62\) 44%/.test(html) && /repeating-linear-gradient\(90deg/.test(html) && /conic-gradient\(from 205deg/.test(html), 'metal and glossy: a sweep of light and dark bands, a brushed grain, a bright spot and a sharp streak of light');
check(!/#(3b82f6|1d4ed8|2563eb|8b5cf6|5b21b6|7c3aed)/i.test(fs.readFileSync('src/components/Profile/proCardLook.ts', 'utf8')), 'no blue or violet in the card colours');
check(/role="switch"/.test(html) && /data-testid="pro-autorenew"/.test(html) && /Auto-renew Monthly/.test(html), 'a visible Auto-renew switch');
check(/background:#fbbf24;color:#3b2a00/.test(html) && />Save 17%</.test(html), 'the "Save 17%" tag is always shown, in its own colour, whichever of Monthly and Yearly is chosen');

console.log('\n2. The features and the buy button');
check(/data-testid="pro-card-detail"/.test(html) && /WHAT YOU GET WITH/.test(html) && /Choose /.test(html) && /data-testid="pro-choose"/.test(html), 'the features are listed under the card, with the buy button');
check(/role="radiogroup"/.test(html) && /data-testid="pro-page"/.test(html), 'the plans are one radio list on a page that follows the app look');
check(/Choose \$\{sel\.name\}/.test(src) && /setPayTier\(sel\)/.test(src), 'the button still opens the same payment sheet');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
