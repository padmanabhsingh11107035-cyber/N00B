import React, { useEffect, useRef, useState } from 'react';

/** Wraps something whose look depends on `value` (a follow label and its tick): when the value changes it pops with a small bounce. Not on first showing. */
export const Bounce: React.FC<{ value: string | number | boolean; children?: React.ReactNode }> = ({ value, children }) => {
  const prev = useRef(value);
  const [k, setK] = useState(0);
  useEffect(() => { if (prev.current !== value) { prev.current = value; setK((n) => n + 1); } }, [value]);
  return <span key={k} className={k ? 'nz-bounce' : undefined} style={{ display: 'inline-flex', alignItems: 'center', gap: 'inherit' }}>{children}</span>;
};
