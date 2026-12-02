import React, { useEffect, useRef, useState } from 'react';

/** A number that rolls to its new value (up when it grew, down when it shrank) instead of just changing. */
export const RollingCount: React.FC<{ value: number; format?: (n: number) => string; className?: string }> = ({ value, format = (n) => String(n), className }) => {
  const prev = useRef(value);
  const [anim, setAnim] = useState<{ from: string; to: string; dir: 1 | -1; k: number } | null>(null);
  useEffect(() => {
    if (prev.current === value) return;
    setAnim({ from: format(prev.current), to: format(value), dir: value > prev.current ? 1 : -1, k: Date.now() });
    prev.current = value;
    const t = window.setTimeout(() => setAnim(null), 420);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  if (!anim) return <span className={className}>{format(value)}</span>;
  return (
    <span className={`nz-roll ${className || ''}`} data-dir={anim.dir} aria-label={anim.to}>
      <span className="nz-roll-old" key={'o' + anim.k} aria-hidden="true">{anim.from}</span>
      <span className="nz-roll-new" key={'n' + anim.k}>{anim.to}</span>
    </span>
  );
};
