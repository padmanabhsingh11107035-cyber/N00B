// What a location / poll / event message looks like in a chat, and the three small screens that make one (see chatCardFormat.ts for the format).
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, BarChart3, CalendarDays, X, Trash2, Check, Navigation, CalendarPlus, RefreshCw } from 'lucide-react';
import type { User } from '../../types';
import { askForLocation } from '../../family/locate';
import { placeInfo } from '../../family/placeName';
import './chatCards.css';
import { ChatCard, EventCard, LocationCard, PollCard, LIMITS, eventIcs, eventWhen, mapLink, mapTiles } from './chatCardFormat';

export type AnswerList = { u: string; c: number[] }[];

// ---------------------------------------------------------------- the small map picture
export function MapPicture({ lat, lng, w = 240, h = 130, zoom = 16 }: { lat: number; lng: number; w?: number; h?: number; zoom?: number }) {
  const tiles = useMemo(() => mapTiles(lat, lng, zoom, w, h), [lat, lng, zoom, w, h]);
  return (
    <div className="relative overflow-hidden bg-zinc-700" style={{ width: w, height: h, maxWidth: '100%' }} aria-hidden="true">
      {tiles.map((t) => (
        <img key={t.src + t.x} src={t.src} alt="" draggable={false} referrerPolicy="no-referrer" loading="lazy" decoding="async"
          className="absolute max-w-none select-none" style={{ left: t.x, top: t.y, width: 256, height: 256 }} />
      ))}
      <MapPin className="absolute w-8 h-8 text-red-500 drop-shadow-[0_2px_3px_rgba(0,0,0,0.6)]" style={{ left: w / 2 - 16, top: h / 2 - 30 }} fill="currentColor" stroke="white" strokeWidth={1.5} />
      <span className="absolute right-1 bottom-0.5 text-[8px] text-black/70 bg-white/70 px-1 rounded">© OpenStreetMap</span>
    </div>
  );
}

const LINK: React.CSSProperties = { color: '#0a8cf0' };   // an inline colour: the chat bubbles recolour text classes
const panel: React.CSSProperties = { background: 'rgba(0,0,0,0.18)', border: '1px solid rgba(127,127,127,0.25)' };

// ---------------------------------------------------------------- bubbles
function LocationBubble({ card }: { card: LocationCard }) {
  return (
    <a href={mapLink(card)} target="_blank" rel="noopener noreferrer" data-testid="chat-card-location"
      className="block mb-1 rounded-xl overflow-hidden no-underline text-inherit" style={{ ...panel, width: 240, maxWidth: '100%' }}>
      <MapPicture lat={card.lat} lng={card.lng} />
      <div className="px-3 py-2">
        <p className="text-[13px] font-bold leading-snug truncate">{card.name || 'Location'}</p>
        {card.addr && <p className="text-[11px] opacity-70 leading-snug line-clamp-2">{card.addr}</p>}
        <p className="mt-1 text-[11px] font-bold flex items-center gap-1" style={LINK}><Navigation className="w-3 h-3" /> Open in Maps</p>
      </div>
    </a>
  );
}

function nameOf(id: string, me: User, people: User[]) {
  if (id === me.id) return 'You';
  const p = people.find((x) => x.id === id);
  return p ? p.displayName || '@' + p.username : 'Someone';
}

function VotersSheet({ title, rows, onClose }: { title: string; rows: { label: string; names: string[] }[]; onClose: () => void }) {
  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center bg-black/60" onClick={onClose} data-noob-close>
      <div className="w-full sm:max-w-md max-h-[75vh] overflow-y-auto ccs rounded-t-2xl sm:rounded-2xl p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <p className="font-bold text-[15px] truncate pr-2">{title}</p>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center ccs-hover cursor-pointer shrink-0" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        {rows.map((r) => (
          <div key={r.label} className="py-2 border-t ccs-line">
            <p className="text-[13px] font-bold flex justify-between gap-2"><span className="min-w-0 break-words">{r.label}</span><span className="ccs-muted shrink-0">{r.names.length}</span></p>
            {r.names.length ? <p className="text-[12px] ccs-muted mt-0.5">{r.names.join(', ')}</p> : <p className="text-[12px] ccs-faint mt-0.5">Nobody yet</p>}
          </div>
        ))}
      </div>
    </div>,
    document.body
  );
}

