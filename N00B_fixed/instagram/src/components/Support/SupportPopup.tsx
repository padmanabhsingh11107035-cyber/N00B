import React, { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import './supportPopup.css';

// The small "Hi, how can we help?" box above the round support picture, on computers and tablets (wide screens). It shows itself a few seconds after the app opens (once per visit), or when the round
// picture is pressed. Typing a message and sending it opens the support chat page and the message goes to the AI at once (CustomerSupportModal initialMessage). The phone keeps its picture only.
interface Props { open: boolean; /** no cross when it is left out (the app: the box is always there) */ onClose?: () => void; onSend: (text: string) => void; onMore?: () => void; /** the login page has no bottom bar: the box sits just above the round picture on every wide screen */ low?: boolean }

const TOPICS = ["My video won't upload", "I can't log in", 'Someone is bothering me', 'Delete my account', 'My points are missing', 'My chat messages are locked', 'Report a bug', 'Change my password'];

/** the hint in an empty box types out one problem topic after another (and stops while the person types) */
const useTypedHint = (active: boolean): string => {
  const [hint, setHint] = useState('Write your message...');
  useEffect(() => {
    if (!active) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { let i = 0; const t = window.setInterval(() => { i = (i + 1) % TOPICS.length; setHint(TOPICS[i] + '...'); }, 2600); return () => window.clearInterval(t); }
    let topic = 0, n = 0, erasing = false, timer = 0;
    const tick = (): void => {
      const word = TOPICS[topic];
      if (!erasing) { n++; setHint(word.slice(0, n) + '|'); if (n >= word.length) { erasing = true; timer = window.setTimeout(tick, 1600); return; } timer = window.setTimeout(tick, 55); }
      else { n -= 2; if (n <= 0) { n = 0; erasing = false; topic = (topic + 1) % TOPICS.length; setHint('|'); timer = window.setTimeout(tick, 350); return; } setHint(word.slice(0, n) + '|'); timer = window.setTimeout(tick, 25); }
    };
    timer = window.setTimeout(tick, 600);
    return () => window.clearTimeout(timer);
  }, [active]);
  return active ? hint : 'Write your message...';
};

export const SupportPopup: React.FC<Props> = ({ open, onClose, onSend, onMore, low }) => {
  const [text, setText] = useState('');
  const box = useRef<HTMLInputElement>(null);
  const hint = useTypedHint(open && !text);
  useEffect(() => { if (open && !low) { const t = window.setTimeout(() => box.current?.focus(), 120); return () => window.clearTimeout(t); } }, [open, low]);   // (on the login page it does not take the cursor away from the login form)
  if (!open) return null;
  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    onSend(t);
  };
  return (
    <div className={`spp-wrap${low ? ' spp-low' : ''}`} data-testid="support-popup" role="dialog" aria-label="NOOB Support">
      <div className="spp-card">
        <img src="/noob-support-circle.webp" alt="" width={44} height={44} draggable={false} className="spp-ava" />
        <div className="spp-who"><b>NOOB Support</b><span>Hi, how can we help?</span></div>
        {onClose && <button type="button" className="spp-x" onClick={onClose} aria-label="Close" data-testid="support-popup-close"><X size={16} /></button>}
      </div>
      <form className="spp-form" onSubmit={submit}>
        <input ref={box} value={text} onChange={(e) => setText(e.target.value)} placeholder={hint} maxLength={500} aria-label="Write your message" data-testid="support-popup-input" />
        <button type="submit" disabled={!text.trim()} aria-label="Send" data-testid="support-popup-send"><Send size={17} /></button>
      </form>
      {onMore && <button type="button" className="spp-more" onClick={onMore}>More help options</button>}
    </div>
  );
};

/** wide screens only (computers and tablets) */
export const useWideScreen = (): boolean => {
  const q = '(min-width: 768px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
};
