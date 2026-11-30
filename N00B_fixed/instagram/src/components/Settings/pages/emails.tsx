import React, { useEffect, useState } from 'react';
import { Mail, Lock, KeyRound, ShieldCheck, Receipt, BadgeCheck, LogIn } from 'lucide-react';
import { PageShell, Section, Row, ToggleRow, Spinner, useFlash } from '../kit';
import type { PageProps } from '../types';
import { fetchEmailUpdates, setEmailUpdates } from '../../../services/api';

// Emails: the one switch for NOOB's optional emails (the reminders and form emails). The emails that protect the account are listed under it and cannot be switched off.

const ALWAYS: Array<{ icon: React.ComponentType<{ className?: string }>; label: string; sub: string }> = [
  { icon: KeyRound, label: 'Password and account recovery', sub: 'Forgot password, reset links and recovery codes' },
  { icon: LogIn, label: 'Login approval', sub: '"Is this you?" and sign-in codes' },
  { icon: ShieldCheck, label: 'Security alerts', sub: 'New device sign-ins and changes to your account' },
  { icon: Receipt, label: 'Payments', sub: 'Receipts, refunds and plans that ended' },
  { icon: BadgeCheck, label: 'Account notices', sub: 'Verification and safety notices from NOOB' }
];

export const EmailsPage: React.FC<PageProps> = ({ back }) => {
  const [on, setOn] = useState<boolean | null>(null);
  const [flash, show] = useFlash();
  useEffect(() => { let live = true; void fetchEmailUpdates().then((v) => { if (live) setOn(v); }); return () => { live = false; }; }, []);
  return (
    <PageShell title="Emails" onBack={back}>
      {flash}
      <div className="flex flex-col items-center text-center px-6 pt-4 pb-5" data-testid="emails-hero">
        <div className="w-16 h-16 rounded-full p-[2px] bg-[linear-gradient(45deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5)]">
          <div className="w-full h-full rounded-full bg-black flex items-center justify-center"><Mail className="w-7 h-7 text-white" /></div>
        </div>
        <p className="mt-3 text-lg font-bold text-white">Choose the emails you get</p>
        <p className="mt-1 text-sm text-zinc-400 max-w-xs">Stop updates from NOOB any time. Emails that keep your account safe always arrive.</p>
      </div>

      <Section title="Updates from NOOB" note="Reminders such as NOOB Pro about to end, and emails about your forms. You can also stop them with the Unsubscribe link at the bottom of any of these emails.">
        {on === null ? (
          <Spinner />
        ) : (
          <ToggleRow
            icon={Mail}
            label="Updates and reminders"
            sub={on ? 'On: you get reminders and form emails' : 'Off: you do not get them'}
            on={on}
            onChange={async (v) => {
              setOn(v);
              const ok = await setEmailUpdates(v);
              if (!ok) { setOn(!v); show('Could not save that setting.', 'bad'); } else show(v ? 'Updates are on.' : 'You are unsubscribed from updates.');
            }}
            testId="emails-updates"
          />
        )}
      </Section>

      <Section title="Always sent" note="These protect your account and your money, so they cannot be turned off.">
        {ALWAYS.map((a) => (
          <Row key={a.label} icon={a.icon} label={a.label} sub={a.sub} chevron={false} right={<Lock className="w-4 h-4 text-zinc-500" />} />
        ))}
      </Section>
    </PageShell>
  );
};
