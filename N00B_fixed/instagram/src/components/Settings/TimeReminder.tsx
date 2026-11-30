import React, { useEffect, useState } from 'react';
import { useDevicePrefs } from '../../utils/devicePrefs';
import { dismissReminder, dueReminder, snoozeReminder, startTimeTracking, useTimeSpentVersion, type Reminder } from '../../utils/timeSpent';

// The gentle reminders of Settings > Time management, shown the way Instagram shows its sleep-mode message: a small frosted dialog in the middle of the screen with a
// gradient icon, a bold title, two lines of text and one big "OK" under a hairline. Daily limit and break reminders also get "Remind me in 15 min".
// It also starts the counting of time spent while someone is signed in.

const ReminderIcon: React.FC<{ kind: 'sleep' | 'limit' | 'break' }> = ({ kind }) => (
  <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <defs><linearGradient id="trg" x1="8" y1="56" x2="56" y2="8" gradientUnits="userSpaceOnUse"><stop stopColor="#feda75" /><stop offset=".3" stopColor="#fa7e1e" /><stop offset=".55" stopColor="#d62976" /><stop offset=".8" stopColor="#962fbf" /><stop offset="1" stopColor="#4f5bd5" /></linearGradient></defs>
    <g stroke="url(#trg)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      {kind === 'sleep' ? (
        <>
          <path d="M38 22c-7 2-11 9-9 16 2 7 9 11 16 9 3-1 5-2 7-4-9 1-17-5-18-14-1-3-1-5 0-7z" transform="translate(-4 0)" />
          <path d="M32 6v5M13 14l3 4M51 14l-3 4M6 32h5M53 32h5M16 50l3-4M48 50l-3-4M32 53v5" />
        </>
      ) : kind === 'limit' ? (
        <>
          <circle cx="32" cy="32" r="17" /><path d="M32 22v10l7 4" />
          <path d="M32 6v5M13 14l3 4M51 14l-3 4M6 32h5M53 32h5" />
        </>
      ) : (
        <>
          <path d="M18 28h24v10a10 10 0 0 1-10 10h-4a10 10 0 0 1-10-10V28z" /><path d="M42 31h4a5 5 0 0 1 0 10h-4" />
          <path d="M24 12c0 3 3 3 3 6M32 10c0 3 3 3 3 6" />
        </>
      )}
    </g>
  </svg>
);

export const TimeReminder: React.FC = () => {
  const prefs = useDevicePrefs();
  const version = useTimeSpentVersion();
  const [, tick] = useState(0);

  useEffect(() => startTimeTracking(), []);
  // the clock moves on even when nothing is being counted (a night begins while the app is open)
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 60000); return () => window.clearInterval(t); }, []);

  const due: Reminder = dueReminder(prefs);
  void version;
  if (!due) return null;
  const title = due.kind === 'sleep' ? "You're in sleep mode" : due.kind === 'break' ? 'Time for a break' : "You've reached your daily limit";
  const text = due.kind === 'sleep'
    ? `Sleep mode is on until ${prefs.sleepMode.to}. Now's a good time to close NOOB.`
    : due.kind === 'break'
      ? `You've been on NOOB for ${due.minutes} minutes in a row. Look away from the screen, stretch and have some water.`
      : `You chose to be reminded after ${due.minutes >= 60 ? `${due.minutes / 60} h` : `${due.minutes} min`} a day on NOOB.`;
  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-8 bg-black/40" role="alertdialog" aria-modal="true" aria-label={title} data-testid="time-reminder">
      <div className="w-full max-w-[300px] rounded-[20px] overflow-hidden text-center bg-zinc-800/90 backdrop-blur-xl border border-white/10 shadow-2xl shadow-black/60 text-white">
        <div className="px-5 pt-6 pb-5">
          <div className="flex justify-center"><ReminderIcon kind={due.kind} /></div>
          <p className="mt-3 text-[19px] font-bold leading-tight">{title}</p>
          <p className="mt-2 text-[14px] leading-snug text-zinc-300">{text}</p>
        </div>
        <button type="button" onClick={() => dismissReminder(due)} className="w-full h-12 border-t border-white/10 text-[16px] font-semibold text-white cursor-pointer active:bg-white/10" data-testid="time-reminder-ok">OK</button>
        {due.kind !== 'sleep' && (
          <button type="button" onClick={() => snoozeReminder(15)} className="w-full h-12 border-t border-white/10 text-[15px] font-semibold text-[#0095f6] cursor-pointer active:bg-white/10">Remind me in 15 min</button>
        )}
      </div>
    </div>
  );
};
