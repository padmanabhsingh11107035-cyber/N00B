import React, { useEffect, useState } from 'react';
import { ArrowLeft, Sparkles, Ticket, Coins, Lock, AlertCircle, CheckCircle2, Users, Search, HeartHandshake, Radio, KeyRound, History, CalendarPlus, CalendarClock, ChevronRight, MonitorUp, PenTool, Video } from 'lucide-react';
import '../Common/igPages.css';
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
    return <div className="igp"><div className="igp-spin"><i />Reconnecting to your meeting…</div></div>;
  }

  if (roomFlow) {
    return (
      <React.Suspense
        fallback={<div className="igp"><div className="igp-spin"><i />Connecting…</div></div>}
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

  const topBar = (title: string, onBack: () => void, extra?: React.ReactNode, sub?: string) => (
    <div className="igp-top">
      <button type="button" onClick={onBack} aria-label="Back" className="igp-ib"><ArrowLeft /></button>
      <h1>{title}{sub && <small>{sub}</small>}</h1>
      {extra}
    </div>
  );
  const errorLine = error ? <p className="igp-err"><AlertCircle />{error}</p> : null;
  const passwordField = (onEnter: () => void) => (
    <label className="igp-field">
      <span className="igp-label">Your password, to confirm</span>
      <span className="igl-pw">
        <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} onKeyDown={(e) => { if (e.key === 'Enter') onEnter(); }} placeholder="Password" autoComplete="current-password" className="igp-input" />
        <button type="button" onClick={() => setShowPassword((v) => !v)}>{showPassword ? 'Hide' : 'Show'}</button>
      </span>
    </label>
  );
  const perks = (
    <ul className="igl-perks">
      <li><Video /><span><b>Go live</b><small>Stream to your followers with chat, likes and gifts.</small></span></li>
      <li><Users /><span><b>Meeting rooms</b><small>Host 30+ people, end-to-end encrypted.</small></span></li>
      <li><MonitorUp /><span><b>Screen share</b><small>Show your screen to everyone in the room.</small></span></li>
      <li><PenTool /><span><b>Whiteboard</b><small>Draw and plan together, live.</small></span></li>
    </ul>
  );

  if (mode === 'history') {
    return (
      <div className="igp" data-testid="lounge-history">
        {topBar('Meeting history', () => setMode('menu'))}
        <div className="igp-body"><div className="igp-wrap" style={{ maxWidth: 680 }}>
          {loadingHistory ? (
            <div className="igp-spin" style={{ padding: '60px 0' }}><i />Loading</div>
          ) : history.length === 0 ? (
            <div className="igp-empty"><span className="igp-empty-ico"><History /></span><h3>No meetings yet</h3><p>Rooms you host or join show up here.</p></div>
          ) : (
            <div style={{ paddingTop: 8 }}>
              {history.map((h) => {
                const duration = formatDuration(h.joinedAt, h.endedAt);
                return (
                  <div key={h.roomId + h.joinedAt} className="igp-row" style={{ paddingTop: 12, paddingBottom: 12, borderBottom: '1px solid var(--igp-line)' }}>
                    <span className="igp-row-av" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{h.role === 'host' ? <Radio style={{ width: 20, height: 20 }} /> : <Users style={{ width: 20, height: 20 }} />}</span>
                    <span className="igp-row-t">
                      <b>{h.title || 'Live Lounge room'}</b>
                      <small>{h.role === 'host' ? 'You hosted' : 'You joined'} · {new Date(h.joinedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small>
                      {(duration || h.roomCode) && <small>{[duration && `${duration} long`, h.roomCode && `Code ${h.roomCode}`].filter(Boolean).join(' · ')}</small>}
                    </span>
                    <span className={`igl-hist-status${h.roomStatus === 'active' ? ' is-live' : ''}`}>{h.roomStatus === 'active' ? 'LIVE' : 'Ended'}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div></div>
      </div>
    );
  }

  if (unlocked || alreadyUnlocked) {
    const acts = [
      { id: 'start', label: 'Start a room', sub: 'Go live with a meeting now', icon: <Radio />, main: true, onClick: () => setSub({ kind: 'form', mode: 'now' }) },
      { id: 'join', label: 'Join with code', sub: 'Enter a meeting code', icon: <KeyRound />, main: false, onClick: () => { setResumeRoomId(undefined); setRoomFlow('join'); } },
      { id: 'schedule', label: 'Schedule', sub: 'Plan a meeting for later', icon: <CalendarPlus />, main: false, onClick: () => setSub({ kind: 'form', mode: 'schedule' }) },
      { id: 'upcoming', label: 'Upcoming', sub: 'Your planned meetings', icon: <CalendarClock />, main: false, onClick: () => setSub({ kind: 'list' }) }
    ];
    return (
      <div className="igp" data-testid="lounge-page">
        {topBar('Live Lounge', onClose, <button type="button" onClick={() => setMode('history')} className="igp-ib" aria-label="Meeting history" title="Meeting history"><History /></button>)}
        <div className="igp-body"><div className="igp-wrap">
          <div className="igp-cols">
            <main>
              <div className="igl-hero">
                <span className="igp-ring"><span className="igp-ring-in"><Sparkles /></span></span>
                <div>
                  <h2>Your Live Lounge</h2>
                  <p>Go live from Create any time, or start and join private meeting rooms here. Unlocked forever.</p>
                  <span className="igl-badge"><Lock />End-to-end encrypted rooms</span>
                </div>
              </div>
              <div className="igl-acts">
                {acts.map((a) => (
                  <button type="button" key={a.id} onClick={a.onClick} className={`igl-act${a.main ? ' is-main' : ''}`} data-testid={`lounge-${a.id}`}>
                    <span>{a.icon}</span><b>{a.label}<small>{a.sub}</small></b>
                  </button>
                ))}
              </div>
              {pendingInvites.length > 0 && (
                <>
                  <div className="igp-head"><h2>Invites</h2><span>{pendingInvites.length}</span></div>
                  {pendingInvites.map((inv) => (
                    <div key={inv.roomId} className="igp-row igl-invite">
                      <span className="igp-ring" style={{ width: 48, height: 48, padding: 2 }}><span className="igp-ring-in" style={{ borderWidth: 2 }}><Video style={{ width: 20, height: 20 }} /></span></span>
                      <span className="igp-row-t"><b>{inv.hostUsername}</b><small>invited you to "{inv.title || 'a Live Room'}"</small></span>
                      <button type="button" className="igp-btn" onClick={() => { setResumeRoomId(inv.roomId); setRoomFlow('join'); }}>Join</button>
                    </div>
                  ))}
                </>
              )}
            </main>
            <aside className="igp-side">
              <div className="igp-card"><h3><Sparkles />What you can do</h3>{perks}</div>
            </aside>
          </div>
        </div></div>
      </div>
    );
  }

  const back = () => { if (mode === 'menu') onClose(); else { setMode('menu'); setError(''); } };
  const title = mode === 'purchase' ? 'Pay with points' : mode === 'coupon' ? 'Use a coupon' : mode === 'ask-friend' ? 'Ask a friend' : 'Live Lounge';
  return (
    <div className="igp" data-testid="lounge-page">
      {topBar(title, back, undefined, mode === 'menu' ? 'Go live + meeting rooms, forever' : undefined)}
      <div className="igp-body"><div className="igp-wrap">
        <div className="igp-cols">
          <main>
            {mode === 'menu' && (
              <>
                <div className="igl-hero">
                  <span className="igp-ring"><span className="igp-ring-in"><Sparkles /></span></span>
                  <div>
                    <h2>Unlock Live Lounge</h2>
                    <p>Go live to your followers and host private meeting rooms with screen share and a whiteboard. Pay once, keep it forever.</p>
                  </div>
                </div>
                <div className="igl-price">
                  <span><b>{formatNoobPoints(LIVE_LOUNGE_PRICE)}</b><small>NOOB Points · you have {formatNoobPoints(balance)}</small></span>
                  <span className="igl-price-tag">One-time</span>
                </div>
                <div className="igp-phone-only" style={{ padding: '22px 16px 0' }}>{perks}</div>
                <div className="igl-opts">
                  <button type="button" className="igl-opt" onClick={() => setMode('purchase')} data-testid="lounge-buy"><span><Coins /></span><span className="igp-row-t"><b>Pay with NOOB Points</b><small>Unlock it now from your balance</small></span><ChevronRight /></button>
                  <button type="button" className="igl-opt" onClick={() => setMode('coupon')} data-testid="lounge-coupon"><span><Ticket /></span><span className="igp-row-t"><b>Use a coupon</b><small>Have a LOUNGE code? Redeem it</small></span><ChevronRight /></button>
                  <button type="button" className="igl-opt" onClick={() => setMode('ask-friend')} data-testid="lounge-ask"><span><HeartHandshake /></span><span className="igp-row-t"><b>Ask a friend to pay</b><small>They approve it from their Wallet</small></span><ChevronRight /></button>
                </div>
              </>
            )}

            {mode === 'purchase' && (
              <div className="igl-form">
                <div className="igl-summary"><span>You pay</span><b>{formatNoobPoints(LIVE_LOUNGE_PRICE)} pts</b></div>
                {balance < LIVE_LOUNGE_PRICE && <p className="igp-err"><AlertCircle />You have {formatNoobPoints(balance)} points. Ask a friend to pay, or use a coupon instead.</p>}
                {passwordField(() => { if (password && !busy) void handlePurchase(); })}
                {errorLine}
                <button type="button" onClick={handlePurchase} disabled={!password || busy || balance < LIVE_LOUNGE_PRICE} className="igp-btn igp-btn--block">{busy ? 'Processing…' : 'Confirm and unlock'}</button>
              </div>
            )}

            {mode === 'coupon' && (
              <div className="igl-form">
                <label className="igp-field">
                  <span className="igp-label">Coupon code</span>
                  <input value={couponCode} onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setError(''); }} placeholder="LOUNGE-XXXXXXXX" autoFocus className="igp-input" style={{ fontWeight: 700, letterSpacing: 1 }} />
                </label>
                {passwordField(() => { if (couponCode.trim() && password && !busy) void handleRedeem(); })}
                {errorLine}
                <button type="button" onClick={handleRedeem} disabled={!couponCode.trim() || !password || busy} className="igp-btn igp-btn--block">{busy ? 'Redeeming…' : 'Redeem coupon'}</button>
              </div>
            )}

            {mode === 'ask-friend' && (askSent ? (
              <div className="igl-done">
                <CheckCircle2 />
                <h3>Request sent to @{friend?.username}</h3>
                <p>They'll see it in their Wallet under Payment requests. Live Lounge unlocks the moment they approve it.</p>
              </div>
            ) : (
              <div className="igl-form">
                {friend ? (
                  <div className="igp-row" style={{ padding: 12, marginBottom: 16, borderRadius: 12, background: 'var(--igp-elev)' }}>
                    <img src={friend.avatar || '/noob-logo-circle.png'} alt="" className="igp-row-av" referrerPolicy="no-referrer" />
                    <span className="igp-row-t"><b>{friend.username}</b><small>{friend.displayName}</small></span>
                    <button type="button" className="igp-btn igp-btn--ghost" onClick={() => setFriend(null)}>Change</button>
                  </div>
                ) : (
                  <>
                    <label className="igp-field" style={{ position: 'relative' }}>
                      <Search style={{ position: 'absolute', left: 12, top: 13, width: 18, height: 18, color: 'var(--igp-faint)' }} />
                      <input value={friendQuery} onChange={(e) => setFriendQuery(e.target.value)} placeholder="Search" autoFocus className="igp-input" style={{ paddingLeft: 38 }} aria-label="Search by username" />
                    </label>
                    <div style={{ maxHeight: 320, overflowY: 'auto', margin: '0 -16px 16px' }}>
                      {candidates.length === 0 ? <p className="igp-note" style={{ textAlign: 'center', padding: 16 }}>No matching people.</p> : candidates.map((u) => (
                        <button type="button" key={u.id} onClick={() => setFriend(u)} className="igp-row">
                          <img src={u.avatar || '/noob-logo-circle.png'} alt="" className="igp-row-av" referrerPolicy="no-referrer" />
                          <span className="igp-row-t"><b>{u.username}</b><small>{u.displayName}</small></span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {errorLine}
                <button type="button" onClick={handleAskFriend} disabled={!friend || busy} className="igp-btn igp-btn--block">{busy ? 'Sending…' : friend ? `Ask @${friend.username} to pay` : 'Pick a friend first'}</button>
              </div>
            ))}
          </main>
          <aside className="igp-side">
            <div className="igp-card"><h3><Sparkles />What you get</h3>{perks}</div>
          </aside>
        </div>
      </div></div>
    </div>
  );
};
