import { buildPaymentReceipt, showPaymentReceipt } from '../../utils/paymentReceipt';
import { showErrorDialog } from '../../utils/errorDialog';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Heart, Gift, Send, Users, Mic, MicOff, Radio, Camera, MonitorUp, ChevronDown } from 'lucide-react';
import type { IAgoraRTCClient, ICameraVideoTrack, IMicrophoneAudioTrack, ILocalVideoTrack, IRemoteVideoTrack } from 'agora-rtc-sdk-ng';
import { User } from '../../types';
import { AvatarMedia } from '../Common/AvatarMedia';
import { LikeReactionBurst } from '../Common/LikeReactionBurst';
import { siteOrigin } from '../../utils/siteUrl';
import { formatNoobPoints } from '../../utils/formatPoints';
import {
  LiveStreamSummary,
  LiveStreamComment,
  startLiveStream,
  endLiveStream,
  leaveLiveStream,
  joinLiveStream,
  sendLiveStreamComment,
  fetchLiveStreamComments,
  likeLiveStream,
  giftLiveStream,
  subscribeToLiveStreamComments,
  subscribeToLiveStreamEnded,
  subscribeToLiveStreamHearts,
  broadcastLiveStreamHeart,
  fetchLiveStreams
} from '../../services/api';
import { isIosStandalonePwa } from '../../utils/platformDetect';
import { friendlyAgoraError } from '../../utils/agoraError';
import { can } from '../../adminAccess';
import { useScreenAwake } from '../../utils/screenAwake';
import { setVisibleInterval } from '../../utils/visibleInterval';

interface LiveStreamViewProps {
  currentUser: User;
  mode: 'host' | 'view';
  stream?: LiveStreamSummary;
  onClose: () => void;
  // A host can step out of the full-screen view WITHOUT ending the live: the picture is hidden, the broadcast goes on (the app shows "You are live" with a
  // way back, and a button that turns the live off). `minimized` hides it, `onMinimize` is the button.
  minimized?: boolean;
  onMinimize?: () => void;
  // Tells the app what the live is doing (and its id), so it can show "You are live" and end it from elsewhere.
  onStateChange?: (phase: Phase, streamId?: string) => void;
}

const GIFT_AMOUNTS = [1, 2, 5, 10];   // NOOB Points (new scale, 2026-12-04: a post pays 10)
export type Phase = 'setup' | 'connecting' | 'live' | 'ended';

// The camera / connection steps used to be able to wait for ever on a bad connection, leaving a spinner and nothing else. Every step now has a time limit
// and says what it was doing.
const within = <T,>(p: Promise<T>, ms: number, message: string): Promise<T> =>
  Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(message)), ms))]);

// The video SDK is big (1.6 MB): it is fetched in the background while the setup screen is already showing, not before it.
const loadAgora = () => import('agora-rtc-sdk-ng').then((m) => m.default);

// A live lasts 30 minutes at most (the database also ends one that is 30 minutes old, migration 20261127000002), and nothing of it is kept after it ends: no replay, the chat is erased.
const LIVE_MAX_MINUTES = 30;
const LIVE_WARN_MINUTES = 28;

