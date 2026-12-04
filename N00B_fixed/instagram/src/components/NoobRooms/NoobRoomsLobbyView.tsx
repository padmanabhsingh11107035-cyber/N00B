import React, { useEffect, useRef, useState } from 'react';
import { LoadingPage } from '../Common/LoadingPages';
import { ArrowLeft, Users, Plus, Music2, Images, Gamepad2, MessageSquareQuote, Radio, PowerOff, AlertCircle, Mic } from 'lucide-react';
import '../Common/igPages.css';
import { NoobRoom, NoobRoomActivityType, User } from '../../types';
import { listNoobRooms, startNoobRoom, fetchPublicPlatformSettings } from '../../services/api';
import { isMainAdmin } from '../../adminAccess';
import { useResumeState } from '../../utils/useResumeState';
import { setVisibleInterval } from '../../utils/visibleInterval';

// Agora (plus everything NoobVoiceRoomView pulls in for it) only needs to load once someone actually
// joins a room — bundling it into the lobby's own chunk made just opening the room LIST slow, which
// is almost certainly why "NOOB Rooms" felt like it did nothing for a long stretch after being tapped.
const NoobVoiceRoomView = React.lazy(() => import('./NoobVoiceRoomView').then((m) => ({ default: m.NoobVoiceRoomView })));

interface NoobRoomsLobbyViewProps {
  currentUser: User;
  onClose: () => void;
}

const ACTIVITY_META: Record<NoobRoomActivityType, { label: string; icon: React.ReactNode }> = {
  guess_song: { label: 'Guess the Song', icon: <Music2 /> },
  meme_battle: { label: 'Meme Battle', icon: <Images /> },
  mini_game: { label: 'Mini Games', icon: <Gamepad2 /> },
  truth_or_dare: { label: 'Truth or Dare', icon: <MessageSquareQuote /> }
};

// Known categories get their own colored tile + emoji so the lobby reads at a glance; a custom
// category typed on the create form still works fine, it just falls back to a plain mic tile.
// Known categories get their own emoji and cover colour so the list reads at a glance; a custom category typed on the create form falls back to a mic.
const CATEGORY_STYLE: Record<string, { emoji: string; tint: string }> = {
  Vibe: { emoji: '🎧', tint: 'linear-gradient(135deg, #833ab4, #fd1d1d 60%, #fcb045)' },
  Gaming: { emoji: '🎮', tint: 'linear-gradient(135deg, #1e3c72, #6a11cb)' },
  Study: { emoji: '📚', tint: 'linear-gradient(135deg, #0f9b8e, #2c7be5)' },
  General: { emoji: '🎙️', tint: 'linear-gradient(135deg, #434343, #1f1f1f)' }
};
const DEFAULT_CATEGORY_STYLE = { emoji: '🎙️', tint: 'linear-gradient(135deg, #11998e, #38ef7d)' };
const people = (n: number) => `${n} ${n === 1 ? 'listener' : 'listeners'}`;

const SUGGESTED_CATEGORIES = ['Vibe', 'Gaming', 'Study', 'General'];

// A visible spinner instead of a blank Suspense fallback — the room-view chunk (Agora + everything it
// needs) can take a few seconds on a slow connection, and showing nothing during that made it look
// like the tap did nothing at all.
export const RoomLoadingSpinner: React.FC = () => <LoadingPage label="Connecting…" />;

