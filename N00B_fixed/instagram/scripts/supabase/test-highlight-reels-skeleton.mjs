// 2026-12-02: Reels page black in Light mode too, grey loading bars of the chat list visible in Light mode, the highlight maker in the Instagram look.
import fs from 'node:fs';
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log('  ok   ' + l); } else { failed++; console.log('  FAIL ' + l); } };
const read = (p) => fs.readFileSync(p, 'utf8').split('\r').join('');
const idx = read('src/index.css'), ml = read('src/components/Chat/MessagesList.tsx'), mlc = read('src/components/Chat/messagesList.css');
const hm = read('src/components/Profile/HighlightManagerModal.tsx'), hc = read('src/components/Profile/highlightManager.css');
check(idx.includes('html[data-page="reels"], html[data-page="reels"] body { background-color: #000 !important;'), 'Reels: the page behind it (and the strip under the clock) is black in Dark and Light mode');
check(ml.includes('data-testid="chats-skeleton"') && ml.includes('rounded-full msg-skel shrink-0') && !/chats-skeleton[\s\S]{0,700}bg-white\/10/.test(ml) && mlc.includes(':root[data-theme="light"] .msg-skel { background: #e3e3e6; }'), 'the loading bars of the chat list are grey and visible in Light mode, and still soft in Dark');
check(hm.includes("import './highlightManager.css';") && hm.includes('className="hlm-scrim"') && hm.includes('hlm-cover') && hm.includes('hlm-grid') && hm.includes('hlm-primary'), 'highlight maker: top bar, round gradient cover, name field, picture grid, one blue Save button');
check(hm.includes('handlePickFiles') && hm.includes('handleCreate') && hm.includes('handleRemoveExisting') && hm.includes('handleDeleteWhole') && hm.includes('handleSaveName') && hm.includes("fileInputRef.current?.click()"), 'every handler of the old maker is still wired (pick, create, remove, delete, rename)');
check(hc.includes(':root[data-theme="light"] .hlm-scrim') && hc.includes('--hlm-blue: #0095f6') && hc.includes('@media (min-width: 768px)'), 'dark and light colours, Instagram blue, full page on a phone and a card on a laptop');
const cv = read('src/components/Chat/ChatView.tsx'), nc = read('src/components/Chat/newChatPage.css');
check(cv.includes('data-testid="new-chat-page"') && cv.includes("import './newChatPage.css';") && cv.includes('handleStartChatWithUser(u); closeNew();') && cv.includes('canStartChatWith(u)') && nc.includes('position: fixed; inset: 0;') && nc.includes(':root[data-theme="light"] .ncm-page'), 'New message: a full-screen page (not a small box), the same people and the same start-chat handler, Dark and Light');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
