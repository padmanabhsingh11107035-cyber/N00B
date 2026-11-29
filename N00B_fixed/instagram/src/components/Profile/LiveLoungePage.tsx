import React, { useEffect, useState } from 'react';
import { ArrowLeft, Sparkles, Ticket, Coins, Lock, Eye, EyeOff, AlertCircle, CheckCircle2, Users, Search, HeartHandshake, Radio, KeyRound, History, Bell, CalendarPlus, CalendarClock } from 'lucide-react';
import { User } from '../../types';
import { LIVE_LOUNGE_PRICE, purchaseLiveLounge, redeemLiveLoungeCoupon, requestFriendPayment, fetchPendingLiveLoungeInvites, fetchLiveLoungeHistory, fetchLiveLoungeRoomMyStatus } from '../../services/api';
import { readMeeting, clearMeeting } from '../../utils/pageResume';
import type { LiveLoungePendingInvite, LiveLoungeHistoryEntry } from '../../services/api';
import { formatNoobPoints } from '../../utils/formatPoints';
// Agora (plus the virtual-background extension it pulls in) only needs to load once someone actually
// starts/joins a room — bundling it into this page's own chunk made even the plain purchase/menu
// screen slow to open the first time, which looked like tapping "Live Lounge" did nothing for a while.
const LiveLoungeRoomView = React.lazy(() => import('../LiveStream/LiveLoungeRoomView').then((m) => ({ default: m.LiveLoungeRoomView })));
import confetti from 'canvas-confetti';
import { MeetingForm } from './meeting/MeetingForm';
import { MeetingList } from './meeting/MeetingList';
import { MeetingDetails } from './meeting/MeetingDetails';
import type { LiveLoungeMeeting } from '../../services/api';
import { buildPaymentReceipt, showPaymentReceipt } from '../../utils/paymentReceipt';

interface LiveLoungePageProps {
  currentUser: User;
  allUsers: User[];
  onClose: () => void;
  onUserUpdated?: (user: User) => void;
  initialRoomId?: string;
  initialJoinCode?: string;
  // the passcode from a shared link (?liveLounge=CODE&pwd=...)
  initialJoinPasscode?: string;
  // a planned meeting to open (from a notification)
  initialMeetingId?: string;
}

type Sub = { kind: 'form'; mode: 'now' | 'schedule' | 'edit'; existing?: LiveLoungeMeeting } | { kind: 'list' } | { kind: 'details'; id: string; justCreated?: boolean } | null;

type Mode = 'menu' | 'purchase' | 'coupon' | 'ask-friend' | 'history';

