import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import './gameBanner.css';

// The banner at the top of the Games page (about 30% of the screen, like Zomato's): short promo videos of our games, one after the other. When a video ends the next one slides in from the right and
// starts at once; a swipe (or a tap on a dot) changes it by hand; a tap on the banner opens the game on show. Only the video on show plays (muted), and only while the banner is on screen and the page
// is showing. With reduced motion or the data saver on, nothing moves by itself: a still picture per game, changed by swipe or dot.
// The pictures and videos are files of the website itself (public/banners/, deployed with the code), not files kept in the storage service.
export interface GameBannerSlide { game: string; title: string; video: string; poster: string }

export const GAME_BANNERS: GameBannerSlide[] = [
  { game: 'critter_kart', title: 'Critter Kart', video: '/banners/critterkart.mp4', poster: '/banners/critterkart-poster.jpg' },
  { game: 'breachpt', title: 'Breachpoint Zero', video: '/banners/breachpoint.mp4', poster: '/banners/breachpoint-poster.jpg' },
  { game: 'siegecraft', title: 'Siegecraft', video: '/banners/siegecraft.mp4', poster: '/banners/siegecraft-poster.jpg' }
];

const stillOnly = (): boolean => {
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
    const c = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    return !!c?.saveData;
  } catch { return false; }
};

/** where slide i sits when slide `cur` is on show: 0 = on show, 1 = waiting on the right, -1 = gone to the left (circular) */
export const slideOffset = (i: number, cur: number, n: number): number => {
  const d = (((i - cur) % n) + n) % n;
  return d > n / 2 ? d - n : d;
};

export interface GameBannerInfo { line: string; chips: string[] }

export const GameBanner: React.FC<{ onPlay: (gameId: string) => void; slides?: GameBannerSlide[]; info?: (gameId: string) => GameBannerInfo | undefined }> = ({ onPlay, slides = GAME_BANNERS, info }) => {
  const n = slides.length;
  const [cur, setCur] = useState(0);
  const prevCur = useRef(0);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const [still] = useState(stillOnly);
  const box = useRef<HTMLDivElement | null>(null);
  const vids = useRef<Array<HTMLVideoElement | null>>([]);
  const onScreen = useRef(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const segs = useRef<Array<HTMLElement | null>>([]);

  const go = useCallback((to: number) => setCur((((to % n) + n) % n)), [n]);
  // a slide that jumps from the far left to the far right must not be seen travelling across the banner: only moves of one step are animated
  useLayoutEffect(() => { prevCur.current = cur; });

  const canPlay = (): boolean => onScreen.current && !document.hidden && !still;

  // the slide on show starts from its beginning; the others stop once they have slid out of sight
  useEffect(() => {
    const timers: number[] = [];
    vids.current.forEach((v, i) => { if (v && i !== cur) timers.push(window.setTimeout(() => v.pause(), 560)); });
    const v = vids.current[cur];
    if (v && !failed[cur]) { try { v.currentTime = 0; } catch { /* not ready yet */ } if (canPlay()) void v.play().catch(() => undefined); }
    // a video that can not play is skipped after a few seconds, so the banner never sits on one broken slide
    if (!still && failed[cur] && n > 1) timers.push(window.setTimeout(() => go(cur + 1), 4000));
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, failed, still]);

  // play only while the banner is on screen and the page is showing
  useEffect(() => {
    const b = box.current;
    if (still || !b || typeof IntersectionObserver === 'undefined') return;
    const sync = (): void => { const v = vids.current[cur]; if (!v) return; if (canPlay()) void v.play().catch(() => undefined); else v.pause(); };
    const io = new IntersectionObserver(([e]) => { onScreen.current = !!e?.isIntersecting; sync(); }, { threshold: 0.35 });
    io.observe(b);
    document.addEventListener('visibilitychange', sync);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', sync); vids.current.forEach((v) => v?.pause()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, still]);

  const onUp = (e: React.PointerEvent): void => {
    const s = drag.current; drag.current = null;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) { swiped.current = true; go(cur + (dx < 0 ? 1 : -1)); }
  };

  const pad = (x: number): string => String(x).padStart(2, '0');
  // the bar of the slide on show fills while its video plays
  const tick = (i: number): void => {
    const v = vids.current[i], b = segs.current[i];
    if (v && b && v.duration > 0) b.style.setProperty('--p', String(Math.min(1, v.currentTime / v.duration)));
  };
  return (
    <div ref={box} className="gb-stage" aria-roledescription="carousel" data-testid="games-banner" data-still={still ? "1" : undefined}>
      <div
        className="gb-reel"
        role="link"
        tabIndex={0}
        aria-label={`Play ${slides[cur].title}`}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; swiped.current = false; }}
        onPointerUp={onUp}
        onPointerCancel={() => { drag.current = null; }}
        onClick={() => { if (swiped.current) { swiped.current = false; return; } onPlay(slides[cur].game); }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPlay(slides[cur].game); } else if (e.key === 'ArrowRight') go(cur + 1); else if (e.key === 'ArrowLeft') go(cur - 1); }}
      >
        {slides.map((s, i) => {
          const off = slideOffset(i, cur, n);
          const jump = Math.abs(off - slideOffset(i, prevCur.current, n)) > 1;
          return (
            <div key={s.game} className="gb-slide" data-testid="games-banner-slide" aria-hidden={i !== cur} style={{ transform: `translateX(${off * 100}%)`, transition: jump ? 'none' : undefined }}>
              {still || failed[i] ? (
                <img src={s.poster} alt="" className="gb-media" draggable={false} />
              ) : (
                <video
                  ref={(el) => { vids.current[i] = el; }}
                  className="gb-media"
                  src={s.video}
                  poster={s.poster}
                  muted
                  playsInline
                  preload={i === cur || i === (cur + 1) % n ? 'auto' : 'metadata'}
                  disablePictureInPicture
                  onTimeUpdate={() => tick(i)}
                  onEnded={() => { if (i === cur && n > 1) go(cur + 1); else if (i === cur) { const v = vids.current[i]; if (v) { v.currentTime = 0; void v.play().catch(() => undefined); } } }}
                  onError={() => setFailed((f) => ({ ...f, [i]: true }))}
                />
              )}
            </div>
          );
        })}
        <span className="gb-kick"><i aria-hidden="true" />Now showing<b>{pad(cur + 1)} / {pad(n)}</b></span>
      </div>
      {n > 1 && (
        <div className="gb-segs" data-testid="games-banner-dots">
          {slides.map((s, i) => (
            <button key={s.game} type="button" className={`gb-seg${i === cur ? ' is-on' : ''}${i < cur ? ' is-done' : ''}`} aria-label={`Show ${s.title}`} aria-current={i === cur} onClick={() => go(i)}>
              <i ref={(el) => { segs.current[i] = el; }} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
