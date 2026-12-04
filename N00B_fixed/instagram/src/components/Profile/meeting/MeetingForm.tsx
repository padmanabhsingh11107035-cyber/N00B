import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, Loader2, Lock, Plus, RefreshCw, Search, Shield, Trash2, Users, X, Calendar, Settings2, Globe, Clock, Radio, CalendarPlus, Video } from 'lucide-react';
import '../../Common/igPages.css';
import type { User } from '../../../types';
import {
  saveLiveLoungeMeeting, fetchMyLiveLoungePersonalId, fetchMyLiveLoungeAssistants,
  type LiveLoungeMeeting, type LiveLoungeMeetingForm, type MeetingKind, type MeetingRepeat
} from '../../../services/api';
import { defaultTimeZone, timeZoneList, zonedToIso, isoToZoned, randomPasscode, formatMeetingId } from '../../../utils/meetingCalendar';

// The planning form for a Live Lounge meeting: "Start now" or "Schedule for later" (or editing a planned one). Three sections:
// 1. Meeting information   2. Meeting ID and security   3. Advanced options.

interface MeetingFormProps {
  currentUser: User;
  allUsers: User[];
  mode: 'now' | 'schedule' | 'edit';
  existing?: LiveLoungeMeeting;
  onClose: () => void;
  onDone: (meeting: LiveLoungeMeeting, action: 'start' | 'saved') => void;
  // "Start now" while the meetings update is not installed on the server yet: falls back to the plain room, exactly as it used to work
  onLegacyStart?: () => void;
}

const KINDS: { id: MeetingKind; label: string }[] = [
  { id: 'meeting', label: 'Meeting' }, { id: 'class', label: 'Class / lesson' }, { id: 'webinar', label: 'Webinar / talk' },
  { id: 'interview', label: 'Interview' }, { id: 'hangout', label: 'Hangout' }
];
const REMINDERS = [0, 5, 10, 15, 30, 60];

const Label: React.FC<{ children: React.ReactNode; hint?: string }> = ({ children, hint }) => (
  <>
    <span className="igp-label">{children}</span>
    {hint && <span className="igm-gh" style={{ display: 'block', marginTop: -2 }}>{hint}</span>}
  </>
);

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }> = ({ checked, onChange, label, hint, disabled }) => (
  <label className={`igm-sw${disabled ? ' is-off' : ''}`}>
    <span className="igm-sw-t"><b>{label}</b>{hint && <small>{hint}</small>}</span>
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    <i aria-hidden="true" />
  </label>
);

// one collapsible settings row ("Meeting ID and security", "Advanced options")
const Section: React.FC<{ icon: React.ReactNode; title: string; sub: string; open: boolean; onToggle: () => void; children: React.ReactNode }> = ({ icon, title, sub, open, onToggle, children }) => (
  <>
    <button type="button" onClick={onToggle} className={`igm-sec${open ? ' is-open' : ''}`} aria-expanded={open}>
      <span>{icon}</span>
      <span className="igp-row-t"><b>{title}</b><small>{sub}</small></span>
      <ChevronDown />
    </button>
    {open && <div className="igm-sec-body">{children}</div>}
  </>
);

const inputCls = 'igp-input';

