import { useEffect, useState } from 'react';
import { e2ee } from '../../services/api';
import type { ChatCrypto } from '../../e2ee/service.ts';
import { setVisibleInterval } from '../../utils/visibleInterval';

// Whether the open chat is end-to-end encrypted (and its security code), kept fresh while the chat is open.
// `tick` lets the caller ask for a fresh look (for example after restoring a key backup).
// the last answer for each chat: reopening a chat (or a slow network) shows it at once instead of "Checking..."
const known = new Map<string, ChatCrypto>();
export function useChatCrypto(chatId: string | undefined, tick = 0): ChatCrypto | null {
  const [info, setInfo] = useState<ChatCrypto | null>(null);
  useEffect(() => {
    setInfo(chatId ? known.get(chatId) ?? null : null);
    if (!chatId) return;
    let alive = true;
    let retry = 0;
    const look = (force: boolean) => {
      e2ee.chatCrypto(chatId, force).then((i) => { known.set(chatId, i); retry = 0; if (alive) setInfo(i); }).catch(() => {
        // keeps what it last knew; with nothing known yet (slow network) it asks again soon instead of waiting 45 s
        if (alive && !known.has(chatId) && retry < 4) { retry++; window.setTimeout(() => { if (alive) look(true); }, 1500 * retry); }
      });
    };
    look(true);
    const stopTimer = setVisibleInterval(() => look(true), 45000);   // rests while the page is hidden
    return () => { alive = false; stopTimer(); };
  }, [chatId, tick]);
  return info;
}
