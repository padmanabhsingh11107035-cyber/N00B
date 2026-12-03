import React, { useEffect, useRef, useState } from 'react';

// The banner at the very top of Home (about 30% of the screen, like Zomato's): a short looping video of Critter Kart. It plays by itself, muted, only while it is on screen and the page is
// showing; it stays a still picture when the phone asks for less motion or the data saver is on. A tap opens the game.
export const HOME_BANNER = { video: '/banners/critter-kart.mp4', poster: '/banners/critter-kart-poster.jpg', game: 'critter_kart', title: 'Critter Kart' } as const;

const stillOnly = (): boolean => {
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
    const c = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    return !!c?.saveData;
  } catch { return false; }
};

export const HomeBanner: React.FC<{ onPlay: (gameId: string) => void }> = ({ onPlay }) => {
  const box = useRef<HTMLButtonElement | null>(null);
  const vid = useRef<HTMLVideoElement | null>(null);
  const [still] = useState(stillOnly);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const v = vid.current, b = box.current;
    if (still || !v || !b || typeof IntersectionObserver === 'undefined') return;
    let onScreen = false;
    const sync = (): void => { if (onScreen && !document.hidden) void v.play().catch(() => undefined); else v.pause(); };
    const io = new IntersectionObserver(([e]) => { onScreen = !!e?.isIntersecting; sync(); }, { threshold: 0.35 });
    io.observe(b);
    document.addEventListener('visibilitychange', sync);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', sync); v.pause(); };
  }, [still]);

  return (
    <button type="button" ref={box} className="hb-banner" onClick={() => onPlay(HOME_BANNER.game)} aria-label={`Play ${HOME_BANNER.title}`} data-testid="home-banner" data-no-press="">
      {still || failed ? (
        <img src={HOME_BANNER.poster} alt="" className="hb-media" draggable={false} />
      ) : (
        <video ref={vid} className="hb-media" src={HOME_BANNER.video} poster={HOME_BANNER.poster} muted loop playsInline preload="metadata" disablePictureInPicture onError={() => setFailed(true)} />
      )}
    </button>
  );
};
