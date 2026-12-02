import React from 'react';
import type { User } from '../../types';
import { fetchUsers } from '../../services/api';
import { parseProfileQr } from '../../utils/profileQr';
import { QrScanScreen } from '../Common/QrScanScreen';

interface QrScannerPageProps {
  allUsers: User[];
  currentUser: User;
  onClose: () => void;
  // Called with the person whose profile QR code was scanned (the profile then opens).
  onOpenProfile: (user: User) => void;
  // "My QR": the person's own code (the scanner closes and the code opens).
  onMyQr?: () => void;
}

// Profile > ⋮ > Profile finder using QR: the full-screen scanner (components/Common/QrScanScreen.tsx) that reads another person's NOOB profile QR code, or a picture of one from the
// gallery, and opens that profile. A name can also be typed under the camera. Every frame is decoded on the phone (jsQR), nothing is uploaded.
export const QrScannerPage: React.FC<QrScannerPageProps> = ({ allUsers, currentUser, onClose, onOpenProfile, onMyQr }) => {
  const onCode = async (decoded: string): Promise<string | void> => {
    const username = parseProfileQr(decoded);
    if (!username) return 'That is not a NOOB profile QR code';
    let target = allUsers.find((u) => u.username.toLowerCase() === username);
    if (!target) {
      const found = await fetchUsers(username).catch(() => [] as User[]);
      target = found.find((u) => u.username.toLowerCase() === username);
    }
    if (!target) return 'That profile was not found';
    if (target.id === currentUser.id) return 'That is your own profile code';
    onOpenProfile(target);
  };
  return (
    <QrScanScreen
      title="Scan any QR code"
      hint="Profile finder using QR"
      onClose={onClose}
      onCode={onCode}
      onMyQr={onMyQr}
      manual={{
        placeholder: 'Enter username or name',
        search: async (q) => (await fetchUsers(q).catch(() => [] as User[])).filter((u) => u.id !== currentUser.id),
        onPick: onOpenProfile
      }}
    />
  );
};
