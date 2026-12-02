import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, Mail, ShieldCheck, Smartphone } from 'lucide-react';
import { Row, Section } from './kit';
import { fetchMyLoginApproval, fetchTwoDeviceSetting } from '../../services/api';
import { loadLock } from '../../utils/appLock';

// "Security checkup" at the top of Password and security: what is switched on for this account, at a glance, and a tap on anything that is off takes you to its switch below.
// It only reads (nothing here changes a setting). The three protections that count are login approval by email, the App lock on this phone, and an email on the account; "2 devices at once" is a choice, shown but not counted.
const jump = (testId: string): void => {
  const el = document.querySelector(`[data-testid="${testId}"]`);
  if (el instanceof HTMLElement) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

export const SecurityCheckup: React.FC<{ userId: string; email?: string; onChangePassword: () => void; onOpenLock: () => void }> = ({ userId, email, onChangePassword, onOpenLock }) => {
  const [approval, setApproval] = useState<boolean | null>(null);
  const [two, setTwo] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void fetchMyLoginApproval().then((r) => { if (live) setApproval(r ? !!r.enabled : null); });
    void fetchTwoDeviceSetting().then((v) => { if (live) setTwo(v); });
    return () => { live = false; };
  }, []);
  const lockOn = !!loadLock(userId);
  const hasEmail = !!email;
  const counted = [approval === true, lockOn, hasEmail];
  const on = counted.filter(Boolean).length;
  const word = (v: boolean | null): string => (v === null ? '...' : v ? 'On' : 'Off');
  return (
    <Section title="Security checkup" note="Only reads your settings. Tap anything that is off to go to its switch.">
      <Row icon={ShieldCheck} label={`${on} of 3 protections on`} sub={on === 3 ? 'Your account has every protection NOOB offers.' : 'Switch on the ones below to protect your account better.'} chevron={false} testId="checkup-summary" />
      <Row icon={Mail} label="Login approval by email" sub={approval ? 'An email asks "Is this you?" at every new login.' : 'Off. Tap to find the switch.'} value={word(approval)} onClick={approval ? undefined : () => jump('login-approval-toggle')} chevron={!approval} testId="checkup-approval" />
      <Row icon={Lock} label="App lock on this phone" sub={lockOn ? 'Face, finger or screen lock before NOOB opens.' : 'Off. Tap to set it up.'} value={lockOn ? 'On' : 'Off'} onClick={lockOn ? undefined : onOpenLock} chevron={!lockOn} testId="checkup-lock" />
      <Row icon={Mail} label="Email on your account" sub={hasEmail ? 'Used for login approval and account recovery.' : 'Not added. Add one in Edit profile.'} value={hasEmail ? 'Added' : 'Not added'} chevron={false} testId="checkup-email" />
      <Row icon={Smartphone} label="2 devices at once" sub="Your choice, not counted above." value={word(two)} onClick={() => jump('two-devices-toggle')} testId="checkup-two" />
      <Row icon={KeyRound} label="Password" sub="Change it any time, especially if you use it elsewhere." onClick={onChangePassword} testId="checkup-password" />
    </Section>
  );
};
