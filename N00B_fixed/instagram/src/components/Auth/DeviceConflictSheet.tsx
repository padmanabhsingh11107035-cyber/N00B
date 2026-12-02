import React from 'react';
import { Loader2, LogOut, Monitor, ShieldCheck, Smartphone, Tablet } from 'lucide-react';
import './deviceConflict.css';

export interface ConflictDevice {
  id: string;
  label: string;
  /** "17m ago" */
  seen: string;
  /** active in the last few minutes: a green dot */
  recent: boolean;
}

interface DeviceConflictSheetProps {
  devices: ConflictDevice[];
  busyId: string | null;
  onLogOut: (deviceId: string) => void;
  onCancel: () => void;
}

const iconFor = (label: string) => {
  const l = label.toLowerCase();
  if (/ipad|tablet/.test(l)) return Tablet;
  if (/windows|mac|linux|desktop|chromebook/.test(l) && !/android|iphone/.test(l)) return Monitor;
  return Smartphone;
};

// "You're already signed in on another device": NOOB allows one device at a time. In the look of Instagram's own account screens (clean sheet, the gradient ring, blue buttons,
// grey secondary text), dark and light. Picking "Log out" ends that device's session and continues straight in (AuthView.handleLogOutOtherDevice).
export const DeviceConflictSheet: React.FC<DeviceConflictSheetProps> = ({ devices, busyId, onLogOut, onCancel }) => (
  <div className="dc-root" role="dialog" aria-modal="true" aria-label="You are already signed in on another device" data-testid="device-conflict">
    <div className="dc-glow dc-g1" aria-hidden="true" /><div className="dc-glow dc-g2" aria-hidden="true" />
    <div className="dc-sheet">
      <div className="dc-ring" aria-hidden="true"><span className="dc-ring-in"><Smartphone className="w-9 h-9" strokeWidth={1.6} /></span></div>
      <h1 className="dc-title">You're signed in on another device</h1>
      <p className="dc-sub">{devices.length > 1 ? 'Two devices are already signed in. Log out of one of them to continue signing in here.' : 'NOOB allows one device at a time. Log out of the device below to continue signing in here. (You can allow two devices in Settings.)'}</p>

      <div className="dc-list">
        {devices.map((d) => {
          const Icon = iconFor(d.label);
          const busy = busyId === d.id;
          return (
            <div key={d.id} className="dc-card" data-testid="device-conflict-row">
              <span className="dc-dev"><Icon className="w-6 h-6" strokeWidth={1.7} /></span>
              <div className="dc-info">
                <p className="dc-name">{d.label}</p>
                <p className="dc-seen">{d.recent && <i className="dc-dot" aria-hidden="true" />}Active {d.seen}</p>
              </div>
              <button type="button" className="dc-logout" onClick={() => onLogOut(d.id)} disabled={busy} data-testid="device-conflict-logout">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" strokeWidth={2.2} />}
                Log out
              </button>
            </div>
          );
        })}
      </div>

      <p className="dc-safe"><ShieldCheck className="w-4 h-4" strokeWidth={2} /> Your account and everything you posted stay safe.</p>
      <button type="button" className="dc-cancel" onClick={onCancel} data-testid="device-conflict-cancel">Cancel</button>
    </div>
  </div>
);
