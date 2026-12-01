import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { hardReload } from '../../utils/reloadApp';
import './updateScreen.css';

// Shown the moment a newer build is detected (see useUpdateAvailable). Reloading is the only way to actually pick up new code, so "Refresh now" does that directly.
// It is a full yellow screen on every device (the design with the running NOOB mascot). "Later" closes it for this visit and leaves the small
// "tap to refresh" pill at the top, so the update is never lost.
let postponed = false;   // kept outside the component: the app draws this in several places, and "Later" must stay "Later"

const Doodles: React.FC = () => (
  <svg className="upd-doodles" viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
    <g transform="translate(24 40) rotate(-14)"><path d="M10 40c0-14 8-22 20-22h60c12 0 20 8 20 22l6 28c2 10-4 16-12 14-8-1-12-8-18-14H34c-6 6-10 13-18 14-8 2-14-4-12-14z" /><path d="M36 38v16M28 46h16" /><circle cx="84" cy="40" r="3" /><circle cx="94" cy="50" r="3" /></g>
    <path transform="translate(300 60) rotate(12)" d="M30 56C6 40 0 26 6 14c6-12 22-10 24 4 2-14 18-16 24-4 6 12 0 26-24 42z" />
    <g transform="translate(300 330) rotate(8)"><path d="M10 10h66a14 14 0 0 1 14 14v22a14 14 0 0 1-14 14H44l-18 16V60H10A14 14 0 0 1-4 46V24A14 14 0 0 1 10 10z" /><circle cx="30" cy="35" r="3" /><circle cx="46" cy="35" r="3" /><circle cx="62" cy="35" r="3" /></g>
    <path transform="translate(30 380) rotate(-10)" d="M30 56C6 40 0 26 6 14c6-12 22-10 24 4 2-14 18-16 24-4 6 12 0 26-24 42z" />
    <path transform="translate(40 560) rotate(-12)" d="M22 8v44M22 8l30-6v40M22 52a9 9 0 1 1-9-9M52 42a9 9 0 1 1-9-9" />
    <path transform="translate(320 590) rotate(14)" d="M22 8v44M22 8l30-6v40M22 52a9 9 0 1 1-9-9M52 42a9 9 0 1 1-9-9" />
    <path transform="translate(190 22)" d="M0 0 4 12 16 16 4 20 0 32-4 20-16 16-4 12z" />
    <path transform="translate(72 250)" d="M0 0 3 9 12 12 3 15 0 24-3 15-12 12-3 9z" />
    <path transform="translate(350 220)" d="M0 0 3 9 12 12 3 15 0 24-3 15-12 12-3 9z" />
    <path transform="translate(360 480)" d="M0 0 4 12 16 16 4 20 0 32-4 20-16 16-4 12z" />
    <path transform="translate(210 700)" d="M0 0 3 9 12 12 3 15 0 24-3 15-12 12-3 9z" />
  </svg>
);

// The NOOB mascot: a black rounded square with big eyes, running, one fist up.
const Mascot: React.FC = () => (
  <svg className="upd-mascot" viewBox="0 0 240 250" aria-hidden="true">
    <ellipse className="upd-shadow" cx="120" cy="232" rx="54" ry="8" fill="rgba(0,0,0,.2)" />
    <g className="upd-bob">
      {/* motion lines */}
      <g stroke="#0a0a0a" strokeWidth="6" strokeLinecap="round"><path d="M186 40l8-14" /><path d="M200 56l14-8" /><path d="M204 76l16 0" /></g>
      {/* back leg + shoe */}
      <path d="M134 150c10 12 18 22 26 30" stroke="#0a0a0a" strokeWidth="11" strokeLinecap="round" fill="none" />
      <g transform="translate(168 186) rotate(28)"><path d="M-18 -8c8-4 22-4 34 4 6 4 6 12 0 14h-34c-8 0-8-14 0-18z" fill="#fff" stroke="#0a0a0a" strokeWidth="5" strokeLinejoin="round" /><path d="M-18 6h34" stroke="#0a0a0a" strokeWidth="5" strokeLinecap="round" /></g>
      {/* front leg + shoe */}
      <path d="M104 152c-6 14-14 26-22 36" stroke="#0a0a0a" strokeWidth="11" strokeLinecap="round" fill="none" />
      <g transform="translate(72 196) rotate(-12)"><path d="M-20 -8c8-4 24-4 36 4 6 4 6 12 0 14h-36c-8 0-8-14 0-18z" fill="#fff" stroke="#0a0a0a" strokeWidth="5" strokeLinejoin="round" /><path d="M-20 6h36" stroke="#0a0a0a" strokeWidth="5" strokeLinecap="round" /></g>
      {/* left arm swinging back */}
      <path d="M74 112c-14 4-24 8-32 10" stroke="#0a0a0a" strokeWidth="9" strokeLinecap="round" fill="none" />
      <circle cx="36" cy="124" r="13" fill="#fff" stroke="#0a0a0a" strokeWidth="5" />
      {/* body */}
      <g transform="rotate(-9 120 100)"><rect x="66" y="40" width="108" height="116" rx="34" fill="#0a0a0a" /></g>
      {/* right arm, fist up */}
      <path d="M170 98c12-8 20-18 24-30" stroke="#0a0a0a" strokeWidth="9" strokeLinecap="round" fill="none" />
      <g transform="translate(198 56)"><circle r="14" fill="#fff" stroke="#0a0a0a" strokeWidth="5" /><path d="M-7 1q7 6 14 0M-3 -6v5M3 -6v5" stroke="#0a0a0a" strokeWidth="3" strokeLinecap="round" fill="none" /></g>
      {/* eyes */}
      <circle cx="102" cy="92" r="18" fill="#fff" /><circle cx="108" cy="96" r="9" fill="#0a0a0a" /><circle cx="111" cy="92" r="3" fill="#fff" />
      <circle cx="142" cy="84" r="17" fill="#fff" /><circle cx="148" cy="88" r="8.5" fill="#0a0a0a" /><circle cx="151" cy="84" r="3" fill="#fff" />
    </g>
  </svg>
);

export const UpdateAvailableBanner: React.FC = () => {
  const [later, setLater] = useState(postponed);
  const [busy, setBusy] = useState(false);

  if (later) {
    return (
      <div className="fixed top-0 inset-x-0 z-[100] flex justify-center px-3 pt-3 pointer-events-none">
        <button
          onClick={hardReload}
          className="pointer-events-auto flex items-center gap-2 bg-noob text-black text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl shadow-black/50 hover:scale-105 transition-transform cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          A new version of NOOB is ready — tap to refresh
        </button>
      </div>
    );
  }

  return (
    <div className="upd-screen" role="dialog" aria-modal="true" aria-label="A new version of NOOB is ready" data-testid="update-screen">
      <Doodles />
      <div className="upd-main">
        <Mascot />
        <h1 className="upd-title">A new version<br />of NOOB is ready</h1>
        <p className="upd-sub">Refresh to get the latest fixes and features.</p>
      </div>
      <div className="upd-actions">
        <button type="button" className="upd-btn" data-testid="update-refresh" onClick={() => { setBusy(true); hardReload(); }} disabled={busy}>
          <RefreshCw className={`w-6 h-6 ${busy ? 'animate-spin' : ''}`} strokeWidth={2.6} />
          {busy ? 'Refreshing…' : 'Refresh now'}
        </button>
        <button type="button" className="upd-later" data-testid="update-later" onClick={() => { postponed = true; setLater(true); }}>Later</button>
      </div>
    </div>
  );
};
