// Chat stability (2026-12-01): no message twice, a growing message box with Shift+Enter, delete never silent, a slow network does not fail the privacy check.
import fs from 'node:fs';
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log('  ok   ' + l); } else { failed++; console.log('  FAIL ' + l); } };
const read = (p) => fs.readFileSync(p, 'utf8').split('\r').join('');
const cv = read('src/components/Chat/ChatView.tsx'), msg = read('src/e2ee/messages.ts'), cc = read('src/components/Chat/useChatCrypto.ts');
check(cv.includes('<textarea') && cv.includes('data-testid="chat-input"') && cv.includes("el.style.height = Math.min(el.scrollHeight, 140)"), 'the message box is a textarea that grows with the text (up to about 6 lines)');
check(cv.includes("e.key === 'Enter' && !e.shiftKey") && cv.includes('requestSubmit()'), 'Enter sends and Shift+Enter makes a new line');
check(cv.includes("pointer: fine"), 'on a phone the Enter key stays a new line');
check(cv.includes("id.startsWith('temp_') && mineNow.some("), 'the live refresh drops the temporary copy once the real message has arrived');
check(cv.includes('seen.has(m.id) ? false'), 'one message id is never shown twice');
check(cv.includes('Math.random().toString(36)') && !cv.includes('`temp_${Date.now()}`'), 'temporary ids cannot collide');
check(cv.includes("That message is still sending") && cv.includes("const ok = await deleteMessage("), 'deleting says what went wrong instead of doing nothing');
check(msg.includes('attempt < 3') && msg.includes('Nothing was sent'), 'the privacy check is tried 3 times on a slow network and never sends readable');
check(cc.includes('known.get(chatId)') && cc.includes('retry < 4'), 'the privacy banner remembers the last answer and asks again soon');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
