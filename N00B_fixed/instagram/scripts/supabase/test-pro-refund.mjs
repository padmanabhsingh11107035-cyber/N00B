// NOOB Pro refund (NOOB Support > Refund): the sum, the safety rules of the SQL, the email, the screen and the chat request.
// Usage: node --liftoff-only scripts/supabase/test-pro-refund.mjs
import fs from 'node:fs';
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log(`  ok   ${l}`); } else { failed++; console.log(`  FAIL ${l}`); } };
const read = (p) => fs.readFileSync(p, 'utf8').split(String.fromCharCode(13)).join('');
const sql = read('supabase/migrations/20261129000001_pro_refund.sql'), fn = read('supabase/functions/dynamic-handler/index.ts');
const pages = read('src/components/Support/SupportPages.tsx'), modal = read('src/components/Support/CustomerSupportModal.tsx'), hub = read('src/components/Support/SupportHub.tsx');
import { wantsRefund } from '../../src/components/Support/supportIntents.ts';

// the same sum as the SQL: a started day counts as used (at least 1), refund = floor(paid x unused days / period days)
const quote = (paid, periodDays, hoursUsed) => { const used = Math.min(periodDays, Math.max(1, Math.ceil(hoursUsed / 24))); const refund = Math.floor(paid * (periodDays - used) / periodDays); return { used, refund, charge: paid - refund }; };
check(quote(30, 30, 2 * 24).refund === 28 && quote(30, 30, 2 * 24).charge === 2, '30 points for 30 days, 2 days used: 28 points back');
check(quote(30, 30, 0.1).used === 1 && quote(30, 30, 0.1).refund === 29, 'a plan used for a few minutes still costs 1 day');
check(quote(30, 30, 40 * 24).refund === 0, 'a plan used for the whole period gets nothing back');
check(quote(10_000_000_000, 30, 3 * 24).refund === 9_000_000_000, 'a real plan price (10,000,000,000 points) is refunded exactly in whole points');

check(/floor\(paid::numeric \* remaining \/ period_days\)/.test(sql) && /greatest\(1, ceil\(extract\(epoch from \(now\(\) - paid_at\)\) \/ 86400\)/.test(sql), 'SQL: the sum is the one above');
check(/perform 1 from public\.profiles where id = me for update;/.test(sql) && /pro_tier = null, pro_billing = null, pro_renews_at = null, pro_auto_renew = false where id = me/.test(sql), 'SQL: the profile is locked while refunding and the plan ends in the same step (no double refund)');
check(/reason not like '%your part%' and t\.reason not like 'Paid for @%'/.test(sql) && /t\.amount < 0 and t\.reason like 'NOOB Pro%'/.test(sql), 'SQL: only a payment of the person\'s own is refunded (not a friend\'s, not a prize)');
check(/apply_points\(me, v_refund,/.test(sql) && /queue_email\(me, 'pro_refunded'/.test(sql), 'SQL: the points go back through the Wallet history and a receipt email is queued');
check(/revoke execute on function public\.pro_refund_quote_for\(uuid\) from public, anon, authenticated;/.test(sql) && /revoke execute on function public\.refund_pro\(\) from public, anon;/.test(sql) && /grant execute on function public\.refund_pro\(\) to authenticated;/.test(sql) && /alter table public\.pro_refunds enable row level security;/.test(sql), 'SQL: the helper is private, the refund is for logged-in people only, the table is locked');
check(/kind === 'pro_refunded'/.test(fn) && /Refunded to your wallet/.test(fn) && /Days used/.test(fn), 'email: the receipt shows the days used, the charge and the refund');
check(/export const RefundPage/.test(pages) && /support-refund-confirm/.test(pages) && /refundProPlan\(\)/.test(pages) && /fetchProRefundQuote/.test(pages), 'screen: shows the exact amount first, refunds only on the Refund button');
check(/support-tile-refund/.test(hub) && /onOpen\('refund'\)/.test(hub) && /activeSupportTab === 'refund' && <RefundPage/.test(modal), 'help desk: a "Refund" option opens the screen');
check(/if \(wantsRefund\(userText\)\)/.test(modal) && /setActiveSupportTab\('refund'\)/.test(modal), 'chat: asking the support AI for a refund opens the screen');
check(wantsRefund('I want a refund') && wantsRefund('please cancel my subscription') && wantsRefund('refund my noob pro') && wantsRefund('give me my money back') && wantsRefund('unsubscribe'), 'chat: refund and cancel requests are recognised');
check(!wantsRefund('how do I get a pro plan') && !wantsRefund('what is the weather') && !wantsRefund('how does a refund work'), 'chat: other questions still go to the AI');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
