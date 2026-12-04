import React, { useEffect, useRef, useState } from 'react';
import { X, ArrowLeft, Music2, Trophy, Play, Pause, Check, Plus, Trash2, Youtube, Users, Crown } from 'lucide-react';
import '../Common/igPages.css';
import { User } from '../../types';
import type { SongGuessRound, SongGuessLeaderboardEntry } from '../../types';
import {
  fetchSongGuessRound,
  submitSongGuess,
  fetchSongGuessLeaderboard,
  subscribeToSongGuessRound,
  joinSongGuessPresence,
  adminAddSongGuessTrack,
  adminListSongGuessTracks,
  adminDeleteSongGuessTrack
} from '../../services/api';
import type { AdminSongGuessTrack, SongGuessPresenceEntry } from '../../services/api';
import { can } from '../../adminAccess';
import { AvatarMedia } from '../Common/AvatarMedia';
import { VerifiedBadge } from '../Common/VerifiedBadge';

// Pulls a video id out of any pasted YouTube URL form (watch?v=, youtu.be/, shorts/, embed/), or
// passes through a bare 11-character id typed directly.
function extractYoutubeId(input: string): string | null {
  const s = input.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtube\.com\/shorts\/|youtube\.com\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/,
    /^([A-Za-z0-9_-]{11})$/
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) return m[1];
  }
  return null;
}

