// Leaving a support chat that was started and not ended asks first: End chat (opens the 5-star rating) or Return to chat.
// Usage: node --liftoff-only scripts/supabase/test-support-leave.mjs
import fs from 'node:fs';
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log(`  ok   ${l}`); } else { failed++; console.log(`  FAIL ${l}`); } };
const s = fs.readFileSync('src/components/Support/CustomerSupportModal.tsx', 'utf8').split(String.fromCharCode(13)).join('');
check(/const chatStarted = messages\.some\(\(m\) => m\.sender === 'user'\)/.test(s), 'a chat counts as started once the person has written');
check(/activeSupportTab === 'ai_chat' && chatStarted && !isChatEnded\) \{ setLeaveAsk\(true\); return; \}/.test(s), 'the back arrow in a started, not-ended chat asks first');
check(/support-leave-return/.test(s) && /onClick=\{\(\) => setLeaveAsk\(false\)\}/.test(s) && /Return to chat/.test(s), 'Return to chat closes the box and keeps the same chat');
check(/setLeaveAsk\(false\); endChatNow\(\);/.test(s) && /const endChatNow = \(\) => \{ stopSpeaking\(\); setIsChatEnded\(true\); setShowReviewModal\(true\); \};/.test(s), 'End chat ends the chat and opens the 5-star rating');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
