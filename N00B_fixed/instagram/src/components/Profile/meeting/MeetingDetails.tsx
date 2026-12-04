import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bell, Calendar, Check, Copy, Download, Eye, EyeOff, Link2, Pencil, Play, Plus, Repeat, Search, Send, Trash2, Users, X, Lock, Hash, KeyRound, DoorOpen, ClipboardCheck } from 'lucide-react';
import '../../Common/igPages.css';
import type { User } from '../../../types';
import {
  fetchLiveLoungeMeetingDetails, cancelLiveLoungeMeeting, inviteToLiveLoungeMeeting, reviewLiveLoungeRegistration, registerForLiveLoungeMeeting,
  setLiveLoungeRoomLocked, type LiveLoungeMeeting
} from '../../../services/api';
import {
  formatInZone, formatMeetingId, formatDuration, recurrenceText, joinUrl, invitationText, buildIcs, googleCalendarUrl, outlookCalendarUrl, defaultTimeZone
} from '../../../utils/meetingCalendar';

// One meeting in full: its ID, link, passcode and invitation; actions (start, invite, add to calendar, edit, cancel); and for the host
// the guest list and who registered.

interface MeetingDetailsProps {
  meetingId: string;
  currentUser: User;
  allUsers: User[];
  onBack: () => void;
  onStart: (meeting: LiveLoungeMeeting) => void;
  onJoin: (meeting: LiveLoungeMeeting) => void;
  onEdit: (meeting: LiveLoungeMeeting) => void;
  // set right after a meeting was planned: shows a "your meeting is ready" banner
  justCreated?: boolean;
}

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-start justify-between gap-3 py-2.5 border-b border-zinc-800/70 last:border-0">
    <span className="text-[11px] text-zinc-500 font-semibold shrink-0">{label}</span>
    <span className="text-xs text-white text-right min-w-0 break-words">{children}</span>
  </div>
);

