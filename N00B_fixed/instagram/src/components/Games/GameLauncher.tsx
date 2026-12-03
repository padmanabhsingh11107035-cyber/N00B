import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import './gameLauncher.css';

// The front of the Games page, like a console's home screen: a row of big covers, the one in the middle is "in focus" (full size, its video plays muted; the others are smaller and dimmer). The screen's colour comes from
// the focused game (its picture, blown up and blurred behind everything). Under the row: the game's name, a line about it, small tags and one big Play button. A swipe moves the row; when a video ends the row moves on
// to the next cover by itself. With reduced motion or the data saver on, nothing plays or moves by itself: stills only.
export interface LauncherItem { id: string; title: string; poster: string; video?: string; line: string; chips: string[] }

const stillOnly = (): boolean => {
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
    const c = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    return !!c?.saveData;
  } catch { return false; }
};

export const GameLauncher: React.FC<{ items: LauncherItem[]; onPlay: (id: string) => void }> = ({ items, onPlay }) => {
  const n = items.length;
  const [cur, setCur] = useState(0);
  const [still] = useState(stillOnly);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const box = useRef<HTMLDivElement | null>(null);
  const track = useRef<HTMLDivElement | null>(null);
  const vids = useRef<Array<HTMLVideoElement | null>>([]);
  const segs = useRef<Array<HTMLElement | null>>([]);
  const onScreen = useRef(false);
  const raf = useRef(0);

  const focusIndex = useCallback((): number => {
    const t = track.current;
    if (!t) return 0;
    const mid = t.scrollLeft + t.clientWidth / 2;
    let best = 0, bd = Infinity;
    Array.from(t.children).forEach((c, i) => { const el = c as HTMLElement; const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = i; } });
    return best;
  }, []);
  const goTo = useCallback((i: number) => {
    const t = track.current;
    const el = t?.children[((i % n) + n) % n] as HTMLElement | undefined;
    if (t && el) t.scrollTo({ left: el.offsetLeft + el.offsetWidth / 2 - t.clientWidth / 2, behavior: still ? 'auto' : 'smooth' });
  }, [n, still]);
  const onScroll = (): void => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => { const i = focusIndex(); setCur((c) => (c === i ? c : i)); });
  };

  const canPlay = (): boolean => onScreen.current && !document.hidden && !still;
  // the video in focus plays from its start; the others stop
  useEffect(() => {
    vids.current.forEach((v, i) => { if (v && i !== cur) v.pause(); });
    const v = vids.current[cur];
    if (v && !failed[cur]) { try { v.currentTime = 0; } catch { /* not ready yet */ } if (canPlay()) void v.play().catch(() => undefined); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, failed, still]);
  useEffect(() => {
    const b = box.current;
    if (still || !b || typeof IntersectionObserver === 'undefined') return undefined;
    const sync = (): void => { const v = vids.current[cur]; if (!v) return; if (canPlay()) void v.play().catch(() => undefined); else v.pause(); };
    const io = new IntersectionObserver(([e]) => { onScreen.current = !!e?.isIntersecting; sync(); }, { threshold: 0.35 });
    io.observe(b);
    document.addEventListener('visibilitychange', sync);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', sync); vids.current.forEach((v) => v?.pause()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, still]);
  // a video that can not play is skipped after a few seconds
  useEffect(() => {
    if (still || !failed[cur] || n < 2) return undefined;
    const t = window.setTimeout(() => goTo(cur + 1), 4000);
    return () => window.clearTimeout(t);
  }, [cur, failed, n, still, goTo]);

  const tick = (i: number): void => {
    const v = vids.current[i], b = segs.current[i];
    if (v && b && v.duration > 0) b.style.setProperty('--p', String(Math.min(1, v.currentTime / v.duration)));
  };
  const it = items[cur];
  if (!it) return null;

  return (
    <div ref={box} className="gl" data-testid="games-launcher" data-still={still ? '1' : undefined}>
      <div className="gl-back" aria-hidden="true">
        {items.map((x, i) => <img key={x.id} src={x.poster} alt="" className={i === cur ? 'is-on' : ''} draggable={false} />)}
      </div>
      <div className="gl-shade" aria-hidden="true" />
      <div className="gl-track" ref={track} onScroll={onScroll} role="listbox" aria-label="Games" aria-roledescription="carousel">
        {items.map((x, i) => (
          <div
            key={x.id}
            role="option"
            aria-selected={i === cur}
            className={`gl-item${i === cur ? ' is-on' : ''}`}
            data-testid="games-launcher-item"
            onClick={() => { if (i === cur) onPlay(x.id); else goTo(i); }}
          >
            {x.video && !still && !failed[i] ? (
              <video
                ref={(el) => { vids.current[i] = el; }}
                className="gl-media"
                src={x.video}
                poster={x.poster}
                muted
                playsInline
                preload={i === cur || i === (cur + 1) % n ? 'auto' : 'metadata'}
                disablePictureInPicture
                onTimeUpdate={() => tick(i)}
                onEnded={() => { if (i === cur && n > 1) goTo(cur + 1); }}
                onError={() => setFailed((f) => ({ ...f, [i]: true }))}
              />
            ) : (
              <img className="gl-media" src={x.poster} alt="" draggable={false} loading={i < 3 ? 'eager' : 'lazy'} />
            )}
          </div>
        ))}
      </div>
      <div className="gl-info" key={it.id}>
        <h2 className="gl-title">{it.title}</h2>
        <p className="gl-line">{it.line}</p>
        <span className="gl-chips">{it.chips.map((c) => <em key={c}>{c}</em>)}</span>
        <button type="button" className="gl-play" data-testid="games-launcher-play" onClick={() => onPlay(it.id)}><Play className="w-5 h-5 fill-current" aria-hidden="true" />Play now</button>
      </div>
      <div className="gl-dots" data-testid="games-launcher-dots">
        {items.map((x, i) => (
          <button key={x.id} type="button" className={`gl-dot${i === cur ? ' is-on' : ''}`} aria-label={`Show ${x.title}`} aria-current={i === cur} onClick={() => goTo(i)}>
            <i ref={(el) => { segs.current[i] = el; }} />
          </button>
        ))}
      </div>
    </div>
  );
};