// Full-screen live video — used both by the host (broadcasting their camera) and by a viewer (watching
// someone else's). Agora carries the actual video; everything else (privacy, viewer counting, chat,
// gifts) is the database, reached the same way whether this is a host or a viewer session.
export const LiveStreamView: React.FC<LiveStreamViewProps> = ({ currentUser, mode, stream, onClose, minimized = false, onMinimize, onStateChange }) => {
  const [phase, setPhase] = useState<Phase>(mode === 'host' ? 'setup' : 'connecting');
  const [status, setStatus] = useState(mode === 'host' ? '' : 'Connecting…');
  const [title, setTitle] = useState('');
  const [videoSource, setVideoSource] = useState<'camera' | 'screen'>('camera');
  const [streamId, setStreamId] = useState<string | undefined>(stream?.id);
  const [hostInfo] = useState(
    stream?.host ?? { id: currentUser.id, username: currentUser.username, displayName: currentUser.displayName, avatar: currentUser.avatar }
  );
  const [comments, setComments] = useState<LiveStreamComment[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [viewerCount, setViewerCount] = useState(stream?.viewerCount ?? 0);
  const [heartKey, setHeartKey] = useState(0);
  const [giftSheetOpen, setGiftSheetOpen] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (error && phase === 'setup') showErrorDialog(error, { onOk: () => setError('') }); }, [error, phase]);   // a problem while setting up opens in a box with an OK button
  const [micOn, setMicOn] = useState(true);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);   // when this host's live began (for the 30 minutes)
  const [endsSoon, setEndsSoon] = useState(false);
  const isMasterAdmin = can(currentUser, 'moderate_content');

  const videoRef = useRef<HTMLDivElement>(null);
  const clientRef = useRef<IAgoraRTCClient | null>(null);
  // Audio is nullable — a device with no working microphone still streams video-only rather than
  // failing outright, which needs the two acquisitions to be independently recoverable (see below).
  const localTracksRef = useRef<[IMicrophoneAudioTrack | null, ICameraVideoTrack | ILocalVideoTrack] | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const cleanedUpRef = useRef(false);
  const remoteVideoRef = useRef<IRemoteVideoTrack | null>(null);
  useScreenAwake(phase === 'live');   // the screen must not dim and switch off during a live

  const connect = useCallback(async (id: string, isHostRole: boolean) => {
    setStatus('Connecting…');
    let join: Awaited<ReturnType<typeof joinLiveStream>>;
    try {
      join = await within(joinLiveStream(id), 20000, 'Could not reach the live service. Check your connection and try again.');
    } catch (err) {
      if (isHostRole) void endLiveStream(id);
      setError(err instanceof Error ? err.message : 'Could not join this stream.');
      setPhase('ended');
      return;
    }
    if (!join.success || !join.token || !join.channelName || !join.appId) {
      if (isHostRole) void endLiveStream(id);
      setError(join.error || 'Could not join this stream.');
      setPhase('ended');
      return;
    }
    // Camera/mic permission prompts (and a bad Agora config) can otherwise hang this forever with no
    // feedback — a real host once got stuck on "Connecting…" indefinitely. Racing every risky step
    // against a timeout guarantees SOME outcome even if the browser's own promise never settles.
    const withTimeout = <T,>(p: Promise<T>, ms = 20000): Promise<T> =>
      Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('This is taking too long — check your camera/microphone permissions and try again.')), ms))]);
    try {
      setStatus('Loading the video service…');
      const AgoraRTC = await within(loadAgora(), 30000, 'The video service did not load. Check your connection and try again.');
      setStatus(isHostRole ? 'Opening the camera…' : 'Connecting…');
      // "rtc" (communication) mode instead of "live" (broadcast) mode — who publishes is already
      // controlled by the token's own role (set server-side in agora-token) and by this app's own
      // logic only ever calling client.publish() for the host; "live" mode adds Agora-side host/
      // audience enforcement on top of that, which isn't needed here and was the one concrete
      // difference between a real Go Live attempt (failing with NETWORK_ERROR) and an isolated test
      // client that only ever used "rtc" mode (which connected successfully on the same network).
      const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
      clientRef.current = client;

      if (!isHostRole) {
        client.on('user-published', async (user, mediaType) => {
          await client.subscribe(user, mediaType);
          // the picture is kept and shown by the effect below as soon as the live screen is on the page (this can arrive before it is)
          if (mediaType === 'video') { remoteVideoRef.current = user.videoTrack || null; if (videoRef.current) user.videoTrack?.play(videoRef.current, { fit: 'cover' }); }
          if (mediaType === 'audio') user.audioTrack?.play();
        });
        client.on('user-left', () => {
          setError('The host ended this stream.');
          setPhase('ended');
        });
      }

      await withTimeout(client.join(join.appId, join.channelName, join.token, null));

      if (isHostRole) {
        let audioTrack: IMicrophoneAudioTrack | null;
        let videoTrack: ICameraVideoTrack | ILocalVideoTrack;
        if (videoSource === 'screen') {
          // the screen and the microphone are asked for separately: a computer with no microphone still shares its screen (without sound) instead of failing the whole thing
          const [micResult, screenResult] = await withTimeout(Promise.allSettled([
            AgoraRTC.createMicrophoneAudioTrack(),
            AgoraRTC.createScreenVideoTrack({}, 'disable')
          ]));
          if (screenResult.status === 'rejected') {
            if (micResult.status === 'fulfilled') micResult.value.close();
            throw screenResult.reason;
          }
          videoTrack = screenResult.value;
          audioTrack = micResult.status === 'fulfilled' ? micResult.value : null;
          // The browser's own "Stop sharing" control ends the track directly — treat that exactly
          // like tapping the in-app end button, instead of leaving a dead, silent stream running.
          videoTrack.on('track-ended', () => { void handleCloseTap(); });
        } else {
          // Acquired separately (not via createMicrophoneAndCameraTracks) so a mic-less laptop can
          // still go live with camera only — Agora's combined call rejects the whole pair on a single
          // missing device, which also left the camera indicator on (nothing had closed it) since
          // this JS side never got a track reference back to close.
          const [micResult, camResult] = await withTimeout(Promise.allSettled([
            AgoraRTC.createMicrophoneAudioTrack(),
            AgoraRTC.createCameraVideoTrack()
          ]));
          if (camResult.status === 'rejected') {
            if (micResult.status === 'fulfilled') micResult.value.close();
            throw camResult.reason;
          }
          videoTrack = camResult.value;
          audioTrack = micResult.status === 'fulfilled' ? micResult.value : null;
        }
        localTracksRef.current = [audioTrack, videoTrack];
        await withTimeout(client.publish(audioTrack ? [audioTrack, videoTrack] : [videoTrack]));
        if (videoRef.current) videoTrack.play(videoRef.current, { fit: videoSource === 'screen' ? 'contain' : 'cover' });
      }
      setPhase('live');
    } catch (err) {
      // A host whose connection failed shouldn't leave the stream marked live for everyone else —
      // this is exactly what silently orphaned the "LIVE" rail chip before this fix.
      if (isHostRole) void endLiveStream(id);
      try {
        localTracksRef.current?.[0]?.close();
        localTracksRef.current?.[1]?.close();
        await clientRef.current?.leave();
      } catch { /* best-effort teardown of a connection that never fully came up */ }
      setError(friendlyAgoraError(err, 'Could not start the camera/microphone.'));
      setPhase('ended');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoSource]);

  const handleGoLive = async () => {
    setError('');
    setStatus('Starting your live…');
    setPhase('connecting');
    let res: Awaited<ReturnType<typeof startLiveStream>>;
    try {
      res = await within(startLiveStream(title), 20000, 'Starting the live took too long. Check your connection and try again.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not go live.');
      setPhase('setup');
      return;
    }
    if (!res.success || !res.id) {
      setError(res.error || 'Could not go live.');
      setPhase('setup');
      return;
    }
    setStreamId(res.id);
    const began = Date.parse(String(res.startedAt));
    setStartedAtMs(Number.isFinite(began) ? began : Date.now());
    await connect(res.id, true);
  };

  useEffect(() => { void loadAgora().catch(() => undefined); }, []);   // fetch the video SDK in the background

  // The picture can only be put on the page once the live screen is on it
  useEffect(() => {
    if (phase !== 'live' || !videoRef.current) return;
    if (mode === 'host') {
      const video = localTracksRef.current?.[1];
      if (video) video.play(videoRef.current, { fit: videoSource === 'screen' ? 'contain' : 'cover' });
    } else {
      remoteVideoRef.current?.play(videoRef.current, { fit: 'cover' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => { onStateChange?.(phase, streamId); }, [phase, streamId]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (mode === 'view' && stream) void connect(stream.id, false);
    // Runs once, on mount — a viewer session always joins exactly the stream it was opened for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!streamId || phase !== 'live') return;
    let alive = true;
    fetchLiveStreamComments(streamId).then((res) => { if (alive && res.success) setComments(res.comments); });
    const unsubComments = subscribeToLiveStreamComments(streamId, (c) => setComments((prev) => [...prev, c]));
    const unsubHearts = subscribeToLiveStreamHearts(streamId, () => setHeartKey((k) => k + 1));
    return () => { alive = false; unsubComments(); unsubHearts(); };
  }, [streamId, phase]);

  useEffect(() => {
    if (!streamId || phase !== 'live') return;
    const tick = () => fetchLiveStreams().then((res) => {
      const mine = res.streams.find((s) => s.id === streamId);
      if (mine) setViewerCount(mine.viewerCount);
    });
    const stopInterval = setVisibleInterval(tick, 10000);   // rests while the page is hidden
    return () => stopInterval();
  }, [streamId, phase]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [comments.length]);

  const cleanup = useCallback(async () => {
    if (cleanedUpRef.current) return;
    cleanedUpRef.current = true;
    try {
      if (localTracksRef.current) {
        localTracksRef.current[0]?.close();
        localTracksRef.current[1].close();
      }
      await clientRef.current?.leave();
    } catch {
      // best-effort teardown — the view is closing either way
    }
  }, []);

  useEffect(() => () => { void cleanup(); }, [cleanup]);

  // A host has no way to find out an admin ended their stream from the outside — end_live_stream
  // only touches the database row, it can't reach into this tab's own Agora session — so the host's
  // own view listens for that row flipping to 'ended' and tears its broadcast down when it does.
  useEffect(() => {
    if (mode !== 'host' || !streamId || phase !== 'live') return;
    const unsub = subscribeToLiveStreamEnded(streamId, () => {
      setError(startedAtMs && Date.now() - startedAtMs >= LIVE_MAX_MINUTES * 60_000 - 5000 ? 'Your live ended: a live can last 30 minutes at most.' : 'An admin ended your live stream.');
      setPhase('ended');
      void cleanup();
    });
    return unsub;
  }, [mode, streamId, phase, cleanup, startedAtMs]);

  const handleCloseTap = async () => {
    if (mode === 'host' && streamId) {
      await endLiveStream(streamId);
    } else if (streamId) {
      await leaveLiveStream(streamId);
    }
    await cleanup();
    onClose();
  };

  // The confirm dialog's "End Live" button — reached either as the host ending their own stream,
  // or (new) an admin force-ending someone else's while just watching it, so this always ends the
  // stream rather than merely leaving it the way a plain viewer close (handleCloseTap) would.
  const confirmEndStream = async () => {
    if (streamId) await endLiveStream(streamId);
    await cleanup();
    onClose();
  };

  // the 30 minutes: a warning two minutes before, then the host's phone ends the live itself (the database is the safety net for a phone that is gone)
  useEffect(() => {
    if (mode !== 'host' || phase !== 'live' || !startedAtMs) return;
    const now = Date.now();
    const warnIn = startedAtMs + LIVE_WARN_MINUTES * 60_000 - now;
    const stopIn = startedAtMs + LIVE_MAX_MINUTES * 60_000 - now;
    const warn = window.setTimeout(() => setEndsSoon(true), Math.max(0, warnIn));
    const stop = window.setTimeout(() => {
      setError('Your live ended: a live can last 30 minutes at most.');
      void confirmEndStream();
    }, Math.max(0, stopIn));
    return () => { window.clearTimeout(warn); window.clearTimeout(stop); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, phase, startedAtMs, streamId]);

  const handleSendChat = async () => {
    const text = chatInput.trim();
    if (!text || !streamId) return;
    setChatInput('');
    const res = await sendLiveStreamComment(streamId, text);
    if (!res.success) setError(res.error || 'Could not send that message.');
  };

  const handleLike = () => {
    if (!streamId) return;
    setHeartKey((k) => k + 1);
    void likeLiveStream(streamId);
    broadcastLiveStreamHeart(streamId);
  };

  const handleGift = async (amount: number) => {
    if (!streamId) return;
    setGiftSheetOpen(false);
    const res = await giftLiveStream(streamId, amount);
    if (!res.success) setError(res.error || 'Could not send that gift.');
    else showPaymentReceipt(buildPaymentReceipt({ paidFor: 'Live stream gift', amount, transferId: res.transferId }));
  };

  if (phase === 'setup' && isIosStandalonePwa()) {
    return (
      <div className="fixed inset-0 z-50 bg-black media-dark flex flex-col items-center justify-center px-6 gap-4 text-center">
        <button onClick={onClose} className="absolute top-4 right-4 text-white/80"><X className="w-6 h-6" /></button>
        <Camera className="w-10 h-10 text-white/40" />
        <h2 className="text-white text-base font-semibold">Open NOOB in Safari to go live</h2>
        <p className="text-white/60 text-sm max-w-sm">
          iPhone blocks camera/microphone access for apps opened from the home screen icon. Open Safari, go to
          <span className="text-white font-semibold"> {siteOrigin()}</span>, and go live from there instead.
        </p>
      </div>
    );
  }

  if (phase === 'setup') {
    return (
      <div className="fixed inset-0 z-50 bg-black media-dark flex flex-col items-center justify-center px-6 gap-6" data-testid="live-setup">
        <button onClick={onClose} aria-label="Close" className="absolute top-4 right-4 text-white/80 p-2"><X className="w-6 h-6" /></button>
        <span className="w-20 h-20 rounded-full bg-red-600 flex items-center justify-center shadow-[0_10px_30px_-8px_rgba(220,38,38,0.8)]"><Radio className="w-10 h-10 text-white" /></span>
        <div className="text-center">
          <h2 className="text-white text-2xl font-extrabold tracking-tight">Go live</h2>
          <p className="text-white/60 text-sm mt-1.5 max-w-xs">People can watch you right now and write to you while you are live.</p>
        </div>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          placeholder="Add a title (optional)"
          aria-label="Title"
          className="w-full max-w-sm bg-white/10 text-white placeholder-white/40 rounded-2xl px-5 py-4 text-base outline-none focus:ring-2 focus:ring-white/30"
        />
        <div className="w-full max-w-sm grid grid-cols-2 gap-3">
          <button
            onClick={() => setVideoSource('camera')}
            aria-pressed={videoSource === 'camera'}
            className={`flex flex-col items-center justify-center gap-2 py-5 rounded-2xl text-sm font-bold transition active:scale-95 ${videoSource === 'camera' ? 'bg-white text-black' : 'bg-white/10 text-white/75'}`}
          >
            <Camera className="w-7 h-7" /> Camera
          </button>
          <button
            onClick={() => setVideoSource('screen')}
            aria-pressed={videoSource === 'screen'}
            className={`flex flex-col items-center justify-center gap-2 py-5 rounded-2xl text-sm font-bold transition active:scale-95 ${videoSource === 'screen' ? 'bg-white text-black' : 'bg-white/10 text-white/75'}`}
          >
            <MonitorUp className="w-7 h-7" /> Screen
          </button>
        </div>
        {videoSource === 'screen' && (
          <p className="text-white/50 text-xs max-w-sm text-center">Your browser will ask which screen, window or tab to share. Your microphone stays on so you can talk over it.</p>
        )}
        <button onClick={handleGoLive} className="w-full max-w-sm bg-red-600 text-white font-extrabold text-base rounded-2xl py-4 active:scale-95 transition" data-testid="live-start">
          Go live now
        </button>
      </div>
    );
  }

  if (phase === 'connecting') {
    return (
      <div className="fixed inset-0 z-50 bg-black media-dark flex flex-col items-center justify-center gap-3" data-testid="live-connecting">
        <button onClick={() => void handleCloseTap()} className="absolute top-4 right-4 text-white/80" aria-label="Cancel"><X className="w-6 h-6" /></button>
        <div className="w-8 h-8 rounded-full border-2 border-white/20 border-t-white animate-spin" />
        <p className="text-white/70 text-sm">{status || 'Connecting…'}</p>
        <button onClick={() => void handleCloseTap()} className="mt-3 bg-white/10 text-white rounded-full px-6 py-2 text-sm">Cancel</button>
      </div>
    );
  }

  if (phase === 'ended') {
    return (
      <div className="fixed inset-0 z-50 bg-black media-dark flex flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-white text-base" data-testid="live-ended-text">{error || 'This stream has ended.'}</p>
        <div className="mt-2 flex items-center gap-3">
          {mode === 'host' && error && !/30 minutes|admin ended/i.test(error) && (
            <button onClick={() => { cleanedUpRef.current = false; localTracksRef.current = null; clientRef.current = null; setStreamId(undefined); setStartedAtMs(null); setEndsSoon(false); setError(''); setPhase('setup'); }} className="bg-white text-black rounded-full px-6 py-2 text-sm font-bold" data-testid="live-try-again">Try again</button>
          )}
          <button onClick={onClose} className="bg-white/10 text-white rounded-full px-6 py-2 text-sm">Close</button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black media-dark flex items-center justify-center" style={minimized ? { display: 'none' } : undefined} data-testid="live-screen" aria-hidden={minimized}>
      <div className="relative w-full h-full max-h-[860px] max-w-[440px] mx-auto bg-black overflow-hidden">
        <div ref={videoRef} className="absolute inset-0 w-full h-full bg-neutral-950" />
        {mode === 'host' && endsSoon && <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 rounded-full bg-amber-500 text-black text-xs font-bold shadow-lg" role="status" data-testid="live-ends-soon">Your live ends in 2 minutes (30 minutes is the longest)</div>}

        <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between">
          <div className="flex items-center gap-2 bg-black/40 backdrop-blur-sm rounded-full pl-1 pr-3 py-1">
            <AvatarMedia src={hostInfo.avatar} alt={hostInfo.username} className="w-7 h-7 rounded-full object-cover" />
            <span className="text-white text-xs font-semibold">{hostInfo.username}</span>
            <span className="bg-red-600 text-white text-[9px] font-bold px-1.5 rounded-full">LIVE</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-black/40 backdrop-blur-sm rounded-full px-2.5 py-1 text-white text-xs">
              <Users className="w-3.5 h-3.5" /> {viewerCount}
            </div>
            {mode === 'host' && localTracksRef.current?.[0] && (
              <button
                onClick={() => { localTracksRef.current?.[0]?.setEnabled(!micOn); setMicOn((v) => !v); }}
                className="bg-black/40 backdrop-blur-sm rounded-full p-1.5 text-white"
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              </button>
            )}
            {mode === 'host' && onMinimize && (
              <button
                onClick={onMinimize}
                title="Go back to the app — the live keeps going"
                aria-label="Minimize the live"
                data-testid="live-minimize"
                className="bg-black/40 backdrop-blur-sm rounded-full p-1.5 text-white"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            )}
            {mode === 'host' ? (
              <button
                onClick={() => setShowEndConfirm(true)}
                className="flex items-center gap-1 bg-red-600 rounded-full pl-2.5 pr-3 py-1.5 text-white text-xs font-bold"
              >
                <X className="w-3.5 h-3.5" /> End Live
              </button>
            ) : (
              <>
                {/* Force-end this stream, separate from just leaving it — the actual host (watching
                    their own stream from a different session than the one broadcasting it) or an
                    admin moderating someone else's */}
                {mode === 'view' && (isMasterAdmin || hostInfo.id === currentUser.id) && (
                  <button
                    onClick={() => setShowEndConfirm(true)}
                    title="Stop this live stream for everyone"
                    className="flex items-center gap-1 bg-red-600 rounded-full pl-2.5 pr-3 py-1.5 text-white text-xs font-bold"
                  >
                    <X className="w-3.5 h-3.5" /> Stop
                  </button>
                )}
                <button onClick={handleCloseTap} className="bg-black/40 backdrop-blur-sm rounded-full p-1.5 text-white">
                  <X className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="absolute bottom-0 left-0 right-0 z-10 bg-gradient-to-t from-black/80 via-black/30 to-transparent pt-10">
          <div className="max-h-[38vh] overflow-y-auto px-3 pb-2 flex flex-col gap-1.5 no-scrollbar">
            {comments.map((c) => (
              <div key={c.id} className={`text-xs flex items-start gap-1.5 ${c.giftAmount ? 'bg-amber-500/20 rounded-lg px-2 py-1 w-fit' : ''}`}>
                <span className="font-semibold text-white/90">{c.sender.username}</span>
                <span className={c.giftAmount ? 'text-amber-300' : 'text-white/80'}>{c.text}</span>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
          <div className="relative flex items-center gap-2 px-3 pb-4 pt-1">
            <div className="relative flex-1">
              <LikeReactionBurst emoji="❤️" burstKey={heartKey} />
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void handleSendChat(); }}
                maxLength={300}
                placeholder="Say something…"
                className="w-full bg-white/10 text-white placeholder-white/40 rounded-full px-4 py-2 text-sm outline-none"
              />
            </div>
            {mode === 'view' && (
              <>
                <button onClick={handleLike} className="text-white p-2 active:scale-90 transition"><Heart className="w-6 h-6" /></button>
                <button onClick={() => setGiftSheetOpen(true)} className="text-white p-2 active:scale-90 transition"><Gift className="w-6 h-6" /></button>
              </>
            )}
            <button onClick={handleSendChat} className="text-white p-2"><Send className="w-5 h-5" /></button>
          </div>
        </div>

        {giftSheetOpen && (
          <div className="absolute inset-0 z-20 bg-black/60 flex items-end" onClick={() => setGiftSheetOpen(false)}>
            <div className="w-full bg-neutral-900 rounded-t-2xl p-5" onClick={(e) => e.stopPropagation()}>
              <p className="text-white text-sm font-semibold mb-3">Send a gift</p>
              <div className="grid grid-cols-4 gap-2">
                {GIFT_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    onClick={() => void handleGift(amt)}
                    className="flex flex-col items-center gap-1 bg-white/5 rounded-xl py-3 active:scale-95 transition"
                  >
                    <Gift className="w-5 h-5 text-amber-400" />
                    <span className="text-white text-xs font-semibold">{formatNoobPoints(amt)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {showEndConfirm && (
          <div className="absolute inset-0 z-30 bg-black/70 flex items-center justify-center px-6" onClick={() => setShowEndConfirm(false)}>
            <div className="w-full max-w-xs bg-neutral-900 rounded-2xl p-5 text-center" onClick={(e) => e.stopPropagation()}>
              <p className="text-white text-sm font-semibold mb-1">End this live session?</p>
              <p className="text-white/60 text-xs mb-4">Everyone watching will be disconnected.</p>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowEndConfirm(false)}
                  className="flex-1 bg-white/10 text-white rounded-full py-2.5 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void confirmEndStream()}
                  className="flex-1 bg-red-600 text-white rounded-full py-2.5 text-sm font-semibold"
                >
                  End Live
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
