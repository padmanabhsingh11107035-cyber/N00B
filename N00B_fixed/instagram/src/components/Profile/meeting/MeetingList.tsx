import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarPlus, CalendarClock, Play, Repeat, Search, UserPlus, Users, X } from 'lucide-react';
import '../../Common/igPages.css';
import type { User } from '../../../types';
import { fetchMyLiveLoungeMeetings, fetchMyLiveLoungeAssistants, setLiveLoungeAssistant, type LiveLoungeMeeting } from '../../../services/api';
import { formatInZone, formatMeetingId, defaultTimeZone, recurrenceText } from '../../../utils/meetingCalendar';

// "Upcoming meetings": what I host, what I am invited to, soonest first, with a button to start or join, and a small panel for
// choosing who may schedule meetings in my name.

interface MeetingListProps {
  currentUser: User;
  allUsers: User[];
  onBack: () => void;
  onOpen: (meeting: LiveLoungeMeeting) => void;
  onStart: (meeting: LiveLoungeMeeting) => void;
  onJoin: (meeting: LiveLoungeMeeting) => void;
  onSchedule: () => void;
}

const dayLabel = (iso: string, tz: string): string => {
  const key = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const now = new Date();
  const k = key(new Date(iso));
  if (k === key(now)) return 'Today';
  if (k === key(new Date(now.getTime() + 86400000))) return 'Tomorrow';
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
};

