import React from 'react';

export type EmptyKind = 'posts' | 'people' | 'saved' | 'activity' | 'search';

const Art: React.FC<{ kind: EmptyKind }> = ({ kind }) => (
  <svg viewBox="0 0 120 96" width="120" height="96" aria-hidden="true" className="nz-empty-art">
    <defs><linearGradient id="nze" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7c5cff" /><stop offset=".55" stopColor="#ff4d8d" /><stop offset="1" stopColor="#ffae42" /></linearGradient></defs>
    <ellipse cx="60" cy="86" rx="38" ry="6" fill="rgba(128,128,150,.18)" />
    {kind === 'people' && (<g><circle cx="46" cy="36" r="14" fill="url(#nze)" /><path d="M20 78c2-16 14-24 26-24s24 8 26 24z" fill="url(#nze)" opacity=".85" /><circle cx="82" cy="42" r="10" fill="rgba(128,128,150,.5)" /><path d="M66 78c1-11 8-17 16-17s15 6 16 17z" fill="rgba(128,128,150,.5)" /></g>)}
    {kind === 'saved' && (<g><path d="M40 14h40a4 4 0 014 4v60l-24-14-24 14V18a4 4 0 014-4z" fill="url(#nze)" /><path d="M52 34h16M52 44h10" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".85" /></g>)}
    {kind === 'activity' && (<g><path d="M60 16a22 22 0 0122 22v14l8 12H30l8-12V38a22 22 0 0122-22z" fill="url(#nze)" /><circle cx="60" cy="72" r="6" fill="rgba(128,128,150,.55)" /></g>)}
    {kind === 'search' && (<g><circle cx="54" cy="42" r="22" fill="none" stroke="url(#nze)" strokeWidth="8" /><path d="M71 59l20 20" stroke="url(#nze)" strokeWidth="9" strokeLinecap="round" /></g>)}
    {kind === 'posts' && (<g><rect x="22" y="16" width="76" height="60" rx="10" fill="url(#nze)" /><circle cx="44" cy="38" r="8" fill="#fff" opacity=".85" /><path d="M26 70l24-22 16 14 12-10 20 18z" fill="#fff" opacity=".55" /></g>)}
  </svg>
);

/** A small friendly drawing, one line of words and (at most) one clear button, instead of a bare "Nothing here". */
export const FriendlyEmpty: React.FC<{ kind?: EmptyKind; title: string; text?: string; action?: { label: string; onClick: () => void; testId?: string } }> = ({ kind = 'posts', title, text, action }) => (
  <div className="nz-empty" data-testid="friendly-empty">
    <Art kind={kind} />
    <h3>{title}</h3>
    {text ? <p>{text}</p> : null}
    {action ? <button type="button" className="nz-empty-btn" onClick={action.onClick} data-testid={action.testId}>{action.label}</button> : null}
  </div>
);