// Loads the YouTube IFrame Player API script exactly once per page load.
let ytApiPromise: Promise<void> | null = null;
function loadYoutubeApi(): Promise<void> {
  if ((window as any).YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prevReady = (window as any).onYouTubeIframeAPIReady;
    (window as any).onYouTubeIframeAPIReady = () => { prevReady?.(); resolve(); };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

interface GuessTheSongViewProps {
  currentUser: User;
  onClose: () => void;
}

// Global, single-round, no-voice guessing game: a clip plays, 4 title options are shown, first
// answer per round locks in, correct = +1 point. Lazy-advance-on-read, same pattern as Daily NOOB —
// whichever client's local countdown reaches zero first is the one that triggers the next round via
// get_song_guess_round(); everyone else just receives it over the realtime UPDATE on that one row.
export const GuessTheSongView: React.FC<GuessTheSongViewProps> = ({ currentUser, onClose }) => {
  const [round, setRound] = useState<SongGuessRound | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [playing, setPlaying] = useState(false);
  // Pro (the game's host persona) plays the clip first and keeps the options hidden until it's
  // done — guessing from the title list before you've even heard the song defeats the point.
  const [optionsRevealed, setOptionsRevealed] = useState(false);
  const [error, setError] = useState('');
  const [leaderboard, setLeaderboard] = useState<SongGuessLeaderboardEntry[]>([]);
  const [showAdmin, setShowAdmin] = useState(false);
  const [presence, setPresence] = useState<Record<string, SongGuessPresenceEntry>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<any>(null);
  const ytPauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ytReady, setYtReady] = useState(false);
  const isAdmin = can(currentUser, 'moderate_content');

  const load = async () => {
    const r = await fetchSongGuessRound();
    setRound(r);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    const unsub = subscribeToSongGuessRound(() => void load());
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Schedules exactly one local re-check right when this round's timer runs out — whichever open
  // client gets there first is the one whose call actually advances the shared round.
  useEffect(() => {
    if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    if (!round?.phaseEndsAt) return;
    const ms = Math.max(500, new Date(round.phaseEndsAt).getTime() - Date.now() + 300);
    advanceTimerRef.current = setTimeout(() => void load(), ms);
    return () => { if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current); };
  }, [round?.roundNumber, round?.phaseEndsAt]);

  // Who else currently has this screen open — a plain presence channel, nothing ever written to a
  // table, gone the instant this view closes.
  useEffect(() => {
    const stop = joinSongGuessPresence(
      { id: currentUser.id, username: currentUser.username, avatar: currentUser.avatar || '', isVerified: currentUser.isVerified },
      setPresence
    );
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A purely visual, once-a-second countdown of this round's remaining time — the actual advance is
  // still driven by the single setTimeout above, this is just so the screen shows it ticking down.
  useEffect(() => {
    if (!round?.phaseEndsAt) { setSecondsLeft(0); return; }
    const endsAt = new Date(round.phaseEndsAt).getTime();
    const tick = () => setSecondsLeft(Math.max(0, Math.round((endsAt - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [round?.phaseEndsAt]);

  // Keeps the inline Top 3 card fresh — right when a new round starts, and right after this device
  // answers (since a correct guess changes standings immediately).
  useEffect(() => {
    void fetchSongGuessLeaderboard(3).then(setLeaderboard);
  }, [round?.roundNumber, !!round?.myAnswer]);

  useEffect(() => {
    setPlaying(false);
    setOptionsRevealed(false);
    audioRef.current?.pause();
    if (ytPauseTimerRef.current) clearTimeout(ytPauseTimerRef.current);
  }, [round?.roundNumber]);

  // Builds (and tears down) a hidden YouTube player for the current round's track. Kept off-screen —
  // the actual video usually shows the title/artist as on-screen graphics, which would hand out the
  // answer — the visible "Playing from YouTube" button below is what the user actually sees.
  useEffect(() => {
    if (!round?.youtubeVideoId) { setYtReady(false); return; }
    let cancelled = false;
    setYtReady(false);
    void loadYoutubeApi().then(() => {
      if (cancelled || !ytContainerRef.current) return;
      ytPlayerRef.current?.destroy?.();
      ytPlayerRef.current = new (window as any).YT.Player(ytContainerRef.current, {
        width: 2, height: 2,
        videoId: round.youtubeVideoId,
        playerVars: { controls: 0, disablekb: 1, modestbranding: 1, rel: 0, fs: 0, iv_load_policy: 3, playsinline: 1 },
        events: { onReady: () => { if (!cancelled) setYtReady(true); } }
      });
    });
    return () => {
      cancelled = true;
      ytPlayerRef.current?.destroy?.();
      ytPlayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.roundNumber, round?.youtubeVideoId]);

  const handlePlay = () => {
    if (round?.youtubeVideoId) {
      const player = ytPlayerRef.current;
      if (!player || !ytReady) return;
      if (ytPauseTimerRef.current) clearTimeout(ytPauseTimerRef.current);
      player.seekTo(round.clipStartSeconds || 0, true);
      player.playVideo();
      setPlaying(true);
      setOptionsRevealed(false);
      ytPauseTimerRef.current = window.setTimeout(() => { player.pauseVideo(); setPlaying(false); setOptionsRevealed(true); }, (round.clipLengthSeconds || 10) * 1000);
      return;
    }
    if (!round?.clipUrl) return;
    const audio = audioRef.current;
    if (!audio) return;
    const start = () => {
      audio.currentTime = round.clipStartSeconds || 0;
      void audio.play();
      setPlaying(true);
      setOptionsRevealed(false);
      window.setTimeout(() => { audio.pause(); setPlaying(false); setOptionsRevealed(true); }, (round.clipLengthSeconds || 10) * 1000);
    };
    if (audio.readyState >= 1) start();
    else audio.addEventListener('loadedmetadata', start, { once: true });
  };

  const handleGuess = async (index: number) => {
    if (!round || round.myAnswer || submitting) return;
    setSubmitting(true);
    const res = await submitSongGuess(round.roundNumber, index);
    setSubmitting(false);
    if (!res.success) { setError(res.error || 'Could not submit your guess.'); return; }
    void load();
  };

  const liveCount = Object.keys(presence).length;
  const ROUND_SECONDS = 20; // matches the backend's phase_ends_at = now() + interval '20 seconds'
  const timerPct = Math.max(0, Math.min(100, (secondsLeft / ROUND_SECONDS) * 100));

  const OPTION_LETTERS = ['A', 'B', 'C', 'D'];
  const players = Object.values(presence) as SongGuessPresenceEntry[];
  const yt = !!round?.youtubeVideoId;
  const canPlay = yt ? ytReady : !!round?.clipUrl;
  const caption = !round ? '' : round.myAnswer ? 'Next song coming up…' : playing ? `is playing ${round.clipLengthSeconds}s of the song…` : optionsRevealed ? 'Who sang it? Pick one.' : 'is ready. Tap play to hear the clip.';

  const facesRow = players.length > 0 && (
    <div className="igs-faces">
      <div>{players.slice(0, 5).map((p) => <AvatarMedia key={p.userId} src={p.avatar} alt={p.username} className="" />)}</div>
      <span><Users style={{ width: 13, height: 13, verticalAlign: '-2px' }} /> {liveCount} playing now</span>
    </div>
  );
  const topThree = (
    <>
      {leaderboard.length === 0 ? (
        <p className="igp-note" style={{ padding: '6px 0' }}>No one has scored yet. Be the first!</p>
      ) : leaderboard.map((e, i) => (
        <div key={e.userId} className={`igp-row${e.userId === currentUser.id ? ' igs-me' : ''}`} style={{ paddingLeft: 6, paddingRight: 8 }}>
          <span className={`igs-rank${i === 0 ? ' is-1' : ''}`}>{i === 0 ? <Crown style={{ width: 16, height: 16 }} /> : i + 1}</span>
          <AvatarMedia src={e.avatar} alt={e.username} className="igp-row-av" />
          <span className="igp-row-t"><b>{e.username} {e.isVerified && <VerifiedBadge size="xs" />}</b></span>
          <span className="igs-pts">{e.points}</span>
        </div>
      ))}
    </>
  );

  return (
    <div className="igp" data-testid="song-page">
      <div className="igp-top">
        <button type="button" onClick={onClose} className="igp-ib" aria-label="Back"><ArrowLeft /></button>
        <h1>Guess the Song</h1>
        {liveCount > 0 && <span className="igp-chip"><i />{liveCount} live</span>}
        {isAdmin && <button type="button" onClick={() => setShowAdmin(true)} className="igp-ib" title="Manage songs" aria-label="Manage songs"><Plus /></button>}
      </div>

      <div className="igp-body">
        {loading ? (
          <div className="igp-spin" style={{ paddingTop: 80 }}><i />Loading</div>
        ) : !round || !round.tracksReady ? (
          <div className="igp-empty"><span className="igp-empty-ico"><Music2 /></span><h3>No songs yet</h3><p>Not enough songs have been added yet. Check back soon.</p></div>
        ) : (
          <div className="igp-wrap">
            <div className="igp-cols">
              <main>
                <div className="igs-stats igp-phone-only">
                  <div className="igs-stat"><b>{round.myScore}</b><span>Your score</span></div>
                  <div className="igs-stat"><b>{liveCount}</b><span>Playing</span></div>
                  <div className="igs-stat"><b>{secondsLeft > 0 ? `${secondsLeft}s` : '–'}</b><span>Time left</span></div>
                </div>

                <div className="igs-stage">
                  <div className="igs-disc-wrap" style={{ ['--igs-pct' as string]: secondsLeft > 0 ? timerPct : 0 } as React.CSSProperties} aria-label={secondsLeft > 0 ? `${secondsLeft} seconds left in this round` : undefined}>
                    <div className={`igs-disc${playing ? ' is-spin' : ''}`}><span className="igs-disc-label"><Music2 /></span></div>
                    {yt && <div className="absolute w-px h-px overflow-hidden opacity-0 pointer-events-none" aria-hidden><div ref={ytContainerRef} /></div>}
                    {!yt && <audio ref={audioRef} src={round.clipUrl || undefined} preload="metadata" />}
                    <button type="button" className="igs-play" onClick={handlePlay} disabled={!canPlay || playing} aria-label={playing ? 'Playing' : `Play the ${round.clipLengthSeconds} second clip`} data-testid="song-play">
                      {playing ? <Pause /> : <Play />}
                    </button>
                  </div>
                  <p className="igs-cap"><b>Pro</b> {caption}</p>
                  <div className="igs-time">{yt && !ytReady ? 'Loading the clip…' : `${round.clipLengthSeconds}s clip · round ${round.roundNumber}`}</div>
                  {facesRow && <div className="igp-phone-only" style={{ marginTop: 14 }}>{facesRow}</div>}
                </div>

                {(optionsRevealed || round.myAnswer) ? (
                  <div className="igs-opts">
                    {round.options.map((opt, i) => {
                      const answered = !!round.myAnswer;
                      const mine = round.myAnswer?.chosenIndex === i;
                      const right = answered && round.revealedTitle === opt;
                      const cls = answered ? (right ? ' is-right' : mine ? ' is-wrong' : ' is-dim') : '';
                      return (
                        <button type="button" key={i} onClick={() => void handleGuess(i)} disabled={answered || submitting} className={`igs-opt${cls}`} data-testid="song-option">
                          <i>{OPTION_LETTERS[i]}</i><span>{opt}</span>{right && <Check />}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="igs-wait">The 4 answers show up when the clip finishes.</p>
                )}

                {round.myAnswer && (
                  <p className={`igs-result${round.myAnswer.isCorrect ? ' is-win' : ''}`}>
                    {round.myAnswer.isCorrect ? '🎉 Correct! +1,000,000 NOOB Points.' : `Not quite. It was "${round.revealedTitle}".`} Next song coming up…
                  </p>
                )}
                {error && <p className="igp-err" style={{ margin: '12px 16px 0' }}>{error}</p>}
                {yt && <p className="igs-credit"><Youtube />Audio from YouTube. Full credit to the artists and YouTube.</p>}

                <div className="igp-phone-only">
                  <div className="igp-head"><h2>Top 3</h2><Trophy style={{ width: 18, height: 18, color: '#f5b301' }} /></div>
                  {topThree}
                </div>
              </main>

              <aside className="igp-side">
                <div className="igs-stats" style={{ marginTop: 0 }}>
                  <div className="igs-stat"><b>{round.myScore}</b><span>Your score</span></div>
                  <div className="igs-stat"><b>{secondsLeft > 0 ? `${secondsLeft}s` : '–'}</b><span>Time left</span></div>
                </div>
                {facesRow && <div className="igp-card" style={{ marginTop: 16 }}><h3><Users />Playing now</h3>{facesRow}</div>}
                <div className="igp-card" style={{ marginTop: 16 }}><h3><Trophy style={{ color: '#f5b301' }} />Top 3</h3>{topThree}</div>
              </aside>
            </div>
          </div>
        )}
      </div>

      {showAdmin && <AdminSongManager onClose={() => setShowAdmin(false)} />}
    </div>
  );
};

const AdminSongManager: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [tracks, setTracks] = useState<AdminSongGuessTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [youtubeLink, setYoutubeLink] = useState('');
  const [clipStart, setClipStart] = useState(0);
  const [clipLength, setClipLength] = useState(10);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = () => { adminListSongGuessTracks().then((t) => { setTracks(t); setLoading(false); }); };
  useEffect(() => { load(); }, []);

  const handleAdd = async () => {
    const videoId = extractYoutubeId(youtubeLink);
    if (!title.trim() || !videoId) { setError('Add a title and a valid YouTube link.'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await adminAddSongGuessTrack(title.trim(), artist.trim(), videoId, clipStart, clipLength);
      if (!res.success) { setError(res.error || 'Could not add that song.'); return; }
      setTitle(''); setArtist(''); setYoutubeLink(''); setClipStart(0); setClipLength(10);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add that song.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this song from the guessing pool?')) return;
    await adminDeleteSongGuessTrack(id);
    setTracks((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <div className="fixed inset-0 z-[95] bg-zinc-950 flex flex-col">
      <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-zinc-800/80">
        <h2 className="text-sm font-bold text-white">Manage songs ({tracks.length})</h2>
        <button onClick={onClose} className="text-zinc-400 hover:text-white cursor-pointer"><X className="w-5 h-5" /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 max-w-md mx-auto w-full">
        <div className="space-y-2 p-3.5 rounded-2xl border border-zinc-800 bg-zinc-900/40">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Song title" className="w-full bg-black rounded-xl border border-zinc-700 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-noob" />
          <input value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Artist (optional)" className="w-full bg-black rounded-xl border border-zinc-700 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-noob" />
          <input value={youtubeLink} onChange={(e) => setYoutubeLink(e.target.value)} placeholder="YouTube link (youtube.com/watch?v=... or youtu.be/...)" className="w-full bg-black rounded-xl border border-zinc-700 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-noob" />
          <div className="flex gap-2">
            <label className="flex-1 text-[10px] text-zinc-400">
              Clip starts at (s)
              <input type="number" min={0} value={clipStart} onChange={(e) => setClipStart(Math.max(0, Number(e.target.value) || 0))} className="w-full mt-1 bg-black rounded-xl border border-zinc-700 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-noob" />
            </label>
            <label className="flex-1 text-[10px] text-zinc-400">
              Clip length (s)
              <input type="number" min={1} value={clipLength} onChange={(e) => setClipLength(Math.max(1, Number(e.target.value) || 5))} className="w-full mt-1 bg-black rounded-xl border border-zinc-700 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-noob" />
            </label>
          </div>
          {error && <p className="text-[11px] text-red-400">{error}</p>}
          <button onClick={handleAdd} disabled={saving} className="w-full py-2.5 rounded-xl bg-noob text-black font-bold text-xs disabled:opacity-40 cursor-pointer">
            {saving ? 'Adding…' : 'Add song'}
          </button>
          <p className="text-[10px] text-zinc-500">Paste the YouTube video's link — need at least 4 songs in the pool for the game to start.</p>
        </div>

        {loading ? (
          <p className="text-center text-xs text-zinc-500 py-6">Loading…</p>
        ) : (
          <div className="space-y-1.5">
            {tracks.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-zinc-900/60">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate flex items-center gap-1">
                    {t.youtubeVideoId && <Youtube className="w-3 h-3 text-red-400 shrink-0" />} {t.title}
                  </p>
                  <p className="text-[10px] text-zinc-500 truncate">{t.artist || 'Unknown artist'} • {t.clipStartSeconds}s–{t.clipStartSeconds + t.clipLengthSeconds}s</p>
                </div>
                <button onClick={() => void handleDelete(t.id)} className="p-1.5 text-zinc-500 hover:text-red-400 rounded-full hover:bg-zinc-900 cursor-pointer shrink-0">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
