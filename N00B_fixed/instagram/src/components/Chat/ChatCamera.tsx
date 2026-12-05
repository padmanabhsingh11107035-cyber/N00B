// The camera button in a chat: always the live camera (a file input with "capture" opens the gallery on laptops and in some phone browsers).
// Take a picture, look at it, then Send or Retake. The picture goes out exactly like a chosen photo (same shrinking, same locking).
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, RefreshCw, Send, SwitchCamera } from 'lucide-react';

export function ChatCamera({ onClose, onSend }: { onClose: () => void; onSend: (file: File) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [error, setError] = useState('');
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);

  const stop = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };

  useEffect(() => {
    if (shot) return;
    let alive = true;
    setError('');
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('none');
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (!alive) { stream.getTracks().forEach((t) => t.stop()); return; }
        stop();
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; void videoRef.current.play().catch(() => undefined); }
      } catch (e) {
        if (!alive) return;
        const name = (e as { name?: string })?.name;
        setError(name === 'NotAllowedError' || name === 'SecurityError'
          ? 'NOOB is not allowed to use the camera. Allow it in your phone or browser settings, then try again.'
          : 'No camera could be opened on this device.');
      }
    })();
    return () => { alive = false; };
  }, [facing, shot]);

  useEffect(() => () => { stop(); }, []);
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);

  const capture = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    const ctx = c.getContext('2d'); if (!ctx) return;
    if (facing === 'user') { ctx.translate(c.width, 0); ctx.scale(-1, 1); }   // the selfie view is mirrored on screen, the picture is not
    ctx.drawImage(v, 0, 0, c.width, c.height);
    c.toBlob((blob) => { if (blob) { stop(); setShot({ blob, url: URL.createObjectURL(blob) }); } }, 'image/jpeg', 0.9);
  };

  const send = () => {
    if (!shot) return;
    onSend(new File([shot.blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' }));
  };

  return createPortal(
    <div className="fixed inset-0 z-[300] bg-black flex flex-col" data-noob-keep data-testid="chat-camera">
      <div className="flex items-center justify-between p-3" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>
        <button type="button" onClick={() => { stop(); onClose(); }} className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer" aria-label="Close camera"><X className="w-5 h-5" /></button>
        {!shot && !error && (
          <button type="button" onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))} className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer" aria-label="Switch camera"><SwitchCamera className="w-5 h-5" /></button>
        )}
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden">
        {error ? (
          <p className="text-white/80 text-[15px] text-center px-8">{error}</p>
        ) : shot ? (
          <img src={shot.url} alt="Your picture" className="max-w-full max-h-full object-contain" />
        ) : (
          <video ref={videoRef} autoPlay playsInline muted className="max-w-full max-h-full object-contain" style={{ transform: facing === 'user' ? 'scaleX(-1)' : undefined }} />
        )}
      </div>
      <div className="flex items-center justify-center gap-10 p-6" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 24px)' }}>
        {shot ? (
          <>
            <button type="button" onClick={() => setShot(null)} className="px-5 h-12 rounded-full bg-white/10 text-white font-semibold flex items-center gap-2 cursor-pointer"><RefreshCw className="w-4 h-4" /> Retake</button>
            <button type="button" onClick={send} className="px-6 h-12 rounded-full font-bold flex items-center gap-2 cursor-pointer" style={{ background: '#ffd21f', color: '#111' }} data-testid="chat-camera-send"><Send className="w-4 h-4" /> Send</button>
          </>
        ) : !error ? (
          <button type="button" onClick={capture} className="w-[74px] h-[74px] rounded-full border-4 border-white flex items-center justify-center cursor-pointer" aria-label="Take picture" data-testid="chat-camera-shutter">
            <span className="w-[58px] h-[58px] rounded-full bg-white block" />
          </button>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
