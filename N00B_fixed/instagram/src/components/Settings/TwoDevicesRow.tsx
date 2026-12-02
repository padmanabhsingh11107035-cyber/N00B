import React, { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { ToggleRow } from './kit';
import { fetchTwoDeviceSetting, setTwoDeviceSetting } from '../../services/api';

// "Allow 2 devices at once". ON = this account can be signed in on two devices together: logging in on the second one needs only the ID and password, it does NOT log the first one out,
// and a "New login on another device" notification arrives. OFF (the default) = one device at a time, as before. A third device always gets the "log one out" screen.
export const TwoDevicesRow: React.FC = () => {
  const [on, setOn] = useState<boolean | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => { let live = true; void fetchTwoDeviceSetting().then((v) => { if (live) setOn(v); }); return () => { live = false; }; }, []);
  const change = async (next: boolean) => {
    setProblem('');
    const prev = on;
    setOn(next);
    const res = await setTwoDeviceSetting(next);
    if (!res.success) { setOn(prev); setProblem(res.error || 'Could not save this. Please try again.'); }
  };
  return (
    <>
      <ToggleRow
        icon={Smartphone}
        label="Allow 2 devices at once"
        sub={on === null ? 'Not available right now. Please try again later.' : 'Stay logged in on two devices together. A second login needs only your ID and password, does not log the first device out, and sends you a notification.'}
        on={!!on}
        disabled={on === null}
        onChange={change}
        testId="two-devices-toggle"
      />
      {problem ? <p className="px-4 pb-2 text-xs text-red-400" role="alert" data-testid="two-devices-problem">{problem}</p> : null}
    </>
  );
};
