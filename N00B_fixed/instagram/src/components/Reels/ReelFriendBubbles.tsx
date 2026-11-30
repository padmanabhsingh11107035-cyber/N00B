import React, { useEffect, useRef, useState } from 'react';
import { Heart, Repeat2 } from 'lucide-react';
import { fetchReelFriendActivity } from '../../services/api';
import type { ReelFriend } from '../../services/supabaseApi';

// Instagram's "friend activity" on a reel: up to 3 small floating profile bubbles, each with a tiny heart (liked) or repost badge. Only people you follow.
// Tap a bubble to see who it is and what they did. Nothing shows when nobody you follow has reacted.
const cache = new Map<string, ReelFriend[]>();
const dismissed = new Set<string>();   // posts whose bubbles were swiped away (until the page is reloaded)
export const ReelFriendBubbles: React.FC<{ reelId: string; onOpenProfile: (id: string) => void; kind?: 'reel' | 'post'; className?: string; swipeAway?: boolean }> = ({ reelId, onOpenProfile, kind = 'reel', className = 'mb-2.5', swipeAway = false }) => {
  const [friends, setFriends] = useState<ReelFriend[]>(cache.get(kind + reelId) || []);
  const [open, setOpen] = useState<string | null>(null);
  const key = kind + reelId;
  const [gone, setGone] = useState(dismissed.has(key));
  const [off, setOff] = useState<{ x: number; y: number; flying: boolean }>({ x: 0, y: 0, flying: false });
  const drag = useRef<{ x: number; y: number; t: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  useEffect(() => { setGone(dismissed.has(key)); setOff({ x: 0, y: 0, flying: false }); }, [key]);
  // Swipe the bubbles away in any direction, like Instagram: they follow the finger, and a flick or a long enough drag sends them off the screen.
  const down = (e: React.PointerEvent) => { if (!swipeAway) return; drag.current = { x: e.clientX, y: e.clientY, t: Date.now(), moved: false }; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) > 6) d.moved = true;
    if (d.moved) setOff({ x: dx, y: dy, flying: false });
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null; if (!d) return;
    if (!d.moved) return;
    justDragged.current = true; window.setTimeout(() => { justDragged.current = false; }, 80);
    const dx = e.clientX - d.x, dy = e.clientY - d.y, dist = Math.hypot(dx, dy), speed = dist / Math.max(1, Date.now() - d.t);
    if (dist > 50 || speed > 0.5) {
      const k = 700 / Math.max(1, dist);
      setOff({ x: dx * k, y: dy * k, flying: true });
      window.setTimeout(() => { dismissed.add(key); setGone(true); }, 220);
    } else setOff({ x: 0, y: 0, flying: true });
  };
  useEffect(() => {
    setOpen(null);
    if (cache.has(kind + reelId)) { setFriends(cache.get(kind + reelId)!); return; }
    setFriends([]);
    let alive = true;
    void fetchReelFriendActivity(reelId, kind as 'reel' | 'post').then((f) => { cache.set(kind + reelId, f); if (alive) setFriends(f); });
    return () => { alive = false; };
  }, [reelId, kind]);
  if (!friends.length || gone) return null;
  const sel = friends.find((f) => f.id === open);
  return (
    <div
      className={`${className} pointer-events-auto`}
      data-testid="reel-friend-bubbles"
      onTouchStart={swipeAway ? (e) => e.stopPropagation() : undefined} onTouchMove={swipeAway ? (e) => e.stopPropagation() : undefined} onTouchEnd={swipeAway ? (e) => e.stopPropagation() : undefined}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      style={swipeAway ? { touchAction: 'none', transform: `translate(${off.x}px, ${off.y}px)`, opacity: off.flying && (Math.abs(off.x) > 60 || Math.abs(off.y) > 60) ? 0 : 1, transition: off.flying ? 'transform 220ms ease-out, opacity 220ms ease-out' : 'none' } : undefined}
    >
      <div className="flex items-end">
        {friends.map((f, i) => (
          <button
            key={f.id}
            type="button"
            onClick={(e) => { e.stopPropagation(); if (justDragged.current) return; if (open === f.id) onOpenProfile(f.id); else setOpen(f.id); }}
            className="rv-bubble relative cursor-pointer active:scale-90 transition-transform"
            style={{ marginLeft: i ? -10 : 0, animationDelay: `${i * 0.5}s`, zIndex: 3 - i }}
            aria-label={`${f.username} ${f.kind === 'repost' ? 'reposted' : 'liked'} this`}
          >
            <img src={f.avatar || '/noob-logo-circle.png'} alt="" referrerPolicy="no-referrer" className="w-10 h-10 rounded-full object-cover bg-zinc-800 border-2 border-black/70 shadow-lg" />
            <span className="absolute -right-0.5 -bottom-0.5 w-[17px] h-[17px] rounded-full flex items-center justify-center border-[1.5px] border-black/70" style={{ background: f.kind === 'repost' ? '#7c3aed' : '#ff3040' }}>
              {f.kind === 'repost' ? <Repeat2 className="w-2.5 h-2.5 text-white" strokeWidth={3} /> : <Heart className="w-2.5 h-2.5 text-white fill-white" strokeWidth={0} />}
            </span>
          </button>
        ))}
      </div>
      {sel && <p className="mt-1.5 text-[12px] font-semibold text-white/95 drop-shadow">{sel.username} {sel.kind === 'repost' ? 'reposted this' : 'liked this'}</p>}
    </div>
  );
};