function PollBubble({ card, answers, me, people, canAnswer, onAnswer }: { card: PollCard; answers: AnswerList; me: User; people: User[]; canAnswer: boolean; onAnswer: (c: number[]) => void }) {
  const [showVotes, setShowVotes] = useState(false);
  const mine = answers.find((a) => a.u === me.id)?.c || [];
  const counts = card.o.map((_, i) => answers.filter((a) => a.c.includes(i)).length);
  const voters = answers.length;
  const top = Math.max(1, ...counts);
  const pick = (i: number) => {
    if (!canAnswer) return;
    if (card.multi) onAnswer(mine.includes(i) ? mine.filter((x) => x !== i) : [...mine, i].sort((a, b) => a - b));
    else onAnswer(mine.length === 1 && mine[0] === i ? [] : [i]);
  };
  return (
    <div className="mb-1 rounded-xl p-3" style={{ ...panel, width: 260, maxWidth: '100%' }} data-testid="chat-card-poll">
      <p className="text-[11px] font-bold opacity-70 flex items-center gap-1 mb-1"><BarChart3 className="w-3.5 h-3.5" /> POLL{card.multi ? ' · choose any' : ''}</p>
      <p className="text-[14px] font-bold leading-snug break-words mb-2">{card.q}</p>
      <div className="space-y-1.5">
        {card.o.map((opt, i) => {
          const on = mine.includes(i);
          return (
            <button key={i} type="button" onClick={() => pick(i)} disabled={!canAnswer} data-testid="poll-option"
              className="w-full text-left cursor-pointer disabled:cursor-default rounded-lg px-2 py-1.5 relative overflow-hidden" style={{ border: '1px solid rgba(127,127,127,0.3)' }}>
              <span className="absolute inset-y-0 left-0 transition-all duration-300" style={{ width: `${voters ? (counts[i] / top) * 100 : 0}%`, background: on ? 'rgba(34,197,94,0.35)' : 'rgba(127,127,127,0.22)' }} />
              <span className="relative flex items-center gap-2 text-[13px]">
                <span className={`w-4 h-4 shrink-0 flex items-center justify-center border ${card.multi ? 'rounded' : 'rounded-full'} ${on ? '' : 'border-current opacity-60'}`} style={on ? { background: '#22c55e', borderColor: '#22c55e', color: '#fff' } : undefined}>{on && <Check className="w-3 h-3" />}</span>
                <span className="flex-1 min-w-0 break-words">{opt}</span>
                <span className="text-[12px] font-bold opacity-80 shrink-0">{counts[i]}</span>
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" onClick={() => setShowVotes(true)} className="mt-2 w-full text-center text-[12px] font-bold cursor-pointer hover:underline" style={LINK}>
        {voters ? `View votes (${voters} ${voters === 1 ? 'person' : 'people'})` : 'No votes yet'}
      </button>
      {showVotes && (
        <VotersSheet title={card.q} onClose={() => setShowVotes(false)}
          rows={card.o.map((opt, i) => ({ label: opt, names: answers.filter((a) => a.c.includes(i)).map((a) => nameOf(a.u, me, people)) }))} />
      )}
    </div>
  );
}

const RSVP = ['Going', 'Maybe', "Can't go"];

function EventBubble({ card, answers, me, people, canAnswer, onAnswer }: { card: EventCard; answers: AnswerList; me: User; people: User[]; canAnswer: boolean; onAnswer: (c: number[]) => void }) {
  const [showList, setShowList] = useState(false);
  const mine = answers.find((a) => a.u === me.id)?.c[0];
  const counts = RSVP.map((_, i) => answers.filter((a) => a.c[0] === i).length);
  const over = Date.parse(card.end || card.at) < Date.now();
  const d = new Date(card.at);
  const addToCalendar = () => {
    const url = URL.createObjectURL(new Blob([eventIcs(card)], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url; a.download = (card.t.replace(/[^\w\- ]+/g, '').trim().slice(0, 40) || 'event') + '.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  return (
    <div className="mb-1 rounded-xl overflow-hidden" style={{ ...panel, width: 260, maxWidth: '100%' }} data-testid="chat-card-event">
      <div className="flex gap-3 p-3">
        <div className="w-12 self-start shrink-0 rounded-lg overflow-hidden text-center" style={{ background: '#fff', color: '#000' }}>
          <p className="text-[10px] font-bold py-0.5 uppercase" style={{ background: '#ef4444', color: '#fff' }}>{d.toLocaleDateString(undefined, { month: 'short' })}</p>
          <p className="text-[20px] font-black leading-7">{d.getDate()}</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold leading-snug break-words">{card.t}</p>
          <p className="text-[12px] opacity-80 mt-0.5">{eventWhen(card.at, card.end)}</p>
          {card.place && <p className="text-[12px] opacity-70 mt-0.5 flex items-start gap-1"><MapPin className="w-3 h-3 mt-0.5 shrink-0" /><span className="break-words min-w-0">{card.place}</span></p>}
          {over && <p className="text-[11px] font-bold opacity-60 mt-1">This event is over</p>}
        </div>
      </div>
      {card.note && <p className="px-3 pb-2 text-[12px] opacity-80 whitespace-pre-wrap break-words">{card.note}</p>}
      <div className="grid grid-cols-3 gap-1 px-2 pb-2">
        {RSVP.map((label, i) => (
          <button key={label} type="button" disabled={!canAnswer} onClick={() => onAnswer(mine === i ? [] : [i])} data-testid="event-rsvp"
            className="rounded-lg py-1.5 text-[11px] font-bold cursor-pointer disabled:cursor-default"
            style={mine === i ? { background: '#22c55e', color: '#fff', border: '1px solid #22c55e' } : { border: '1px solid rgba(127,127,127,0.35)' }}>
            <span className="block leading-tight">{label}</span>
            <span className="block text-[10px] opacity-80 leading-tight">{counts[i] || '–'}</span>
          </button>
        ))}
      </div>
      <div className="flex border-t" style={{ borderColor: 'rgba(127,127,127,0.25)' }}>
        <button type="button" onClick={() => setShowList(true)} className="flex-1 py-2 text-[12px] font-bold cursor-pointer hover:underline" style={LINK}>Who's coming</button>
        {!over && <button type="button" onClick={addToCalendar} className="flex-1 py-2 text-[12px] font-bold cursor-pointer hover:underline flex items-center justify-center gap-1 border-l" style={{ ...LINK, borderColor: 'rgba(127,127,127,0.25)' }}><CalendarPlus className="w-3.5 h-3.5" /> Add to calendar</button>}
      </div>
      {showList && (
        <VotersSheet title={card.t} onClose={() => setShowList(false)}
          rows={RSVP.map((label, i) => ({ label, names: answers.filter((a) => a.c[0] === i).map((a) => nameOf(a.u, me, people)) }))} />
      )}
    </div>
  );
}

export function CardBubble(props: { card: ChatCard; answers: AnswerList; me: User; people: User[]; canAnswer: boolean; onAnswer: (c: number[]) => void }) {
  if (props.card.k === 'loc') return <LocationBubble card={props.card} />;
  if (props.card.k === 'poll') return <PollBubble {...props} card={props.card} />;
  return <EventBubble {...props} card={props.card} />;
}

// ---------------------------------------------------------------- the screens that make one
function Sheet({ title, children, onClose, onSend, canSend, busy, sendLabel = 'Send' }: { title: string; children: React.ReactNode; onClose: () => void; onSend: () => void; canSend: boolean; busy?: boolean; sendLabel?: string }) {
  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center bg-black/60" onClick={onClose} data-noob-close>
      <div className="w-full sm:max-w-md max-h-[90vh] flex flex-col ccs rounded-t-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()} data-testid="chat-card-sheet">
        <div className="flex items-center gap-2 px-4 py-3 border-b ccs-line">
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center ccs-hover cursor-pointer" aria-label="Close"><X className="w-5 h-5" /></button>
          <p className="flex-1 font-bold text-[16px]">{title}</p>
          <button type="button" onClick={onSend} disabled={!canSend || busy} data-testid="chat-card-send"
            className="px-4 py-1.5 rounded-full bg-noob text-black text-[13px] font-bold cursor-pointer disabled:opacity-40">{busy ? 'Sending…' : sendLabel}</button>
        </div>
        <div className="overflow-y-auto p-4 space-y-3">{children}</div>
      </div>
    </div>,
    document.body
  );
}

const field = 'ccs-field';

export function LocationSheet({ onClose, onSend }: { onClose: () => void; onSend: (c: LocationCard) => void }) {
  const [state, setState] = useState<'finding' | 'ok' | 'denied' | 'failed'>('finding');
  const [fix, setFix] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [name, setName] = useState('');
  const [addr, setAddr] = useState('');
  const find = async () => {
    setState('finding');
    const r = await askForLocation();
    if (r.ok === false) { setState(r.reason === 'denied' ? 'denied' : 'failed'); return; }
    setFix({ lat: r.fix.lat, lng: r.fix.lng, accuracy: r.fix.accuracy ?? undefined });
    setState('ok');
    const info = await placeInfo(r.fix.lat, r.fix.lng);
    if (info) { setName((n) => n || info.short); setAddr(info.full); }
  };
  useEffect(() => { void find(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet title="Send location" onClose={onClose} canSend={state === 'ok' && !!fix}
      onSend={() => fix && onSend({ k: 'loc', lat: Math.round(fix.lat * 1e6) / 1e6, lng: Math.round(fix.lng * 1e6) / 1e6, name: name.trim().slice(0, LIMITS.place) || undefined, addr: addr.slice(0, 240) || undefined })}>
      {state === 'finding' && <p className="flex items-center gap-2 text-[14px] ccs-muted py-6 justify-center"><RefreshCw className="w-4 h-4 animate-spin" /> Finding where you are…</p>}
      {(state === 'denied' || state === 'failed') && (
        <div className="text-center py-4 space-y-3">
          <p className="text-[14px] ccs-muted">{state === 'denied' ? 'NOOB is not allowed to use your location. Allow it in your phone or browser settings, then try again.' : 'Could not find your location. Check that location is on, then try again.'}</p>
          <button type="button" onClick={find} className="px-4 py-2 rounded-full ccs-btn text-[13px] font-bold cursor-pointer">Try again</button>
        </div>
      )}
      {state === 'ok' && fix && (
        <>
          <div className="rounded-xl overflow-hidden flex justify-center ccs-btn"><MapPicture lat={fix.lat} lng={fix.lng} w={400} h={200} /></div>
          {fix.accuracy && <p className="text-[12px] ccs-muted">Accurate to about {Math.max(5, Math.round(fix.accuracy))} m</p>}
          <label className="block">
            <span className="text-[12px] font-bold ccs-muted">Name (optional)</span>
            <input className={field + ' mt-1'} value={name} maxLength={LIMITS.place} onChange={(e) => setName(e.target.value)} placeholder="e.g. Home, Café, Gate 2" />
          </label>
          {addr && <p className="text-[12px] ccs-muted">{addr}</p>}
          <p className="text-[11px] ccs-faint">Only this one spot is sent, once. It is not live and does not follow you.</p>
        </>
      )}
    </Sheet>
  );
}

export function PollSheet({ onClose, onSend }: { onClose: () => void; onSend: (c: PollCard) => void }) {
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState<string[]>(['', '']);
  const [multi, setMulti] = useState(false);
  const filled = opts.map((o) => o.trim()).filter(Boolean);
  const unique = new Set(filled.map((o) => o.toLowerCase())).size === filled.length;
  const ok = !!q.trim() && filled.length >= 2 && unique;
  return (
    <Sheet title="Create poll" onClose={onClose} canSend={ok} onSend={() => ok && onSend({ k: 'poll', q: q.trim(), o: filled, multi: multi || undefined })}>
      <label className="block">
        <span className="text-[12px] font-bold ccs-muted">Question</span>
        <input className={field + ' mt-1'} value={q} maxLength={LIMITS.question} onChange={(e) => setQ(e.target.value)} placeholder="Ask a question" autoFocus data-testid="poll-question" />
      </label>
      <div className="space-y-2">
        <span className="text-[12px] font-bold ccs-muted">Options</span>
        {opts.map((o, i) => (
          <div key={i} className="flex gap-2">
            <input className={field} value={o} maxLength={LIMITS.option} placeholder={`Option ${i + 1}`} data-testid="poll-option-input"
              onChange={(e) => {
                const v = e.target.value;
                setOpts((prev) => {
                  const next = prev.map((x, j) => (j === i ? v : x));
                  // a new empty box appears as soon as the last one is used (like WhatsApp), up to 12
                  if (i === next.length - 1 && v.trim() && next.length < LIMITS.options) next.push('');
                  return next;
                });
              }} />
            {opts.length > 2 && (
              <button type="button" onClick={() => setOpts((prev) => prev.filter((_, j) => j !== i))} className="w-10 shrink-0 rounded-xl ccs-hover flex items-center justify-center cursor-pointer ccs-muted" aria-label="Remove option"><Trash2 className="w-4 h-4" /></button>
            )}
          </div>
        ))}
        <p className="text-[11px] ccs-faint">{opts.length >= LIMITS.options ? `Up to ${LIMITS.options} options.` : 'A new box appears as you type.'}</p>
        {!unique && <p className="text-[12px] text-red-400">Two options are the same.</p>}
      </div>
      <label className="flex items-center justify-between gap-3 py-2 cursor-pointer">
        <span className="text-[14px]">Allow more than one answer</span>
        <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} className="w-5 h-5 accent-green-500" />
      </label>
    </Sheet>
  );
}

const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function EventSheet({ onClose, onSend }: { onClose: () => void; onSend: (c: EventCard) => void }) {
  const [t, setT] = useState('');
  const start0 = new Date(Date.now() + 60 * 60 * 1000); start0.setMinutes(0, 0, 0);
  const [at, setAt] = useState(localInput(start0));
  const [end, setEnd] = useState('');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const atMs = Date.parse(at), endMs = end ? Date.parse(end) : NaN;
  const endBad = !!end && !(endMs > atMs);
  const ok = !!t.trim() && Number.isFinite(atMs) && !endBad;
  return (
    <Sheet title="Create event" onClose={onClose} canSend={ok}
      onSend={() => ok && onSend({ k: 'event', t: t.trim(), at: new Date(atMs).toISOString(), end: end ? new Date(endMs).toISOString() : undefined, place: place.trim() || undefined, note: note.trim() || undefined })}>
      <label className="block">
        <span className="text-[12px] font-bold ccs-muted">Event name</span>
        <input className={field + ' mt-1'} value={t} maxLength={LIMITS.title} onChange={(e) => setT(e.target.value)} placeholder="e.g. Birthday party" autoFocus data-testid="event-title" />
      </label>
      <label className="block">
        <span className="text-[12px] font-bold ccs-muted flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" /> Starts</span>
        <input type="datetime-local" className={field + ' mt-1'} value={at} onChange={(e) => setAt(e.target.value)} data-testid="event-start" />
      </label>
      <label className="block">
        <span className="text-[12px] font-bold ccs-muted">Ends (optional)</span>
        <input type="datetime-local" className={field + ' mt-1'} value={end} min={at} onChange={(e) => setEnd(e.target.value)} />
        {endBad && <span className="text-[12px] text-red-400">The end must be after the start.</span>}
      </label>
      <label className="block">
        <span className="text-[12px] font-bold ccs-muted flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> Place (optional)</span>
        <input className={field + ' mt-1'} value={place} maxLength={LIMITS.place} onChange={(e) => setPlace(e.target.value)} placeholder="Where is it?" />
      </label>
      <label className="block">
        <span className="text-[12px] font-bold ccs-muted">Details (optional)</span>
        <textarea className={field + ' mt-1 min-h-[80px] resize-none'} value={note} maxLength={LIMITS.note} onChange={(e) => setNote(e.target.value)} placeholder="Anything people should know" />
      </label>
    </Sheet>
  );
}
