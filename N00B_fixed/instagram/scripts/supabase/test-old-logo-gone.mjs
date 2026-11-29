// The old NOOB logo (the crown logo, /noob-logo.svg.jpeg) is not used anywhere in the app any more: every fallback picture is the current logo.
// Usage: node --liftoff-only scripts/supabase/test-old-logo-gone.mjs
import fs from 'node:fs';
import path from 'node:path';
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log(`  ok   ${l}`); } else { failed++; console.log(`  FAIL ${l}`); } };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const hits = walk('src').filter((f) => /\.(ts|tsx|css|json)$/.test(f) && fs.readFileSync(f, 'utf8').includes('noob-logo.svg.jpeg'));
check(hits.length === 1 && hits[0].split(path.sep).join('/') ==='src/services/supabase.ts', `src names the old file only in resolveMedia (found: ${hits.join(', ') || 'none'})`);
const sup = fs.readFileSync('src/services/supabase.ts', 'utf8');
check(/value === '\/noob-logo\.svg\.jpeg'\) return '\/noob-logo-circle\.png'/.test(sup), 'an old stored value or database fallback is shown as the current logo');
check(/NOOB_LOGO = '\/noob-logo-circle\.png'/.test(fs.readFileSync('src/data/mockData.ts', 'utf8')) && /DEFAULT_AVATAR = '\/noob-logo-circle\.png'/.test(fs.readFileSync('src/data/mockData.ts', 'utf8')), 'the default avatar and the logo constant are the current logo');
check(/'\/noob-logo-circle\.png'/.test(fs.readFileSync('src/components/Modals/NotificationsModal.tsx', 'utf8')) && !/svg\.jpeg/.test(fs.readFileSync('src/components/Modals/NotificationsModal.tsx', 'utf8')), 'notifications without a sender (new sign-in, points...) show the current logo');
const a = fs.statSync('public/noob-logo.svg.jpeg').size, b = fs.statSync('public/noob-logo-circle.png').size;
check(a < 60000 && a !== 113775, `the old file address now holds the current logo (${a} bytes, not the old 113775)`);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
