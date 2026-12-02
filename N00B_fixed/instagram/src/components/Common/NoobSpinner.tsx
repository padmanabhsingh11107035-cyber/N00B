import React from 'react';

/** The NOOB loading mark: a gradient ring that turns around the wordmark. `spin` off = it only shows the ring turned by `progress` (0..1), as while pulling down. */
export const NoobSpinner: React.FC<{ size?: number; spin?: boolean; progress?: number }> = ({ size = 44, spin = true, progress = 1 }) => (
  <span className="nz-spinner" role="status" aria-label="Loading" style={{ width: size, height: size }}>
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className={spin ? 'nz-spin' : undefined} style={spin ? undefined : { transform: `rotate(${Math.round(progress * 270)}deg)` }}>
      <defs><linearGradient id="nzg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7c5cff" /><stop offset=".55" stopColor="#ff4d8d" /><stop offset="1" stopColor="#ffae42" /></linearGradient></defs>
      <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(128,128,150,.22)" strokeWidth="3.5" />
      <circle cx="24" cy="24" r="20" fill="none" stroke="url(#nzg)" strokeWidth="3.5" strokeLinecap="round" strokeDasharray="62 200" />
    </svg>
    <b className="nz-spinner-word">NOOB</b>
  </span>
);