export const MeetingList: React.FC<MeetingListProps> = ({ currentUser, allUsers, onBack, onOpen, onStart, onJoin, onSchedule }) => {
  const [meetings, setMeetings] = useState<LiveLoungeMeeting[] | null | undefined>(undefined);
  const [assistants, setAssistants] = useState<{ allowed: { userId: string; username: string; avatar?: string }[]; hostsForMe: { userId: string; username: string }[] }>({ allowed: [], hostsForMe: [] });
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');
  const myZone = defaultTimeZone();

  const load = () => { fetchMyLiveLoungeMeetings(60).then((l) => setMeetings(l)); fetchMyLiveLoungeAssistants().then(setAssistants); };
  useEffect(load, []);

  const groups = useMemo(() => {
    const out: { label: string; items: LiveLoungeMeeting[] }[] = [];
    for (const m of meetings || []) {
      const label = dayLabel(m.occurrenceStart || m.scheduledFor, myZone);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(m); else out.push({ label, items: [m] });
    }
    return out;
  }, [meetings, myZone]);

  const people = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const have = new Set(assistants.allowed.map((a) => a.userId));
    return allUsers.filter((u) => u.id !== currentUser.id && !u.isAi && !have.has(u.id) && u.username.toLowerCase().includes(q)).slice(0, 6);
  }, [query, allUsers, assistants, currentUser.id]);

  const toggleAssistant = async (userId: string, allowed: boolean) => {
    const res = await setLiveLoungeAssistant(userId, allowed);
    setNote(res.success ? '' : res.error || 'Could not save that.');
    setQuery('');
    fetchMyLiveLoungeAssistants().then(setAssistants);
  };

  const dateTile = (iso: string, tz: string, live: boolean) => {
    const d = new Date(iso);
    const mon = new Intl.DateTimeFormat('en-GB', { timeZone: tz, month: 'short' }).format(d);
    const day = new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric' }).format(d);
    return <span className={`igm-date${live ? ' is-live' : ''}`}><small>{live ? 'Live' : mon}</small><b>{day}</b></span>;
  };
  const hosting = (meetings || []).filter((m) => m.isHost).length;
  const timeOf = (iso: string) => new Intl.DateTimeFormat(undefined, { timeZone: myZone, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

  const assist = (
    <div className="igm-assist">
      <h3><UserPlus /> Let someone schedule for me</h3>
      <p>They can set up meetings with you as the host, such as a teacher's assistant or a co-organiser.</p>
      {assistants.allowed.length > 0 && (
        <div className="igm-chips">
          {assistants.allowed.map((a) => (
            <span key={a.userId} className="igm-chip">
              <img src={a.avatar || '/noob-logo-circle.png'} alt="" loading="lazy" />
              <span>{a.username}</span>
              <button type="button" onClick={() => toggleAssistant(a.userId, false)} aria-label={`Stop letting ${a.username} schedule for me`}><X /></button>
            </span>
          ))}
        </div>
      )}
      <div className="igm-search">
        <Search />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a person to allow" className="igp-input" />
      </div>
      {people.length > 0 && (
        <div className="igm-results">
          {people.map((u) => (
            <button key={u.id} type="button" onClick={() => toggleAssistant(u.id, true)} className="igp-row">
              <img src={u.avatar || '/noob-logo-circle.png'} alt="" loading="lazy" className="igp-row-av" />
              <span className="igp-row-t"><b>{u.username}</b>{u.displayName && <small>{u.displayName}</small>}</span>
              <span className="igm-add">Allow</span>
            </button>
          ))}
        </div>
      )}
      {assistants.hostsForMe.length > 0 && <p className="igp-note" style={{ margin: '10px 0 0' }}>You can schedule for: {assistants.hostsForMe.map((h) => '@' + h.username).join(', ')}.</p>}
      {note && <p className="igp-err" style={{ margin: '10px 0 0' }}>{note}</p>}
    </div>
  );

  return (
    <div className="igp igm" data-testid="meeting-list">
      <div className="igp-top">
        <button type="button" onClick={onBack} aria-label="Back" className="igp-ib"><ArrowLeft /></button>
        <h1>Upcoming</h1>
        <button type="button" onClick={onSchedule} className="igp-ib" aria-label="Schedule a meeting" title="Schedule a meeting"><CalendarPlus /></button>
      </div>

      <div className="igp-body"><div className="igp-wrap"><div className="igp-cols">
        <main>
          <div className="igm-hello">
            <span className="igp-ring"><span className="igp-ring-in"><CalendarClock /></span></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <b>Your meetings</b>
              <small>{meetings ? `${meetings.length} planned${hosting ? ` · you host ${hosting}` : ''}` : 'What you host and what you are invited to'}</small>
            </span>
            <button type="button" onClick={onSchedule} className="igp-btn"><CalendarPlus /> Schedule</button>
          </div>

          {meetings === undefined ? (
            <div className="igp-spin" style={{ padding: '60px 0' }}><i />Loading…</div>
          ) : meetings === null ? (
            <div className="igp-empty"><p>Meetings could not be loaded. Check your connection and try again.</p></div>
          ) : meetings.length === 0 ? (
            <div className="igp-empty">
              <span className="igp-empty-ico"><CalendarPlus /></span>
              <h3>No meetings planned</h3>
              <p>Plan one for later, and invite people to it. They get a notification with the time and Meeting ID.</p>
              <button type="button" onClick={onSchedule} className="igp-btn" style={{ marginTop: 6 }}>Schedule a meeting</button>
            </div>
          ) : (
            groups.map((g) => (
              <section key={g.label}>
                <h2 className="igm-day">{g.label}</h2>
                {g.items.map((m) => {
                  const at = m.occurrenceStart || m.scheduledFor;
                  const live = !!m.liveRoomId;
                  return (
                    <div key={m.id + at} className="igm-mt">
                      <button type="button" onClick={() => onOpen(m)} style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
                        {dateTile(at, myZone, live)}
                        <span className="igm-mt-t">
                          <b><span>{m.title}</span>{m.recurrence !== 'none' && <Repeat aria-label={recurrenceText(m)} />}</b>
                          <small>{live ? 'Live now · ' : ''}{timeOf(at)}{m.timezone !== myZone ? ` (${formatInZone(at, m.timezone, false)})` : ''}</small>
                          <small>{m.isHost ? 'You host' : `Host @${m.hostUsername}`}{m.isHost && (m.invitedCount || 0) > 0 ? ` · ${m.invitedCount} invited` : ''} · ID {formatMeetingId(m.meetingCode)}</small>
                        </span>
                      </button>
                      {m.isHost ? (
                        <button type="button" onClick={() => onStart(m)} className="igp-btn"><Play className="fill-current" />{live ? 'Rejoin' : 'Start'}</button>
                      ) : (
                        <button type="button" onClick={() => onJoin(m)} className="igp-btn"><Users />Join</button>
                      )}
                    </div>
                  );
                })}
              </section>
            ))
          )}

          <div className="igp-phone-only" style={{ marginTop: 18 }}>{assist}</div>
        </main>
        <aside className="igp-side">{assist}</aside>
      </div></div></div>
    </div>
  );
};