export const NoobRoomsLobbyView: React.FC<NoobRoomsLobbyViewProps> = ({ currentUser, onClose }) => {
  const [rooms, setRooms] = useState<NoobRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [openRoom, setOpenRoom] = useState<NoobRoom | null>(null);
  // Refreshing / reopening the app puts the person back in the room they were in, and keeps a half-filled "create room" form.
  const [savedRoomId, setSavedRoomId] = useResumeState<string | null>(currentUser.id, 'rooms', 'roomId', null);
  const restoreTriedRef = useRef(false);
  const [showCreate, setShowCreate] = useResumeState(currentUser.id, 'rooms', 'showCreate', false);
  const [newName, setNewName] = useResumeState(currentUser.id, 'rooms', 'newName', '');
  const [newCategory, setNewCategory] = useResumeState(currentUser.id, 'rooms', 'newCategory', 'Vibe');
  const [customCategory, setCustomCategory] = useResumeState(currentUser.id, 'rooms', 'customCategory', '');
  const [newDescription, setNewDescription] = useResumeState(currentUser.id, 'rooms', 'newDescription', '');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Admin on/off switch for cutting NOOB Rooms' Supabase egress on demand — checked BEFORE anything
  // else starts polling, since the whole point of turning it off is that nothing here should make any
  // of these calls at all, not just have the server reject them. Admin stays exempt (can still open it
  // to test), same as every other maintenance-style lock in this app.
  const [lock, setLock] = useState<{ checked: boolean; locked: boolean; message: string }>({ checked: false, locked: false, message: '' });
  useEffect(() => {
    fetchPublicPlatformSettings().then((s) =>
      setLock({ checked: true, locked: s.noobRoomsEnabled === false, message: s.noobRoomsDisabledMessage || 'NOOB Rooms is turned off right now. Check back soon.' })
    );
  }, []);
  const blocked = lock.locked && !isMainAdmin(currentUser);

  const load = () => { listNoobRooms().then((r) => { setRooms(r); setLoading(false); }); };
  // Once the list is in: reopen the room that was open, or forget it if it has ended meanwhile.
  useEffect(() => {
    if (restoreTriedRef.current || loading) return;
    restoreTriedRef.current = true;
    if (!savedRoomId || openRoom) return;
    const room = rooms.find((r) => r.id === savedRoomId);
    if (room) setOpenRoom(room); else setSavedRoomId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, rooms]);
  useEffect(() => {
    if (openRoom) restoreTriedRef.current = true;
    if (!restoreTriedRef.current) return;
    setSavedRoomId(openRoom ? openRoom.id : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRoom]);
  useEffect(() => {
    if (!lock.checked || blocked) return;
    load();
    // 25s, not a few seconds — this is just a browsing list (no realtime channel backs it), so it
    // doesn't need to be near-instant, and polling it aggressively was pure wasted Supabase egress.
    const stopInterval = setVisibleInterval(load, 25000);   // rests while the page is hidden
    return () => stopInterval();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lock.checked, blocked]);

  // Warms the Agora SDK's chunk the moment the lobby opens, so it's already downloaded by the time
  // someone taps a room instead of only starting that fetch at the moment they're trying to connect.
  useEffect(() => {
    if (!lock.checked || blocked) return;
    void import('agora-rtc-sdk-ng');
  }, [lock.checked, blocked]);

  const effectiveCategory = () => (customCategory.trim() ? customCategory.trim() : newCategory);

  const handleCreate = async () => {
    const name = newName.trim();
    const category = effectiveCategory();
    if (!name || !category) return;
    setCreating(true);
    setCreateError('');
    const res = await startNoobRoom(name, category, newDescription.trim());
    setCreating(false);
    if (!res.success || !res.roomId) {
      setCreateError(res.error || 'Could not start the room.');
      return;
    }
    setShowCreate(false);
    setNewName('');
    setCustomCategory('');
    setNewDescription('');
    setOpenRoom({
      id: res.roomId,
      name,
      category,
      description: newDescription.trim(),
      activityType: null,
      participantCount: 0,
      host: null,
      createdAt: new Date().toISOString()
    });
  };

  if (openRoom) {
    return (
      <React.Suspense fallback={<RoomLoadingSpinner />}>
        <NoobVoiceRoomView currentUser={currentUser} room={openRoom} onClose={() => { setOpenRoom(null); load(); }} />
      </React.Suspense>
    );
  }

  if (!lock.checked) {
    return <LoadingPage />;
  }

  if (blocked) {
    return (
      <div className="igp" data-testid="rooms-page">
        <div className="igp-top"><button type="button" onClick={onClose} className="igp-ib" aria-label="Back"><ArrowLeft /></button><h1>NOOB Rooms</h1></div>
        <div className="igp-body"><div className="igp-empty"><span className="igp-empty-ico"><PowerOff /></span><h3>Rooms are off</h3><p>{lock.message}</p></div></div>
      </div>
    );
  }

  const activityRooms = rooms.filter((r) => r.activityType);
  const voiceRooms = rooms.filter((r) => !r.activityType);
  const listening = rooms.reduce((n, r) => n + (r.participantCount || 0), 0);

  return (
    <div className="igp" data-testid="rooms-page">
      <div className="igp-top">
        <button type="button" onClick={onClose} className="igp-ib" aria-label="Back"><ArrowLeft /></button>
        <h1>NOOB Rooms<small>Live voice rooms</small></h1>
        {listening > 0 && <span className="igp-chip" title="People in rooms right now"><i />{listening} live</span>}
        <button type="button" onClick={() => setShowCreate(true)} className="igp-ib" aria-label="Start a room" title="Start a room" data-testid="rooms-start"><Plus /></button>
      </div>

      <div className="igp-body">
        <div className="igp-wrap">
          <div className="igp-cols">
            <main>
              {/* the activity rooms and "start a room", as a story tray */}
              <div className="igr-tray" role="list" aria-label="Activity rooms">
                <button type="button" className="igr-story igr-story--new" onClick={() => setShowCreate(true)} role="listitem">
                  <span className="igp-ring"><span className="igp-ring-in"><Plus /></span></span>
                  <span>New room</span>
                </button>
                {activityRooms.map((r) => {
                  const meta = ACTIVITY_META[r.activityType!];
                  return (
                    <button type="button" key={r.id} className="igr-story" onClick={() => setOpenRoom(r)} role="listitem" data-testid="rooms-activity">
                      <span className="igp-ring"><span className="igp-ring-in">{meta.icon}</span>{r.participantCount > 0 && <span className="igp-live">LIVE</span>}</span>
                      <span>{meta.label}</span>
                      <em>{r.participantCount}</em>
                    </button>
                  );
                })}
              </div>

              <div className="igp-head"><h2>Live now</h2>{!loading && <span>{voiceRooms.length} {voiceRooms.length === 1 ? 'room' : 'rooms'}</span>}</div>
              {loading ? (
                <div className="igp-spin" style={{ padding: '40px 0' }}><i />Loading rooms</div>
              ) : voiceRooms.length === 0 ? (
                <div className="igp-empty">
                  <span className="igp-empty-ico"><Mic /></span>
                  <h3>No rooms yet</h3>
                  <p>Nobody is hosting a voice room right now. Start one and your friends can drop in.</p>
                  <button type="button" className="igp-btn" onClick={() => setShowCreate(true)}><Plus />Start a room</button>
                </div>
              ) : (
                <div className="igr-list">
                  {voiceRooms.map((r) => {
                    const st = CATEGORY_STYLE[r.category] || DEFAULT_CATEGORY_STYLE;
                    return (
                      <button type="button" key={r.id} className="igr-room" onClick={() => setOpenRoom(r)} data-testid="rooms-room" style={{ ['--igr-tint' as string]: st.tint } as React.CSSProperties}>
                        <span className="igp-ring"><span className="igp-ring-in"><span className="igr-emoji">{st.emoji}</span></span><span className="igp-live">LIVE</span></span>
                        <span className="igr-cover" aria-hidden="true">{st.emoji}<span className="igp-live">LIVE</span><span className="igr-people"><Users />{r.participantCount}</span></span>
                        <span className="igr-room-t">
                          <b>{r.name}</b>
                          <small>{r.category}{r.host ? ` · @${r.host.username}` : ''}</small>
                          {r.description && <p>{r.description}</p>}
                          <small className="igr-count igp-phone-only"><Users />{people(r.participantCount)}</small>
                        </span>
                        <span className="igp-btn igr-join">Join</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </main>

            <aside className="igp-side">
              <div className="igp-card">
                <h3><Radio />How rooms work</h3>
                <ul className="igr-how">
                  <li><span>1</span><span><b>Start a room</b> with a name and a topic.</span></li>
                  <li><span>2</span><span><b>Friends drop in</b> and talk live with their voice.</span></li>
                  <li><span>3</span><span><b>Play together</b> in the activity rooms at the top.</span></li>
                </ul>
              </div>
              <div className="igp-card">
                <h3><Users />Right now</h3>
                <div className="igp-note">{listening > 0 ? `${people(listening)} in ${rooms.length} ${rooms.length === 1 ? 'room' : 'rooms'}.` : 'All quiet. Be the first to go live.'}</div>
                <button type="button" className="igp-btn igp-btn--block" style={{ marginTop: 14 }} onClick={() => setShowCreate(true)}><Plus />Start a room</button>
              </div>
            </aside>
          </div>
        </div>
      </div>

      {showCreate && (
        <div className="igp-dim" onClick={() => setShowCreate(false)}>
          <div className="igp-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Start a voice room" data-testid="rooms-create">
            <div className="igp-sheet-grip" aria-hidden="true" />
            <h2>Start a voice room</h2>
            <label className="igp-field">
              <span className="igp-label">Room name</span>
              <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} placeholder="e.g. Late Night Vibes" autoFocus className="igp-input" />
            </label>
            <div className="igp-field">
              <span className="igp-label">Category</span>
              <div className="igp-pills">
                {SUGGESTED_CATEGORIES.map((c) => (
                  <button type="button" key={c} onClick={() => { setNewCategory(c); setCustomCategory(''); }} className={`igp-pill${newCategory === c && !customCategory.trim() ? ' is-on' : ''}`}>
                    {(CATEGORY_STYLE[c] || DEFAULT_CATEGORY_STYLE).emoji} {c}
                  </button>
                ))}
              </div>
              <input value={customCategory} onChange={(e) => setCustomCategory(e.target.value)} maxLength={30} placeholder="Or type your own" className="igp-input" />
            </div>
            <label className="igp-field">
              <span className="igp-label">Description (optional)</span>
              <textarea value={newDescription} onChange={(e) => setNewDescription(e.target.value)} maxLength={200} rows={2} placeholder="What's this room about?" className="igp-input" />
            </label>
            {createError && <p className="igp-err"><AlertCircle />{createError}</p>}
            <button type="button" onClick={handleCreate} disabled={creating || !newName.trim() || !effectiveCategory()} className="igp-btn igp-btn--block">
              {creating ? 'Starting…' : 'Start room'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