export const MeetingForm: React.FC<MeetingFormProps> = ({ currentUser, allUsers, mode, existing, onClose, onDone, onLegacyStart }) => {
  const editing = mode === 'edit' && !!existing;
  const [when, setWhen] = useState<'now' | 'later'>(mode === 'now' ? 'now' : 'later');
  const [open, setOpen] = useState({ info: true, security: mode !== 'now', advanced: false });

  // ---- 1. information
  const tz0 = existing?.timezone || defaultTimeZone();
  const start0 = existing ? isoToZoned(existing.scheduledFor, existing.timezone) : (() => {
    const t = new Date(Date.now() + 24 * 3600 * 1000);
    t.setMinutes(0, 0, 0);
    t.setHours(t.getHours() + 1);
    const p = (n: number) => String(n).padStart(2, '0');
    return { date: `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`, time: `${p(t.getHours())}:${p(t.getMinutes())}` };
  })();
  const [title, setTitle] = useState(existing?.title || (mode === 'now' ? `${currentUser.displayName || currentUser.username}'s meeting` : ''));
  const [description, setDescription] = useState(existing?.description || '');
  const [kind, setKind] = useState<MeetingKind>(existing?.meetingType || 'meeting');
  const [date, setDate] = useState(start0.date);
  const [time, setTime] = useState(start0.time);
  const [hours, setHours] = useState(existing ? Math.floor(existing.durationMinutes / 60) : 1);
  const [minutes, setMinutes] = useState(existing ? existing.durationMinutes % 60 : 0);
  const [timezone, setTimezone] = useState(tz0);
  const [repeat, setRepeat] = useState<MeetingRepeat>(existing?.recurrence || 'none');
  const [every, setEvery] = useState(existing?.recurrenceInterval || 1);
  const [endMode, setEndMode] = useState<'date' | 'count'>(existing?.recurrenceCount ? 'count' : 'date');
  const [endDate, setEndDate] = useState(existing?.recurrenceEndDate || '');
  const [endCount, setEndCount] = useState(existing?.recurrenceCount || 5);
  const [hostId, setHostId] = useState<string>(existing?.hostId || currentUser.id);
  const [hostsForMe, setHostsForMe] = useState<{ userId: string; username: string }[]>([]);
  const [invitees, setInvitees] = useState<string[]>((existing?.invitees || []).map((i) => i.userId));
  const [inviteQuery, setInviteQuery] = useState('');

  // ---- 2. ID and security
  const [personalId, setPersonalId] = useState<string | null>(null);
  const [usesPersonalId, setUsesPersonalId] = useState(!!existing?.usesPersonalId);
  const [needPass, setNeedPass] = useState(existing ? existing.hasPasscode : true);
  const [passcode, setPasscode] = useState(existing?.passcode || randomPasscode(6));
  const [waitingRoom, setWaitingRoom] = useState(existing ? existing.waitingRoom : true);
  const [joinBeforeHost, setJoinBeforeHost] = useState(!!existing?.joinBeforeHost);
  const [restrictUsers, setRestrictUsers] = useState(!!existing?.restrictUsers);
  const [restrictDomains, setRestrictDomains] = useState(!!existing?.restrictDomains);
  const [domains, setDomains] = useState((existing?.allowedDomains || []).join(', '));
  const [autoLock, setAutoLock] = useState(!!existing?.autoLock);

  // ---- 3. advanced
  const [chatEnabled, setChatEnabled] = useState(existing ? existing.chatEnabled : true);
  const [hostOnlyShare, setHostOnlyShare] = useState(!!existing?.hostOnlyScreenShare);
  const [registration, setRegistration] = useState(!!existing?.registrationRequired);
  const [approval, setApproval] = useState<'auto' | 'manual'>(existing?.registrationApproval || 'auto');
  const [breakout, setBreakout] = useState(!!existing?.breakoutEnabled);
  const [breakoutRooms, setBreakoutRooms] = useState<{ name: string; members: string[] }[]>(existing?.breakoutRooms || []);
  const [interp, setInterp] = useState<{ language: string; interpreterId?: string }[]>(existing?.interpretation || []);
  const [wrTitle, setWrTitle] = useState(existing?.waitingRoomTitle || '');
  const [wrMessage, setWrMessage] = useState(existing?.waitingRoomMessage || '');
  const [reminder, setReminder] = useState(existing ? existing.reminderMinutes : 10);
  const [passInInvite, setPassInInvite] = useState(existing ? existing.includePasscodeInInvite : true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const zones = useMemo(() => timeZoneList(), []);
  const userById = useMemo(() => new Map(allUsers.map((u) => [u.id, u])), [allUsers]);

  useEffect(() => {
    fetchMyLiveLoungePersonalId().then(setPersonalId);
    fetchMyLiveLoungeAssistants().then((a) => setHostsForMe(a.hostsForMe));
  }, []);

  const candidates = useMemo(() => {
    const q = inviteQuery.trim().toLowerCase();
    return allUsers
      .filter((u) => u.id !== hostId && u.id !== currentUser.id && !u.isAi && !invitees.includes(u.id))
      .filter((u) => !q || u.username.toLowerCase().includes(q) || (u.displayName || '').toLowerCase().includes(q))
      .slice(0, 12);
  }, [allUsers, inviteQuery, invitees, hostId, currentUser.id]);

  const instant = when === 'now' && !editing;
  const waitingRoomOn = waitingRoom;

  const submit = async () => {
    setError('');
    if (!title.trim()) { setError('Give the meeting a title.'); setOpen((o) => ({ ...o, info: true })); return; }
    if (!instant && (!date || !time)) { setError('Choose the date and the start time.'); return; }
    if (repeat !== 'none' && !instant && ((endMode === 'date' && !endDate) || (endMode === 'count' && endCount < 2))) { setError('Say when the repeating meeting ends.'); return; }
    if (needPass && !/^[A-Za-z0-9]{4,10}$/.test(passcode.trim())) { setError('The passcode must be 4 to 10 letters or numbers.'); setOpen((o) => ({ ...o, security: true })); return; }
    const domainList = domains.split(/[\s,;]+/).map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
    if (restrictDomains && domainList.length === 0) { setError('Add at least one e-mail domain (for example school.edu), or turn that restriction off.'); setOpen((o) => ({ ...o, security: true })); return; }
    const duration = hours * 60 + minutes;
    if (!instant && (duration < 5 || duration > 1440)) { setError('A meeting can last from 5 minutes up to 24 hours.'); return; }

    const form: LiveLoungeMeetingForm = {
      title: title.trim(),
      description: description.trim(),
      meetingType: kind,
      instant,
      scheduledFor: instant ? undefined : zonedToIso(date, time, timezone),
      durationMinutes: instant ? Math.max(5, duration || 60) : duration,
      timezone,
      recurrence: instant ? 'none' : repeat,
      recurrenceInterval: every,
      recurrenceEndDate: repeat !== 'none' && endMode === 'date' ? endDate : null,
      recurrenceCount: repeat !== 'none' && endMode === 'count' ? endCount : null,
      usesPersonalId: !editing && usesPersonalId,
      passcode: needPass ? passcode.trim() : '',
      waitingRoom,
      waitingRoomTitle: wrTitle.trim(),
      waitingRoomMessage: wrMessage.trim(),
      joinBeforeHost: joinBeforeHost && !waitingRoom,
      restrictUsers,
      restrictDomains,
      allowedDomains: domainList,
      autoLock,
      chatEnabled,
      hostOnlyScreenShare: hostOnlyShare,
      registrationRequired: registration,
      registrationApproval: approval,
      breakoutEnabled: breakout,
      breakoutRooms: breakout ? breakoutRooms.filter((b) => b.name.trim()).map((b) => ({ name: b.name.trim(), members: b.members })) : [],
      interpretation: interp.filter((i) => i.language.trim()).map((i) => ({ language: i.language.trim(), interpreterId: i.interpreterId })),
      reminderMinutes: reminder,
      includePasscodeInInvite: passInInvite,
      inviteeIds: invitees
    };
    if (!editing && hostId !== currentUser.id) form.hostId = hostId;
    setBusy(true);
    const res = await saveLiveLoungeMeeting(form, editing ? existing!.id : undefined);
    setBusy(false);
    if (!res.success || !res.meeting) {
      if (instant && onLegacyStart && /find the function|schema cache/i.test(res.error || '')) { onLegacyStart(); return; }
      setError(res.error || 'Could not save the meeting.');
      return;
    }
    onDone(res.meeting, instant ? 'start' : 'saved');
  };

  const nameOf = (id: string) => userById.get(id)?.username || 'someone';
  const userOf = (id: string) => userById.get(id);
  const heading = editing ? 'Edit meeting' : instant ? 'New meeting' : 'Schedule a meeting';
  const goLabel = busy ? 'Saving…' : editing ? 'Save changes' : instant ? 'Start meeting' : 'Schedule meeting';
  const goShort = busy ? 'Saving…' : editing ? 'Save' : instant ? 'Start' : 'Schedule';
  const kindLabel = KINDS.find((k) => k.id === kind)?.label || 'Meeting';
  const durationText = `${hours ? `${hours} hr ` : ''}${minutes ? `${minutes} min` : hours ? '' : '0 min'}`.trim();
  const whenText = instant ? 'Starts right now' : date && time ? `${new Date(`${date}T${time}`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${time} · ${durationText}` : 'Pick a date and time';
  const secSub = [needPass ? 'Passcode on' : 'No passcode', waitingRoom ? 'waiting room' : 'no waiting room'].join(', ');
  const advSub = [chatEnabled ? 'Chat on' : 'Chat off', reminder ? `reminder ${reminder} min` : 'no reminder'].join(', ');

  return (
    <div className="igp igm" data-testid="meeting-form">
      <div className="igp-top">
        <button type="button" onClick={onClose} aria-label="Back" className="igp-ib"><ArrowLeft /></button>
        <h1>{heading}</h1>
        <button type="button" onClick={submit} disabled={busy} className="igm-go">{goShort}</button>
      </div>

      {!editing && (
        <div className="igm-tabs" role="tablist">
          {(['now', 'later'] as const).map((w) => (
            <button key={w} type="button" role="tab" aria-selected={when === w} onClick={() => setWhen(w)} className={when === w ? 'is-on' : ''}>
              {w === 'now' ? <Radio /> : <CalendarPlus />}{w === 'now' ? 'Start now' : 'Schedule for later'}
            </button>
          ))}
        </div>
      )}

      <div className="igp-body"><div className="igp-wrap"><div className="igp-cols">
        <main>
          {/* the topic and the description, written like a new post */}
          <div className="igm-compose">
            <span className="igp-ring"><span className="igp-ring-in"><img src={currentUser.avatar || '/noob-logo-circle.png'} alt="" /></span></span>
            <div className="igm-compose-t">
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="What is this meeting about?" className="igm-title" aria-label="Topic" />
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} rows={2} placeholder="Add a description: agenda, what to bring…" className="igm-desc" aria-label="Description (optional)" />
              <span className="igm-count">{description.length}/1000</span>
            </div>
          </div>

          <div className="igm-group">
            <p className="igm-gl">Meeting type</p>
            <div className="igp-pills igm-scroll" role="radiogroup" aria-label="Meeting type">
              {KINDS.map((k) => <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} onClick={() => setKind(k.id)} className={`igp-pill${kind === k.id ? ' is-on' : ''}`}>{k.label}</button>)}
            </div>
          </div>

          {!instant && (
            <div className="igm-group">
              <p className="igm-gl">When</p>
              <div className="igm-grid2">
                <label className="igp-field"><Label>Date</Label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></label>
                <label className="igp-field"><Label>Start time</Label><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} /></label>
              </div>
              <span className="igp-label">Duration</span>
              <div className="igm-grid2" style={{ marginTop: 0 }}>
                <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className={inputCls} aria-label="Hours">
                  {Array.from({ length: 25 }, (_, h) => <option key={h} value={h}>{h} hr</option>)}
                </select>
                <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={inputCls} aria-label="Minutes">
                  {[0, 5, 10, 15, 20, 30, 45].map((m) => <option key={m} value={m}>{m} min</option>)}
                </select>
              </div>
              <label className="igp-field" style={{ marginTop: 10 }}>
                <Label>Time zone</Label>
                <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className={inputCls}>
                  {!zones.includes(timezone) && <option value={timezone}>{timezone}</option>}
                  {zones.map((z) => <option key={z} value={z}>{z}</option>)}
                </select>
              </label>

              <div className="igm-box">
                <Toggle checked={repeat !== 'none'} onChange={(v) => setRepeat(v ? 'weekly' : 'none')} label="Recurring meeting" hint="Repeats on its own at the same time" />
                {repeat !== 'none' && (
                  <div style={{ paddingBottom: 12 }}>
                    <div className="igm-grid2">
                      <select value={repeat} onChange={(e) => setRepeat(e.target.value as MeetingRepeat)} className={inputCls} aria-label="Repeats">
                        <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
                      </select>
                      <select value={every} onChange={(e) => setEvery(Number(e.target.value))} className={inputCls} aria-label="How often">
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>Every {n} {repeat === 'daily' ? 'day' : repeat === 'weekly' ? 'week' : 'month'}{n > 1 ? 's' : ''}</option>)}
                      </select>
                    </div>
                    <span className="igp-label" style={{ marginTop: 10 }}>Ends</span>
                    <div className="igm-grid2">
                      <select value={endMode} onChange={(e) => setEndMode(e.target.value as 'date' | 'count')} className={inputCls} aria-label="Ends">
                        <option value="date">On a date</option><option value="count">After a number of times</option>
                      </select>
                      {endMode === 'date'
                        ? <input type="date" value={endDate} min={date} onChange={(e) => setEndDate(e.target.value)} className={inputCls} aria-label="End date" />
                        : <input type="number" min={2} max={60} value={endCount} onChange={(e) => setEndCount(Number(e.target.value))} className={inputCls} aria-label="Number of times" />}
                    </div>
                  </div>
                )}
              </div>

              {!editing && hostsForMe.length > 0 && (
                <label className="igp-field" style={{ marginTop: 12 }}>
                  <Label hint="Only people who allowed you to schedule for them">Schedule for</Label>
                  <select value={hostId} onChange={(e) => setHostId(e.target.value)} className={inputCls}>
                    <option value={currentUser.id}>Me</option>
                    {hostsForMe.map((h) => <option key={h.userId} value={h.userId}>@{h.username}</option>)}
                  </select>
                </label>
              )}
            </div>
          )}

          {/* invite people */}
          <div className="igm-group">
            <p className="igm-gl">Invite people <small>{invitees.length ? `${invitees.length} added` : 'They get a notification with the time and Meeting ID'}</small></p>
            {invitees.length > 0 && (
              <div className="igm-chips">
                {invitees.map((id) => (
                  <span key={id} className="igm-chip">
                    <img src={userOf(id)?.avatar || '/noob-logo-circle.png'} alt="" loading="lazy" />
                    <span>{nameOf(id)}</span>
                    <button type="button" onClick={() => setInvitees((l) => l.filter((x) => x !== id))} aria-label={`Remove ${nameOf(id)}`}><X /></button>
                  </span>
                ))}
              </div>
            )}
            <div className="igm-search">
              <Search />
              <input value={inviteQuery} onChange={(e) => setInviteQuery(e.target.value)} placeholder="Search people by username" className={inputCls} />
            </div>
            {inviteQuery.trim() && (
              <div className="igm-results">
                {candidates.length === 0 ? <p className="igp-note" style={{ padding: 14, textAlign: 'center', margin: 0 }}>No one found.</p> : candidates.map((u) => (
                  <button key={u.id} type="button" onClick={() => { setInvitees((l) => [...l, u.id]); setInviteQuery(''); }} className="igp-row">
                    <img src={u.avatar || '/noob-logo-circle.png'} alt="" loading="lazy" className="igp-row-av" />
                    <span className="igp-row-t"><b>{u.username}</b>{u.displayName && <small>{u.displayName}</small>}</span>
                    <span className="igm-add">Add</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ================================================================== Meeting ID and security */}
          <Section icon={<Shield />} title="Meeting ID and security" sub={secSub} open={open.security} onToggle={() => setOpen((o) => ({ ...o, security: !o.security }))}>
            <span className="igp-label" style={{ marginTop: 10 }}>Meeting ID</span>
            {editing ? (
              <p className="igp-input igm-mono" style={{ display: 'flex', alignItems: 'center', margin: 0 }}>{formatMeetingId(existing!.meetingCode)}{existing!.usesPersonalId ? ' · Personal Meeting ID' : ''}</p>
            ) : (
              <div>
                <label className="igm-radio"><input type="radio" checked={!usesPersonalId} onChange={() => setUsesPersonalId(false)} /> Generate automatically</label>
                <label className={`igm-radio${personalId && hostId === currentUser.id ? '' : ' is-off'}`}>
                  <input type="radio" checked={usesPersonalId} disabled={!personalId || hostId !== currentUser.id} onChange={() => setUsesPersonalId(true)} />
                  <span>Use my Personal Meeting ID {personalId ? <span className="igm-mono" style={{ color: 'var(--igp-sub)' }}>{formatMeetingId(personalId)}</span> : null}</span>
                </label>
              </div>
            )}

            <Toggle checked={needPass} onChange={setNeedPass} label="Passcode" hint="People must type it to join (it is added to the invitation link)" />
            {needPass && (
              <div className="igm-row-in" style={{ marginBottom: 6 }}>
                <input value={passcode} onChange={(e) => setPasscode(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 10))} className={inputCls + ' igm-mono'} aria-label="Passcode" />
                <button type="button" onClick={() => setPasscode(randomPasscode(6))} aria-label="New passcode" title="Make a new passcode" className="igm-sq"><RefreshCw /></button>
              </div>
            )}

            <Toggle checked={waitingRoom} onChange={(v) => { setWaitingRoom(v); if (v) setJoinBeforeHost(false); }} label="Waiting room" hint="You let each person in one by one" />
            <Toggle checked={joinBeforeHost && !waitingRoomOn} onChange={setJoinBeforeHost} disabled={waitingRoomOn} label="Allow people to join before the host" hint={waitingRoomOn ? 'Turn the waiting room off to use this' : 'Anyone who passes the checks can come in up to 15 minutes early'} />

            <div className="igm-lock"><Lock /><p style={{ margin: 0 }}><b>Everyone signs in.</b> NOOB meetings have no guests: each person joins with their own NOOB account.</p></div>

            <div className="igm-box">
              <p className="igm-gl" style={{ margin: '12px 0 0' }}>Who may join</p>
              <p className="igm-gh" style={{ margin: '2px 0 0' }}>Leave both off to let anyone with the Meeting ID and passcode in</p>
              <Toggle checked={restrictUsers} onChange={setRestrictUsers} label="Only the people I invite" hint="Add them under Invite people" />
              <Toggle checked={restrictDomains} onChange={setRestrictDomains} label="Only people with these e-mail domains" hint="Matched against the e-mail on their NOOB account" />
              {restrictDomains && <input value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="school.edu, company.com" className={inputCls} style={{ marginBottom: 12 }} />}
            </div>

            <Toggle checked={autoLock} onChange={setAutoLock} label="Lock the meeting when everyone invited has joined" hint="Nobody new can enter after that (you can still lock or unlock by hand)" />
          </Section>

          {/* ================================================================== Advanced options */}
          <Section icon={<Settings2 />} title="Advanced options" sub={advSub} open={open.advanced} onToggle={() => setOpen((o) => ({ ...o, advanced: !o.advanced }))}>
            <Toggle checked={chatEnabled} onChange={setChatEnabled} label="Allow chat in the meeting" />
            <Toggle checked={hostOnlyShare} onChange={setHostOnlyShare} label="Only the host can share the screen" />

            <div className="igm-box">
              <Toggle checked={registration} onChange={setRegistration} label="Registration" hint="People register before they can join" />
              {registration && (
                <select value={approval} onChange={(e) => setApproval(e.target.value as 'auto' | 'manual')} className={inputCls} style={{ marginBottom: 12 }} aria-label="Approval">
                  <option value="auto">Approve everyone automatically</option>
                  <option value="manual">I approve each person</option>
                </select>
              )}
            </div>

            <div className="igm-box" style={{ paddingBottom: 12 }}>
              <p className="igm-gl" style={{ margin: '12px 0 0' }}>Waiting room message</p>
              <p className="igm-gh" style={{ margin: '2px 0 10px' }}>Shown to people waiting to be let in</p>
              <input value={wrTitle} onChange={(e) => setWrTitle(e.target.value)} maxLength={80} placeholder="Title, e.g. Please wait" className={inputCls} style={{ marginBottom: 8 }} />
              <textarea value={wrMessage} onChange={(e) => setWrMessage(e.target.value)} maxLength={300} rows={2} placeholder="Message, e.g. The host will let you in shortly." className={inputCls} />
            </div>

            <div className="igm-box" style={{ paddingBottom: 12 }}>
              <Toggle checked={breakout} onChange={setBreakout} label="Breakout rooms" hint="Plan the small groups and who goes where" />
              {breakout && (
                <div>
                  {breakoutRooms.map((b, i) => (
                    <div key={i} style={{ padding: '10px 0', borderTop: '1px solid var(--igp-line)' }}>
                      <div className="igm-row-in">
                        <input value={b.name} onChange={(e) => setBreakoutRooms((l) => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder={`Room ${i + 1} name`} maxLength={40} className={inputCls} />
                        <button type="button" onClick={() => setBreakoutRooms((l) => l.filter((_, j) => j !== i))} aria-label="Remove room" className="igm-trash"><Trash2 /></button>
                      </div>
                      <div className="igm-chips" style={{ marginTop: 8, marginBottom: 0 }}>
                        {invitees.length === 0 && <span className="igp-note">Invite people first, then place them in a room.</span>}
                        {invitees.map((id) => {
                          const inRoom = b.members.includes(id);
                          return (
                            <button key={id} type="button" onClick={() => setBreakoutRooms((l) => l.map((x, j) => (j === i ? { ...x, members: inRoom ? x.members.filter((m) => m !== id) : [...x.members.filter((m) => m !== id), id] } : { ...x, members: x.members.filter((m) => m !== id) })))}
                              className={`igm-tag${inRoom ? ' is-on' : ''}`}>@{nameOf(id)}</button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <button type="button" onClick={() => setBreakoutRooms((l) => [...l, { name: '', members: [] }])} className="igm-dashed"><Plus /> Add a room</button>
                  <p className="igp-note" style={{ margin: '8px 0 0' }}>The plan is saved with the meeting and each person sees their room. Moving into the rooms during the call is not live yet.</p>
                </div>
              )}
            </div>

            <div className="igm-box" style={{ paddingBottom: 12 }}>
              <p className="igm-gl" style={{ margin: '12px 0 0' }}>Language interpretation</p>
              <p className="igm-gh" style={{ margin: '2px 0 8px' }}>Name the languages and who interprets them</p>
              {interp.map((it, i) => (
                <div key={i} className="igm-row-in" style={{ marginBottom: 8 }}>
                  <input value={it.language} onChange={(e) => setInterp((l) => l.map((x, j) => (j === i ? { ...x, language: e.target.value } : x)))} placeholder="Language" maxLength={30} className={inputCls} />
                  <select value={it.interpreterId || ''} onChange={(e) => setInterp((l) => l.map((x, j) => (j === i ? { ...x, interpreterId: e.target.value || undefined } : x)))} className={inputCls} aria-label="Interpreter">
                    <option value="">Interpreter…</option>
                    {invitees.map((id) => <option key={id} value={id}>@{nameOf(id)}</option>)}
                  </select>
                  <button type="button" onClick={() => setInterp((l) => l.filter((_, j) => j !== i))} aria-label="Remove" className="igm-trash"><Trash2 /></button>
                </div>
              ))}
              <button type="button" onClick={() => setInterp((l) => [...l, { language: '' }])} className="igm-dashed"><Globe /> Add a language</button>
              {interp.length > 0 && <p className="igp-note" style={{ margin: '8px 0 0' }}>Saved with the meeting and shown to everyone. A separate interpretation audio channel is not live yet.</p>}
            </div>

            <div className="igm-box">
              <p className="igm-gl" style={{ margin: '12px 0 0' }}>Calendar and invitation</p>
              <p className="igm-gh" style={{ margin: '2px 0 10px' }}>Add to Google, Outlook or Apple Calendar from the meeting page after saving</p>
              <div className="igm-row-in">
                <span className="igm-sq"><Clock /></span>
                <select value={reminder} onChange={(e) => setReminder(Number(e.target.value))} className={inputCls} aria-label="Reminder">
                  {REMINDERS.map((r) => <option key={r} value={r}>{r === 0 ? 'No reminder' : `Reminder ${r} min before`}</option>)}
                </select>
              </div>
              <Toggle checked={passInInvite} onChange={setPassInInvite} label="Include the passcode in the invitation" hint="In the invitation text and link" disabled={!needPass} />
            </div>
          </Section>

          {error && <p className="igp-err" style={{ margin: '14px 16px 0' }}>{error}</p>}
        </main>

        {/* laptop: a live preview of the meeting with the main button */}
        <aside className="igp-side">
          <div className="igm-prev">
            <div className="igm-prev-band"><span className="igm-prev-ic">{instant ? <Video /> : <Calendar />}</span></div>
            <div className="igm-prev-b">
              <h3>{title.trim() || 'Untitled meeting'}</h3>
              <p>{kindLabel} · {whenText}</p>
              <ul className="igm-prev-rows">
                <li><span>Meeting ID</span><b>{editing ? formatMeetingId(existing!.meetingCode) : usesPersonalId && personalId ? formatMeetingId(personalId) : 'Made for you'}</b></li>
                <li><span>Passcode</span><b className="igm-mono">{needPass ? passcode || '—' : 'Off'}</b></li>
                <li><span>Waiting room</span><b>{waitingRoom ? 'On' : 'Off'}</b></li>
                {!instant && repeat !== 'none' && <li><span>Repeats</span><b>{repeat}</b></li>}
              </ul>
              <div className="igm-stack">
                {invitees.slice(0, 5).map((id) => <img key={id} src={userOf(id)?.avatar || '/noob-logo-circle.png'} alt="" />)}
                <span>{invitees.length ? `${invitees.length} invited` : 'No one invited yet'}</span>
              </div>
              <button type="button" onClick={submit} disabled={busy} className="igp-btn igp-btn--block">
                {busy ? <Loader2 className="animate-spin" /> : <Users />}{goLabel}
              </button>
            </div>
          </div>
        </aside>
      </div></div></div>

      <div className="igm-foot igp-phone-only">
        <button type="button" onClick={submit} disabled={busy} className="igp-btn igp-btn--block">
          {busy ? <Loader2 className="animate-spin" /> : <Users />}{goLabel}
        </button>
      </div>
    </div>
  );
};