export const MeetingDetails: React.FC<MeetingDetailsProps> = ({ meetingId, currentUser, allUsers, onBack, onStart, onJoin, onEdit, justCreated }) => {
  const [meeting, setMeeting] = useState<LiveLoungeMeeting | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [inviteQuery, setInviteQuery] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [regNote, setRegNote] = useState('');

  const load = useCallback(async () => {
    const res = await fetchLiveLoungeMeetingDetails(meetingId);
    if (res.success && res.meeting) { setMeeting(res.meeting); setError(''); }
    else setError(res.error || 'Could not open that meeting.');
    setLoading(false);
  }, [meetingId]);
  useEffect(() => { void load(); }, [load]);

  const flash = (what: string) => { setCopied(what); setTimeout(() => setCopied(''), 1800); };
  const copy = async (what: string, text: string) => { if (await copyText(text)) flash(what); };

  const candidates = useMemo(() => {
    if (!meeting) return [];
    const q = inviteQuery.trim().toLowerCase();
    const have = new Set((meeting.invitees || []).map((i) => i.userId));
    return allUsers
      .filter((u) => u.id !== meeting.hostId && u.id !== currentUser.id && !u.isAi && !have.has(u.id))
      .filter((u) => !q || u.username.toLowerCase().includes(q))
      .slice(0, 10);
  }, [allUsers, inviteQuery, meeting, currentUser.id]);

  if (loading) return <div className="igp"><div className="igp-spin"><i />Opening the meeting…</div></div>;
  if (!meeting) {
    return (
      <div className="igp">
        <div className="igp-top"><button type="button" onClick={onBack} aria-label="Back" className="igp-ib"><ArrowLeft /></button><h1>Meeting</h1></div>
        <div className="igp-empty"><span className="igp-empty-ico"><Calendar /></span><h3>Not found</h3><p>{error || 'That meeting was not found.'}</p><button type="button" onClick={onBack} className="igp-btn" style={{ marginTop: 6 }}>Back</button></div>
      </div>
    );
  }

  const m = meeting;
  const manage = !!m.canManage;
  const live = !!m.liveRoomId;
  const next = m.nextOccurrence || m.scheduledFor;
  const calendarM = { ...m, scheduledFor: next };
  const myZone = defaultTimeZone();
  const url = joinUrl({ meetingCode: m.meetingCode, passcode: m.includePasscodeInInvite ? m.passcode : null });
  const invite = invitationText(m);
  const cancelled = m.status === 'cancelled';

  const doInvite = async (ids: string[], resend = false) => {
    setBusy('invite'); setNote('');
    const res = await inviteToLiveLoungeMeeting(m.id, ids, resend);
    setBusy('');
    if (res.success) { setNote(resend ? `Sent to ${res.sent ?? 0} people.` : 'Invitation sent.'); setInviteQuery(''); await load(); }
    else setNote(res.error || 'Could not send the invitations.');
  };
  const doCancel = async (occurrenceOnly: boolean) => {
    setBusy('cancel');
    const res = await cancelLiveLoungeMeeting(m.id, occurrenceOnly ? next : undefined);
    setBusy('');
    if (res.success) { setCancelOpen(false); if (occurrenceOnly) await load(); else onBack(); }
    else setNote(res.error || 'Could not cancel.');
  };
  const doReview = async (userId: string, approve: boolean) => {
    setBusy('review');
    await reviewLiveLoungeRegistration(m.id, userId, approve);
    setBusy('');
    await load();
  };
  const doRegister = async () => {
    setBusy('register'); setNote('');
    const res = await registerForLiveLoungeMeeting(m.meetingCode, regNote);
    setBusy('');
    setNote(res.success ? (res.status === 'approved' ? 'You are registered. You can join when it starts.' : 'Registered. The host will approve you.') : res.error || 'Could not register.');
    await load();
  };
  const downloadIcs = () => {
    const blob = new Blob([buildIcs(calendarM)], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${m.title.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 40) || 'meeting'}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const nd = new Date(next);
  const tileMon = new Intl.DateTimeFormat('en-GB', { timeZone: m.timezone, month: 'short' }).format(nd);
  const tileDay = new Intl.DateTimeFormat('en-GB', { timeZone: m.timezone, day: 'numeric' }).format(nd);
  const invitees = m.invitees || [];
  const joinedCount = invitees.filter((i) => i.joined).length;
  const copiedLabel = copied === 'id' ? 'Meeting ID' : copied === 'pass' ? 'Passcode' : copied === 'link' ? 'Join link' : 'Invitation';
  const rules = [
    m.restrictUsers ? 'Only invited people' : '', m.restrictDomains ? `E-mails: ${(m.allowedDomains || []).join(', ')}` : '', m.joinBeforeHost ? 'Can join before the host' : '',
    m.autoLock ? 'Locks when everyone invited has joined' : '', m.chatEnabled ? 'Chat on' : 'Chat off', m.hostOnlyScreenShare ? 'Only the host shares the screen' : ''
  ].filter(Boolean);

  const hostBlock = manage && !cancelled ? (
    <div>
      <div className="igm-side-card">
        <p className="igm-gl" style={{ marginTop: 14 }}>People <small>{invitees.length} invited</small></p>
        <div className="igm-btns" style={{ padding: '0 0 10px' }}>
          <button type="button" onClick={() => setShowInvite((v) => !v)} className="igp-btn"><Plus />Invite</button>
          <button type="button" onClick={() => doInvite([], true)} disabled={busy === 'invite' || !invitees.length} className="igp-btn igp-btn--ghost"><Send />Send again</button>
        </div>
        {showInvite && (
          <div style={{ marginBottom: 10 }}>
            <div className="igm-search">
              <Search />
              <input value={inviteQuery} onChange={(e) => setInviteQuery(e.target.value)} placeholder="Search people by username" className="igp-input" autoFocus />
            </div>
            {inviteQuery.trim() && (
              <div className="igm-results">
                {candidates.length === 0 ? <p className="igp-note" style={{ padding: 14, textAlign: 'center', margin: 0 }}>No one found.</p> : candidates.map((u) => (
                  <button key={u.id} type="button" onClick={() => doInvite([u.id])} className="igp-row">
                    <img src={u.avatar || '/noob-logo-circle.png'} alt="" loading="lazy" className="igp-row-av" />
                    <span className="igp-row-t"><b>{u.username}</b>{u.displayName && <small>{u.displayName}</small>}</span>
                    <span className="igm-add">Send</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {invitees.length === 0 ? (
          <p className="igp-note" style={{ margin: '0 0 12px' }}>No one is invited yet. Share the invitation message or add people above.</p>
        ) : invitees.map((i) => (
          <div key={i.userId} className="igp-row" style={{ paddingLeft: 0, paddingRight: 0 }}>
            <img src={i.avatar || '/noob-logo-circle.png'} alt="" loading="lazy" className="igp-row-av" />
            <span className="igp-row-t"><b>{i.username}</b></span>
            {i.registration && <span className="igm-st is-warn">{i.registration}</span>}
            <span className={`igm-st${i.joined ? ' is-on' : ''}`}>{i.joined ? 'Joined' : 'Invited'}</span>
          </div>
        ))}
      </div>

      {m.registrationRequired && (
        <div className="igm-side-card">
          <p className="igm-gl" style={{ marginTop: 14 }}>Registrations <small>{(m.registrations || []).length}</small></p>
          {(m.registrations || []).length === 0 && <p className="igp-note" style={{ margin: '0 0 12px' }}>No one has registered yet.</p>}
          {(m.registrations || []).map((r) => (
            <div key={r.userId} className="igp-row" style={{ paddingLeft: 0, paddingRight: 0, alignItems: 'flex-start' }}>
              <img src={r.avatar || '/noob-logo-circle.png'} alt="" loading="lazy" className="igp-row-av" />
              <span className="igp-row-t"><b>{r.username} <span className="igm-st">{r.status}</span></b>{r.note && <small style={{ whiteSpace: 'normal' }}>{r.note}</small>}</span>
              {r.status === 'pending' && (
                <span style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={() => doReview(r.userId, true)} disabled={busy === 'review'} aria-label="Approve" className="igm-ok is-yes"><Check /></button>
                  <button type="button" onClick={() => doReview(r.userId, false)} disabled={busy === 'review'} aria-label="Decline" className="igm-ok is-no"><X /></button>
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {(m.breakoutEnabled && m.breakoutRooms.length > 0) && (
        <div className="igm-side-card">
          <p className="igm-gl" style={{ marginTop: 14 }}>Breakout rooms <small>planned</small></p>
          {m.breakoutRooms.map((b, i) => (
            <p key={i} className="igm-plan" style={{ paddingLeft: 0, paddingRight: 0, margin: '0 0 6px' }}><b>{b.name}</b>: {b.members.length ? b.members.map((id) => '@' + (invitees.find((x) => x.userId === id)?.username || '…')).join(', ') : 'no one yet'}</p>
          ))}
        </div>
      )}
      {m.interpretation.length > 0 && (
        <div className="igm-side-card">
          <p className="igm-gl" style={{ marginTop: 14 }}>Interpretation <small>planned</small></p>
          {m.interpretation.map((it, i) => (
            <p key={i} className="igm-plan" style={{ paddingLeft: 0, paddingRight: 0, margin: '0 0 6px' }}><b>{it.language}</b>{it.interpreterId ? ` — @${invitees.find((x) => x.userId === it.interpreterId)?.username || '…'}` : ''}</p>
          ))}
        </div>
      )}

      <div className="igm-side-card">
        <p className="igm-gl" style={{ marginTop: 14 }}>Rules of this meeting</p>
        <div className="igm-chips">{rules.map((t) => <span key={t} className="igm-tag">{t}</span>)}</div>
        {live && (
          <button type="button" onClick={async () => { await setLiveLoungeRoomLocked(m.liveRoomId as string, true); setNote('The running meeting is locked. Nobody new can join. You can unlock it inside the meeting.'); }} className="igp-btn igp-btn--ghost" style={{ marginBottom: 12 }}><Lock />Lock the running meeting</button>
        )}
      </div>

      <div className="igm-danger">
        {!cancelOpen ? (
          <button type="button" onClick={() => setCancelOpen(true)} className="igm-del"><Trash2 /> Cancel or delete this meeting</button>
        ) : (
          <div>
            <p className="igp-note" style={{ margin: '0 0 4px', color: 'var(--igp-sub)' }}>People you invited are told. This cannot be undone.</p>
            {m.recurrence !== 'none' && <button type="button" onClick={() => doCancel(true)} disabled={busy === 'cancel'} className="igp-btn igp-btn--ghost igp-btn--block">Cancel only the one on {formatInZone(next, m.timezone, false)}</button>}
            <button type="button" onClick={() => doCancel(false)} disabled={busy === 'cancel'} className="igp-btn igp-btn--red igp-btn--block">{m.recurrence !== 'none' ? 'Cancel the whole series' : 'Cancel the meeting'}</button>
            <button type="button" onClick={() => setCancelOpen(false)} className="igp-btn igp-btn--ghost igp-btn--block">Keep it</button>
          </div>
        )}
      </div>
    </div>
  ) : null;

  return (
    <div className="igp igm" data-testid="meeting-details">
      <div className="igp-top">
        <button type="button" onClick={onBack} aria-label="Back" className="igp-ib"><ArrowLeft /></button>
        <h1>Meeting<small>{m.isHost ? 'You host' : `Hosted by @${m.hostUsername}`}</small></h1>
        {manage && !cancelled && <button type="button" onClick={() => onEdit(m)} className="igp-ib" aria-label="Edit meeting" title="Edit meeting"><Pencil /></button>}
      </div>

      <div className="igp-body"><div className="igp-wrap"><div className="igp-cols">
        <main>
          {justCreated && !cancelled && <div className="igm-banner is-ok"><Check /><span>Your meeting is ready. Copy the invitation, add it to your calendar, or send it to the people you invited.</span></div>}
          {cancelled && <div className="igm-banner is-bad"><X /><span>This meeting was cancelled.</span></div>}

          {/* a profile-like header: the date, then three counts */}
          <div className="igm-dh">
            <span className={`igm-date${live ? ' is-live' : ''}`}><small>{live ? 'Live' : tileMon}</small><b>{tileDay}</b></span>
            <div className="igm-counts">
              <span><b>{formatDuration(m.durationMinutes)}</b><small>Length</small></span>
              <span><b>{invitees.length}</b><small>Invited</small></span>
              <span><b>{joinedCount}</b><small>Joined</small></span>
            </div>
          </div>
          <div className="igm-dtitle">
            <h2>{m.title}{live && <span className="igm-live">LIVE</span>}</h2>
            {m.description && <p>{m.description}</p>}
            {m.recurrence !== 'none' && <span className="igm-rec"><Repeat /> {recurrenceText(m)}</span>}
          </div>

          {!cancelled && (
            <div className="igm-btns">
              {m.isHost ? (
                <button type="button" onClick={() => onStart(m)} className="igp-btn"><Play className="fill-current" />{live ? 'Rejoin' : 'Start meeting'}</button>
              ) : (
                <button type="button" onClick={() => onJoin(m)} className="igp-btn"><Users />Join</button>
              )}
              <button type="button" onClick={() => copy('invite', invite)} className="igp-btn igp-btn--ghost"><Copy />Copy invitation</button>
              <button type="button" onClick={() => setCalOpen((v) => !v)} className="igp-btn igp-btn--ghost is-icon" aria-label="Add to calendar" title="Add to calendar" aria-expanded={calOpen}><Calendar /></button>
            </div>
          )}

          {calOpen && !cancelled && (
            <div className="igm-cal">
              <a href={googleCalendarUrl(calendarM)} target="_blank" data-no-inapp rel="noreferrer">Google</a>
              <a href={outlookCalendarUrl(calendarM)} target="_blank" data-no-inapp rel="noreferrer">Outlook</a>
              <button type="button" onClick={downloadIcs}><Download /> .ics file</button>
              <p className="igp-note">The .ics file works with Apple Calendar and most calendar apps.</p>
            </div>
          )}
          {copied && <div className="igm-banner is-ok" style={{ marginTop: 0, marginBottom: 12 }}><Check /><span>{copiedLabel} copied.</span></div>}

          <ul className="igm-info">
            <li><Calendar /><span><small>When</small><b>{formatInZone(next, m.timezone)}</b>{m.timezone !== myZone && <small>Your time: {formatInZone(next, myZone)}</small>}</span></li>
            <li><Users /><span><small>Host</small><b>@{m.hostUsername}</b></span></li>
            <li><Hash /><span><small>Meeting ID{m.usesPersonalId ? ' · Personal ID' : ''}</small><b className="igm-mono">{formatMeetingId(m.meetingCode)}</b></span><button type="button" onClick={() => copy('id', formatMeetingId(m.meetingCode))} aria-label="Copy Meeting ID" className="igm-mini"><Copy /></button></li>
            {m.hasPasscode && (
              <li><KeyRound /><span><small>Passcode</small><b className="igm-mono">{m.passcode ? (showPass ? m.passcode : '••••••') : 'Set by the host'}</b></span>
                {m.passcode && (
                  <div>
                    <button type="button" onClick={() => setShowPass((v) => !v)} aria-label={showPass ? 'Hide passcode' : 'Show passcode'} className="igm-mini">{showPass ? <EyeOff /> : <Eye />}</button>
                    <button type="button" onClick={() => copy('pass', m.passcode || '')} aria-label="Copy passcode" className="igm-mini"><Copy /></button>
                  </div>
                )}
              </li>
            )}
            <li><Link2 /><span><small>Join link</small><b style={{ color: 'var(--igp-blue)' }}>Copy the link</b></span><button type="button" onClick={() => copy('link', url)} aria-label="Copy join link" className="igm-mini"><Copy /></button></li>
            <li><DoorOpen /><span><small>Waiting room</small><b>{m.waitingRoom ? 'On' : 'Off'}</b></span></li>
            {m.registrationRequired && <li><ClipboardCheck /><span><small>Registration</small><b>{m.registrationApproval === 'manual' ? 'Host approves each person' : 'Automatic'}</b></span></li>}
            {m.reminderMinutes > 0 && <li><Bell /><span><small>Reminder</small><b>{m.reminderMinutes} min before</b></span></li>}
          </ul>

          <div className="igm-invite-msg">
            <p>Invitation message</p>
            <pre>{invite}</pre>
          </div>

          {!manage && m.registrationRequired && !cancelled && (
            <div className="igm-reg">
              <b>This meeting needs registration</b>
              {m.myRegistration ? (
                <p className="igp-note" style={{ margin: 0, color: 'var(--igp-sub)' }}>Your registration: <b style={{ display: 'inline', color: 'var(--igp-text)' }}>{m.myRegistration.status === 'approved' ? 'approved' : m.myRegistration.status === 'pending' ? 'waiting for the host' : 'declined'}</b>.</p>
              ) : (
                <>
                  <input value={regNote} onChange={(e) => setRegNote(e.target.value)} maxLength={300} placeholder="Why do you want to join? (optional)" className="igp-input" />
                  <button type="button" onClick={doRegister} disabled={busy === 'register'} className="igp-btn igp-btn--block">{busy === 'register' ? 'Registering…' : 'Register'}</button>
                </>
              )}
            </div>
          )}

          {note && <div className="igm-banner is-info"><Bell /><span>{note}</span></div>}

          {hostBlock && <div className="igp-phone-only" style={{ padding: '6px 16px 0' }}>{hostBlock}</div>}
        </main>
        <aside className="igp-side">{hostBlock}</aside>
      </div></div></div>
    </div>
  );
};