export const LiveLoungePage: React.FC<LiveLoungePageProps> = ({ currentUser, allUsers, onClose, onUserUpdated, initialRoomId, initialJoinCode, initialJoinPasscode, initialMeetingId }) => {
  const alreadyUnlocked = !!currentUser.hasLiveLounge;
  const [mode, setMode] = useState<Mode>('menu');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unlocked, setUnlocked] = useState(false);

  // "Ask a friend" step
  const [friendQuery, setFriendQuery] = useState('');
  const [friend, setFriend] = useState<User | null>(null);
  const [askSent, setAskSent] = useState(false);
  const [roomFlow, setRoomFlow] = useState<'host' | 'join' | null>(initialRoomId || initialJoinCode ? 'join' : null);
  // planned meetings: the planning form, the upcoming list, one meeting's page
  const [sub, setSub] = useState<Sub>(initialMeetingId ? { kind: 'details', id: initialMeetingId } : null);
  const [startMeetingId, setStartMeetingId] = useState<string | undefined>();
  const [joinCodePrefill, setJoinCodePrefill] = useState<string | undefined>();
  const [joinPasscode, setJoinPasscode] = useState<string | undefined>(initialJoinPasscode);
  const startMeetingNow = (m: LiveLoungeMeeting) => { setResumeRoomId(undefined); setJoinCodePrefill(undefined); setStartMeetingId(m.id); setSub(null); setRoomFlow('host'); };
  const joinMeeting = (m: LiveLoungeMeeting) => { setResumeRoomId(undefined); setStartMeetingId(undefined); setJoinCodePrefill(m.meetingCode); setJoinPasscode(m.passcode || undefined); setSub(null); setRoomFlow('join'); };
  const [resumeRoomId, setResumeRoomId] = useState<string | undefined>(initialRoomId);
  // Refreshing / reopening the app while in a meeting: go straight back into that meeting (if it is still running and the person has
  // not left it). Checked with the server first so a finished meeting does not flash an "ended" screen.
  const [resumeCheck, setResumeCheck] = useState<'checking' | 'done'>(() => (!initialRoomId && !initialJoinCode && readMeeting(currentUser.id) ? 'checking' : 'done'));
  useEffect(() => {
    if (resumeCheck !== 'checking') return;
    const saved = readMeeting(currentUser.id);
    if (!saved) { setResumeCheck('done'); return; }
    let alive = true;
    fetchLiveLoungeRoomMyStatus(saved.roomId).then((status) => {
      if (!alive) return;
      const stillIn = !!status && status.roomStatus === 'active' && (status.status === 'admitted' || status.status === 'waiting');
      if (stillIn) { setResumeRoomId(saved.roomId); setRoomFlow('join'); }
      else if (status) clearMeeting();   // the meeting ended, or this person left / was removed: nothing to go back to
      setResumeCheck('done');
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [pendingInvites, setPendingInvites] = useState<LiveLoungePendingInvite[]>([]);
  const [history, setHistory] = useState<LiveLoungeHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (alreadyUnlocked && !roomFlow) fetchPendingLiveLoungeInvites().then(setPendingInvites);
  }, [alreadyUnlocked, roomFlow]);

  useEffect(() => {
    if (mode === 'history') { setLoadingHistory(true); fetchLiveLoungeHistory().then((h) => { setHistory(h); setLoadingHistory(false); }); }
  }, [mode]);

  // Duration is this participant's own joinedAt→endedAt span, not a separate stored field — the room
  // never tracks per-participant leave times, so "how long since I joined until the room ended" is the
  // most honest number available without a new column.
  const formatDuration = (joinedAt: string, endedAt?: string) => {
    if (!endedAt) return null;
    const ms = new Date(endedAt).getTime() - new Date(joinedAt).getTime();
    if (!Number.isFinite(ms) || ms <= 0) return null;
    const totalMinutes = Math.round(ms / 60000);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const balance = currentUser.noobPoints || 0;
  const candidates = allUsers
    .filter((u) => u.id !== currentUser.id && !u.isAi)
    .filter((u) => (friendQuery.trim() ? u.username.toLowerCase().includes(friendQuery.trim().toLowerCase()) : true))
    .slice(0, 30);

  const handlePurchase = async () => {
    if (!password || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await purchaseLiveLounge(password);
      if (res.success && res.user) {
        onUserUpdated?.(res.user);
        confetti({ particleCount: 80, spread: 90, origin: { y: 0.5 } });
        setUnlocked(true);
        showPaymentReceipt(buildPaymentReceipt({ paidFor: 'NOOB Live Lounge (unlock)', amount: LIVE_LOUNGE_PRICE }));
      } else {
        setError(res.error || 'Could not complete the purchase.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRedeem = async () => {
    if (!couponCode.trim() || !password || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await redeemLiveLoungeCoupon(couponCode.trim(), password);
      if (res.success && res.user) {
        onUserUpdated?.(res.user);
        confetti({ particleCount: 80, spread: 90, origin: { y: 0.5 } });
        setUnlocked(true);
      } else {
        setError(res.error || 'Could not redeem that coupon.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAskFriend = async () => {
    if (!friend || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await requestFriendPayment(friend.id, 'live_lounge');
      if (res.success) {
        setAskSent(true);
      } else {
        setError(res.error || 'Could not send that request.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (resumeCheck === 'checking') {
    return (
      <div className="fixed inset-0 z-50 bg-zinc-950 flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-white/20 border-t-purple-400 animate-spin" />
        <p className="text-white/70 text-sm">Reconnecting to your meeting…</p>
      </div>
    );
  }

  if (roomFlow) {
    return (
      <React.Suspense
        fallback={
          <div className="fixed inset-0 z-50 bg-zinc-950 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-white/20 border-t-purple-400 animate-spin" />
            <p className="text-white/70 text-sm">Connecting…</p>
          </div>
        }
      >
        <LiveLoungeRoomView
          currentUser={currentUser}
          mode={roomFlow}
          allUsers={allUsers}
          initialRoomId={resumeRoomId}
          initialJoinCode={resumeRoomId ? undefined : joinCodePrefill || initialJoinCode}
          initialPasscode={joinPasscode}
          startMeetingId={startMeetingId}
          onClose={() => { setRoomFlow(null); setResumeRoomId(undefined); setStartMeetingId(undefined); setJoinCodePrefill(undefined); setJoinPasscode(undefined); }}
        />
      </React.Suspense>
    );
  }

  if (sub?.kind === 'form') {
    return (
      <MeetingForm
        currentUser={currentUser}
        allUsers={allUsers}
        mode={sub.mode}
        existing={sub.existing}
        onClose={() => setSub(sub.mode === 'edit' && sub.existing ? { kind: 'details', id: sub.existing.id } : null)}
        onDone={(meeting, action) => (action === 'start' ? startMeetingNow(meeting) : setSub({ kind: 'details', id: meeting.id, justCreated: sub.mode !== 'edit' }))}
        onLegacyStart={() => { setResumeRoomId(undefined); setStartMeetingId(undefined); setSub(null); setRoomFlow('host'); }}
      />
    );
  }
  if (sub?.kind === 'list') {
    return (
      <MeetingList
        currentUser={currentUser}
        allUsers={allUsers}
        onBack={() => setSub(null)}
        onOpen={(m) => setSub({ kind: 'details', id: m.id })}
        onStart={startMeetingNow}
        onJoin={joinMeeting}
        onSchedule={() => setSub({ kind: 'form', mode: 'schedule' })}
      />
    );
  }
  if (sub?.kind === 'details') {
    return (
      <MeetingDetails
        key={sub.id}
        meetingId={sub.id}
        currentUser={currentUser}
        allUsers={allUsers}
        justCreated={sub.justCreated}
        onBack={() => setSub({ kind: 'list' })}
        onStart={startMeetingNow}
        onJoin={joinMeeting}
        onEdit={(m) => setSub({ kind: 'form', mode: 'edit', existing: m })}
      />
    );
  }

  if (mode === 'history') {
    return (
      <div className="fixed inset-0 z-50 bg-zinc-950 flex flex-col">
        <div className="shrink-0 flex items-center gap-3 px-4 py-3 border-b border-zinc-800">
          <button onClick={() => setMode('menu')} aria-label="Back" className="p-2 -ml-2 rounded-full hover:bg-zinc-900 text-white cursor-pointer"><ArrowLeft className="w-5 h-5" /></button>
          <h2 className="text-sm font-bold text-white">Meeting history</h2>
        </div>
        <div className="flex-1 overflow-y-auto p-4 max-w-lg w-full mx-auto space-y-2">
          {loadingHistory ? (
            <p className="text-xs text-zinc-500 text-center py-8">Loading…</p>
          ) : history.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-8">No Live Lounge rooms hosted or joined yet.</p>
          ) : (
            history.map((h) => {
              const duration = formatDuration(h.joinedAt, h.endedAt);
              return (
                <div key={h.roomId + h.joinedAt} className="p-3 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{h.title || 'Live Lounge room'}</p>
                    <p className="text-[10px] text-zinc-500">{h.role === 'host' ? 'You hosted' : 'You joined'} · {new Date(h.joinedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
                    {duration && <p className="text-[10px] text-zinc-600">Duration: {duration}</p>}
                    {h.roomCode && <p className="text-[10px] text-zinc-600 font-mono">Code: {h.roomCode}</p>}
                  </div>
                  <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 ${h.roomStatus === 'active' ? 'bg-emerald-500/20 text-noob' : 'bg-zinc-800 text-zinc-400'}`}>
                    {h.roomStatus === 'active' ? 'Live' : 'Ended'}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  if (unlocked || alreadyUnlocked) {
    return (
      <div className="fixed inset-0 z-50 bg-zinc-950 flex flex-col items-center justify-center px-6 text-center gap-4">
        <button onClick={onClose} className="absolute top-4 left-4 text-zinc-400 hover:text-white p-2"><ArrowLeft className="w-5 h-5" /></button>
        <button
          onClick={() => setMode('history')}
          className="absolute top-4 right-4 flex items-center gap-1.5 text-zinc-400 hover:text-white px-3 py-2 rounded-xl hover:bg-white/5 text-xs font-bold"
        >
          <History className="w-4 h-4" /> History
        </button>
        <div className="w-16 h-16 rounded-full bg-purple-500/15 border border-purple-500/40 flex items-center justify-center">
          <Sparkles className="w-8 h-8 text-purple-400" />
        </div>
        <h2 className="text-white text-lg font-bold">NOOB Live Lounge is unlocked!</h2>
        <p className="text-zinc-400 text-xs max-w-xs">
          Go live from the + page any time, or start/join a Live Lounge meeting room below — this unlock is forever, so you won't need to pay again.
        </p>
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-purple-500/10 border border-purple-500/30">
          <Lock className="w-3 h-3 text-purple-300" />
          <span className="text-[11px] font-semibold text-purple-200">Create your end-to-end encrypted, private meeting room</span>
        </div>
        {pendingInvites.length > 0 && (
          <div className="w-full max-w-sm space-y-2">
            {pendingInvites.map((inv) => (
              <button
                key={inv.roomId}
                onClick={() => { setResumeRoomId(inv.roomId); setRoomFlow('join'); }}
                className="w-full flex items-center gap-2 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-left animate-pulse"
              >
                <Bell className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="flex-1 text-xs text-amber-300"><b>@{inv.hostUsername}</b> invited you to "{inv.title || 'a Live Room'}"</span>
                <span className="text-[10px] font-bold text-amber-300">Join →</span>
              </button>
            ))}
          </div>
        )}
        <div className="w-full max-w-sm grid grid-cols-2 gap-3 mt-2">
          <button onClick={() => setSub({ kind: 'form', mode: 'now' })} className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-purple-500/15 border border-purple-500/30">
            <Radio className="w-5 h-5 text-purple-300" />
            <span className="text-xs font-bold text-white">Start a Room</span>
          </button>
          <button onClick={() => { setResumeRoomId(undefined); setRoomFlow('join'); }} className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-zinc-900 border border-zinc-800">
            <KeyRound className="w-5 h-5 text-zinc-300" />
            <span className="text-xs font-bold text-white">Join with Code</span>
          </button>
          <button onClick={() => setSub({ kind: 'form', mode: 'schedule' })} className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-zinc-900 border border-zinc-800">
            <CalendarPlus className="w-5 h-5 text-zinc-300" />
            <span className="text-xs font-bold text-white">Schedule a Meeting</span>
          </button>
          <button onClick={() => setSub({ kind: 'list' })} className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-zinc-900 border border-zinc-800">
            <CalendarClock className="w-5 h-5 text-zinc-300" />
            <span className="text-xs font-bold text-white">Upcoming meetings</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950 flex flex-col animate-in fade-in duration-150">
      <div className="shrink-0 flex items-center gap-3 px-4 py-3 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur-sm">
        <button
          onClick={() => (mode === 'menu' ? onClose() : setMode('menu'))}
          aria-label="Go back"
          className="p-2 -ml-2 rounded-full hover:bg-zinc-900 text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h2 className="text-sm font-bold text-white">NOOB Live Lounge</h2>
          <p className="text-[10px] text-zinc-500">Unlock Go Live + the Live Lounge meeting room, forever</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 max-w-lg w-full mx-auto space-y-5">
        {mode === 'menu' && (
          <>
            <div className="rounded-2xl bg-gradient-to-br from-purple-600/15 via-fuchsia-600/10 to-zinc-900 border border-purple-500/30 p-5">
              <Sparkles className="w-7 h-7 text-purple-400 mb-2" />
              <p className="text-white text-base font-bold">One-time unlock, yours forever</p>
              <p className="text-zinc-400 text-xs mt-1">
                Go live to your followers with real-time chat, likes &amp; gifts — plus the Live Lounge meeting room (host up to 30+ people, screen share, whiteboard).
              </p>
              <p className="text-2xl font-black text-white mt-3">{formatNoobPoints(LIVE_LOUNGE_PRICE)} <span className="text-xs font-bold text-zinc-400">NOOB Points</span></p>
              <p className="text-[10px] text-zinc-500 mt-0.5">Your balance: {formatNoobPoints(balance)} pts</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setMode('purchase')}
                className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-noob/10 hover:bg-noob/15 border border-noob/30 transition-colors cursor-pointer"
              >
                <Coins className="w-6 h-6 text-noob" />
                <span className="text-xs font-bold text-white">Pay &amp; Purchase</span>
              </button>
              <button
                onClick={() => setMode('coupon')}
                className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-blue-500/10 hover:bg-blue-500/15 border border-blue-500/30 transition-colors cursor-pointer"
              >
                <Ticket className="w-6 h-6 text-blue-400" />
                <span className="text-xs font-bold text-white">Use a Coupon</span>
              </button>
            </div>

            <button
              onClick={() => setMode('ask-friend')}
              className="w-full p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center gap-3 transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                <HeartHandshake className="w-4 h-4" />
              </div>
              <div className="text-left">
                <span className="text-xs font-bold text-white block">Ask a friend to pay</span>
                <span className="text-[10px] text-zinc-400 block">They approve it from their Wallet — you get Live Lounge free</span>
              </div>
            </button>
          </>
        )}

        {mode === 'purchase' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 rounded-xl bg-zinc-900 border border-zinc-800">
              <span className="text-xs text-zinc-400">You'll pay</span>
              <span className="text-white font-black">{formatNoobPoints(LIVE_LOUNGE_PRICE)} pts</span>
            </div>
            {balance < LIVE_LOUNGE_PRICE && (
              <p className="text-[11px] text-amber-400 flex items-center gap-1.5 bg-amber-950/30 border border-amber-900/40 rounded-xl p-2.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> You only have {formatNoobPoints(balance)} points — try "Ask a friend to pay" instead, or use a coupon.
              </p>
            )}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <Lock className="w-3 h-3" /> Password to confirm
                </label>
                <button type="button" onClick={() => setShowPassword((v) => !v)} className="text-[10px] font-bold text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer">
                  {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />} {showPassword ? 'HIDE' : 'SHOW'}
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter' && password && !busy) handlePurchase(); }}
                placeholder="Password"
                autoFocus
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-3 text-lg tracking-widest text-white placeholder:text-sm placeholder:tracking-normal placeholder:text-zinc-600 focus:outline-none focus:border-noob/60"
              />
            </div>
            {error && <p className="text-[11px] text-rose-400 flex items-center gap-1.5 bg-rose-950/30 border border-rose-900/40 rounded-xl p-2.5"><AlertCircle className="w-3.5 h-3.5 shrink-0" /> {error}</p>}
            <button
              onClick={handlePurchase}
              disabled={!password || busy || balance < LIVE_LOUNGE_PRICE}
              className="w-full py-3 rounded-xl bg-noob text-black font-bold text-sm disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {busy ? 'Processing…' : 'Confirm & Unlock'}
            </button>
          </div>
        )}

        {mode === 'coupon' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider block">Coupon code</label>
              <input
                value={couponCode}
                onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setError(''); }}
                placeholder="LOUNGE-XXXXXXXX"
                autoFocus
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-3 text-sm font-bold tracking-wider text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500/60"
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <Lock className="w-3 h-3" /> Password to confirm
                </label>
                <button type="button" onClick={() => setShowPassword((v) => !v)} className="text-[10px] font-bold text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer">
                  {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />} {showPassword ? 'HIDE' : 'SHOW'}
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter' && couponCode.trim() && password && !busy) handleRedeem(); }}
                placeholder="Password"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-3 text-lg tracking-widest text-white placeholder:text-sm placeholder:tracking-normal placeholder:text-zinc-600 focus:outline-none focus:border-blue-500/60"
              />
            </div>
            {error && <p className="text-[11px] text-rose-400 flex items-center gap-1.5 bg-rose-950/30 border border-rose-900/40 rounded-xl p-2.5"><AlertCircle className="w-3.5 h-3.5 shrink-0" /> {error}</p>}
            <button
              onClick={handleRedeem}
              disabled={!couponCode.trim() || !password || busy}
              className="w-full py-3 rounded-xl bg-blue-500 text-white font-bold text-sm disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {busy ? 'Redeeming…' : 'Redeem Coupon'}
            </button>
          </div>
        )}

        {mode === 'ask-friend' && (
          askSent ? (
            <div className="flex flex-col items-center text-center gap-3 py-8">
              <CheckCircle2 className="w-10 h-10 text-noob" />
              <p className="text-white text-sm font-bold">Request sent to @{friend?.username}</p>
              <p className="text-zinc-400 text-xs max-w-xs">They'll see it in their Wallet's Payment Requests. Live Lounge unlocks the moment they approve it.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {friend ? (
                <div className="flex items-center gap-3 p-3 bg-zinc-900 border border-amber-500/40 rounded-2xl">
                  <img src={friend.avatar || '/noob-logo-circle.png'} alt={friend.username} className="w-10 h-10 rounded-full object-cover border border-zinc-700" referrerPolicy="no-referrer" />
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-bold text-white block truncate">{friend.displayName}</span>
                    <span className="text-[10px] text-zinc-400 block truncate">@{friend.username}</span>
                  </div>
                  <button onClick={() => setFriend(null)} className="text-[11px] font-bold text-zinc-400 hover:text-white px-2 py-1 cursor-pointer">Change</button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2">
                    <Search className="w-4 h-4 text-zinc-500 shrink-0" />
                    <input
                      value={friendQuery}
                      onChange={(e) => setFriendQuery(e.target.value)}
                      placeholder="Search by username"
                      autoFocus
                      className="flex-1 bg-transparent text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>
                  <div className="max-h-56 overflow-y-auto rounded-xl border border-zinc-900 divide-y divide-zinc-900">
                    {candidates.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-4 text-center">No matching users.</p>
                    ) : (
                      candidates.map((u) => (
                        <button key={u.id} onClick={() => setFriend(u)} className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-zinc-900 transition-colors cursor-pointer text-left">
                          <img src={u.avatar || '/noob-logo-circle.png'} alt={u.username} className="w-9 h-9 rounded-full object-cover border border-zinc-800" referrerPolicy="no-referrer" />
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-white block truncate">{u.displayName}</span>
                            <span className="text-[10px] text-zinc-500 block truncate">@{u.username}</span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </>
              )}
              {error && <p className="text-[11px] text-rose-400 flex items-center gap-1.5 bg-rose-950/30 border border-rose-900/40 rounded-xl p-2.5"><AlertCircle className="w-3.5 h-3.5 shrink-0" /> {error}</p>}
              <button
                onClick={handleAskFriend}
                disabled={!friend || busy}
                className="w-full py-3 rounded-xl bg-amber-500 text-black font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Users className="w-4 h-4" /> {busy ? 'Sending…' : friend ? `Ask @${friend.username} to pay` : 'Ask a friend to pay'}
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );
};
