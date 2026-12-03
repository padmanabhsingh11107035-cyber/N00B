// "Settings and activity": the control deck. The front is an account panel with a protection ring, a switchboard of keys with LEDs, and a module for every group of settings; the pages inside are plain lists.
// Usage: node --liftoff-only scripts/supabase/test-settings-look.mjs
import fs from 'node:fs';

let passed = 0, failed = 0;
const check = (cond, label, detail = '') => { if (cond) { passed++; console.log(`  ok   ${label}`); } else { failed++; console.log(`  FAIL ${label} ${detail}`); } };
const section = (t) => console.log(`\n${t}`);
const read = (p) => fs.readFileSync(p, 'utf8').split(String.fromCharCode(13)).join('');

const css = read('src/components/Settings/settings.css'), kit = read('src/components/Settings/kit.tsx'), hub = read('src/components/Settings/SettingsHub.tsx');
const deck = read('src/components/Settings/Deck.tsx');

section('1. The style sheet');
const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
const selectors = [...bare.matchAll(/(^|\n|\})\s*([^@{}\n][^{}]*)\{/g)].flatMap((m) => m[2].split(/,(?![^(]*\))/)).map((x) => x.trim()).filter(Boolean);
const loose = selectors.filter((x) => !/^(\.nst-|button\.nst-|\.is-stuck \.nst-|html\[data-theme="light"\] \.nst-|\.nst-root|::view-transition|from|to|\d+%)/.test(x));
check(selectors.length > 80 && loose.length === 0, 'every rule starts with nst- (or is the view transition): nothing here can touch the rest of the app', loose.slice(0, 5).join(' | '));
check(/--nst-bg/.test(css) && /--nst-card/.test(css) && /--nst-accent/.test(css) && /html\[data-theme="light"\] \.nst-root \{/.test(css), 'the palette is defined once as variables, for Dark and for Light');
check(/var\(--nst-card\)/.test(css) && /var\(--nst-line\)/.test(css) && /var\(--nst-text\)/.test(css) && /var\(--nst-muted\)/.test(css), 'every surface, line and text colour comes from those variables, so Dark and Light both follow');
check(/prefers-reduced-motion: reduce/.test(css) && /animation-duration: 0\.01ms !important/.test(css) && /transition-duration: 0\.01ms !important/.test(css), 'people who asked for less motion get none');
check(['nst-rise', 'nst-in-fwd', 'nst-in-back'].every((k) => new RegExp(`@keyframes ${k} `).test(css)) && /::view-transition-new\(root\)/.test(css) && /::view-transition-old\(root\)/.test(css), 'the animations exist: things rise in, pages slide in, the mood circle');
check(/\.nst-ico \{[^}]*background: transparent/.test(css) && /\.nst-row \+ \.nst-row::before/.test(css) && /\.nst-card \{[^}]*background: transparent/.test(css) && !/dashed/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'a plain list: thin line icons without tiles, hairlines between rows, no boxes and no dashed edges');
check(/\.nst-switch \{[^}]*width: 50px; height: 30px/.test(css) && /\.nst-switch\[aria-checked="true"\], \.nst-switch\[data-on="true"\] \{ background: var\(--nst-text\)/.test(css) && /\.nst-switch:active:not\(:disabled\) i \{ width: 29px/.test(css), 'a switch is black-and-white (ink on paper) and stretches its thumb under the finger');

section('2. The building blocks keep behaving, and look new');
check(/import '\.\/settings\.css'/.test(kit) && /className="nst-card"/.test(kit) && /className="nst-row/.test(kit) && /className="nst-switch"/.test(kit) && /className="nst-radio"/.test(kit) && /className="nst-header/.test(kit) && /className="nst-back"/.test(kit), 'pages, sections, rows, switches, choices and the bar are drawn with the new classes');
check(/role="switch"/.test(kit) && /aria-checked=\{on\}/.test(kit) && /role="radio"/.test(kit) && /aria-checked=\{on\}/.test(kit) && /aria-label="Back"/.test(kit) && /data-testid="settings-back"/.test(kit), 'switches, choices and the Back button are still announced properly');
check(/export function useStuck\(\)/.test(kit) && /IntersectionObserver/.test(kit) && /is-stuck/.test(kit), 'the bar on top gets its hairline and shadow only once the page has been scrolled');
check(/export const Section: React\.FC<\{ title\?: string; note\?: string; children: React\.ReactNode; index\?: number \}>/.test(kit) && /doodleFor\(title\)/.test(kit) && (kit.match(/^  '[Mm][^']{20,}',?$/gm) || []).length === 6, 'every section title has one of six small hand-drawn doodles in front of it (the same one for the same title)');
check(/navigator\.vibrate\?\.\(ms\)/.test(kit) && /const buzz = /.test(kit), 'a switch gives a short buzz under the finger on phones that can');
check(/data-tone=\{tone\}/.test(kit) && /\.nst-note\[data-tone="bad"\]/.test(css) && /\.nst-note\[data-tone="good"\]/.test(css), 'a note says whether it is good news or bad news');

section('3. The first screen');
check(/<h2 className="nst-big">Settings<\/h2>/.test(hub) && /Settings and activity/.test(hub) && /className="nst-htitle nst-late"/.test(hub) && /data-testid="settings-me"/.test(deck) && /className="nst-meter"/.test(deck) && /<DeckHero /.test(hub), 'a big title; an account panel whose meter fills as protections are switched on');
check(/className="nst-search"/.test(hub) && /data-testid="settings-search"/.test(hub) && /aria-label="Search settings"/.test(hub) && /className="nst-clear"/.test(hub), 'the search pill is there, with the same test id and a clear button');
check(/function useMood\(\)/.test(hub) && /subscribeToTheme/.test(hub) && /resolveTheme\(getThemePreference\(\)\)/.test(hub) && /id: 'dark'/.test(deck) && /<KeyGrid keys=\{buildKeys\(/.test(hub) && /className=\{\x60nst-bar\$\{k\.on \? ' is-on' : ''\}\x60\}/.test(deck), 'wide switch bars with a lit LED when on; the Dark mode key follows the theme and changes it with one tap');
check(/startViewTransition/.test(hub) && /circle\(0px at \$\{x\}px \$\{y\}px\)/.test(hub) && /pseudoElement: '::view-transition-new\(root\)'/.test(hub) && /prefers-reduced-motion: reduce/.test(hub) && /setThemePreference\(next\)/.test(hub), 'the new mood is washed over the whole app by a circle growing from the switch (and just changes where the browser has no such thing, or for people who asked for less motion)');
check(/<Modules sections=\{sections\}/.test(hub) && /go\(\x60cat:\$\{title\}\x60\)/.test(hub) && /const MODULES: Record/.test(deck) && /data-testid=\{\x60module-\$\{i\}\x60\}/.test(deck) && /category \? \(/.test(hub), 'every group of settings is a module that opens its own list');
check(/const goingBack = stack\.length < lastDepth\.current;/.test(hub) && /className=\{`nst-page\$\{goingBack \? ' back' : ''\}`\}/.test(hub), 'going deeper slides the page in from the right, going back from the left');
check(/useFullPage\(true\)/.test(hub) && /fixed inset-0 z-\[45\]/.test(hub) && /role="region" aria-label="Settings and activity"/.test(hub), 'it still fills the screen as one full page');
const pages = fs.readdirSync('src/components/Settings/pages').filter((f) => f.endsWith('.tsx')).map((f) => read(`src/components/Settings/pages/${f}`)).join('\n');
check(!/\b(bg-blue|text-blue|from-blue|bg-purple|from-purple|bg-pink|text-pink|bg-indigo|bg-violet)\b/.test(pages + kit + hub), 'no page brings a colour of its own');
check(/test-settings-look\.mjs/.test(read('package.json')), 'this test is part of the test chain');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
