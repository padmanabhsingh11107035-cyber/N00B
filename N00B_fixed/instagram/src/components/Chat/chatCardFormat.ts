// Location, poll and event messages. They travel as an ordinary text message, so they are locked exactly like text in an end-to-end
// encrypted chat and need nothing new from the server to send: a readable first line ("📍 Location: ...") and then, after an invisible
// separator (U+2063), the card's details as JSON. Every place that shows message text as words (chat list, quotes, search, alerts) uses
// cardSummary(), so only the first line is ever shown there. Votes on a poll and answers to an event live in their own table (chat_answers).

export const CARD_MARK = '\u2063';

export interface LocationCard { k: 'loc'; lat: number; lng: number; name?: string; addr?: string }
export interface PollCard { k: 'poll'; q: string; o: string[]; multi?: boolean }
export interface EventCard { k: 'event'; t: string; at: string; end?: string; place?: string; note?: string }
export type ChatCard = LocationCard | PollCard | EventCard;

export const LIMITS = { question: 200, option: 80, options: 12, title: 120, place: 120, note: 400 };

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
const validDate = (v: unknown) => typeof v === 'string' && v.length < 40 && !Number.isNaN(Date.parse(v));

/** The card inside a message text, or null for an ordinary message (anything malformed is treated as ordinary text). */
export function parseCard(text: string | undefined | null): ChatCard | null {
  if (!text) return null;
  const i = text.indexOf(CARD_MARK + '{');
  if (i < 0) return null;
  let j: any;
  try { j = JSON.parse(text.slice(i + 1)); } catch { return null; }
  if (!j || typeof j !== 'object') return null;
  if (j.k === 'loc') {
    const lat = num(j.lat), lng = num(j.lng);
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
    return { k: 'loc', lat, lng, name: str(j.name, LIMITS.place) || undefined, addr: str(j.addr, 240) || undefined };
  }
  if (j.k === 'poll') {
    const q = str(j.q, LIMITS.question);
    const o = Array.isArray(j.o) ? j.o.map((x: unknown) => str(x, LIMITS.option)).filter(Boolean).slice(0, LIMITS.options) : [];
    if (!q || o.length < 2) return null;
    return { k: 'poll', q, o, multi: !!j.multi };
  }
  if (j.k === 'event') {
    const t = str(j.t, LIMITS.title);
    if (!t || !validDate(j.at)) return null;
    return { k: 'event', t, at: j.at, end: validDate(j.end) ? j.end : undefined, place: str(j.place, LIMITS.place) || undefined, note: str(j.note, LIMITS.note) || undefined };
  }
  return null;
}

export function eventWhen(at: string, end?: string): string {
  const a = new Date(at);
  const day = a.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: a.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (!end) return `${day}, ${time(a)}`;
  const e = new Date(end);
  return a.toDateString() === e.toDateString() ? `${day}, ${time(a)} – ${time(e)}` : `${day}, ${time(a)} – ${e.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${time(e)}`;
}

/** The readable first line of a card message. */
export function cardLine(c: ChatCard): string {
  if (c.k === 'loc') return `📍 Location${c.name ? ': ' + c.name : ''}`;
  if (c.k === 'poll') return `📊 Poll: ${c.q}`;
  return `📅 Event: ${c.t}`;
}

/** The text to send for a card. */
export function cardText(c: ChatCard): string {
  return cardLine(c).slice(0, 140) + '\n' + CARD_MARK + JSON.stringify(c);
}

/** What to show where a message is shown as words only: the first line of a card, or the text unchanged. */
export function cardSummary(text: string | undefined | null): string {
  if (!text) return text || '';
  const i = text.indexOf(CARD_MARK);
  return i < 0 ? text : text.slice(0, i).trim();
}

export const mapLink = (c: LocationCard) => `https://www.google.com/maps/search/?api=1&query=${c.lat.toFixed(6)},${c.lng.toFixed(6)}`;

/** An .ics file for "Add to calendar" (made on the phone, nothing is sent anywhere). */
export function eventIcs(c: EventCard): string {
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => '\\' + m);
  const start = new Date(c.at);
  const end = c.end ? new Date(c.end) : new Date(start.getTime() + 60 * 60 * 1000);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NOOB//Chat event//EN', 'BEGIN:VEVENT',
    `UID:${start.getTime()}-${Math.random().toString(36).slice(2)}@noob`, `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`, `DTEND:${fmt(end)}`, `SUMMARY:${esc(c.t)}`,
    ...(c.place ? [`LOCATION:${esc(c.place)}`] : []), ...(c.note ? [`DESCRIPTION:${esc(c.note)}`] : []),
    'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n');
}

// --- a small map picture from OpenStreetMap tiles (the same tiles Family Map already uses) ---
export function mapTiles(lat: number, lng: number, zoom: number, w: number, h: number) {
  const n = 2 ** zoom;
  const x = ((lng + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  const px = x * 256, py = y * 256;            // the point, in world pixels
  const left = px - w / 2, top = py - h / 2;   // the picture's top-left corner, in world pixels
  const tiles: { src: string; x: number; y: number }[] = [];
  for (let tx = Math.floor(left / 256); tx <= Math.floor((left + w) / 256); tx++) {
    for (let ty = Math.floor(top / 256); ty <= Math.floor((top + h) / 256); ty++) {
      if (ty < 0 || ty >= n) continue;
      const wx = ((tx % n) + n) % n;
      tiles.push({ src: `https://tile.openstreetmap.org/${zoom}/${wx}/${ty}.png`, x: tx * 256 - left, y: ty * 256 - top });
    }
  }
  return tiles;
}
