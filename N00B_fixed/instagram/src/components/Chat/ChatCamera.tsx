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

  // The picture is exactly what was on the screen: the camera fills the whole screen (cropped at the edges), so the same crop is kept.
  const capture = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const vw = v.videoWidth, vh = v.videoHeight;
    const sw = v.clientWidth || vw, sh = v.clientHeight || vh;
    const scale = Math.max(sw / vw, sh / vh);
    const cw = Math.min(vw, Math.round(sw / scale)), ch = Math.min(vh, Math.round(sh / scale));
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const ctx = c.getContext('2d'); if (!ctx) return;
    if (facing === 'user') { ctx.translate(cw, 0); ctx.scale(-1, 1); }   // the selfie view is mirrored on screen, the picture is not
    ctx.drawImage(v, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, cw, ch);
    c.toBlob((blob) => { if (blob) { stop(); setShot({ blob, url: URL.createObjectURL(blob) }); } }, 'image/jpeg', 0.9);
  };

  const send = () => {
    if (!shot) return;
    onSend(new File([shot.blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' }));
  };

  const round = 'w-11 h-11 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center cursor-pointer';
  return createPortal(
    <div className="fixed inset-0 z-[300] bg-black overflow-hidden" data-noob-keep data-testid="chat-camera">
      {/* the camera (or the picture just taken) fills the whole screen; the buttons float on top of it */}
      {error ? (
        <p className="absolute inset-0 flex items-center justify-center text-white/80 text-[15px] text-center px-8">{error}</p>
      ) : shot ? (
        <img src={shot.url} alt="Your picture" className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover" style={{ transform: facing === 'user' ? 'scaleX(-1)' : undefined }} />
      )}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pb-6 bg-gradient-to-b from-black/45 to-transparent" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>
        <button type="button" onClick={() => { stop(); onClose(); }} className={round} aria-label="Close camera"><X className="w-5 h-5" /></button>
        {!shot && !error && (
          <button type="button" onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))} className={round} aria-label="Switch camera"><SwitchCamera className="w-5 h-5" /></button>
        )}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-10 px-6 pt-10 bg-gradient-to-t from-black/50 to-transparent" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 28px)' }}>
        {shot ? (
          <>
            <button type="button" onClick={() => setShot(null)} className="px-5 h-12 rounded-full bg-black/45 backdrop-blur-md text-white font-semibold flex items-center gap-2 cursor-pointer"><RefreshCw className="w-4 h-4" /> Retake</button>
            <button type="button" onClick={send} className="px-6 h-12 rounded-full font-bold flex items-center gap-2 cursor-pointer" style={{ background: '#ffd21f', color: '#111' }} data-testid="chat-camera-send"><Send className="w-4 h-4" /> Send</button>
          </>
        ) : !error ? (
          <button type="button" onClick={capture} className="w-[78px] h-[78px] rounded-full border-[5px] border-white flex items-center justify-center cursor-pointer active:scale-95 transition-transform" aria-label="Take picture" data-testid="chat-camera-shutter">
            <span className="w-[60px] h-[60px] rounded-full bg-white block" />
          </button>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
