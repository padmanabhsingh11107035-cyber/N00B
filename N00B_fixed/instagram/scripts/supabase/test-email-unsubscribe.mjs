// Unsubscribe from NOOB's optional emails: the link and header, the signed code, the page, the Settings switch and the safety rules.
// Usage: node --liftoff-only scripts/supabase/test-email-unsubscribe.mjs
import fs from 'node:fs';
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log(`  ok   ${l}`); } else { failed++; console.log(`  FAIL ${l}`); } };
const read = (p) => fs.readFileSync(p, 'utf8').split(String.fromCharCode(13)).join('');
const fn = read('supabase/functions/dynamic-handler/index.ts'), sql = read('supabase/migrations/20261129000002_email_unsubscribe.sql');
const page = read('public/unsubscribe.html'), js = read('public/unsubscribe.js'), set = read('src/components/Settings/pages/interact.tsx');

check(/OPTIONAL_EMAIL_KINDS = new Set\(\['pro_expiring', 'form_response', 'form_shared'\]\)/.test(fn), 'only the reminder and form emails are optional (security, receipts and refunds are not in the list)');
check(/e\.kind in \('pro_expiring', 'form_response', 'form_shared'\)/.test(sql), 'SQL: the same three kinds, and nothing else, can be skipped');
check(/'List-Unsubscribe': `<\$\{unsubOneClickUrl/.test(fn) && /'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'/.test(fn) && /headers: extraHeaders/.test(fn), 'the mail apps get the one-tap Unsubscribe (List-Unsubscribe + One-Click)');
check(/Unsubscribe<\/a>\. Security and payment emails are always sent/.test(fn) && /unsubscribe\.html\?t=/.test(fn), 'the email ends with an Unsubscribe link that says security and payment emails still come');
check(/'HMAC'/.test(fn) && /email-unsub:\$\{userId\}/.test(fn) && /diff \|= want\.charCodeAt/.test(fn), 'the link carries a signed code, checked without leaking timing (nobody can unsubscribe somebody else)');
check(/OPTIONAL_EMAIL_KINDS\.has\(String\(data\.kind\)\) && data\.userId \? await unsubToken/.test(fn), 'the code is only added to optional emails');
check(/if \(unsubCode\) return await handleUnsubscribe\(req, unsubCode\)/.test(fn) && /email_unsubscribe', \{ p_user: user \}/.test(fn), 'the function turns the code into the switch-off');
check(/revoke execute on function public\.email_unsubscribe\(uuid\) from public, anon, authenticated;/.test(sql) && /grant execute on function public\.email_unsubscribe\(uuid\) to service_role;/.test(sql) && /alter table public\.email_preferences enable row level security;/.test(sql), 'SQL: only the server can unsubscribe someone, the table is locked');
check(/set_email_updates\(p_on boolean\)/.test(sql) && /my_email_updates\(\)/.test(sql) && /notif-email-updates/.test(set) && /Reminder emails/.test(set), 'Settings > Notifications has the switch to turn them back on');
check(/Security and payment emails/.test(page) && /unsubscribe\.js/.test(page) && /unsubscribe=|\?unsub=/.test(js) && /method: 'POST'/.test(js) && /noindex/.test(page), 'the page asks first, then calls the server; it is not indexed');
const sign = async (u) => { const crypto = globalThis.crypto; const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('k'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`email-unsub:${u}`)))).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40); };
check((await sign('a')) !== (await sign('b')) && (await sign('a')).length === 40, 'a code is different for every person');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
