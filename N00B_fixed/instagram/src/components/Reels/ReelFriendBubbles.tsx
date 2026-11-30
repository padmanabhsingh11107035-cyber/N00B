import React, { useEffect, useState } from 'react';
import { Heart, Repeat2 } from 'lucide-react';
import { fetchReelFriendActivity } from '../../services/api';
import type { ReelFriend } from '../../services/supabaseApi';

// Instagram's "friend activity" on a reel: up to 3 small floating profile bubbles, each with a tiny heart (liked) or repost badge. Only people you follow.
// Tap a bubble to see who it is and what they did. Nothing shows when nobody you follow has reacted.
const cache = new Map<string, ReelFriend[]>();
export const ReelFriendBubbles: React.FC<{ reelId: string; onOpenProfile: (id: string) => void; kind?: 'reel' | 'post'; className?: string }> = ({ reelId, onOpenProfile, kind = 'reel', className = 'mb-2.5' }) => {
  const [friends, setFriends] = useState<ReelFriend[]>(cache.get(kind + reelId) || []);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    setOpen(null);
    if (cache.has(kind + reelId)) { setFriends(cache.get(kind + reelId)!); return; }
    setFriends([]);
    let alive = true;
    void fetchReelFriendActivity(reelId, kind as 'reel' | 'post').then((f) => { cache.set(kind + reelId, f); if (alive) setFriends(f); });
    return () => { alive = false; };
  }, [reelId, kind]);
  if (!friends.length) return null;
  const sel = friends.find((f) => f.id === open);
  return (
    <div className={`${className} pointer-events-auto`} data-testid="reel-friend-bubbles">
      <div className="flex items-end">
        {friends.map((f, i) => (
          <button
            key={f.id}
            type="button"
            onClick={(e) => { e.stopPropagation(); if (open === f.id) onOpenProfile(f.id); else setOpen(f.id); }}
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
