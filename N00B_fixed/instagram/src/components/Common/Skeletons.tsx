import React from 'react';

/** Loading placeholders: the shape of what is coming, shimmering, so a list never looks empty or shows a lone spinner. */
export const UserRowsSkeleton: React.FC<{ rows?: number; label?: string }> = ({ rows = 6, label = 'Loading' }) => (
  <div role="status" aria-label={label} data-testid="skeleton-users" className="space-y-3 px-1">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="flex items-center gap-3" style={{ opacity: 1 - i * 0.1 }}>
        <div className="sk shrink-0" style={{ width: 52, height: 52, borderRadius: 999 }} />
        <div className="flex-1 min-w-0 space-y-2"><div className="sk" style={{ height: 13, width: `${55 + (i % 3) * 12}%` }} /><div className="sk" style={{ height: 11, width: `${30 + (i % 2) * 14}%` }} /></div>
        <div className="sk shrink-0" style={{ width: 74, height: 32, borderRadius: 10 }} />
      </div>
    ))}
  </div>
);

export const PostGridSkeleton: React.FC<{ cells?: number }> = ({ cells = 9 }) => (
  <div role="status" aria-label="Loading" data-testid="skeleton-grid" className="grid grid-cols-3 gap-[2px]">
    {Array.from({ length: cells }, (_, i) => <div key={i} className="sk" style={{ aspectRatio: '1 / 1', borderRadius: 4, opacity: 1 - (i / cells) * 0.45 }} />)}
  </div>
);

export const PostCardSkeleton: React.FC<{ count?: number }> = ({ count = 2 }) => (
  <div role="status" aria-label="Loading" data-testid="skeleton-posts" className="space-y-4">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="rounded-[28px] p-3" style={{ background: 'rgba(128,128,140,.08)', border: '1px solid rgba(128,128,140,.14)' }}>
        <div className="flex items-center gap-3 pb-3"><div className="sk" style={{ width: 38, height: 38, borderRadius: 999 }} /><div className="space-y-2 flex-1"><div className="sk" style={{ height: 12, width: '38%' }} /><div className="sk" style={{ height: 10, width: '22%' }} /></div></div>
        <div className="sk" style={{ aspectRatio: '1 / 1', borderRadius: 20 }} />
        <div className="flex gap-3 pt-3"><div className="sk" style={{ width: 28, height: 28, borderRadius: 999 }} /><div className="sk" style={{ width: 28, height: 28, borderRadius: 999 }} /><div className="sk" style={{ width: 28, height: 28, borderRadius: 999 }} /></div>
      </div>
    ))}
  </div>
);
