import React from 'react';
import { QrScanScreen } from './QrScanScreen';

interface QrScannerModalProps {
  onClose: () => void;
  onScanned: (decodedText: string) => void;
}

// The scanner of the Send points page: the same full-screen scanner as the Profile finder (QrScanScreen), here it hands the text of the code to the page. Nothing is ever uploaded:
// every picture is read on the phone. The pill under the camera goes back to the list of people.
export const QrScannerModal: React.FC<QrScannerModalProps> = ({ onClose, onScanned }) => (
  <div className="media-dark contents">
    <QrScanScreen
      title="Scan any QR code"
      hint="Scan a NOOB profile QR code to send points"
      onClose={onClose}
      onCode={(text) => { onScanned(text); }}
      manual={{ placeholder: 'Choose a person from the list', onPress: onClose }}
    />
  </div>
);
